# QueenBee — Plateforme Apicole MongoDB, Redis & Gouvernance des Données
## Groupe: ETCHUCK JUMAIN GUIVICE, KENDA DONGMO INGRIDE RAISSA, SY El Housseine, ANDRIAMIHAMINA Brown-lee
> **Projet fil rouge · INGETIS — Mastère 1 Développement **  
> Plateforme de suivi apicole pour l'association **BeeAfrica** (25 coopératives, 8 sites pilotes, 400 ruches connectées au Sénégal, en Côte d'Ivoire et au Cameroun).

---

## 1. Vue d'ensemble et choix d'architecture

**Question fil rouge :** *Pour chaque besoin de QueenBee, quel stockage choisir (relationnel, documents ou mémoire), et comment le prouver par la mesure ?*

| Moteur | Rôle dans QueenBee | Source de vérité |
|---|---|---|
| **MongoDB 7** | Inspections hors connexion (observations imbriquées, photos, UUID/version), séries temporelles IoT (**115 200 mesures**), copie de référence `hives`, journal `rejected_documents` | **Oui** (inspections, mesures, rejets) |
| **Redis 7** *(sécurisé ACL)* | Cache-aside `synthese:<site>`, verrou anti-avalanche, structures métier (hash, zset, file), sessions `jti`, blocage après 5 échecs (`UC-T01`), limitation 60 req/min/IP, alertes Pub/Sub | **Jamais** (éphémère et reconstructible) |
| **PostgreSQL + PostGIS** | Cœur relationnel commun : utilisateurs, sites, coopératives, ruches maîtres, récoltes et géométries PostGIS | **Oui** (référentiel métier) |

### Résultats clés mesurés

| Mesure | Résultat obtenu | Preuve |
|---|---|---|
| **Cache Redis (`J3-03`, 100 req `/synthese/SN-KOL-01`)** | **75,82 ms → 5,34 ms** (**×14,2** plus rapide) | [docs/rapport_mesure.pdf](./docs/rapport_mesure.pdf) · [docs/j3_03_mesure_gain.md](./docs/j3_03_mesure_gain.md) |
| **Hit rate & charge MongoDB (`J3-03`)** | **99 %** (`99 hits / 1 miss`) · **100 → 1** requête MongoDB · `INFO stats` `122/6` | [docs/j3_03_mesure_gain.md](./docs/j3_03_mesure_gain.md) |
| **Index composé `{ ruche_id: 1, date: -1 }` (`J1-07`)** | `COLLSCAN` **24 ms** (10 docs) → `IXSCAN` **7 ms** (3 docs) (**×3,4**) | [docs/rapport_index.md](./docs/rapport_index.md) |
| **Sauvegarde / Restauration (`J2-08`)** | **115 224 documents** restaurés dans `queenbee_test`, **0 échec** | [docs/j2_08_sauvegarde.md](./docs/j2_08_sauvegarde.md) |
| **Sécurité & Intégrité (`J2-04`, `J2-06`, `J3-07`)** | Injection NoSQL **`400`**, conflit version **`409`**, Redis sans auth **`NOAUTH`**, `FLUSHALL` **`NOPERM`** | [docs/j2_04_05_api.md](./docs/j2_04_05_api.md) · [docs/j3_07_securite_redis.md](./docs/j3_07_securite_redis.md) |

---

## 2. Arborescence et accès rapide aux livrables

