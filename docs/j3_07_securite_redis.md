# J3-07 — Sécurisation Redis

## Configuration

Le conteneur Redis est créé avec `docker-compose.override.yml`.

Le script `redis/init-secure.sh` produit une configuration avec :

- `protected-mode yes` ;
- liaison sur `127.0.0.1` ;
- `requirepass` pour le mot de passe administrateur ;
- utilisateur `default off` ;
- utilisateur applicatif `queenbee_app` limité aux commandes nécessaires ;
- persistance `appendonly yes`.

La configuration Docker reste liée à `127.0.0.1:6379`, donc Redis n'est pas publié sur une interface publique.

## Secrets

Variables locales dans `.env`, ignoré par Git :

- `REDIS_PASSWORD` ;
- `REDIS_APP_PASSWORD` ;
- `REDIS_URI`.

Le dépôt fournit uniquement les noms et des placeholders dans `.env.example`. Aucun mot de passe réel n'est suivi dans Git.

## ACL

L'utilisateur `queenbee_app` peut lire et écrire les structures du TP :

- chaînes ;
- hachages ;
- ensembles triés ;
- listes ;
- compteurs ;
- expiration ;
- informations limitées ;
- scripts Lua nécessaires.

Il n'a pas accès aux commandes administratives comme `FLUSHALL` ou aux commandes de gestion ACL.

## Vérification

Sans authentification :

```text
NOAUTH Authentication required
```

Avec `queenbee_app` :

```text
PING -> PONG
SET/GET -> autorises
FLUSHALL -> NOPERM
```
