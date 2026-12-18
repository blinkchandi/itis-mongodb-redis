# J3-02 — Cache du tableau de bord

## Route

```text
GET /synthese/:site
```

Exemple :

```text
GET /synthese/SN-KOL-01
```

## Cycle cache-aside

1. Lire `synthese:<site>` dans Redis.
2. Si la clé existe, augmenter `cache:synthese:hits` et retourner `source: "redis"`.
3. Sinon, augmenter `cache:synthese:misses`.
4. Essayer un verrou `SET lock:synthese:<site> <uuid> NX PX 5000`.
5. Si le verrou est obtenu, construire la synthèse depuis MongoDB et écrire Redis.
6. Si le verrou est détenu par un autre processus, attendre brièvement puis relire le cache.

## TTL

TTL de 60 à 89 secondes. Cette variation évite que plusieurs clés expirent exactement au même instant et provoquent une avalanche de requêtes MongoDB.

## Invalidation

Lors d'un `POST /inspections`, l'API invalide les clés `synthese:<site>` des ruches concernées.

Résultat testé :

- avant POST : clé présente ;
- après POST : `EXISTS = 0` ;
- appel suivant : le nombre d'inspections est recalculé depuis MongoDB.

## Protection contre l'avalanche

- verrou Redis avec identifiant de propriétaire ;
- suppression du verrou uniquement si l'identifiant courant correspond encore au propriétaire ;
- TTL variable ;
- délai court de relecture si la génération est concurrente.

## Résultat mesuré

Test sur `SN-KOL-01` :

| Appel | Source | Nombre d'inspections | Nombre de mesures |
|---|---|---:|---:|
| Premier | MongoDB | 1 | 19200 |
| Second | Redis | 1 | 19200 |
| Après POST | MongoDB | 2 | 19200 |

Compteurs vérifiés : 1 hit, 1 miss. TTL observé : 64 secondes.