```text
.
├── README.md                                        # Guide complet du dépôt
├── Dockerfile                                       # Image Node.js 20 pour le lancement automatique de l'API
├── docker-compose.yml                               # MongoDB 7, Redis 7, PostgreSQL/PostGIS, data-bootstrap, API
├── docker-compose.override.yml                      # Sécurisation Redis (ACL queenbee_app, requirepass, default off)
├── .env.example                                     # Modèle des variables d'environnement (sans secret)
├── package.json                                     # API Express + scripts de tests automatisés
├── api/                                             # API QueenBee (server.js, db.js, redis.js, tests J2 & J3)
├── mongo/                                           # Requêtes J1, pipelines J2, schémas JSON, curseur, gouvernance
├── redis/                                           # init-secure.sh (ACL/sécurité) et j3_01_structures.sh
├── scripts/                                         # bootstrap_data.py, convert_json_to_postgres.py, generate-measures.py, import_data.sh, verify_data.js, backup
├── data/                                            # Jeu de données JSON (sites, hives, inspections, measures, ...)
├── docs/
│   ├── dictionnaire.md                              # Dictionnaire des collections MongoDB et clés Redis (J1-08 / J2-09)
│   ├── gouvernance.md                               # Fiche complète de gouvernance des données (10 axes — J3-09)
│   ├── rapport_index.md                             # Rapport avant/après index MongoDB (J1-07)
│   ├── rapport_mesure.pdf                           # Rapport de mesure d'une page en PDF (J3-03)
│   ├── j1_04_decision_stockage.md                   # Tableau de décision stockage (J1-04)
│   ├── J1-05-modele_documents.md                    # Modèle de documents et comparaison relationnelle (J1-05)
│   └── j2_*.md · j3_*.md                            # Comptes rendus détaillés de chaque exigence J2 et J3
└── presentation/
    ├── QueenBee-Presentation-MongoDB-Redis.pptx     # Support PowerPoint de la présentation de 5 minutes (J3-10)
    └── presentation_5_minutes.md                    # Script structuré des 6 diapositives
```

---

## 3. Démarrage rapide

### 3.1 Prérequis

- **Docker** & **Docker Compose** (`docker --version`, `docker compose version`) — *aucune installation locale de Node.js ni de `npm install` n'est nécessaire.*

### 3.2 Configurer l'environnement

Copier `.env.example` vers `.env` et renseigner les mots de passe locaux (PostgreSQL et Redis) :

```bash
cp .env.example .env
```

> **Sécurité :** `.env` est ignoré par Git (`.gitignore`). Ne jamais commiter de secrets réels.

### 3.3 Démarrer toute la stack (Bases + Distribution auto + API)

> **Pourquoi l'API est-elle automatisée dans Docker ?**  
> L'API QueenBee a été conteneurisée (`Dockerfile` + service `api` dans `docker-compose.yml`) afin de **faciliter la portabilité du projet** (fonctionnement identique sous Linux, macOS et Windows sans dépendre de la version locale de Node.js) et de garantir **un environnement propre, isolé et reproductible** dès le premier `docker compose up -d --build`.

```bash
docker compose up -d --build
docker compose ps
```

Cette commande démarre automatiquement **tous les services** dans l'ordre :

| Service | Conteneur | Image | Port local / Rôle |
|---|---|---|---|
| MongoDB | `queenbee-mongodb` | `mongo:7` | `127.0.0.1:27017` — base `queenbee` (`inspections`, `measures`, copie `hives`) |
| Redis *(sécurisé via override)* | `queenbee-redis` | `redis:7-alpine` | `127.0.0.1:6379` — ACL `queenbee_app`, `default off`, alertes & cache |
| PostgreSQL / PostGIS | `queenbee-postgres` | `postgis/postgis:16-3.4` | `127.0.0.1:5432` — schéma Merise (`sites`, `users`, `hives`, `hive_tags`, `recoltes`) |
| Distribution auto *(one-shot)* | `queenbee-data-bootstrap` | `python:3.12-slim` | Convertit et distribue automatiquement les données JSON dans **PostgreSQL (Merise)**, **MongoDB (115 200 mesures)** et **Redis** (100 % idempotent, **0 doublon**) |
| API QueenBee | `queenbee-api` | `Dockerfile` (`node:20-alpine`) | `http://127.0.0.1:3000` (Swagger : `http://127.0.0.1:3000/docs`), démarre automatiquement après le chargement des données |

### 3.4 Vérifier la distribution automatique des données

