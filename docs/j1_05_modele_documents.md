# Tâche J1-05 — Modèle de documents MongoDB (QueenBee)

> **Référence cahier des charges :** `J1-05` (Jour 1 — Livrable L1, tag `j1`)  
> **Cas d'utilisation associés :** `UC-A01` (Inspection hors ligne), `UC-T02` (Réception de données IoT)  
> **Preuves attendues :** Documents d'exemple, schéma, paragraphe de justification

---

## 1. Compréhension et explication de la tâche

### 1.1 Objectif pédagogique et métier

Dans MongoDB, il n'existe pas de schéma rigide imposé par des tables et des clés étrangères comme en SQL. La performance des lectures, la simplicité des écritures (notamment hors connexion sur le terrain) et la maîtrise du volume disque dépendent directement de la manière dont on **modélise les documents** : **imbriquer** (*embedding*) ou **référencer** (*referencing*).

La tâche **J1-05** consiste à **concevoir, documenter et justifier** le modèle de documents MongoDB pour les trois collections clés de QueenBee (`inspections`, `measures`, `hives`) en répondant à quatre questions précises du cahier des charges :

1. **Inspections avec observations imbriquées** (`inspections`) : pourquoi stocker les observations (couvain, varroa, photos, notes) directement dans un tableau imbriqué au sein du document inspection, plutôt que dans des tables séparées ?
2. **Granularité des mesures IoT** (`measures`) : à raison de **96 mesures par ruche et par jour** (1 mesure toutes les 15 minutes) sur 400 ruches (~38 400 mesures/jour, ~14 millions/an), faut-il choisir :
   - **Option A** : 1 document par mesure (modèle unitaire, celui du jeu initial) ;
   - **Option B** : un regroupement horaire (*Bucket Pattern* par heure : 4 mesures/doc) ;
   - **Option C** : un regroupement journalier (*Bucket Pattern* par jour : 96 mesures/doc) ?  
   Le choix doit être **argumenté** et démontrer que la **taille du document reste strictement bornée** (bien en dessous de la limite MongoDB de 16 Mo).
3. **Lien ruche ↔ site** (`hives` ↔ `sites`) : faut-il **imbriquer** les informations du site dans chaque ruche, les **référencer** par identifiant (`site: "SN-KOL-01"`), ou utiliser un **référencement étendu** (*Extended Reference Pattern*) ?
4. **Comparaison à l'équivalent relationnel (PostgreSQL)** : montrer concrètement comment ces mêmes données seraient structurées en SQL (nombre de tables, jointures nécessaires, gestion des champs hétérogènes des observations) et expliquer pourquoi MongoDB est pertinent ici.

### 1.2 Contraintes importantes du dépôt

- **Les noms de champs du dépôt font foi** dans tout le projet : `ruche_id`, `date`, `temperature`, `humidite`, `poids_kg`, `code`, `site`, `espece`, `actif`, `tags`, `position`, `etat`, `observations`.
- **Cohérence avec la suite du TP** :
  - `J1-06` demande de générer ≥ 100 000 mesures en gardant ces noms de champs.
  - `J1-07` demande de mesurer des index sur `measures` (ex. `{ ruche_id: 1, date: -1 }`), un index `2dsphere` sur `hives.position`, et un index texte sur `observations.texte`.
  - `J2-01` et `J2-03` appliquent des pipelines d'agrégation et une validation JSON Schema sur `measures` et `inspections`.
  - `J2-06` ajoute la gestion hors connexion (`UUID`, `version`, traçabilité) sur `inspections`.

---

## 2. Étapes à suivre pour mener à bien la tâche J1-05

Voici le plan d'action ordonné pour réaliser et valider `J1-05` sans rien oublier :

### Étape 1 — Analyser les données existantes et les requêtes métier
- Examiner la structure actuelle de `data/hives.json`, `data/inspections.json`, `data/measures.json` et `data/sites.json`.
- Lister les **patterns d'accès** (lectures/écritures) imposés par le cahier des charges :
  - Écriture d'une inspection complète d'un bloc lors de la synchronisation hors connexion (`UC-A01`).
  - Lecture d'une inspection et de l'historique d'une ruche (`GET /ruches/:id/inspections`).
  - Insertion en continu de mesures IoT (96/ruche/jour, `UC-T02`) et agrégations moyennes par ruche/jour (`J2-01`).
  - Recherche géospatiale de ruches (`$near` sur `hives.position`) et agrégation par site (`rapport par site`).

### Étape 2 — Concevoir et justifier le modèle `inspections` (imbrication)
- Définir le document d'exemple complet (basé sur `RU-0142` dans `data/inspections.json`).
- Anticiper les champs de J2 (`_id` UUID client, `version`, métadonnées de traçabilité) en distinguant ce qui existe dès J1 et les extensions prévues en J2.
- Justifier l'imbrication de `observations[]` :
  - **Cardinalité bornée** (3 à ~15 observations par visite, jamais de croissance infinie).
  - **Polymorphisme** : chaque type d'observation (`couvain`, `varroa`, `reine`, `stress_thermique`, `hausse`, `parasite`, `note`) possède ses propres attributs (`etat`, `niveau`, `photos`, `texte`).
  - **Atomicité et lecture en une requête** : une inspection est créée, synchronisée et consultée comme un tout indivisible.

