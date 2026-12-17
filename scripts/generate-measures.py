#!/usr/bin/env python3
"""
Générateur reproductible et idempotent de mesures IoT QueenBee (J1-06).

Objectif :
- Charger les mesures initiales de data/measures.json puis générer des mesures
  cohérentes avec data/hives.json et data/sites.json afin d'atteindre exactement
  115 200 documents dans la collection `queenbee.measures`.
- Garantir l'absence totale de duplication, même en cas d'exécutions multiples
  ou de redémarrages répétés des conteneurs Docker.
- Afficher un compteur détaillé des documents déjà présents, ajoutés et totaux.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

try:
    from bson import ObjectId
    from pymongo import MongoClient
    from pymongo.errors import BulkWriteError
except ImportError:
    print(
        "ERREUR : le paquet 'pymongo' est requis pour exécuter ce script.\n"
        "Installez-le avec : pip install pymongo\n"
        "Ou lancez la stack Docker : docker compose up -d",
        file=sys.stderr,
    )
    sys.exit(1)

# Configuration par défaut (surchargeable par variables d'environnement)
MONGO_URI = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")
MONGO_DB = os.getenv("MONGO_DB", "queenbee")
COLLECTION_NAME = os.getenv("MONGO_COLLECTION", "measures")
TARGET_TOTAL = int(os.getenv("TARGET_MEASURES", "115200"))
BATCH_SIZE = int(os.getenv("BATCH_SIZE", "5000"))
SEED = 42

# Cadence du cahier des charges : 96 mesures / ruche / jour (toutes les 15 min)
INTERVAL_MINUTES = 15
START_DATE = datetime(2025, 3, 1, 0, 0, 0, tzinfo=timezone.utc)

# Profils climatiques cohérents avec data/sites.json
CLIMATE_PROFILES: dict[str, dict[str, float]] = {
    "soudano_sahelien": {"temp_offset": 0.2, "hum_base": 58.0, "hum_amp": 9.0},
    "sahelo_soudanien": {"temp_offset": 0.4, "hum_base": 50.0, "hum_amp": 10.0},
    "sahelien_cotier": {"temp_offset": 0.1, "hum_base": 68.0, "hum_amp": 8.0},
    "soudanien": {"temp_offset": 0.2, "hum_base": 60.0, "hum_amp": 8.0},
    "soudano_guineen": {"temp_offset": 0.1, "hum_base": 66.0, "hum_amp": 7.0},
    "soudano_guineen_cotier": {"temp_offset": 0.2, "hum_base": 73.0, "hum_amp": 6.0},
    "tropical_soudanien": {"temp_offset": 0.3, "hum_base": 58.0, "hum_amp": 9.0},
    "tropical_sub_soudanien": {"temp_offset": 0.2, "hum_base": 62.0, "hum_amp": 8.0},
    "tropical_soudano_guineen_altitude": {"temp_offset": -0.1, "hum_base": 64.0, "hum_amp": 7.0},
    "equatorial_altitude": {"temp_offset": -0.4, "hum_base": 69.0, "hum_amp": 6.0},
    "equatorial_montagne": {"temp_offset": -0.3, "hum_base": 71.0, "hum_amp": 6.0},
    "equatorial_transition": {"temp_offset": 0.0, "hum_base": 68.0, "hum_amp": 7.0},
    "equatorial_guineen": {"temp_offset": 0.0, "hum_base": 74.0, "hum_amp": 5.0},
}


def get_project_root() -> Path:
    return Path(__file__).resolve().parent.parent


def load_json(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        raise FileNotFoundError(f"Fichier introuvable : {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def parse_iso_utc(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return dt.astimezone(timezone.utc)


def deterministic_object_id(ruche_id: str, dt: datetime) -> ObjectId:
    """Génère un ObjectId BSON déterministe pour un couple (ruche_id, date).

    L'index unique natif sur `_id` empêche ainsi toute insertion en double
    au niveau du moteur MongoDB, sans ajouter d'index sur (ruche_id, date)
    afin de préserver le protocole avant/après de la tâche J1-07.
    """
    key = f"{ruche_id}|{dt.strftime('%Y-%m-%dT%H:%M:%SZ')}"
    digest = hashlib.md5(key.encode("utf-8")).digest()[:12]
    return ObjectId(digest)


def build_hive_baselines(
    hives: list[dict[str, Any]],
    sites_by_id: dict[str, dict[str, Any]],
    seed_measures: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """Calcule les paramètres réalistes de chaque ruche à partir de data/."""
    measures_by_hive: dict[str, list[dict[str, Any]]] = {}
    for m in seed_measures:
        measures_by_hive.setdefault(m["ruche_id"], []).append(m)

    baselines: dict[str, dict[str, Any]] = {}
    for hive in hives:
        code = hive["code"]
        site = sites_by_id.get(hive.get("site", ""), {})
        climat = site.get("climat", "soudano_guineen")
        profile = CLIMATE_PROFILES.get(
            climat, {"temp_offset": 0.0, "hum_base": 65.0, "hum_amp": 7.0}
        )
        tags = set(hive.get("tags", []))
        sample = measures_by_hive.get(code, [])

        if sample:
            base_temp = sum(float(m["temperature"]) for m in sample) / len(sample)
            base_hum = sum(float(m["humidite"]) for m in sample) / len(sample)
            base_weight = sum(float(m["poids_kg"]) for m in sample) / len(sample)
        else:
            base_temp = 34.5 + profile["temp_offset"]
            base_hum = profile["hum_base"]
            base_weight = 26.0

        baselines[code] = {
            "site": hive.get("site"),
            "climat": climat,
            "actif": bool(hive.get("actif", True)),
            "thermal_alert": "alerte_thermique" in tags,
            "base_temp": base_temp,
            "base_hum": base_hum,
            "hum_amp": profile["hum_amp"],
            "base_weight": base_weight,
        }

    return baselines


def build_all_documents(
    hives: list[dict[str, Any]],
    sites: list[dict[str, Any]],
    seed_measures: list[dict[str, Any]],
    target_total: int,
) -> list[dict[str, Any]]:
    """Construit la liste déterministe et sans doublon de `target_total` mesures."""
    sites_by_id = {s["id"]: s for s in sites}
    baselines = build_hive_baselines(hives, sites_by_id, seed_measures)
    hive_codes = [h["code"] for h in hives]

    if not hive_codes:
        raise ValueError("Aucune ruche trouvée dans data/hives.json.")

    rng = random.Random(SEED)
    docs: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, datetime]] = set()

    # 1. Inclure les mesures de référence de data/measures.json
    for raw in seed_measures:
        ruche_id = raw["ruche_id"]
        dt = parse_iso_utc(raw["date"])
        key = (ruche_id, dt)
        if key in seen_keys:
            continue
        seen_keys.add(key)
        docs.append(
            {
                "_id": deterministic_object_id(ruche_id, dt),
                "ruche_id": ruche_id,
                "date": dt,
                "temperature": round(float(raw["temperature"]), 2),
                "humidite": round(float(raw["humidite"]), 1),
                "poids_kg": round(float(raw["poids_kg"]), 2),
            }
        )

    # 2. Compléter jusqu'à target_total à raison de 96 mesures/jour/ruche
    step = 0
    while len(docs) < target_total:
        dt = START_DATE + timedelta(minutes=step * INTERVAL_MINUTES)
        hour_float = dt.hour + dt.minute / 60.0
        # Cycle journalier : pic thermique vers 14h, minimum vers 05h
        diurnal = math.sin((hour_float - 8.0) * math.pi / 12.0)
        day_index = step // (24 * 60 // INTERVAL_MINUTES)

        for ruche_id in hive_codes:
            if len(docs) >= target_total:
                break

            key = (ruche_id, dt)
            if key in seen_keys:
                continue
            seen_keys.add(key)

            b = baselines[ruche_id]

            # Température interne du couvain (34-35 °C en situation normale)
            if b["thermal_alert"]:
                temp = b["base_temp"] + 0.9 * diurnal + rng.uniform(-0.4, 0.4)
                temp = max(35.5, min(42.0, temp))
            else:
                temp = b["base_temp"] + 0.35 * diurnal + rng.uniform(-0.25, 0.25)
                temp = max(32.5, min(36.5, temp))

            # Humidité inversement corrélée au pic thermique de l'après-midi
            hum = b["base_hum"] - (b["hum_amp"] * 0.5) * diurnal + rng.uniform(-2.0, 2.0)
            hum = max(20.0, min(95.0, hum))

            # Évolution saisonnière du poids (miellée progressive + butinage journalier)
            if b["actif"]:
                seasonal_gain = 0.045 * day_index * math.sin(min(day_index / 100.0, 1.0) * math.pi)
                foraging_delta = -0.18 * max(0.0, diurnal)
            else:
                seasonal_gain = -0.01 * day_index
                foraging_delta = 0.0

            weight = b["base_weight"] + seasonal_gain + foraging_delta + rng.uniform(-0.08, 0.08)
            weight = max(10.0, weight)

            docs.append(
                {
                    "_id": deterministic_object_id(ruche_id, dt),
                    "ruche_id": ruche_id,
                    "date": dt,
                    "temperature": round(temp, 2),
                    "humidite": round(hum, 1),
                    "poids_kg": round(weight, 2),
                }
            )

        step += 1

    return docs


def insert_without_duplicates(
    collection: Any,
    documents: list[dict[str, Any]],
    target_total: int,
) -> tuple[int, int, int, int]:
    """Insère uniquement les documents absents en garantissant zéro doublon."""
    existing_before = collection.count_documents({})
    if existing_before >= target_total:
        return existing_before, 0, len(documents), existing_before

    # Récupérer les couples (ruche_id, date) déjà présents (ex: import_data.sh)
    existing_keys: set[tuple[str, datetime]] = set()
    if existing_before > 0:
        for doc in collection.find({}, {"ruche_id": 1, "date": 1}):
            dt = doc.get("date")
            if isinstance(dt, datetime):
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                existing_keys.add((doc["ruche_id"], dt))

    to_insert = [
        doc for doc in documents if (doc["ruche_id"], doc["date"]) not in existing_keys
    ]
    skipped_precheck = len(documents) - len(to_insert)

    # Borner strictement pour ne pas dépasser target_total si des données hors-seed existaient
    remaining_needed = max(0, target_total - existing_before)
    if len(to_insert) > remaining_needed:
        skipped_precheck += len(to_insert) - remaining_needed
        to_insert = to_insert[:remaining_needed]

    inserted_count = 0
    duplicate_errors = 0

    for idx in range(0, len(to_insert), BATCH_SIZE):
        batch = to_insert[idx : idx + BATCH_SIZE]
        try:
            result = collection.insert_many(batch, ordered=False)
            inserted_count += len(result.inserted_ids)
        except BulkWriteError as exc:
            details = exc.details or {}
            inserted_count += int(details.get("nInserted", 0))
            write_errors = details.get("writeErrors", [])
            non_dup_errors = [err for err in write_errors if err.get("code") != 11000]
            duplicate_errors += len(write_errors) - len(non_dup_errors)
            if non_dup_errors:
                raise

    total_after = collection.count_documents({})
    total_skipped = skipped_precheck + duplicate_errors
    return existing_before, inserted_count, total_skipped, total_after


def main() -> int:
    root = get_project_root()
    data_dir = root / "data"

    print("==========================================")
    print(" GENERATION DES MESURES QUEENBEE (J1-06)")
    print("==========================================")

    hives = load_json(data_dir / "hives.json")
    sites = load_json(data_dir / "sites.json")
    seed_measures = load_json(data_dir / "measures.json")

    print(f"Ruches chargées        : {len(hives)}")
    print(f"Sites chargés          : {len(sites)}")
    print(f"Mesures initiales JSON : {len(seed_measures)}")
    print(f"Objectif total         : {TARGET_TOTAL}")

    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=10000)
    try:
        client.admin.command("ping")
        collection = client[MONGO_DB][COLLECTION_NAME]

        existing_before = collection.count_documents({})
        if existing_before >= TARGET_TOTAL:
            print("")
            print("Contrainte de non-duplication activée :")
            print(
                f"La collection '{MONGO_DB}.{COLLECTION_NAME}' contient déjà "
                f"{existing_before} document(s) (objectif : {TARGET_TOTAL})."
            )
            print("Aucune donnée ajoutée (0 doublon).")
            print("==========================================")
            return 0

        print("")
        print("Génération du jeu de données cohérent en cours...")
        documents = build_all_documents(hives, sites, seed_measures, TARGET_TOTAL)

        existing_before, inserted_count, skipped_count, total_after = (
            insert_without_duplicates(collection, documents, TARGET_TOTAL)
        )

        print("")
        print("------------------------------------------")
        print(" COMPTEUR D'INSERTION")
        print("------------------------------------------")
        print(f"Déjà présents avant    : {existing_before}")
        print(f"Nouveaux ajoutés       : {inserted_count}")
        print(f"Ignorés (doublons)     : {skipped_count}")
        print(f"Total final en base    : {total_after}")
        print("==========================================")
        return 0
    finally:
        client.close()


if __name__ == "__main__":
    sys.exit(main())
