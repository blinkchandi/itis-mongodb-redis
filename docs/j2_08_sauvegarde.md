# J2-08 — Sauvegarde et restauration MongoDB

## Sauvegarde testée

Commande exécutée :

```bash
docker exec queenbee-mongodb mongodump \
  --db queenbee \
  --archive=/tmp/queenbee.backup.archive \
  --gzip
```

## Restauration testée

Base de test remise à zéro :

```bash
docker exec queenbee-mongodb mongosh queenbee_test --quiet --eval "db.dropDatabase()"
```

Restauration avec changement de namespace :

```bash
docker exec queenbee-mongodb mongorestore \
  --nsFrom='queenbee.*' \
  --nsTo='queenbee_test.*' \
  --archive=/tmp/queenbee.backup.archive \
  --gzip \
  --drop
```

## Comptages avant/après

Base source `queenbee` :

| Collection | Documents |
|---|---:|
| hives | 12 |
| inspections | 4 |
| measures | 115 200 |
| users | 8 |

Base restaurée `queenbee_test` :

| Collection | Documents |
|---|---:|
| hives | 12 |
| inspections | 4 |
| measures | 115 200 |
| users | 8 |

Résultat : 115 224 documents restaurés et zéro échec.

Les index des collections ont été restaurés, notamment `{ ruche_id: 1, date: -1 }` sur `measures` et les index cursor sur `inspections`.

## Réplication

Sur un replica set à trois membres, une écriture peut être demandée avec :

```javascript
db.inspections.insertOne(
  document,
  { writeConcern: { w: "majority" } }
)
```

`w: "majority"` attend l'acquittement de la majorité des membres votants. Cela réduit le risque de perte lors d'un basculement, mais n'est pas une garantie absolue : il faut aussi considérer les conditions de journalisation, le basculement et les sauvegardes.

L'environnement Docker du TP est une instance locale unique. Il ne démontre pas une réplication réelle, donc l'objectif est expliqué et sauvegarde/restauration est réellement démontrée.
