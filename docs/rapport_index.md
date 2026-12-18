Test	            Documents examinés	        Documents retournés	        Temps
Sans index	        À mesurer	                À mesurer	                À mesurer
Avec index	        À mesurer	                À mesurer	                À mesurer


 executionStats: {
    executionSuccess: true,
    nReturned: 3,
    executionTimeMillis: 24,
    totalKeysExamined: 0,
    totalDocsExamined: 10,
    executionStages: 


executionStats: {
    executionSuccess: true,
    nReturned: 3,
    executionTimeMillis: 7,
    totalKeysExamined: 3,
    totalDocsExamined: 3,
    executionStages: {








# Rapport J1-07 — Étude des index MongoDB

## 1. Objectif

L'objectif de ce travail est d'étudier l'influence des index MongoDB sur les performances des requêtes, notamment les index composés, géospatiaux et textuels.

Les tests sont réalisés sur la base de données `queenbee`.

## 2. Environnement de test

- Base de données : `queenbee`
- Collection étudiée : `measures`
- Nombre de mesures disponibles : 10
- Nombre de ruches disponibles : 8
- Version MongoDB : 7.0.50

## 3. Étude de l'index composé

Une première mesure a été effectuée sans index composé sur les champs `ruche_id` et `date`. L'index a ensuite été créé avec la commande :

```javascript
db.measures.createIndex({
  ruche_id: 1,
  date: -1
});
```

La requête utilisée pour les deux mesures est :

```javascript
db.measures.find({
  ruche_id: "RU-0142"
}).sort({
  date: -1
}).explain("executionStats");
```

### Résultats obtenus

| Indicateur | Sans index | Avec index |
|---|---:|---:|
| Stage principal | COLLSCAN + SORT | FETCH + IXSCAN |
| Documents examinés | 10 | 3 |
| Clés d'index examinées | 0 | 3 |
| Documents retournés | 3 | 3 |
| Temps d'exécution | 24 ms | 7 ms |

### Interprétation

Sans index, MongoDB effectue un parcours complet de la collection (`COLLSCAN`) pour retrouver les documents correspondant au filtre. Il effectue ensuite un tri des résultats.

Après la création de l'index composé, MongoDB utilise `IXSCAN` pour retrouver directement les clés correspondantes. Le tri est également pris en charge par l'ordre de l'index.

Le nombre de documents examinés passe de 10 à 3. Le temps mesuré passe de 24 ms à 7 ms.

Ces résultats montrent un gain sur ce jeu de données, même si le faible volume de documents ne permet pas de généraliser les performances observées.

## 4. Index géospatial

Un index géospatial a été créé sur le champ `position` de la collection `hives` :

```javascript
db.hives.createIndex({
  position: "2dsphere"
});
```

L'inspection des documents a révélé plusieurs formats de coordonnées. Certains documents utilisent les propriétés `latitude` et `longitude`, tandis que d'autres utilisent le format GeoJSON `Point`.

Un document ne contient également pas de position.

La recherche géospatiale doit donc être vérifiée sur les documents possédant une position GeoJSON valide.

## 5. Index textuel

Un index textuel a été créé sur le chemin `observations.texte` de la collection `inspections` :

```javascript
db.inspections.createIndex({
  "observations.texte": "text"
});
```

L'inspection des documents montre que le champ `texte` est présent dans certains éléments du tableau `observations`, notamment les observations de type `note`.

Une première recherche avec le mot « maladie » n'a retourné aucun document. Ce résultat s'explique par l'absence de ce mot dans les observations examinées.

Une nouvelle recherche avec des termes réellement présents dans les notes est nécessaire pour confirmer le fonctionnement de l'index.

## 6. Conclusion provisoire

L'étude de l'index composé montre que les index permettent de réduire le nombre de documents examinés lors d'une requête.

L'index géospatial et l'index textuel ont bien été créés. Des tests complémentaires sont nécessaires pour confirmer leur utilisation avec les données existantes.

Enfin, le jeu de données actuel ne contient que 10 mesures et 8 ruches. Un volume plus important, notamment les 100 000 mesures prévues dans les travaux précédents, serait nécessaire pour évaluer plus précisément les performances à grande échelle.