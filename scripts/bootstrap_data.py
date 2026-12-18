#!/usr/bin/env python3
"""
Orchestrateur automatique et idempotent de distribution des données QueenBee.

Répartition au démarrage Docker (`docker compose up -d`) :
1. PostgreSQL + PostGIS (`queenbee-postgres`) :
   - Conversion Merise (1NF/2NF/3NF + contraintes PK/FK/CHECK/UNIQUE/PostGIS)
   - Tables : `sites`, `users`, `hives`, `hive_tags`, `recoltes`
2. MongoDB (`queenbee-mongodb`) :
   - `inspections` (data/inspections.json, dates BSON, sans doublon)
   - `measures` (115 200 mesures via generate-measures.py, sans doublon)
   - `hives` (copie de référence GeoJSON requise par l'API et verify_data.js, sans doublon)
3. Redis (`queenbee-redis`, authentifié ACL `queenbee_app`) :
   - `data/alertes.json` (alertes initiales sans doublon)
   - `data/redis_queenbee.json` (hashes, sets, zset, file sans doublon, sessions, compteurs, cache)

Contraintes :
- 100 % idempotent : relancer plusieurs fois le conteneur ne crée aucun doublon et ne bloque pas.
- Ne modifie ni n'écrase les données déjà présentes.
"""

from __future__ import annotations

import importlib.util
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pymongo import MongoClient
import redis as redis_lib

from convert_json_to_postgres import load_into_postgres, transform_and_validate


def get_project_root() -> Path:
    return Path(__file__).resolve().parent.parent


