# J3-03 — Mesure du gain Redis

## Méthode

Série de 100 requêtes identiques vers `/synthese/SN-KOL-01`.

Deux modes :

1. sans cache : `/synthese/SN-KOL-01?cache=false`;
2. avec cache : `/synthese/SN-KOL-01`.

Avant chaque série, la clé `synthese:SN-KOL-01` et les compteurs applicatifs sont supprimés.

Avec cache :

- premier appel : miss et construction MongoDB ;
- appels suivants : hits Redis ;
- temps moyen sur les 100 appels.

Sans cache :

- 100 constructions depuis MongoDB ;
- aucune écriture ni lecture du cache.

## Mesure

Le script est exécuté avec :

```powershell
npm.cmd run test-j3-03
```

Résultat à relever dans la sortie :

- temps moyen sans cache ;
- temps moyen avec cache ;
- hit rate applicatif ;
- requêtes MongoDB estimées ;
- `keyspace_hits` et `keyspace_misses` de `INFO stats`.

## Lecture honnête

L'amélioration dépend du volume calculé MongoDB, de la latence réseau locale, du TTL et du nombre de clients concurrents.

Sur ce Docker local, 20 000 mesures peuvent être sélectionnées puis agrégées pour chaque construction sans cache. Le gain doit être interprété avec les temps réels obtenus sur ce poste.

## Résultats obtenus

| Série | Temps moyen |
|---|---:|
| 100 requêtes sans cache | 75,82 ms |
| 100 requêtes avec cache | 5,34 ms |

Résultat applicatif :

- hit rate : 99 % ;
- compteurs applicatifs : 99 hits / 1 miss ;
- requêtes MongoDB estimées : 100 sans cache, 1 avec cache ;
- `INFO stats` Redis pendant le test : 122 `keyspace_hits`, 6 `keyspace_misses`.

Le gain moyen observé est d'environ 14,2 fois : `75,82 / 5,34`.

Limites :

- MongoDB et Redis tournent sur le même poste ;
- le réseau est local ;
- `75,82 ms` est une moyenne HTTP locale ;
- cette série est indicative et doit être répétée plusieurs fois pour une moyenne stable ;
- aucune charge concurrente externe n'est appliquée.
