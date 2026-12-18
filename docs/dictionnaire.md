# Dictionnaire de données — QueenBee (J1-08)

> **Référence cahier des charges :** `J1-08` (Jour 1 — Livrable L1 · Gouvernance, Axe 1 : Catalogue & Axe 2 : Classification)  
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
| **Interne** | Donnée opérationnelle réservée aux utilisateurs authentifiés de la plateforme. | Mesures IoT (`temperature`, `humidite`, `poids_kg`), codes de ruches/sites, état sanitaire. |
| **Sensible** | Donnée dont la divulgation expose un actif ou une personne à un risque matériel ou métier. | Coordonnées GPS exactes des ruches (`position` — risque de vol), photos terrain, jetons/sessions. |
| **Personnelle** | Donnée permettant d'identifier directement ou indirectement une personne physique (RGPD / lois pays hôtes). | Identité de l'apiculteur, adresse IP (limitation de débit), photos comportant des personnes. |

> **Principe directeur :** Redis n'est **jamais** la source de vérité et **aucune donnée personnelle en clair** ne doit figurer dans les clés Redis ni dans les journaux.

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

### 3.2 Collection `inspections`

- **Rôle :** Enregistrement des visites de terrain saisies par les apiculteurs (y compris hors connexion — `UC-A01`), avec observations polymorphes imbriquées.
- **Source de vérité :** **MongoDB**.
- **Fichier source :** `data/inspections.json` (4 documents de référence).

| Champ | Type (JSON / BSON) | Obligatoire | Description | Exemple | Sensibilité |
|---|---|:-:|---|---|---|
| `_id` | `ObjectId` / `string (UUID)` | Oui | Identifiant unique de l'inspection (UUID généré côté client en mode hors connexion J2-06). | `"550e8400-e29b-41d4-a716-446655440000"` | Interne |
| `ruche_id` | `string` | Oui | Code de la ruche inspectée (référence logique vers `hives.code`). | `"RU-0142"` | Interne |
| `date` | `Date` (ISO 8601 → BSON Date) | Oui | Date et heure UTC de réalisation de l'inspection. | `ISODate("2025-03-14T09:00:00Z")` | Interne |
| `etat` | `string` | Oui | Évaluation globale de la colonie (`excellent`, `bon`, `moyen`, `critique`). | `"bon"` | Interne |
| `observations` | `array<object>` | Oui | Tableau imbriqué des observations terrain réalisées pendant la visite. | `[ { "type": "couvain", "etat": "compact" }, ... ]` | Interne / Sensible |
| `observations[].type` | `string` | Oui | Catégorie de l'observation (`couvain`, `varroa`, `reine`, `stress_thermique`, `hausse`, `parasite`, `note`). | `"varroa"` | Interne |
| `observations[].etat` | `string` | Non | Qualificatif d'état spécifique au type (`compact`, `abondant`, `absente`, `operculée_85_pct`, `fausse_teigne_debut`). | `"compact"` | Interne |
| `observations[].niveau` | `int` | Non | Niveau d'intensité numérique (ex. niveau de varroa ou de stress thermique, ≥ 0). | `1` | Interne |
| `observations[].photos` | `array<string>` | Non | Liste des références/noms de fichiers photo associés à l'observation. | `["varroa_0142_202503.jpg"]` | **Sensible / Personnelle** *(métadonnées EXIF, lieux, personnes)* |
| `observations[].texte` | `string` | Non | Note libre de l'apiculteur (index texte pour la recherche par mots-clés ex. `frelon`). | `"Activité normale sur floraison anacardier."` | Interne *(à filtrer contre toute donnée personnelle)* |

> **Évolutions prévues au Jour 2 (`J2-06` & `J2-09`) :** ajout des champs de gestion de conflit (`version`) et de traçabilité (`auteur_id`, `created_at`, `updated_at`, `origine`).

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
| `temperature` | `double` | Oui | Température interne de la ruche en degrés Celsius (°C ; couvain normal ~34–35 °C). | `34.4` | Interne |
| `humidite` | `double` | Oui | Humidité relative interne en pourcentage (`0` à `100`). | `64.0` | Interne |
| `poids_kg` | `double` | Oui | Masse totale mesurée de la ruche en kilogrammes (`> 0`). | `25.4` | Interne |

