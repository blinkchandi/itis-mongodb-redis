# Tâche J1-05 — Modèle de documents MongoDB (QueenBee)

> **Référence cahier des charges :** `J1-05` (Jour 1 — Livrable L1, tag `j1`)  
> **Cas d'utilisation associés :** `UC-A01` (Inspection hors ligne), `UC-T02` (Réception de données IoT)  
> **Preuves attendues :** Documents d'exemple, schéma, paragraphe de justification

---

## 1. Éléments du livrable J1-05

### 1.1 Schéma du modèle de documents retenu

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

### 1.2 Documents d'exemple (basés sur le jeu du dépôt)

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

### 1.3 Tableau comparatif des choix de modélisation

| Sujet | Choix retenu | Alternative écartée | Justification clé |
|---|---|---|---|
| **Observations dans `inspections`** | **Imbrication** (`observations[]`) | Collection séparée `observations` | Cardinalité faible et bornée, structure polymorphe (couvain, varroa, note, photos), écriture/lecture atomique en 1 opération (idéal pour le hors connexion `UC-A01`). |
| **Granularité de `measures`** | **1 document par mesure** *(avec Bucket journalier analysé pour la prod)* | Bucket horaire / journalier en TP | Respect strict des noms de champs et scripts du dépôt (`J1-06`, `J1-07`, `J2-01`, `J2-03`), écritures `insertOne` simples et rapides ; en production à plusieurs millions de points/mois, le **Bucket journalier** (96 points ≈ 12 Ko, strictement borné) ou une *Time Series Collection* MongoDB réduit la taille des index d'un facteur ~96. |
| **Lien `ruche ↔ site`** | **Référencement** (`site: "SN-KOL-01"`) | Imbrication complète du site dans chaque ruche | Les sites et coopératives ont leur source de vérité dans PostgreSQL (`J1-04`). Référencer par code évite de dupliquer et désynchroniser les métadonnées de site sur 400 ruches, tout en permettant de filtrer/grouper par site instantanément. |

### 1.4 Comparaison avec l'équivalent relationnel (PostgreSQL)

En base relationnelle normalisée (3NF), le même périmètre (`hives`, `inspections`, `measures`) imposerait :

1. **Éclatement des inspections en plusieurs tables** : `inspections` + `observations` (avec de nombreuses colonnes `NULL` selon le type d'observation, ou un modèle EAV / JSONB) + `observation_photos` (relation 1-N).
2. **Coût de reconstruction à la lecture** : consulter une inspection avec ses observations et photos nécessite des `JOIN` multi-tables, alors que MongoDB retourne l'agrégat complet en **une seule lecture disque**.
3. **Évolution du schéma** : ajouter un nouveau type d'observation terrain (ex. `fausse_teigne`, `stress_thermique`, `hausse`) ne nécessite aucune migration `ALTER TABLE` dans MongoDB, tout en restant encadré par JSON Schema (`J2-03`).
4. **En contrepartie**, PostgreSQL + PostGIS reste supérieur pour le **cœur transactionnel et relationnel** (`users`, `sites`, `cooperatives`, `recoltes`) où les contraintes d'intégrité référentielle, les transactions ACID multi-entités et les géométries complexes PostGIS priment.
