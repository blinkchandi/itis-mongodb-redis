# J2-07 — Pagination robuste par curseur

## Curseur choisi

Le curseur utilise les deux champs triés `(date, _id)` :

- `date` départage les documents anciens et récents ;
- `_id` départage les documents ayant exactement la même date.

Requête suivante :

```javascript
{
  ruche_id: "RU-0142",
  $or: [
    { date: { $lt: derniereDate } },
    { date: derniereDate, _id: { $lt: dernierId } }
  ]
}
```

Tri correspondant :

```javascript
.sort({ date: -1, _id: -1 })
.limit(20)
```

## Index

Index global exigé :

```javascript
db.inspections.createIndex({ date: -1, _id: -1 });
```

Index supplémentaire utile à la route API par ruche :

```javascript
db.inspections.createIndex({ ruche_id: 1, date: -1, _id: -1 });
```

## Pourquoi éviter `skip`

`skip(n)` doit parcourir ou compter les documents précédents avant de retourner la page suivante. Sur un volume élevé, le coût augmente avec la profondeur de la page.

Le curseur reprend directement après le dernier couple `(date, _id)` déjà vu. Il évite les sauts arbitraires et reste stable si des inspections sont ajoutées ou supprimées entre deux pages.

## API

`GET /ruches/:id/inspections` accepte :

- `limit` ;
- `date` ;
- `cursor_id`.

Réponse :

```json
{
  "data": [],
  "nextCursor": {
    "date": "2025-03-14T09:00:00Z",
    "cursor_id": "..."
  }
}
```

## Vérification

Exécuter :

```powershell
Get-Content -Raw mongo/j2_07_cursor.js |
  docker exec -i queenbee-mongodb mongosh queenbee --quiet
```

Dans `executionStats`, relever `stage`, `nReturned`, `totalDocsExamined`, `totalKeysExamined` et `executionTimeMillis`.

Résultat mesuré sur le jeu du TP :

| Méthode | Stage principal | `nReturned` | Clés examinées | Documents examinés | Temps |
|---|---|---:|---:|---:|---:|
| Curseur `(date, _id)` | `IXSCAN` puis `LIMIT/FETCH` | 1 | 1 | 1 | 18 ms |
| `skip(100)` | `SKIP` puis `IXSCAN` | 0 | 1 | 0 | 0 ms |

Le petit volume explique que les temps peuvent être égaux ou très faibles. La preuve structurale reste importante : le curseur démarre sur l'index près du dernier couple vu, tandis que `skip` doit parcourir les premières positions puis sauter 100.
