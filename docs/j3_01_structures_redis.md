# J3-01 — Structures Redis QueenBee

## Convention de nommage

Toutes les clés utilisent un préfixe métier suivi d'un identifiant stable.

| Clé | Type Redis | Durée de vie | Rôle |
|---|---|---:|---|
| `ruche:last:<code>` | Hachage | 3600 s | Dernier état connu d'une ruche |
| `ruche:risques` | Ensemble trié | 300 s | Classement des ruches par niveau de risque |
| `visites:file` | Liste | 86400 s | File FIFO des visites à planifier |

## Dernier état d'une ruche

Chaque clé représente une ruche :

```redis
HSET ruche:last:RU-0211 ruche_id RU-0211 etat critique temperature 39.2 date 2026-12-18T01:30:00Z
EXPIRE ruche:last:RU-0211 3600
HGETALL ruche:last:RU-0211
```

Le hachage permet de lire plusieurs champs liés sans stocker une chaîne JSON dupliquée. Redis reste une copie temporaire et reconstruisible ; MongoDB reste la source durable des inspections et mesures.

## Classement des ruches par risque

```redis
ZADD ruche:risques 91 RU-0211 72 RU-0142 55 RU-0401
EXPIRE ruche:risques 300
ZREVRANGE ruche:risques 0 2 WITHSCORES
```

Le score représente le niveau de risque. `ZREVRANGE` retourne les ruches les plus risquées en premier.

La durée de vie courte garantit qu'un classement doit être recalculé régulièrement à partir des données sources.

## File simple

```redis
RPUSH visites:file RU-0211 RU-0142 RU-0401
EXPIRE visites:file 86400
LPOP visites:file
```

`RPUSH` ajoute à droite et `LPOP` retire à gauche : FIFO.

Cette liste est une file pédagogique simple. Elle ne fournit pas les garanties avancées d'un gestionnaire de tâches durable.

## Validation

Résultat attendu :

- `TYPE ruche:last:RU-0211` = `hash`
- `TYPE ruche:risques` = `zset`
- `TYPE visites:file` = `list`
- `TTL` positif pour chaque clé
- `ZREVRANGE` place `RU-0211` avant `RU-0142`

Les clés peuvent être supprimées ou expirées sans perte des données sources.
