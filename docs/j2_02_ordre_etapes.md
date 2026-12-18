# J2-02 — Ordre des étapes d'un pipeline

## Comparaison testée

Test sur `measures` pour la ruche `RU-0142` entre le 1er et le 31 mars 2025.

Index composé créé pour le filtrage :

```javascript
db.measures.createIndex(
  { ruche_id: 1, date: -1 },
  { name: "ruche_id_1_date_-1" }
);
```

## Ordre A : `$sort` puis `$match`

```javascript
[
  { $sort: { ruche_id: 1, date: -1 } },
  {
    $match: {
      ruche_id: "RU-0142",
      date: { $gte: ISODate("2025-03-01T00:00:00Z"),
              $lte: ISODate("2025-03-31T23:59:59Z") }
    }
  },
  { $group: { _id: "$ruche_id", nombre: { $sum: 1 } } }
]
```

Dans cette version, les documents peuvent être triés avant que la restriction ne réduise le volume. Même si MongoDB réordonne certaines étapes internes, le pipeline écrit est moins lisible et moins efficace comme conception.

## Ordre B : `$match` puis `$sort`

```javascript
[
  {
    $match: {
      ruche_id: "RU-0142",
      date: { $gte: ISODate("2025-03-01T00:00:00Z"),
              $lte: ISODate("2025-03-31T23:59:59Z") }
    }
  },
  { $sort: { ruche_id: 1, date: -1 } },
  { $group: { _id: "$ruche_id", nombre: { $sum: 1 } } }
]
```

Cette version place le filtre en premier : elle réduit le nombre de documents avant le tri et le regroupement. L'index `{ ruche_id: 1, date: -1 }` peut être utilisé pour l'égalité sur `ruche_id`, puis pour parcourir la plage de `date`.

## Résultats à relever

Rejouer le script puis relever dans `executionStats` :

- `nReturned`
- `totalDocsExamined`
- `totalKeysExamined`
- `executionTimeMillis`
- le stage `IXSCAN`, `COLLSCAN`, `SORT` ou `FETCH`

Le script écrit dans [mongo/j2_02_order_steps.js](/E:/projet/itis-mongodb-redis/mongo/j2_02_order_steps.js) affiche les plans complets des deux ordres.

## Conclusion

Le `$match` doit être placé le plus tôt possible après les contraintes de données naturelles. Cela réduit le volume transmis aux étapes coûteuses. Le `$match` ne doit pas être placé derrière un `$sort` sans justification, et la mesure avec `explain("executionStats")` doit faire foi plutôt qu'une supposition sur l'ordre.

## Résultat observé

Après création de l'index `{ ruche_id: 1, date: -1 }`, les deux pipelines testés présentent un stage `IXSCAN` sur cet index.

Pour RU-0142, les bornes observées sont :

- égalité sur `ruche_id : ["RU-0142", "RU-0142"]`
- plage sur `date`
- mode couvert (`PROJECTION_COVERED`) pour les champs projetés

Cette preuve confirme que le `$match` peut être placé en tête pour utiliser directement l'index et limiter le volume transmis au `$sort` et au `$group`.