---

## 4. Dictionnaire des clés Redis

> **Rappel :** Redis est un stockage éphémère en mémoire (cache, sessions, compteurs de sécurité, alertes). **Il n'est jamais source de vérité** : chaque clé dispose d'une convention de nommage `<domaine>:<objet>:<identifiant>` et d'une durée de vie (TTL) adaptée.

| Motif de clé / Canal | Type Redis | Format valeur | TTL cible | Rôle (Exigence) | Exemple | Sensibilité |
|---|---|---|---|---|---|---|
| `synthese:<site>` | `String` | JSON | `300 s` (+ jitter) | Cache-aside du pipeline « rapport par site » (`J3-02`, `UC-G01`). Invalidé à l'ajout d'une inspection. | `synthese:SN-KOL-01` | Interne |
| `verrou:synthese:<site>` | `String` | UUID propriétaire | `10 s` | Verrou distribué anti-avalanche lors du recalcul du cache (`J3-02`). | `verrou:synthese:SN-KOL-01` | Interne |
| `ruche:etat:<ruche_id>` | `Hash` | Champs clé/valeur | `3600 s` | Dernier état connu d'une ruche (`temperature`, `humidite`, `poids_kg`, `etat`, `date`) (`J3-01`). | `ruche:etat:RU-0142` | Interne |
| `ruches:risque` | `Sorted Set (ZSET)` | Membre=`ruche_id`, Score=risque | Persistant / recalculé | Classement des ruches par niveau de risque pour prioriser les visites (`J3-01`, `UC-C01`). | `ruches:risque` | Interne |
| `file:inspections` | `List` | JSON | Sans TTL (dépilé) | File d'attente simple pour traitements asynchrones (`J3-01`). | `file:inspections` | Interne |
| `session:<session_id>` | `Hash` / `String` | JSON | `1800 s` (30 min) | Session applicative active (`user_id`, `role`, `site`) sans données personnelles inutiles (`J3-04`). | `session:9b1deb4d...` | **Sensible** |
| `revocation:<jti>` | `String` | `"1"` | ≤ durée restante du JWT | Liste de révocation par identifiant unique de jeton `jti` (`J3-04`). | `revocation:f47ac10b...` | **Sensible** |
| `echecs:login:<hash_id>` | `String` (compteur) | Entier (`INCR`) | `900 s` (15 min) | Compteur d'échecs d'authentification (blocage HTTP `429` après 5 tentatives — `J3-05`, `UC-T01`). Identifiant haché pour éviter toute donnée personnelle en clair. | `echecs:login:7c4a8d...` | **Sensible** |
| `debit:ip:<hash_ip>` | `String` (compteur) | Entier (`INCR`) | `60 s` | Limitation de débit par fenêtre fixe (ex. 60 req/min/IP — `J3-06`). | `debit:ip:3e23e8...` | **Personnelle / Sensible** *(IP hachée)* |
| `alertes:<site>` | `Pub/Sub` (canal) | JSON | Éphémère (non stocké) | Diffusion temps réel d'alertes lors d'une inspection critique (`J3-08`, `UC-A02`). | `alertes:SN-ZIG-01` | Interne |

---

## 5. Synthèse des responsabilités (Catalogue)

| Périmètre | Stockage | Format | Source de vérité |
|---|---|---|---|
| `hives` | MongoDB (`queenbee.hives`) | JSON / BSON | PostgreSQL + PostGIS (copie MongoDB) |
| `inspections` | MongoDB (`queenbee.inspections`) | JSON / BSON | MongoDB |
| `measures` | MongoDB (`queenbee.measures`) | JSON / BSON | MongoDB |
| Clés applicatives & alertes | Redis | JSON / Types natifs Redis | Jamais (éphémère / reconstructible) |
| Données référentielles (`sites`, `users`, `recoltes`) | Hors périmètre MongoDB (PostgreSQL) | JSON (`data/*.json`) | PostgreSQL + PostGIS |
