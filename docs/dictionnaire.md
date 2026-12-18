# Dictionnaire de données — QueenBee (J1-08 · mis à jour J2-09 & J3)

> **Références cahier des charges :** `J1-08` (catalogue & classification), `J2-09` (qualité & traçabilité), `J3-01` à `J3-08` (clés Redis)  
> **Format des données retenu :** **JSON** (`data/*.json`, stocké en BSON dans MongoDB et sérialisé en JSON dans Redis)  
> **Base MongoDB :** `queenbee` · **Cache / Mémoire :** Redis 7  
> **Statut des sources documentaires :** **100 % publiques**

---

## 1. Cadre général et échelle de sensibilité

### 1.1 Format des données choisi : JSON

Le format **JSON** (*JavaScript Object Notation*) a été retenu comme format d'échange et de stockage logique pour l'ensemble du projet QueenBee :
- **Fichiers sources (`data/*.json`)** : format texte standard, lisible, directement importable dans MongoDB (`mongoimport --jsonArray` ou `pymongo`).
- **MongoDB** : stockage natif en **BSON** (JSON binaire typé permettant les dates `ISODate`, les `ObjectId` et les géométries `GeoJSON`).
- **Redis** : sérialisation JSON pour les objets mis en cache (ex. synthèses par site) et les charges utiles d'alertes Pub/Sub.

### 1.2 Niveaux de classification (sensibilité)

| Niveau | Définition | Exemples QueenBee |
|---|---|---|
| **Publique** | Donnée librement accessible, issue de sources publiques ou non critique. | Espèces d'abeilles, types de ruches, statistiques nationales/publiques. |
| **Interne** | Donnée opérationnelle réservée aux utilisateurs authentifiés de la plateforme. | Mesures IoT (`temperature`, `humidite`, `poids_kg`), codes de ruches/sites, état sanitaire, champs d'audit. |
| **Sensible** | Donnée dont la divulgation expose un actif ou une personne à un risque matériel ou métier. | Coordonnées GPS exactes des ruches (`position` — risque de vol), photos terrain, jetons/sessions. |
| **Personnelle** | Donnée permettant d'identifier directement ou indirectement une personne physique (RGPD / lois pays hôtes). | Identité/email de l'apiculteur, adresse IP (limitation de débit), photos comportant des personnes. |

> **Principe directeur :** Redis n'est **jamais** la source de vérité et **aucune donnée personnelle en clair** ne doit figurer dans les clés Redis ni dans le journal `rejected_documents`.

---

## 2. Sources des données (100 % publiques)

Toutes les références géographiques, biologiques, climatiques et économiques utilisées pour construire et calibrer le jeu de données proviennent exclusivement de **sources 100 % publiques** :