```bash
# Voir le rapport détaillé de distribution (PostgreSQL, MongoDB, Redis)
docker compose logs data-bootstrap

# Relancer manuellement la distribution (idempotent, 0 doublon)
./scripts/import_data.sh

# Valider les règles Merise sans toucher à PostgreSQL
python3 scripts/convert_json_to_postgres.py --validate-only

# Vérifier les comptages dans MongoDB (attendu : 12 hives, 4+ inspections, 115 200 measures)
docker exec queenbee-mongodb mongosh queenbee --quiet --eval "print('hives:', db.hives.countDocuments(), 'inspections:', db.inspections.countDocuments(), 'measures:', db.measures.countDocuments())"

# Vérifier les tables Merise dans PostgreSQL / PostGIS (25 sites, 8 users, 12 hives, 37 hive_tags, 5 recoltes)
docker exec queenbee-postgres psql -U queenbee -d queenbee -c "SELECT 'sites' AS table_name, COUNT(*) FROM sites UNION ALL SELECT 'users', COUNT(*) FROM users UNION ALL SELECT 'hives', COUNT(*) FROM hives UNION ALL SELECT 'hive_tags', COUNT(*) FROM hive_tags UNION ALL SELECT 'recoltes', COUNT(*) FROM recoltes;"

# Vérifier les clés chargées dans Redis (avec authentification ACL queenbee_app)
docker exec queenbee-redis sh -c 'redis-cli --user queenbee_app --pass "$REDIS_APP_PASSWORD" PING && redis-cli --user queenbee_app --pass "$REDIS_APP_PASSWORD" ZREVRANGE risque 0 4 WITHSCORES'
```

### 3.5 Exécuter les scripts de preuve MongoDB, Redis et Sauvegarde

```bash
# MongoDB — J1-03 : requêtes commentées
docker exec -i queenbee-mongodb mongosh queenbee --quiet < mongo/requete_j1.js

# MongoDB — J2-01 : pipelines d'agrégation
docker exec -i queenbee-mongodb mongosh queenbee --quiet < mongo/pipelines_j2.js

# MongoDB — J2-02 : ordre des étapes ($match vs $sort)
docker exec -i queenbee-mongodb mongosh queenbee --quiet < mongo/j2_02_order_steps.js

# MongoDB — J2-03 : validation JSON Schema (collMod)
docker exec -i queenbee-mongodb mongosh queenbee --quiet < mongo/j2_03_validation.js

# MongoDB — J2-07 : pagination robuste par curseur (date, _id)
docker exec -i queenbee-mongodb mongosh queenbee --quiet < mongo/j2_07_cursor.js

# MongoDB — J2-09 : règles de gouvernance et journal rejected_documents
docker exec -i queenbee-mongodb mongosh queenbee --quiet < mongo/j2_09_governance.js

# MongoDB — J2-08 : sauvegarde mongodump et restauration dans queenbee_test
./scripts/j2_08_backup.sh

# Redis — J3-01 : structures de données (hash, zset, list)
./redis/j3_01_structures.sh
```

### 3.6 Tester l'API et exécuter les preuves (`api/`)

L'API est démarrée automatiquement dans le conteneur `queenbee-api` sur `http://127.0.0.1:3000` (Swagger UI : `http://127.0.0.1:3000/docs`).

**Vérifications rapides via `curl` :**

```bash
curl -s http://127.0.0.1:3000/synthese/SN-KOL-01
curl -s http://127.0.0.1:3000/ruches/RU-0142/inspections
```

**Exécuter la suite de tests automatisés (`api/test/test_*.js`) directement dans le conteneur Docker (sans `npm install` local) :**

```bash
docker exec queenbee-api npm run test-api     # J2-04 / J2-05 : API inspections & rejet injection NoSQL (400)
docker exec queenbee-api npm run test-j2-06   # J2-06 : Saisies hors connexion idempotentes & conflits de version (409)
docker exec queenbee-api npm run test-j2-09   # J2-09 : Traçabilité & journalisation dans rejected_documents
docker exec queenbee-api npm run test-j3-02   # J3-02 : Cache-aside synthese:<site> & invalidation sur POST
docker exec queenbee-api npm run test-j3-03   # J3-03 : Benchmark 100 requêtes avec vs sans cache Redis
docker exec queenbee-api npm run test-j3-04   # J3-04 : Sessions jti & révocation
docker exec queenbee-api npm run test-j3-05   # J3-05 : Blocage après 5 échecs de connexion (429, Lua atomique)
docker exec queenbee-api npm run test-j3-07   # J3-07 : Vérification ACL Redis (NOAUTH / NOPERM)
docker exec queenbee-api npm run test-j3-08   # J3-08 : Publication et réception d'alertes Pub/Sub
docker exec queenbee-api npm run test-j3-06   # J3-06 : Limitation de débit 60 req/min/IP (à lancer en dernier car elle déclenche le 429 pendant 60 s)
```

