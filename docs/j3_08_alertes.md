# J3-08 — Alertes Redis Pub/Sub

## Publication

Lorsqu'une inspection est créée avec `etat: "critique"`, l'API publie sur :

```text
alertes:<site>
```

Exemple :

```text
alertes:SN-KOL-01
```

Message publié :

```json
{
  "ruche_id": "RU-0142",
  "inspection_id": "UUID",
  "etat": "critique",
  "date": "2026-12-18T02:30:00Z"
}
```

## Abonnement

Démonstration Redis :

```redis
SUBSCRIBE alertes:SN-KOL-01
```

Puis créer une inspection critique depuis l'API ou Swagger.

## Absence de durabilité

Redis Pub/Sub est éphémère :

- un abonné absent ne reçoit aucun message ;
- le message n'est pas conservé après publication ;
- Redis ne garantit ni reprise, ni accusé de réception ;
- un redémarrage peut perdre tous les événements non écoutés.

Pour une alerte durable, il faut utiliser une file de messages avec accusé de réception ou une source de vérité MongoDB/PostgreSQL avec état de traitement.
