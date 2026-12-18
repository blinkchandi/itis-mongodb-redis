# J3-05 — Blocage après cinq échecs

## Compteurs

Deux compteurs sont maintenus dans Redis :

- `echecs:login:<id>`
- `echecs:ip:<id>`

Les identifiants sont des empreintes SHA-256 tronquées afin d'éviter de placer directement le login ou l'adresse IP dans la clé.

Chaque compteur utilise une opération Lua atomique :

```lua
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return count
```

La fenêtre est de 900 secondes.

## Règle

Les cinq premiers échecs peuvent retourner `401`.

- tentative 6 avec le même login : `429`;
- tentative 6 depuis la même adresse IP : `429`;
- réponse `429` avec `retry_after_seconds`.

## Remise à zéro

Après une authentification réussie :

```redis
DEL echecs:login:<id>
DEL echecs:ip:<id>
```

## Atomicité

Lua exécute `INCR` puis `EXPIRE` sans intercalage concurrent. Redis traite le script comme une opération unique.

Le couple compteurs a une fenêtre fixe de 900 secondes à partir du premier échec. Une fenêtre glissante serait plus précise mais demanderait des horodatages ou une structure triée.

## Risques

- blocage abusif d'un compte par des tentatives provenant de plusieurs adresses ;
- blocage partagé lorsque plusieurs utilisateurs passent par la même adresse IP ;
- nécessité d'une authentification MFA ou d'une règle plus fine en production.
