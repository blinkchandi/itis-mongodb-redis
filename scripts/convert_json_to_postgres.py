#!/usr/bin/env python3
"""
Conversion JSON -> PostgreSQL / PostGIS selon les règles Merise (1NF / 2NF / 3NF).

Entités transformées depuis data/ :
- data/sites.json    -> table `sites` (PK: id)
- data/users.json    -> table `users` (PK: id, UNIQUE: email, FK: site_id -> sites.id)
- data/hives.json    -> table `hives` (PK: code, FK: site_id -> sites.id, PostGIS Point 4326)
                     + table `hive_tags` (1NF : PK (hive_code, tag), FK -> hives.code)
- data/recoltes.json -> table `recoltes` (PK: id, FK: ruche_id, site_id, apiculteur_id, CHECK > 0)

Idempotent : utilise `CREATE TABLE IF NOT EXISTS` et `ON CONFLICT DO NOTHING`
pour garantir zéro duplication même après plusieurs démarrages Docker.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

ALLOWED_ROLES = {"apiculteur", "coordinateur", "gestionnaire", "admin"}
ALLOWED_STATUTS = {"validee", "ecart_a_investiguer", "rejetee", "en_attente"}

DDL_STATEMENTS = [
    "CREATE EXTENSION IF NOT EXISTS postgis;",
    """
    CREATE TABLE IF NOT EXISTS sites (
        id      VARCHAR(32)  PRIMARY KEY,
        nom     VARCHAR(200) NOT NULL,
        pays    VARCHAR(80)  NOT NULL,
        climat  VARCHAR(80)  NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS users (
        id          VARCHAR(32)  PRIMARY KEY,
        nom         VARCHAR(100) NOT NULL,
        prenom      VARCHAR(100) NOT NULL,
        email       VARCHAR(160) NOT NULL UNIQUE,
        role        VARCHAR(32)  NOT NULL CHECK (role IN ('apiculteur', 'coordinateur', 'gestionnaire', 'admin')),
        pays        VARCHAR(80)  NOT NULL,
        site_id     VARCHAR(32)  NULL REFERENCES sites(id) ON UPDATE CASCADE ON DELETE SET NULL,
        cooperative VARCHAR(64)  NULL,
        mfa_active  BOOLEAN      NOT NULL DEFAULT FALSE,
        actif       BOOLEAN      NOT NULL DEFAULT TRUE
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS hives (
        code     VARCHAR(32)            PRIMARY KEY,
        site_id  VARCHAR(32)            NOT NULL REFERENCES sites(id) ON UPDATE CASCADE ON DELETE RESTRICT,
        espece   VARCHAR(120)           NOT NULL,
        actif    BOOLEAN                NOT NULL DEFAULT TRUE,
        position GEOMETRY(Point, 4326)  NOT NULL
    );
    """,
    "CREATE INDEX IF NOT EXISTS idx_hives_position_gist ON hives USING GIST (position);",
    """
    CREATE TABLE IF NOT EXISTS hive_tags (
        hive_code VARCHAR(32) NOT NULL REFERENCES hives(code) ON UPDATE CASCADE ON DELETE CASCADE,
        tag       VARCHAR(80) NOT NULL,
        PRIMARY KEY (hive_code, tag)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS recoltes (
        id                 VARCHAR(32)   PRIMARY KEY,
        ruche_id           VARCHAR(32)   NOT NULL REFERENCES hives(code) ON UPDATE CASCADE ON DELETE RESTRICT,
        site_id            VARCHAR(32)   NOT NULL REFERENCES sites(id)   ON UPDATE CASCADE ON DELETE RESTRICT,
        apiculteur_id      VARCHAR(32)   NOT NULL REFERENCES users(id)   ON UPDATE CASCADE ON DELETE RESTRICT,
        date_recolte       TIMESTAMPTZ   NOT NULL,
        poids_declare_kg   NUMERIC(8,2)  NOT NULL CHECK (poids_declare_kg > 0),
        poids_predit_ml_kg NUMERIC(8,2)  NOT NULL CHECK (poids_predit_ml_kg > 0),
        ecart_pct          NUMERIC(6,2)  NOT NULL,
        statut_validation  VARCHAR(40)   NOT NULL CHECK (statut_validation IN ('validee', 'ecart_a_investiguer', 'rejetee', 'en_attente')),
        flore_dominante    VARCHAR(160)  NOT NULL
    );
    """,
]


def get_project_root() -> Path:
    return Path(__file__).resolve().parent.parent


def load_json(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        raise FileNotFoundError(f"Fichier introuvable : {path}")
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, list):
        raise ValueError(f"Tableau JSON attendu dans {path}")
    return data


def transform_and_validate(data_dir: Path) -> dict[str, list[tuple[Any, ...]]]:
    """Transforme les fichiers JSON en tuples relationnels en vérifiant les règles Merise."""
    raw_sites = load_json(data_dir / "sites.json")
    raw_users = load_json(data_dir / "users.json")
    raw_hives = load_json(data_dir / "hives.json")
    raw_recoltes = load_json(data_dir / "recoltes.json")

    # 1. Sites (PK unique)
    site_ids: set[str] = set()
    sites_rows: list[tuple[Any, ...]] = []
    for s in raw_sites:
        sid = str(s["id"]).strip()
        if not sid or sid in site_ids:
            raise ValueError(f"Violation PK sites.id : {sid!r}")
        site_ids.add(sid)
        sites_rows.append((sid, s["nom"].strip(), s["pays"].strip(), s["climat"].strip()))

    # 2. Users (PK unique, email unique, FK site_id nullable -> sites.id, CHECK role)
    user_ids: set[str] = set()
    emails: set[str] = set()
    users_rows: list[tuple[Any, ...]] = []
    for u in raw_users:
        uid = str(u["id"]).strip()
        email = str(u["email"]).strip().lower()
        role = str(u["role"]).strip()
        site_id = u.get("site_id")
        if not uid or uid in user_ids:
            raise ValueError(f"Violation PK users.id : {uid!r}")
        if not email or email in emails:
            raise ValueError(f"Violation UNIQUE users.email : {email!r}")
        if role not in ALLOWED_ROLES:
            raise ValueError(f"Violation CHECK users.role : {role!r}")
        if site_id is not None and site_id not in site_ids:
            raise ValueError(f"Violation FK users.site_id -> sites.id : {site_id!r}")
        user_ids.add(uid)
        emails.add(email)
        users_rows.append(
            (
                uid,
                u["nom"].strip(),
                u["prenom"].strip(),
                email,
                role,
                u["pays"].strip(),
                site_id,
                u.get("cooperative"),
                bool(u.get("mfa_active", False)),
                bool(u.get("actif", True)),
            )
        )

    # 3. Hives + hive_tags (1NF : éclatement du tableau tags[], PostGIS Point WGS84)
    hive_codes: set[str] = set()
    hives_rows: list[tuple[Any, ...]] = []
    hive_tags_rows: list[tuple[str, str]] = []
    for h in raw_hives:
        code = str(h["code"]).strip()
        site_id = str(h["site"]).strip()
        pos = h.get("position") or {}
        coords = pos.get("coordinates")
        if not code or code in hive_codes:
            raise ValueError(f"Violation PK hives.code : {code!r}")
        if site_id not in site_ids:
            raise ValueError(f"Violation FK hives.site_id -> sites.id : {site_id!r}")
        if pos.get("type") != "Point" or not isinstance(coords, list) or len(coords) != 2:
            raise ValueError(f"Violation GeoJSON Point sur hives.position ({code})")
        lon, lat = float(coords[0]), float(coords[1])
        if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
            raise ValueError(f"Coordonnées GPS hors bornes WGS84 ({code}) : {coords}")
        hive_codes.add(code)
        wkt = f"SRID=4326;POINT({lon} {lat})"
        hives_rows.append((code, site_id, h["espece"].strip(), bool(h.get("actif", True)), wkt))

        seen_tags: set[str] = set()
        for tag in h.get("tags", []):
            clean_tag = str(tag).strip()
            if clean_tag and clean_tag not in seen_tags:
                seen_tags.add(clean_tag)
                hive_tags_rows.append((code, clean_tag))

    # 4. Recoltes (PK, 3 FK -> hives/sites/users, CHECK poids > 0 & statut)
    recolte_ids: set[str] = set()
    recoltes_rows: list[tuple[Any, ...]] = []
    for r in raw_recoltes:
        rid = str(r["id"]).strip()
        ruche_id = str(r["ruche_id"]).strip()
        site_id = str(r["site_id"]).strip()
        apiculteur_id = str(r["apiculteur_id"]).strip()
        poids_decl = float(r["poids_declare_kg"])
        poids_ml = float(r["poids_predit_ml_kg"])
        statut = str(r["statut_validation"]).strip()

        if not rid or rid in recolte_ids:
            raise ValueError(f"Violation PK recoltes.id : {rid!r}")
        if ruche_id not in hive_codes:
            raise ValueError(f"Violation FK recoltes.ruche_id -> hives.code : {ruche_id!r}")
        if site_id not in site_ids:
            raise ValueError(f"Violation FK recoltes.site_id -> sites.id : {site_id!r}")
        if apiculteur_id not in user_ids:
            raise ValueError(f"Violation FK recoltes.apiculteur_id -> users.id : {apiculteur_id!r}")
        if poids_decl <= 0 or poids_ml <= 0:
            raise ValueError(f"Violation CHECK poids > 0 sur recoltes ({rid})")
        if statut not in ALLOWED_STATUTS:
            raise ValueError(f"Violation CHECK statut_validation : {statut!r}")

        recolte_ids.add(rid)
        recoltes_rows.append(
            (
                rid,
                ruche_id,
                site_id,
                apiculteur_id,
                r["date"],
                poids_decl,
                poids_ml,
                float(r["ecart_pct"]),
                statut,
                r["flore_dominante"].strip(),
            )
        )

    return {
        "sites": sites_rows,
        "users": users_rows,
        "hives": hives_rows,
        "hive_tags": hive_tags_rows,
        "recoltes": recoltes_rows,
    }


def load_into_postgres(rows: dict[str, list[tuple[Any, ...]]]) -> dict[str, tuple[int, int]]:
    """Crée le schéma Merise et insère de manière idempotente dans PostgreSQL."""
    try:
        import psycopg
    except ImportError:
        print(
            "ERREUR : le paquet 'psycopg' est requis pour charger PostgreSQL.\n"
            "Installez-le avec : pip install 'psycopg[binary]'",
            file=sys.stderr,
        )
        raise

    host = os.getenv("POSTGRES_HOST", "127.0.0.1")
    port = os.getenv("POSTGRES_PORT", "5432")
    dbname = os.getenv("POSTGRES_DB", "queenbee")
    user = os.getenv("POSTGRES_USER", "queenbee")
    password = os.getenv("POSTGRES_PASSWORD", "change-me")

    conninfo = f"host={host} port={port} dbname={dbname} user={user} password={password}"
    stats: dict[str, tuple[int, int]] = {}

    with psycopg.connect(conninfo) as conn:
        with conn.cursor() as cur:
            for stmt in DDL_STATEMENTS:
                cur.execute(stmt)

            def insert_table(name: str, sql: str, data: list[tuple[Any, ...]]) -> None:
                cur.execute(f"SELECT COUNT(*) FROM {name};")
                before = cur.fetchone()[0]
                if data:
                    cur.executemany(sql, data)
                cur.execute(f"SELECT COUNT(*) FROM {name};")
                after = cur.fetchone()[0]
                stats[name] = (after - before, after)

            insert_table(
                "sites",
                "INSERT INTO sites (id, nom, pays, climat) VALUES (%s, %s, %s, %s) ON CONFLICT (id) DO NOTHING;",
                rows["sites"],
            )
            insert_table(
                "users",
                """
                INSERT INTO users (id, nom, prenom, email, role, pays, site_id, cooperative, mfa_active, actif)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (id) DO NOTHING;
                """,
                rows["users"],
            )
            insert_table(
                "hives",
                """
                INSERT INTO hives (code, site_id, espece, actif, position)
                VALUES (%s, %s, %s, %s, ST_GeomFromEWKT(%s))
                ON CONFLICT (code) DO NOTHING;
                """,
                rows["hives"],
            )
            insert_table(
                "hive_tags",
                "INSERT INTO hive_tags (hive_code, tag) VALUES (%s, %s) ON CONFLICT (hive_code, tag) DO NOTHING;",
                rows["hive_tags"],
            )
            insert_table(
                "recoltes",
                """
                INSERT INTO recoltes (
                    id, ruche_id, site_id, apiculteur_id, date_recolte,
                    poids_declare_kg, poids_predit_ml_kg, ecart_pct,
                    statut_validation, flore_dominante
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (id) DO NOTHING;
                """,
                rows["recoltes"],
            )
        conn.commit()

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Convertit data/*.json selon Merise et charge PostgreSQL.")
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Valide les règles Merise sans se connecter à PostgreSQL.",
    )
    args = parser.parse_args()

    data_dir = get_project_root() / "data"
    print("==========================================")
    print(" CONVERSION MERISE -> POSTGRESQL / POSTGIS")
    print("==========================================")

    rows = transform_and_validate(data_dir)
    print(
        "Validation Merise OK : "
        + ", ".join(f"{tbl}={len(data)}" for tbl, data in rows.items())
    )

    if args.validate_only:
        return 0

    stats = load_into_postgres(rows)
    for table, (added, total) in stats.items():
        print(f"  - {table:<10} : +{added} ajouté(s) | total = {total}")
    print("==========================================")
    return 0


if __name__ == "__main__":
    sys.exit(main())