---

## 4. Aide-mémoire des commandes Docker

```bash
# Construire et démarrer toute la stack (bases + distribution auto + API)
docker compose up -d --build

# Reconstruire et redémarrer uniquement l'API après une modification de code
docker compose up -d --build api

# Voir l'état de tous les conteneurs
docker compose ps

# Consulter les logs (en continu ou par service)
docker compose logs -f api mongodb redis postgres
docker compose logs data-bootstrap
docker compose logs api

# Ouvrir les consoles interactives des 3 bases
docker exec -it queenbee-mongodb mongosh queenbee
docker exec -it queenbee-redis sh -c 'redis-cli --user queenbee_app --pass "$REDIS_APP_PASSWORD"'
docker exec -it queenbee-postgres psql -U queenbee -d queenbee

# Arrêter / redémarrer sans perdre les données
docker compose stop
docker compose start
docker compose down

# Remise à zéro complète (supprime les volumes persistants et recharge tout proprement)
docker compose down -v && docker compose up -d --build
```

---

## 5. État d'avancement du cahier des charges (J1 · J2 · J3)

### Jour 1 — MongoDB : modéliser et interroger *(Livrable L1 · Tag `j1`)*

- [x] **J1-01** Environnement opérationnel (`docker-compose.yml`, import et vérification).
- [x] **J1-02** Prise en main CRUD → [scripts/jl_crud.js](./scripts/jl_crud.js).
- [x] **J1-03** Requêtes commentées → [mongo/requete_j1.js](./mongo/requete_j1.js).
- [x] **J1-04** Architectes de données (tableau de décision) → [docs/j1_04_decision_stockage.md](./docs/j1_04_decision_stockage.md).
- [x] **J1-05** Modèle de documents et comparaison relationnelle → [docs/J1-05-modele_documents.md](./docs/J1-05-modele_documents.md).
- [x] **J1-06** Jeu de test volumineux (**115 200 mesures**, idempotent) → [scripts/generate-measures.py](./scripts/generate-measures.py).
- [x] **J1-07** Index mesurés (`explain("executionStats")`, `2dsphere`, `text`) → [docs/rapport_index.md](./docs/rapport_index.md).
- [x] **J1-08** Dictionnaire de données (collections MongoDB & clés Redis) → [docs/dictionnaire.md](./docs/dictionnaire.md).

### Jour 2 — MongoDB : agréger et intégrer *(Livrable L2 · Tag `j2`)*

- [x] **J2-01** Trois pipelines d'agrégation → [mongo/pipelines_j2.js](./mongo/pipelines_j2.js) · [docs/j2_01_resultats.md](./docs/j2_01_resultats.md).
- [x] **J2-02** Ordre des étapes (`$match` vs `$sort`) → [mongo/j2_02_order_steps.js](./mongo/j2_02_order_steps.js) · [docs/j2_02_ordre_etapes.md](./docs/j2_02_ordre_etapes.md).
- [x] **J2-03** Validation JSON Schema (`collMod`) → [mongo/j2_03_validation.js](./mongo/j2_03_validation.js) · [docs/j2_03_validation.md](./docs/j2_03_validation.md).
- [x] **J2-04 & J2-05** Protection contre l'injection NoSQL & API d'inspections → [api/server.js](./api/server.js) · [docs/j2_04_05_api.md](./docs/j2_04_05_api.md).
- [x] **J2-06** Saisies hors connexion idempotentes (`UUID`, `version`, conflit `409`) → [api/test_j2_06.js](./api/test_j2_06.js) · [docs/j2_06_hors_connexion.md](./docs/j2_06_hors_connexion.md).
- [x] **J2-07** Pagination robuste par curseur `(date, _id)` → [mongo/j2_07_cursor.js](./mongo/j2_07_cursor.js) · [docs/j2_07_pagination.md](./docs/j2_07_pagination.md).
- [x] **J2-08** Sauvegarde et restauration (`115 224` docs restaurés) → [scripts/j2_08_backup.sh](./scripts/j2_08_backup.sh) · [docs/j2_08_sauvegarde.md](./docs/j2_08_sauvegarde.md).
- [x] **J2-09** Gouvernance : qualité, traçabilité et `rejected_documents` → [mongo/j2_09_governance.js](./mongo/j2_09_governance.js) · [docs/j2_09_gouvernance_qualite.md](./docs/j2_09_gouvernance_qualite.md).