### Étape 3 — Arbitrer et justifier la granularité de `measures`
- Comparer objectivement les 3 modèles :
  1. **1 document par mesure** (aligné nativement sur `data/measures.json`, `J1-06`, `J1-07`, `J2-01`, `J2-03`).
  2. **Regroupement horaire** (4 mesures/document).
  3. **Regroupement journalier** (96 mesures/document, *Bucket Pattern*).
- **Calculer la taille mémoire/BSON** pour prouver que la taille reste bornée :
  - 1 mesure unitaire ≈ 110–150 octets.
  - 1 bucket journalier (96 mesures) ≈ 10–15 Ko (soit < 0,1 % de la limite de 16 Mo).
  - Volume annuel pour 400 ruches : 400 × 96 × 365 ≈ **14,016 millions** de documents en modèle unitaire vs **146 000** documents en bucket journalier.
- **Trancher clairement** et expliquer le compromis choisi :
  - *Recommandation pragmatique pour le TP* : retenir **1 document par mesure** pour l'implémentation opérationnelle du TP (compatibilité directe avec `import_data.sh`, `J1-06`, `J1-07`, `J2-01`, `J2-03` et simplicité des requêtes/insertions IoT), **tout en présentant le Bucket Pattern journalier** comme évolution cible en production à grande échelle (ou inversement, justifier le bucket journalier si vous adaptez vos scripts J1-06/J2-01).

### Étape 4 — Arbitrer le lien `ruche ↔ site`
- Comparer les 3 stratégies :
  - **Référencement simple** (`site: "SN-KOL-01"`, comme dans `data/hives.json`) : évite la duplication des données du site (nom, pays, climat, coopérative) qui vivent dans PostgreSQL (source de vérité) ou `sites`.
  - **Imbrication complète** : duplique le site dans chaque ruche ; si le nom du site ou de la coopérative change, il faut mettre à jour des dizaines/centaines de ruches.
  - **Référencement étendu (*Extended Reference*)** : référencer `site: "SN-KOL-01"` et éventuellement n'embarquer que les champs quasi-immuables très consultés (ex. `pays`), si besoin d'éviter un `$lookup`.