### Sources internationales et transversales
- **Statistiques de production :** Base de données [FAOSTAT](https://www.fao.org/faostat/fr/) (rubrique *Production > Cultures et produits animaux > Miel naturel et cire d'abeille*), complétée par les estimations sectorielles du Conseil International de l'Apiculture et de la Cire (CIAC).
- **Biologie et thermorégulation d'*Apis mellifera adansonii* :** Publications de recherche accessibles via [HAL - INRAE](https://hal.inrae.fr/), [CIRAD (REMVT)](https://revues.cirad.fr/) et manuels techniques tropicaux [ECHOcommunity](https://www.echocommunity.org/).
- **Indications géographiques :** Études de cas de l'[OMPI / WIPO](https://www.wipo.int/) (notamment sur l'IGP Miel Blanc d'Oku).

### Sénégal
- **Données nationales :** Enquête Agricole Annuelle (EAA) de la DAPSA (Direction de l'Analyse, de la Prévision et des Statistiques Agricoles) et catalogue [ANSD](https://anads.ansd.sn/).
- **Données de terrain et rendements :** Rapports du projet ApiClimat / SAGA ([FAO et SOCODEVI](https://www.fao.org/in-action/saga/fr)) auprès de la CAC/Miel (Coopérative Agroalimentaire de la Casamance) et études publiées dans *International Journal of Biological and Chemical Sciences* via [AJOL](https://www.ajol.info/) (Université Assane Seck de Ziguinchor).

### Cameroun
- **Données nationales et régionales :** Annuaires statistiques du MINEPIA (Ministère de l'Élevage, des Pêches et des Industries Animales) et de l'INS (Institut National de la Statistique du Cameroun).
- **Données de terrain :** Rapports de l'Oku Honey Cooperative (OHC), de la coopérative COOPCA-ANNOUR (Adamaoua), études de l'ENSAI de Ngaoundéré et rapports du CIFOR / Landscape Alliance.

### Côte d'Ivoire
- **Recensements et vulgarisation :** Bilans de l'UNASCACI (Union Nationale des Sociétés Coopératives d'Apiculteurs de Côte d'Ivoire), communiqués du MIRAH (Ministère des Ressources Animales et Halieutiques) et fiches technico-économiques de l'ANADER.
- **Potentiel et flore :** Notes du Conseil National des Exportations (CNE) et études botaniques dans *Cahiers Agricultures*.

---

## 3. Dictionnaire des collections MongoDB

### 3.1 Collection `hives`

- **Rôle :** Copie de référence documentaire des ruches connectées (supporte la géolocalisation et le filtrage par site/tags).
- **Source de vérité :** PostgreSQL + PostGIS (copie synchronisée dans MongoDB pour les requêtes géospatiales et les jointures `$lookup`).
- **Fichier source :** `data/hives.json` (12 documents de référence).

| Champ | Type (JSON / BSON) | Obligatoire | Description | Exemple | Sensibilité |
|---|---|:-:|---|---|---|
| `_id` | `ObjectId` | Oui | Identifiant technique unique MongoDB généré automatiquement. | `ObjectId("67d40a...")` | Interne |
| `code` | `string` | Oui | Code métier unique de la ruche (clé de liaison avec `inspections` et `measures`). | `"RU-0142"` | Interne |
| `site` | `string` | Oui | Code du site/rucher de rattachement (référence logique vers `sites.id`). | `"SN-KOL-01"` | Interne |
| `espece` | `string` | Oui | Sous-espèce d'abeille présente dans la ruche. | `"Apis mellifera adansonii"` | Publique |
| `actif` | `boolean` | Oui | Indique si la ruche est actuellement active en exploitation. | `true` | Interne |
| `tags` | `array<string>` | Non | Étiquettes décrivant l'environnement, le type de ruche ou un statut. | `["savane_boisee", "ombre", "ruche_kenyane"]` | Publique / Interne |
| `position` | `object (GeoJSON)` | Oui | Localisation géographique exacte de la ruche (index `2dsphere`). | `{ "type": "Point", "coordinates": [-14.9504, 12.8802] }` | **Sensible** *(vol de ruche)* |
| `position.type` | `string` | Oui | Type géométrique GeoJSON (valeur fixe `"Point"`). | `"Point"` | Interne |
| `position.coordinates` | `array<double>` | Oui | Coordonnées GPS au format `[longitude, latitude]` (WGS84). | `[-14.9504, 12.8802]` | **Sensible** *(vol de ruche)* |

---

### 3.2 Collection `inspections` *(mise à jour J2-06 & J2-09)*

- **Rôle :** Enregistrement des visites de terrain saisies par les apiculteurs (y compris hors connexion — `UC-A01`), avec observations polymorphes imbriquées, gestion de version optimiste et traçabilité complète.
- **Source de vérité :** **MongoDB**.
- **Fichier source :** `data/inspections.json` (4 documents de référence) + écritures API (`POST /inspections`).

| Champ | Type (JSON / BSON) | Obligatoire | Description | Exemple | Sensibilité |
|---|---|:-:|---|---|---|
| `_id` | `string (UUID)` / `ObjectId` | Oui | Identifiant unique de l'inspection (UUID généré côté client en mode hors connexion `J2-06`). | `"550e8400-e29b-41d4-a716-446655440000"` | Interne |
| `ruche_id` | `string` | Oui | Code de la ruche inspectée (vérifié contre `hives.code`). | `"RU-0142"` | Interne |
| `date` | `Date` (ISO 8601 → BSON Date) | Oui | Date et heure UTC de réalisation de l'inspection. | `ISODate("2025-03-14T09:00:00Z")` | Interne |
| `etat` | `string` (enum) | Oui | Évaluation globale de la colonie (`excellent`, `bon`, `moyen`, `critique`). | `"bon"` | Interne |
| `observations` | `array<object>` | Oui (≥ 1) | Tableau imbriqué des observations terrain réalisées pendant la visite. | `[ { "type": "couvain", "etat": "compact" }, ... ]` | Interne / Sensible |
| `observations[].type` | `string` | Oui | Catégorie de l'observation (`couvain`, `varroa`, `reine`, `stress_thermique`, `hausse`, `parasite`, `note`). | `"varroa"` | Interne |
| `observations[].etat` | `string` | Non | Qualificatif d'état spécifique au type (`compact`, `abondant`, `absente`, `operculée_85_pct`, `fausse_teigne_debut`). | `"compact"` | Interne |
| `observations[].niveau` | `int` | Non | Niveau d'intensité numérique borné (ex. niveau de varroa ou de stress thermique). | `1` | Interne |
| `observations[].photos` | `array<string>` | Non | Liste des références/noms de fichiers photo associés à l'observation. | `["varroa_0142_202503.jpg"]` | **Sensible / Personnelle** *(EXIF, lieux, personnes)* |
| `observations[].texte` | `string` | Non | Note libre de l'apiculteur (index texte sur `observations.texte`). | `"Activité normale sur floraison anacardier."` | Interne *(sans donnée personnelle)* |
| `version` | `int` | Oui *(API)* | Numéro de version incrémenté pour la détection de conflits hors connexion (`409` en cas de conflit — `J2-06`). | `1` | Interne |
| `created_at` | `Date` (BSON Date) | Oui *(API)* | Horodatage UTC de création du document en base (`J2-09`). | `ISODate("2026-12-17T10:15:00Z")` | Interne |
| `updated_at` | `Date` (BSON Date) | Oui *(API)* | Horodatage UTC de la dernière modification (`J2-09`). | `ISODate("2026-12-17T10:15:00Z")` | Interne |
| `origine` | `string` | Oui *(API)* | Canal ou source d'origine de la saisie (ex. `"mobile_offline"`, `"api"` — `J2-09`). | `"mobile_offline"` | Interne |
| `payload_hash` | `string` | Oui *(API)* | Empreinte SHA-256 du contenu utile pour vérifier l'intégrité et l'idempotence (`J2-09`). | `"e3b0c44298fc1c149afbf4c8996fb924..."` | Interne |

#### Exemple de document d'inspection tracé (`J2-09`)

```json
{
  "_id": "550e8400-e29b-41d4-a716-446655440000",
  "ruche_id": "RU-0142",
  "date": { "$date": "2026-12-17T09:00:00Z" },
  "etat": "bon",
  "observations": [
    { "type": "couvain", "etat": "compact" },
    { "type": "varroa", "niveau": 1, "photos": ["varroa_0142_202612.jpg"] },
    { "type": "note", "texte": "Colonie dynamique sur floraison anacardier." }
  ],
  "version": 1,
  "origine": "mobile_offline",
  "payload_hash": "8a4f2c91b7e0...",
  "created_at": { "$date": "2026-12-17T09:05:12Z" },
  "updated_at": { "$date": "2026-12-17T09:05:12Z" }
}
```

---

### 3.3 Collection `measures`

- **Rôle :** Séries temporelles des relevés IoT remontés par les capteurs des ruches (`UC-T02`, cadence cible : 96 mesures/ruche/jour).
- **Source de vérité :** **MongoDB**.
- **Fichier source :** `data/measures.json` (25 documents de référence) + `scripts/generate-measures.py` (jeu volumineux de **115 200 documents**).

| Champ | Type (JSON / BSON) | Obligatoire | Description | Exemple | Sensibilité |
|---|---|:-:|---|---|---|
| `_id` | `ObjectId` | Oui | Identifiant BSON unique (déterministe sur `(ruche_id, date)` lors du seed pour interdire les doublons). | `ObjectId("a918d8913523e0163ffb8854")` | Interne |
| `ruche_id` | `string` | Oui | Code de la ruche émettrice du relevé (référence logique vers `hives.code`). | `"RU-0142"` | Interne |
| `date` | `Date` (ISO 8601 → BSON Date) | Oui | Horodatage UTC exact du relevé capteur. | `ISODate("2025-03-14T06:00:00Z")` | Interne |
| `temperature` | `double` | Oui | Température interne de la ruche en °C (bornes JSON Schema : `-20` à `70` °C ; couvain normal ~34–35 °C). | `34.4` | Interne |
| `humidite` | `double` | Oui | Humidité relative interne en pourcentage (bornes JSON Schema : `0` à `100`). | `64.0` | Interne |
| `poids_kg` | `double` | Oui | Masse totale mesurée de la ruche en kilogrammes (strictement `> 0`). | `25.4` | Interne |

---

### 3.4 Collection `rejected_documents` *(ajoutée en J2-09)*

- **Rôle :** Journal d'audit des documents refusés par la validation API (Zod, rejet des clés `$`, bornes métier) ou par la validation JSON Schema MongoDB.
- **Source de vérité :** **MongoDB** (`queenbee.rejected_documents`).
- **Règle de minimisation (`J2-09`) :** Le journal ne conserve **pas** les photos, observations ni données personnelles du document refusé ; il stocke uniquement une empreinte **SHA-256** (`payload_hash`) et des détails techniques structurés.

| Champ | Type (JSON / BSON) | Obligatoire | Description | Exemple | Sensibilité |
|---|---|:-:|---|---|---|
| `_id` | `ObjectId` | Oui | Identifiant technique unique MongoDB de l'entrée de rejet. | `ObjectId("67d41b...")` | Interne |
| `occurred_at` | `Date` (BSON Date) | Oui | Date et heure UTC du refus du document. | `ISODate("2026-12-17T11:20:00Z")` | Interne |
| `route` | `string` | Oui | Route HTTP ayant reçu la requête invalide. | `"/inspections"` | Interne |
| `method` | `string` | Oui | Méthode HTTP de la requête rejetée. | `"POST"` | Interne |
| `reason` | `string` | Oui | Motif normalisé du rejet (validation Zod, clé `$`, schéma MongoDB, ruche inconnue). | `"validation_error"` | Interne |
| `payload_hash` | `string` | Oui | Empreinte SHA-256 du payload refusé (évite de stocker des données personnelles brutes). | `"4b227777d4dd1fc61c6f884f48641d02..."` | Interne |
| `details` | `object` / `array` | Non | Détails techniques structurés des erreurs de validation (sans texte libre inutile). | `{ "field": "etat", "code": "invalid_enum_value" }` | Interne |

---

## 4. Règles et indicateurs de qualité (`J2-09`)

### Règles appliquées
- Validation **JSON Schema MongoDB** (`collMod`) sur `measures` (`temperature` entre `-20` et `70` °C, `humidite` entre `0` et `100`, `poids_kg > 0`) et `inspections` (UUID, état énuméré, observations non vides, niveau varroa borné).
- Validation **Zod** en entrée d'API (`api/server.js`) avant toute écriture en base.
- Rejet systématique des clés commençant par `$` (protection contre l'injection NoSQL — `J2-04`).
- Vérification de l'existence de `ruche_id`, écriture idempotente (UUID) et détection de conflit via `version` (`409`).
- Journalisation de chaque rejet dans `rejected_documents` (vérifiée par `npm run test-j2-09`).

### Indicateurs de qualité suivis
1. Nombre total de documents rejetés (`rejected_documents`).
2. Répartition des rejets par motif (`reason`).
3. Pourcentage de rejets par rapport au total des écritures.
4. Nombre de conflits de version détectés (`409`).
5. Nombre d'inspections disposant de tous les champs de traçabilité (`created_at`, `updated_at`, `origine`, `payload_hash`, `version`).

---

## 5. Dictionnaire des clés Redis

> **Rappel :** Redis est un stockage éphémère en mémoire (cache, sessions, compteurs de sécurité, alertes). **Il n'est jamais source de vérité** : chaque clé suit une convention de nommage `<domaine>:<objet>:<identifiant>` et dispose d'un TTL adapté.

| Motif de clé / Canal | Type Redis | Format valeur | TTL appliqué | Rôle (Exigence) | Exemple | Sensibilité |
|---|---|---|---|---|---|---|
| `synthese:<site>` | `String` | JSON | `60–89 s` (jitter) | Cache-aside du pipeline « rapport par site » (`J3-02`, `UC-G01`), invalidé sur `POST /inspections`. | `synthese:SN-KOL-01` | Interne |
| `lock:synthese:<site>` | `String` | UUID propriétaire | `5 s` (`PX 5000`) | Verrou distribué anti-avalanche de requêtes (`J3-02`). | `lock:synthese:SN-KOL-01` | Interne |
| `cache:synthese:hits` / `cache:synthese:misses` | `String` (compteur) | Entier (`INCR`) | Session de mesure | Compteurs applicatifs de mesure du taux de succès du cache (`J3-02`, `J3-03`). | `cache:synthese:hits` | Interne |
| `ruche:last:<code>` | `Hash` | Champs clé/valeur | `3600 s` | Dernier état connu d'une ruche (`ruche_id`, `etat`, `temperature`, `date` — `J3-01`). | `ruche:last:RU-0211` | Interne |
| `ruche:risques` | `Sorted Set (ZSET)` | Membre=`code`, Score=risque | `300 s` | Classement des ruches par niveau de risque (`ZREVRANGE` — `J3-01`, `UC-C01`). | `ruche:risques` | Interne |
| `visites:file` | `List` | Codes de ruches | `86400 s` | File FIFO simple (`RPUSH` / `LPOP`) des visites à planifier (`J3-01`). | `visites:file` | Interne |
| `session:<jti>` | `Hash` | `jti`, `login`, `expires_at` | `900 s` (≤ jeton) | Session applicative active révocable via `DELETE /sessions/:jti` (`J3-04`). | `session:9b1deb4d...` | **Sensible** |
| `echecs:login:<empreinte>` | `String` (compteur) | Entier (Lua atomique) | `900 s` | Compteur d'échecs d'authentification par login haché SHA-256 (blocage `429` après 5 échecs — `J3-05`, `UC-T01`). | `echecs:login:7c4a8d...` | **Sensible** |
| `echecs:ip:<empreinte>` | `String` (compteur) | Entier (Lua atomique) | `900 s` | Compteur d'échecs d'authentification par IP hachée SHA-256 (`J3-05`, `UC-T01`). | `echecs:ip:3e23e8...` | **Sensible** *(IP hachée)* |
| `debit:ip:<empreinte>:<minute-unix>` | `String` (compteur) | Entier (`INCR`) | `120 s` | Limitation de débit en fenêtre fixe : 60 req/min/IP (`429` + `Retry-After` — `J3-06`). | `debit:ip:3e23e8...:29960012` | **Sensible** *(IP hachée)* |
| `alertes:<site>` | `Pub/Sub` (canal) | JSON | Éphémère (non stocké) | Diffusion temps réel d'alertes lors d'une inspection critique (`J3-08`, `UC-A02`). | `alertes:SN-ZIG-01` | Interne |

---

## 6. Synthèse des responsabilités (Catalogue)

| Périmètre | Stockage | Format | Source de vérité |
|---|---|---|---|
| `hives` | MongoDB (`queenbee.hives`) | JSON / BSON | PostgreSQL + PostGIS (copie MongoDB) |
| `inspections` | MongoDB (`queenbee.inspections`) | JSON / BSON | MongoDB |
| `measures` | MongoDB (`queenbee.measures`) | JSON / BSON | MongoDB |
| `rejected_documents` | MongoDB (`queenbee.rejected_documents`) | JSON / BSON | MongoDB |
| Clés applicatives & alertes | Redis | JSON / Types natifs Redis | Jamais (éphémère / reconstructible) |
| Données référentielles (`sites`, `users`, `recoltes`) | Hors périmètre MongoDB (PostgreSQL) | JSON (`data/*.json`) | PostgreSQL + PostGIS |
