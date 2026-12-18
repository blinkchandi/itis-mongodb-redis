# Récapitulatif des travaux réalisés — J1 à J2

## Environnement Docker

Le dépôt utilise Docker Compose pour démarrer MongoDB, Redis et PostgreSQL/PostGIS.

Services démarrés :

| Service | Conteneur | Port hôte |
|---|---|---|
| MongoDB | `queenbee-mongodb` | `127.0.0.1:27017` |
| Redis | `queenbee-redis` | `127.0.0.1:6379` |
| PostgreSQL/PostGIS | `queenbee-postgres` | `127.0.0.1:5433` |

Le port PostgreSQL est publié sur `5433` pour éviter un conflit avec un éventuel autre PostgreSQL utilisant déjà `5432` sur Windows.

Le service ponctuel `mongodb-seed` utilise l'image Python 3.12, installe PyMongo et lance `scripts/generate-measures.py`. Son état `Exited (0)` signifie que la génération est terminée avec succès. Ce n'est pas une erreur : les services persistants MongoDB, Redis et PostgreSQL restent actifs.

## J1-04 — Choix du stockage

Décision documentée dans [j1_04_decision_stockage.md](j1_04_decision_stockage.md).

| Concept | Stockage retenu |
|---|---|
| Utilisateurs | PostgreSQL |
| Ruches | PostgreSQL/PostGIS |
| Sites | PostgreSQL/PostGIS |
| Mesures | MongoDB |
| Inspections | MongoDB |
| Récoltes | PostgreSQL |
| Alertes | Redis |

PostgreSQL/PostGIS conserve les données métier reliées et géographiques. MongoDB conserve les relevés volumineux et les inspections dont la structure est variable. Redis garde les données temporaires, rapides à reconstruire ou diffusées en temps réel.

Redis n'est jamais source de vérité.

## J1-06 — Jeu volumineux

Le script `scripts/generate-measures.py` charge et génère les mesures selon une cadence de 96 relevés par ruche et par jour.

Résultat vérifié :

- 12 ruches importées
- 115 200 mesures présentes
- aucun doublon ajouté lors des relances
- champs utilisés : `ruche_id`, `date`, `temperature`, `humidite`, `poids_kg`

## J2-01 — Trois pipelines d'agrégation

Script : [mongo/pipelines_j2.js](../mongo/pipelines_j2.js).  
Résultats : [j2_01_resultats.md](j2_01_resultats.md).

### Moyennes par ruche et par jour

Le pipeline :

1. filtre les mesures avec `$match`;
2. extrait le jour avec `$dateToString`;
3. regroupe avec `$group`;
4. calcule les moyennes avec `$avg`;
5. compte les relevés avec `$sum`;
6. trie les résultats avec `$sort`.

Résultat obtenu : 1 211 groupes ruche/jour.

### Ruches sans inspection depuis 30 jours

Le pipeline utilise `$lookup` pour joindre les inspections à chaque ruche. `$$NOW` fournit la date courante et `$dateSubtract` construit la limite des 30 derniers jours. `$match` conserve uniquement les ruches dont le tableau d'inspections récentes est vide.

Avec le jeu fourni, toutes les 12 ruches sont retournées : les inspections disponibles sont anciennes.

### Rapport par site

Le pipeline regroupe les ruches par `site`, compte les ruches totales avec `$sum`, compte les ruches actives avec `$cond`, puis calcule les ruches inactives.

## J2-02 — Ordre des étapes

Script : [mongo/j2_02_order_steps.js](../mongo/j2_02_order_steps.js).  
Rapport : [j2_02_ordre_etapes.md](j2_02_ordre_etapes.md).

Nous avons créé l'index composé :

```javascript
db.measures.createIndex(
  { ruche_id: 1, date: -1 },
  { name: "ruche_id_1_date_-1" }
);
```

Ordre recommandé :

```javascript
[
  { $match: { ruche_id: "RU-0142" } },
  { $sort: { ruche_id: 1, date: -1 } },
  { $group: { _id: "$ruche_id", nombre: { $sum: 1 } } }
]
```

Le `$match` doit précéder les étapes coûteuses afin de réduire le volume avant le tri et le regroupement. Les plans testés utilisent `IXSCAN` sur l'index composé.

## J2-03 — Validation JSON Schema

Les validateurs ont été appliqués sur `measures` et `inspections` avec `collMod`, `validationLevel: strict` et `validationAction: error`.

- `measures` exige `ruche_id`, `date` et `temperature`, puis contrôle les bornes ;
- `inspections` exige `ruche_id`, `date`, `etat` et `observations` ;
- les insertions invalides retournent le code MongoDB `121`;
- aucun document de test invalide n'est conservé.

## J2-04/J2-05 — API Node.js, injection et Swagger

Une API Express utilise le pilote MongoDB natif avec un seul client partagé.

- Swagger UI : `http://127.0.0.1:3000/docs`
- OpenAPI : `http://127.0.0.1:3000/openapi.json`
- routes d'inspection : création, consultation et pagination ;
- une entrée `{ "$ne": null }` est rejetée en `400`;
- la route d'exercice vulnérable existe uniquement avec `J2_EXERCISE_INSECURE=true`.

Résultats automatisés :

- création `201`;
- rejeu `200`;
- conflit `409`;
- consultation/pagination `200`.

## J2-06 — Saisies hors connexion

Chaque saisie utilise un UUID `_id`, un champ `version` et une empreinte `payload_hash`.

La règle retenue est l'arbitrage manuel :

- un rejeu strictement identique est idempotent ;
- une autre version ou un autre contenu déclenche `409`;
- le document accepté reste conservé ;
- le coordinateur arbitre les saisies concurrentes différentes.

Le scénario concurrent testé produit `201/409`.

## J2-07 — Pagination par curseur

La pagination utilise `(date, _id)` et les index :

- `{ ruche_id: 1, date: -1, _id: -1 }`;
- `{ date: -1, _id: -1 }`.

La mesure montre `IXSCAN` pour le curseur. `skip(100)` apparaît comme `SKIP` après `IXSCAN`, donc son coût augmente avec la profondeur de la page.

## J2-08 — Sauvegarde et restauration

Une sauvegarde compressée de `queenbee` a été restaurée dans `queenbee_test`.

Comptages validés :

- hives : 12 ;
- inspections : 4 ;
- measures : 115 200 ;
- users : 8.

Résultat : 115 224 documents restaurés, zéro échec.

Sur un replica set futur, `w: "majority"` attend l'acquittement de la majorité des membres. Docker reste ici une instance locale unique.

## J2-09 — Qualité et traçabilité

La collection `rejected_documents` journalise les échecs avec :

- date ;
- méthode ;
- route ;
- raison ;
- empreinte du contenu ;
- détails minimisés.

Les inspections portent `created_at`, `updated_at`, `origine`, `payload_hash` et `version`.