def load_json(path: Path) -> Any:
    if not path.is_file():
        raise FileNotFoundError(f"Fichier introuvable : {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def parse_iso_utc(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def load_generate_measures_module(scripts_dir: Path) -> Any:
    spec = importlib.util.spec_from_file_location(
        "generate_measures", scripts_dir / "generate-measures.py"
    )
    if spec is None or spec.loader is None:
        raise RuntimeError("Impossible de charger scripts/generate-measures.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def seed_postgres(data_dir: Path) -> None:
    print("\n[1/3] POSTGRESQL / POSTGIS (règles Merise : sites, users, hives, hive_tags, recoltes)")
    rows = transform_and_validate(data_dir)
    stats = load_into_postgres(rows)
    for table, (added, total) in stats.items():
        print(f"  - {table:<10} : +{added} ajouté(s) | total = {total}")


def seed_mongodb(data_dir: Path, scripts_dir: Path) -> None:
    print("\n[2/3] MONGODB (inspections, measures [115 200], copie référence hives)")
    mongo_uri = os.getenv("MONGODB_URI") or os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")
    mongo_db = os.getenv("MONGODB_DB") or os.getenv("MONGO_DB", "queenbee")
    target_measures = int(os.getenv("TARGET_MEASURES", "115200"))

    client = MongoClient(mongo_uri, serverSelectionTimeoutMS=10000)
    try:
        client.admin.command("ping")
        db = client[mongo_db]

        # 2a. Copie de référence hives (idempotent par code)
        hives = load_json(data_dir / "hives.json")
        hives_added = 0
        for hive in hives:
            res = db["hives"].update_one(
                {"code": hive["code"]},
                {"$setOnInsert": hive},
                upsert=True,
            )
            if res.upserted_id is not None:
                hives_added += 1
        print(f"  - hives       : +{hives_added} ajouté(s) | total = {db['hives'].count_documents({})}")

        # 2b. Inspections (idempotent par (ruche_id, date), date convertie en BSON Date)
        inspections = load_json(data_dir / "inspections.json")
        insp_added = 0
        for raw in inspections:
            doc = dict(raw)
            doc["date"] = parse_iso_utc(doc["date"])
            res = db["inspections"].update_one(
                {"ruche_id": doc["ruche_id"], "date": doc["date"]},
                {"$setOnInsert": doc},
                upsert=True,
            )
            if res.upserted_id is not None:
                insp_added += 1
        print(
            f"  - inspections : +{insp_added} ajouté(s) | total = {db['inspections'].count_documents({})}"
        )

        # 2c. Measures (115 200 mesures via generate-measures.py, strictement sans doublon)
        gm = load_generate_measures_module(scripts_dir)
        col_measures = db["measures"]
        existing_before = col_measures.count_documents({})
        if existing_before >= target_measures:
            print(
                f"  - measures    : +0 ajouté(s) (déjà complet) | total = {existing_before}"
            )
        else:
            sites = load_json(data_dir / "sites.json")
            seed_measures = load_json(data_dir / "measures.json")
            docs = gm.build_all_documents(hives, sites, seed_measures, target_measures)
            _, inserted, skipped, total_after = gm.insert_without_duplicates(
                col_measures, docs, target_measures
            )
            print(
                f"  - measures    : +{inserted} ajouté(s) ({skipped} doublon(s) ignoré(s)) | total = {total_after}"
            )
    finally:
        client.close()


def seed_redis(data_dir: Path) -> None:
    print("\n[3/3] REDIS (alertes.json & redis_queenbee.json)")
    redis_uri = os.getenv("REDIS_URI", "redis://127.0.0.1:6379")
    r = redis_lib.Redis.from_url(redis_uri, decode_responses=True, socket_connect_timeout=10)
    try:
        r.ping()

        # 3a. Alertes (data/alertes.json) — idempotent via SET NX + liste sans doublon
        alertes = load_json(data_dir / "alertes.json")
        alertes_added = 0
        for idx, alerte in enumerate(alertes, start=1):
            alert_key = f"alerte:init:{alerte['id_ruche']}:{idx}"
            created = r.set(
                alert_key,
                json.dumps(alerte, ensure_ascii=False),
                ex=86400,
                nx=True,
            )
            if created:
                alertes_added += 1
            if r.lpos("alertes:historique", alert_key) is None:
                r.rpush("alertes:historique", alert_key)
                r.expire("alertes:historique", 86400)
        print(f"  - alertes     : +{alertes_added} clé(s) ajoutée(s) | total = {len(alertes)}")

        # 3b. Dataset Redis (data/redis_queenbee.json) — idempotent
        dataset = load_json(data_dir / "redis_queenbee.json")
        for hive in dataset.get("hives", []):
            key = f"ruche:{hive['id']}"
            r.hset(
                key,
                mapping={
                    "poids": str(hive["poids"]),
                    "temperature": str(hive["temperature"]),
                    "humidite": str(hive["humidite"]),
                    "etat": str(hive["etat"]),
                    "site": str(hive["site"]),
                },
            )
            r.sadd(f"site:{hive['site']}:ruches", hive["id"])
            r.zadd("risque", {hive["id"]: float(hive["niveau_risque"])})

        for alert in dataset.get("alerts", []):
            aid = alert["id"]
            if r.lpos("file:envois", aid) is None:
                r.rpush("file:envois", aid)
            r.set(aid, alert["message"], nx=True)

        for session in dataset.get("sessions", []):
            r.set(session["id"], session["user"], ex=int(session["ttl"]), nx=True)

        for item in dataset.get("login_failures", []):
            r.set(f"echecs:{item['login']}", int(item["count"]), ex=int(item["ttl"]), nx=True)

        for item in dataset.get("rate_limits", []):
            r.set(
                f"debit:{item['ip']}:{item['window']}",
                int(item["count"]),
                ex=int(item["ttl"]),
                nx=True,
            )

        for dashboard in dataset.get("dashboard", []):
            r.set(
                f"synthese:{dashboard['site']}",
                json.dumps(dashboard, ensure_ascii=False),
                ex=int(dashboard["ttl"]),
                nx=True,
            )

        print(
            f"  - redis_queenbee : {len(dataset.get('hives', []))} ruches, "
            f"{len(dataset.get('alerts', []))} alertes file, "
            f"{len(dataset.get('dashboard', []))} synthèses synchronisées"
        )
    finally:
        r.close()


def main() -> int:
    root = get_project_root()
    data_dir = root / "data"
    scripts_dir = root / "scripts"

    print("==========================================================")
    print(" DISTRIBUTION AUTOMATIQUE DES DONNEES QUEENBEE (IDEMPOTENT)")
    print("==========================================================")

    seed_postgres(data_dir)
    seed_mongodb(data_dir, scripts_dir)
    seed_redis(data_dir)

    print("\n==========================================================")
    print(" DISTRIBUTION TERMINEE AVEC SUCCES (0 DOUBLON)")
    print("==========================================================")
    return 0


if __name__ == "__main__":
    sys.exit(main())
