# QueenBee – Environnement MongoDB, Redis & PostgreSQL (PostGIS)
* Membre du groupe : * ETCHUCK SOBTEGOUYEM JUMAIN GUIVICE , Kemda dongmo Ingride raïssa, Syl El Housseine, ANDRIAMIHAMINA Brown-lee
## 1. Prérequis

- Docker
- Docker Compose

Vérifier les installations :

```bash
docker --version
docker compose version
```

## 2. Configurer et démarrer les services

### 2.1 Configuration de l'environnement

Avant de démarrer les conteneurs, copier le fichier d'exemple `.env.example` vers `.env` :

```bash
cp .env.example .env
```

Adapter si besoin les variables de connexion PostgreSQL dans `.env` (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`).

> **Important :** le fichier `.env` contient les secrets locaux et ne doit pas être versionné dans Git.

### 2.2 Démarrer les 3 services Docker

Depuis la racine du projet, exécuter :

```bash
docker compose up -d
```

Cette commande démarre les trois services persistants définis dans `docker-compose.yml`, ainsi qu'un service ponctuel d'initialisation des mesures :

- **MongoDB** (`mongo:7`) : base de données documentaire (inspections, mesures IoT, ruches).
- **Redis** (`redis:7-alpine`) : stockage en mémoire (cache, sessions, limitation de débit, alertes).
- **PostgreSQL + PostGIS** (`postgis/postgis:16-3.4`) : base de données relationnelle et géospatiale (cœur métier du cahier des charges commun).
- **Seed des mesures** (`queenbee-mongodb-seed`) : exécute automatiquement `scripts/generate-measures.py` dès que `queenbee-mongodb` est prêt (`healthy`), puis s'arrête une fois le chargement terminé.

## 3. Vérifier les conteneurs

```bash
docker compose ps
```

Les trois conteneurs persistants doivent être à l'état `Up` (le conteneur ponctuel `queenbee-mongodb-seed` passe à `Exited (0)` après l'insertion) :

| Service | Conteneur | Image | Port local / Rôle |
|---|---|---|---|
| MongoDB | `queenbee-mongodb` | `mongo:7` | `127.0.0.1:27017` |
| Redis | `queenbee-redis` | `redis:7-alpine` | `127.0.0.1:6379` |
| PostgreSQL / PostGIS | `queenbee-postgres` | `postgis/postgis:16-3.4` | `127.0.0.1:5433` |
| Seed mesures (one-shot) | `queenbee-mongodb-seed` | `python:3.12-slim` | Charge `115 200` mesures dans `queenbee-mongodb` |

## 4. Importer et vérifier les données dans MongoDB

### 4.1 Importation

Pour importer les collections MongoDB (`hives`, `inspections`, `measures`), exécuter :

```bash
./scripts/import_data.sh
```

Le script réalise automatiquement les opérations suivantes :

1. Vérification de la présence des fichiers JSON (`data/hives.json`, `data/inspections.json`, `data/measures.json`).
2. Vérification du démarrage du conteneur `queenbee-mongodb`.
3. Vérification que les collections sont vides (refus de réimporter en cas de données existantes pour éviter les doublons).
4. Importation des ruches, des inspections et des mesures.
5. Conversion des champs `date` en véritables dates BSON (`Date`).
6. Affichage du nombre de documents importés.

### 4.2 Vérification des données importées

Après l'importation, exécuter le script de vérification :

```bash
docker exec -i queenbee-mongodb mongosh queenbee --quiet < scripts/verify_data.js
```

Ce script vérifie automatiquement :

- Le nombre de documents dans chaque collection.
- Le type BSON des champs `date`.
- La structure GeoJSON des positions des ruches.
- La présence d'une observation contenant le mot `frelon`.

Résultat attendu :

```text
VERIFICATION REUSSIE
```

### 4.3 Génération automatique des 115 200 mesures (J1-06)

Le script `scripts/generate-measures.py` génère et charge automatiquement **115 200 documents** dans la collection `queenbee.measures` du conteneur `queenbee-mongodb` (en incluant les 25 mesures initiales de `data/measures.json` et 115 175 mesures simulées cohérentes avec les ruches de `data/hives.json` et les profils climatiques de `data/sites.json`, à raison de 96 mesures par ruche et par jour).

- **Lancement automatique :** dès l'exécution de `docker compose up -d`, le service `mongodb-seed` (`queenbee-mongodb-seed`) attend le `healthcheck` de `queenbee-mongodb` puis exécute directement `scripts/generate-measures.py` contre `mongodb://mongodb:27017`.
- **Contrainte stricte de non-duplication :** même si `docker compose up -d` ou le script est relancé plusieurs fois, aucune donnée n'est dupliquée (vérification préalable du volume et des couples `(ruche_id, date)` déjà présents + `_id` BSON déterministe empêchant tout doublon côté MongoDB).
- **Compteur intégré :** le script affiche le nombre de documents déjà présents, nouvellement ajoutés, ignorés (doublons) et le total final en base.

Consulter les logs et le compteur d'insertion du chargement automatique :

```bash
docker compose logs mongodb-seed
```

Vérifier le nombre exact de mesures chargées dans `queenbee-mongodb` :

```bash
docker exec queenbee-mongodb mongosh queenbee --quiet --eval "db.measures.countDocuments()"
# Résultat attendu : 115200
```

Exécution manuelle (optionnelle, si besoin de relancer le seed sans redémarrer les autres services) :

```bash
docker compose up mongodb-seed
```

## 5. Accéder aux services

### 5.1 MongoDB

Ouvrir le shell MongoDB sur la base `queenbee` :

```bash
docker exec -it queenbee-mongodb mongosh queenbee
```

Quelques commandes utiles :

```javascript
show collections
db.hives.countDocuments()
db.inspections.countDocuments()
db.measures.countDocuments()
db.hives.findOne({ code: "RU-0142" })
exit
```

### 5.2 Redis

Ouvrir le terminal Redis :

```bash
docker exec -it queenbee-redis redis-cli
```

Tester la connexion :

```redis
PING
# Résultat attendu : PONG
EXIT
```

### 5.3 PostgreSQL / PostGIS

Ouvrir le shell `psql` (en utilisant les identifiants définis dans `.env`, par défaut `queenbee`) :

```bash
docker exec -it queenbee-postgres psql -U queenbee -d queenbee
```

## 6. Consulter les logs et gérer les conteneurs

Consulter les logs en continu ou ponctuellement :

```bash
docker compose logs -f mongodb
docker compose logs -f redis
docker compose logs -f postgres
```

Arrêter / redémarrer sans perdre les données :

```bash
docker compose stop
docker compose start
docker compose down
```

### Remise à zéro complète

Pour supprimer également les volumes Docker et toutes les données persistantes :

```bash
docker compose down -v
docker compose up -d
./scripts/import_data.sh
```

> **Attention :** `docker compose down -v` supprime les volumes persistants (`mongo_data`, `redis_data`, `postgres_data`). À utiliser uniquement pour une remise à zéro volontaire.

---

## 7. Checklist des tâches (Cahier des charges — J1 & J2)

### Jour 1 — MongoDB : modéliser et interroger *(Livrable L1 · Tag `j1`)*

- [X] **J1-02 — Prise en main (CRUD)** : Créer trois ruches aux caractéristiques différentes ; réaliser le cycle complet sur une inspection : créer, consulter, modifier l'état, supprimer (`deleteOne`, jamais `deleteMany` sans filtre) → `scripts/j1_crud.js`.
- [ ] **J1-03 — Requêtes** : Au moins cinq requêtes commentées : comparaison, `$in` ou `$or`, tableau imbriqué (`$elemMatch`), projection avec tri et limite, différence entre `{ x: null }` et `$exists` → `mongo/requetes_j1.js`.
- [X] **J1-04 — Architectes de données** : Pour les sept concepts métier (`utilisateurs`, `ruches`, `sites`, `mesures`, `inspections`, `récoltes`, `alertes`), choix PostgreSQL, MongoDB ou Redis documentés selon le volume, la fréquence de lecture, la structure et les relations → `docs/j1_04_decision_stockage.md`.
- [ ] **J1-05 — Modèle de documents** : Inspection avec observations imbriquées ; mesures (un document par mesure, regroupement horaire ou journalier : choix argumenté, taille bornée) ; lien ruche ↔ site (imbriquer ou référencer) ; comparaison à l'équivalent relationnel → documents d'exemple, schéma et justification.
- [ ] **J1-06 — Jeu de test volumineux** : Générer au moins 100 000 mesures (ex. 400 ruches × 96 mesures/jour × 3 jours ≈ 115 200) via un script reproductible en gardant les noms de champs du dépôt → `scripts/generate_measures.*` et comptage.
- [ ] **J1-07 — Index mesurés** : Protocole avant/après avec `explain("executionStats")` (parcours complet, création d'index ex. `{ ruche_id: 1, date: -1 }`, nouvelle mesure, interprétation) ; ajouter un index géospatial `2dsphere` sur `hives.position` (`$near`) et un index texte sur `observations.texte` → `docs/rapport_index.md`.
- [ ] **J1-08 — Gouvernance (début)** : Dictionnaire de données de chaque collection (champ, type, description, exemple, niveau de sensibilité) → `docs/dictionnaire.md`.

### Jour 2 — MongoDB : agréger et intégrer *(Livrable L2 · Tag `j2`)*

- [X] **J2-01 — Trois pipelines d'agrégation** : (a) Mesures moyennes par ruche et par jour ; (b) ruches sans inspection depuis 30 jours avec `$lookup` et une date dynamique (`$$NOW`, `$dateSubtract`) ; (c) rapport par site. Option varroa avec `$unwind` → `mongo/pipelines_j2.js` et `docs/j2_01_resultats.md`.
- [X] **J2-02 — Ordre des étapes** : Place du `$match` justifiée et effet vérifié avec `explain("executionStats")` → `mongo/j2_02_order_steps.js` et `docs/j2_02_ordre_etapes.md`.
- [X] **J2-03 — Validation de schéma** : Schémas JSON sur `measures` et `inspections` appliqués par `collMod`, avec types, champs obligatoires et bornes plausibles ; tests de rejet d'une mesure et d'une inspection invalides → `mongo/j2_03_validation.js` et `docs/j2_03_validation.md`.
- [X] **J2-04 — Injection NoSQL** : API Node.js avec reproduction contrôlée de l'attaque `$ne`, puis validation stricte des entrées avant requête MongoDB → `api/server.js`, Swagger et `api/test_http.js`.
- [X] **J2-05 — API d'inspections** : `POST /inspections`, `GET /inspections/:id`, `GET /ruches/:id/inspections` avec pagination ; pilote natif, Swagger, pool de connexions partagé ; gestion des erreurs et codes `201`, `200`, `400`, `409` → `api/server.js` et `docs/j2_04_05_api.md`.
- [X] **J2-06 — Saisies hors connexion (UC-A01)** : UUID, `$setOnInsert`, champ `version`, empreinte du contenu et détection de conflit ; règle d'arbitrage manuel documentée → `api/test_j2_06.js` et `docs/j2_06_hors_connexion.md`.
- [X] **J2-07 — Pagination robuste** : Curseur `(date, _id)`, index `{ date: -1, _id: -1 }` et index par ruche, comparaison `curseur / skip` → `mongo/j2_07_cursor.js` et `docs/j2_07_pagination.md`.
- [X] **J2-08 — Sauvegarde et restauration** : Sauvegarde compressée, restauration dans `queenbee_test`, 115 224 documents restaurés sans échec ; réplication et `w: "majority"` expliqués → `scripts/j2_08_backup.sh` et `docs/j2_08_sauvegarde.md`.
- [X] **J2-09 — Gouvernance : qualité et traçabilité** : Schémas, idempotence, rejet, journal `rejected_documents` sans données brutes, champs de traçabilité dans les inspections → `mongo/j2_09_governance.js`, `api/test_j2_09.js` et `docs/j2_09_gouvernance_qualite.md`.

---

### Jour 3 — Redis, gouvernance et restitution

- [X] **J3-01 — Structures Redis** : Hachage du dernier état, ensemble trié des risques, liste FIFO des visites et convention de clés → `redis/j3_01_structures.sh` et `docs/j3_01_structures_redis.md`.
- [X] **J3-02 — Cache du tableau de bord** : Cache-aside `synthese:<site>`, TTL 60-89 s, compteur hit/miss, verrou possédé et invalidation après inspection → API `/synthese/:site` et `docs/j3_02_cache_tableau_bord.md`.
- [X] **J3-03 — Mesure du gain** : Série de 100 requêtes avec/sans cache, compteurs Redis et rapport d'une page → `api/test_j3_03.js` et `docs/j3_03_mesure_gain.md`.
- [X] **J3-04 — Sessions et révocation** : Sessions Redis hachées, TTL 900 secondes, lecture et suppression par `jti` → `api/test_j3_04.js` et `docs/j3_04_sessions.md`.
- [X] **J3-05 — Blocage après cinq échecs** : Compteurs Lua atomiques par login/IP, fenêtre 900 s, réponse 429 et remise à zéro → `api/test_j3_05.js` et `docs/j3_05_blocage_login.md`.
- [X] **J3-06 — Limitation de débit** : 60 requêtes/min/IP en fenêtre fixe, Redis, réponse 429 et comparaison avec la fenêtre glissante → `api/test_j3_06.js` et `docs/j3_06_limitation_debit.md`.
- [X] **J3-07 — Sécuriser Redis** : Mot de passe, ACL limitée, port lié à localhost et secrets `.env` → `docker-compose.override.yml`, `redis/init-secure.sh`, `api/test_j3_07.js` et `docs/j3_07_securite_redis.md`.
- [X] **J3-08 — Alertes** : Publication sur `alertes:<site>` lors d'une inspection critique, abonné Node.js et absence de durabilité documentée → `api/test_j3_08.js` et `docs/j3_08_alertes.md`.
- [X] **J3-09 — Gouvernance complète** : Catalogue, classification, qualité, traçabilité, accès, cycle de vie, conformité, continuité, responsabilités et décisions → `docs/gouvernance.md`.
- [X] **J3-10 — Présentation** : Support chronométré de cinq minutes, 6 diapositives, MongoDB/Redis/PostgreSQL, chiffres et gouvernance → `presentation/presentation_5_minutes.md`.

## 8. Jeu de données (`data/`) et sources

Le répertoire `data/` rassemble les fichiers JSON représentatifs du domaine apicole QueenBee :

| Fichier | Documents | Contenu principal |
|---|---:|---|
| `data/sites.json` | 25 | Sites et bassins apicoles, coopératives, coordonnées GPS |
| `data/hives.json` | 12 | Ruches, espèces, types de ruches, positions GeoJSON |
| `data/inspections.json` | 4 | Inspections terrain, observations imbriquées, photos |
| `data/measures.json` | 25 | Relevés capteurs (température, humidité, poids) |
| `data/recoltes.json` | 5 | Récoltes de miel par ruche et plantes florales dominantes |
| `data/alertes.json` | 5 | Alertes et incidents métier |
| `data/users.json` | 8 | Comptes utilisateurs et rôles fictifs |

### Provenance des données : réel vs simulé

Le jeu de données combine un socle **issu de sources réelles** et des **données simulées cohérentes** pour les besoins du TP :

#### Ce qui est réel

- **La géographie et les bassins apicoles (`sites.json`)** : Les régions (Casamance, Kolda, Ziguinchor, Adamaoua, Mont Oku, Hambol/Katiola, Poro/Korhogo), leurs coordonnées GPS, leurs profils climatiques et les noms des coopératives (CAC/Miel, Oku Honey Cooperative, COOPCA-ANNOUR, UNASCACI) sont réels.
- **Les espèces d'abeilles et types de ruches (`hives.json`)** : La présence d'*Apis mellifera adansonii* (et *monticola* au Mont Oku), ainsi que les modèles de ruches locaux (Kenyane, Langstroth, ruche conique en paille, ruche en bambou de raphia, ruche Coro) proviennent directement des études (DAPSA, MINEPIA, ANADER).
- **Les ordres de grandeur et calendriers (`recoltes.json`, `measures.json`)** : Les poids de miel récoltés par ruche (11,4 kg à Kolda, 14,2 kg en mangrove, 21,5 kg dans l'Adamaoua, 18 kg au Mont Oku), les plantes florales dominantes (*Anacardium occidentale*, *Rhizophora racemosa*, *Daniellia oliveri*, *Schefflera abyssinica*), les périodes de miellée et les températures internes du couvain (34–35 °C) sont calés sur les études scientifiques.

#### Ce qui est simulé (en gardant la cohérence avec la situation réelle)

- **Les personnes (`users.json`)** : Tous les noms, prénoms, identifiants (`USR-001` à `USR-008`) et adresses email sont fictifs (seuls les noms des coopératives et de l'association commanditaire BeeAfrica du cahier des charges sont réels).
- **Les identifiants unitaires et relevés capteurs (`hives.json`, `measures.json`)** : Les matricules (`RU-0142`, `RU-0210`, etc.) et les relevés quotidiens de température/humidité/poids de 2025 sont des séries simulées réalistes (comme le prévoit le simulateur du cahier des charges).
- **Les événements ponctuels (`inspections.json`, `recoltes.json`, `alertes.json`)** : Les dates précises d'inspection, les photos (`.jpg`), les prédictions ML et les incidents (essaimage du 28 mars, vol de ruche du 11 avril, surchauffe du 19 juin) sont des scénarios fictifs conçus pour déclencher les règles métier (`UC-A01` à `UC-CY04`).

> **Gouvernance des données :** le reste de l'analyse (catalogue détaillé, classification de sensibilité, règles de qualité, traçabilité, sécurité d'accès, cycle de vie, conformité et continuité) est démontré dans le document de gouvernance des données (`docs/gouvernance.md`).

---

## 9. Informations techniques

| Élément | Configuration |
|---|---|
| MongoDB | `mongo:7` · conteneur `queenbee-mongodb` · port `27017` · base `queenbee` |
| Redis | `redis:7-alpine` · conteneur `queenbee-redis` · port `6379` |
| PostgreSQL / PostGIS | `postgis/postgis:16-3.4` · conteneur `queenbee-postgres` · port `5433` · variables via `.env` |
| Persistance | Volumes Docker (`mongo_data`, `redis_data`, `postgres_data`) |

Cet environnement est destiné à un usage pédagogique local. Il n'est pas configuré pour une utilisation en production.