- Justifier le choix retenu (en lien avec `J1-04` : `sites` appartient au cœur relationnel PostgreSQL + PostGIS, donc MongoDB ne conserve qu'une **référence logique** `site: "SN-KOL-01"` dans `hives`).

### Étape 5 — Produire le schéma comparatif MongoDB vs Relationnel (PostgreSQL)
- Dessiner le **schéma documentaire** (3 collections + cardinalités).
- Dessiner l'**équivalent relationnel normalisé (3NF)** :
  - En SQL, `inspections` nécessite au minimum 3 à 4 tables (`inspections`, `observations`, `observation_photos`, voire des tables spécialisées ou colonnes nulles pour gérer les types d'observations hétérogènes).
  - Montrer qu'afficher une inspection complète demande plusieurs `JOIN` en SQL contre **1 seule lecture** (`findOne`) dans MongoDB.
- Rédiger un **paragraphe de justification synthétique** prêt à être repris dans la présentation orale de vendredi (`0:30 – 1:30`).

### Étape 6 — Valider la cohérence avec les autres livrables J1
- Vérifier que les champs documentés en `J1-05` correspondent exactement à ceux du dictionnaire de données (`J1-08` → `docs/dictionnaire.md`).
- Vérifier que les clés d'accès prévues en `J1-05` sont bien celles qui seront indexées et mesurées en `J1-07` (`docs/rapport_index.md`).

---

## 3. Éléments de contenu prêts pour le livrable J1-05

### 3.1 Schéma du modèle de documents retenu

```mermaid
erDiagram
    SITES_PG ||--o{ HIVES : "référencé par code site (SN-KOL-01)"
    HIVES ||--o{ INSPECTIONS : "référencé par ruche_id (RU-0142)"
    HIVES ||--o{ MEASURES : "référencé par ruche_id (RU-0142)"

    HIVES {
        ObjectId _id
        string code "Unique ex: RU-0142"
        string site "Ref site ex: SN-KOL-01"
        string espece "Apis mellifera adansonii"
        boolean actif
        string[] tags
        GeoJSON position "Point [lon, lat]"
    }

    INSPECTIONS {
        ObjectId_or_UUID _id
        string ruche_id "Ref hive.code"
        Date date "BSON Date"
        string etat "excellent|bon|moyen|critique"
        Observation[] observations "Tableau imbriqué polymorphe"
    }

    MEASURES {
        ObjectId _id
        string ruche_id "Ref hive.code"
        Date date "BSON Date"
        double temperature "°C"
        double humidite "% (0-100)"
        double poids_kg "kg (> 0)"
    }
```

### 3.2 Documents d'exemple (basés sur le jeu du dépôt)

#### Collection `hives` (lien `ruche ↔ site` par référence)

```json
{
  "code": "RU-0142",
  "site": "SN-KOL-01",
  "espece": "Apis mellifera adansonii",
  "actif": true,
  "tags": ["savane_boisee", "ombre", "ruche_kenyane"],
  "position": {
    "type": "Point",
    "coordinates": [-14.9504, 12.8802]
  }
}
```

#### Collection `inspections` (observations imbriquées)

```json
{
  "ruche_id": "RU-0142",
  "date": { "$date": "2025-03-14T09:00:00Z" },
  "etat": "bon",
  "observations": [
    {
      "type": "couvain",
      "etat": "compact"
    },
    {
      "type": "varroa",
      "niveau": 1,
      "photos": ["varroa_0142_202503.jpg"]
    },
    {
      "type": "note",
      "texte": "Activité normale d'Apis mellifera adansonii sur floraison anacardier. Présence de guêpiers à surveiller."
    }
  ]
}
```

#### Collection `measures` — Comparaison Unitaire vs Bucket Journalier

**Modèle A : 1 document par mesure (retenu pour le TP)**

```json
{
  "ruche_id": "RU-0142",
  "date": { "$date": "2025-03-14T06:00:00Z" },
  "temperature": 34.4,
  "humidite": 64,
  "poids_kg": 25.4
}
```

**Modèle C (alternative étudiée) : Bucket journalier (taille bornée à 96 relevés)**

```json
{
  "ruche_id": "RU-0142",
  "jour": { "$date": "2025-03-14T00:00:00Z" },
  "nb_mesures": 96,
  "stats": {
    "temp_moy": 34.5,
    "poids_min": 25.1,
    "poids_max": 25.8
  },
  "mesures": [
    { "date": { "$date": "2025-03-14T00:00:00Z" }, "temperature": 34.4, "humidite": 64, "poids_kg": 25.4 }
  ]
}
```

### 3.3 Tableau comparatif des choix de modélisation

| Sujet | Choix retenu | Alternative écartée | Justification clé |
|---|---|---|---|
| **Observations dans `inspections`** | **Imbrication** (`observations[]`) | Collection séparée `observations` | Cardinalité faible et bornée, structure polymorphe (couvain, varroa, note, photos), écriture/lecture atomique en 1 opération (idéal pour le hors connexion `UC-A01`). |
| **Granularité de `measures`** | **1 document par mesure** *(avec Bucket journalier analysé pour la prod)* | Bucket horaire / journalier en TP | Respect strict des noms de champs et scripts du dépôt (`J1-06`, `J1-07`, `J2-01`, `J2-03`), écritures `insertOne` simples et rapides ; en production à plusieurs millions de points/mois, le **Bucket journalier** (96 points ≈ 12 Ko, strictement borné) ou une *Time Series Collection* MongoDB réduit la taille des index d'un facteur ~96. |
| **Lien `ruche ↔ site`** | **Référencement** (`site: "SN-KOL-01"`) | Imbrication complète du site dans chaque ruche | Les sites et coopératives ont leur source de vérité dans PostgreSQL (`J1-04`). Référencer par code évite de dupliquer et désynchroniser les métadonnées de site sur 400 ruches, tout en permettant de filtrer/grouper par site instantanément. |

### 3.4 Comparaison avec l'équivalent relationnel (PostgreSQL)

En base relationnelle normalisée (3NF), le même périmètre (`hives`, `inspections`, `measures`) imposerait :

1. **Éclatement des inspections en plusieurs tables** : `inspections` + `observations` (avec de nombreuses colonnes `NULL` selon le type d'observation, ou un modèle EAV / JSONB) + `observation_photos` (relation 1-N).
2. **Coût de reconstruction à la lecture** : consulter une inspection avec ses observations et photos nécessite des `JOIN` multi-tables, alors que MongoDB retourne l'agrégat complet en **une seule lecture disque**.
3. **Évolution du schéma** : ajouter un nouveau type d'observation terrain (ex. `fausse_teigne`, `stress_thermique`, `hausse`) ne nécessite aucune migration `ALTER TABLE` dans MongoDB, tout en restant encadré par JSON Schema (`J2-03`).
4. **En contrepartie**, PostgreSQL + PostGIS reste supérieur pour le **cœur transactionnel et relationnel** (`users`, `sites`, `cooperatives`, `recoltes`) où les contraintes d'intégrité référentielle, les transactions ACID multi-entités et les géométries complexes PostGIS priment.

---

## 4. Checklist de validation avant de clôturer J1-05

- [ ] Les 3 collections (`hives`, `inspections`, `measures`) ont chacune un **document d'exemple** conforme aux champs du dépôt.
- [ ] Le **schéma** (diagramme des relations et imbrications) est présent.
- [ ] Les 3 arbitrages (**imbrication des observations**, **granularité bornée des mesures**, **lien ruche ↔ site**) sont justifiés.
- [ ] La **comparaison avec l'équivalent relationnel** est rédigée.
- [ ] Aucune contradiction avec `docs/dictionnaire.md` (`J1-08`) et les index de `docs/rapport_index.md` (`J1-07`).