### Jour 3 — Redis, gouvernance et restitution *(Livrable L3 · Tag `j3`)*

- [x] **J3-01** Structures Redis (hash, zset, list) → [redis/j3_01_structures.sh](./redis/j3_01_structures.sh) · [docs/j3_01_structures_redis.md](./docs/j3_01_structures_redis.md).
- [x] **J3-02** Cache-aside `synthese:<site>`, invalidation et verrou → [docs/j3_02_cache_tableau_bord.md](./docs/j3_02_cache_tableau_bord.md).
- [x] **J3-03** Mesure du gain Redis (100 req, rapport 1 page) → [docs/rapport_mesure.pdf](./docs/rapport_mesure.pdf) · [docs/j3_03_mesure_gain.md](./docs/j3_03_mesure_gain.md).
- [x] **J3-04** Sessions `jti` et révocation → [docs/j3_04_sessions.md](./docs/j3_04_sessions.md).
- [x] **J3-05** Blocage après 5 échecs (`UC-T01`, Lua atomique) → [docs/j3_05_blocage_login.md](./docs/j3_05_blocage_login.md).
- [x] **J3-06** Limitation de débit 60 req/min/IP → [docs/j3_06_limitation_debit.md](./docs/j3_06_limitation_debit.md).
- [x] **J3-07** Sécurisation Redis (ACL `queenbee_app`, `requirepass`, `.env` hors Git) → [docker-compose.override.yml](./docker-compose.override.yml) · [redis/init-secure.sh](./redis/init-secure.sh) · [docs/j3_07_securite_redis.md](./docs/j3_07_securite_redis.md).
- [x] **J3-08** Alertes temps réel Pub/Sub (`alertes:<site>`) → [docs/j3_08_alertes.md](./docs/j3_08_alertes.md).
- [x] **J3-09** Fiche complète de gouvernance des données → [docs/gouvernance.md](./docs/gouvernance.md).
- [x] **J3-10** Présentation de 5 minutes → [presentation/QueenBee-Presentation-MongoDB-Redis.pptx](./presentation/QueenBee-Presentation-MongoDB-Redis.pptx) · [presentation/presentation_5_minutes.md](./presentation/presentation_5_minutes.md).

---

## 6. Jeu de données (`data/`) et provenance

Le répertoire `data/` rassemble les fichiers JSON de référence du domaine apicole QueenBee (`sites.json`, `hives.json`, `inspections.json`, `measures.json`, `recoltes.json`, `alertes.json`, `users.json`, `redis_queenbee.json`) :

- **Ce qui est réel (sources 100 % publiques)** : géographie et bassins apicoles (Casamance, Kolda, Ziguinchor, Adamaoua, Mont Oku, Hambol/Katiola, Poro/Korhogo), coopératives réelles (CAC/Miel, Oku Honey Cooperative, COOPCA-ANNOUR, UNASCACI), espèces (*Apis mellifera adansonii* et *monticola*), types de ruches locaux (Kenyane, Langstroth, paille, bambou de raphia, Coro), rendements et températures de couvain (34–35 °C) issus des études FAOSTAT, DAPSA, MINEPIA, ANADER, CIRAD et INRAE.
- **Ce qui est simulé en cohérence** : identités utilisateurs fictives (`USR-001` à `USR-008`), matricules unitaires (`RU-0142`…), séries capteurs 2025 (115 200 mesures générées) et scénarios d'incidents conçus pour tester les règles métier (`UC-A01` à `UC-CY04`).

> Le catalogue détaillé, la bibliographie des sources publiques, la classification de sensibilité et les règles de conformité sont démontrés dans [docs/dictionnaire.md](./docs/dictionnaire.md) et [docs/gouvernance.md](./docs/gouvernance.md).

---

*Formation MongoDB & Redis — Projet fil rouge QueenBee · ITIS Évry · Mastère 1 Développement*
