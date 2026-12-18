# J2-06 — Saisies hors connexion

## Identifiant client

Chaque saisie utilise un `_id` UUID v4. Si le client ne fournit aucun `_id`, l'API en génère un.

L'UUID permet :

- d'évoyer la saisie plusieurs fois sans créer de doublon ;
- de distinguer deux synchronisations concurrentes ;
- de rejouer une saisie après une coupure réseau.

## Idempotence

L'écriture utilise MongoDB avec `$setOnInsert` dans `POST /inspections`.

Premier envoi :

- `_id` absent ;
- `$setOnInsert` crée le document ;
- réponse `201`.

Rejeu du même contenu :

- `_id` déjà présent ;
- même `payload_hash`, même `version` ;
- aucune écriture ;
- réponse `200`.

## Conflit

Un champ `version` est porté dans chaque document.

Deux catégories de conflit sont détectées :

1. une même `_id` avec une autre `version`;
2. une même `_id` et même `version`, mais un contenu différent.

Dans les deux cas, l'API retourne `409`.

## Règle de résolution retenue

Règle choisie : **arbitrage manuel**.

- un rejeu strictement identique reste idempotent ;
- une saisie concurrente différente déclenche un conflit ;
- l'application ne choisit pas automatiquement la dernière écriture ;
- le serveur conserve le premier document accepté ;
- un coordinateur doit arbitrer et publier une nouvelle version.

Cette règle évite de perdre silencieusement une observation terrain.

## Champ de traçabilité

Le document créé contient :

- `created_at` ;
- `updated_at` ;
- `origine: "api"` ;
- `payload_hash` ;
- `version`.

## Scénario concurrent

Exécuter avec l'API démarrée :

```powershell
npm.cmd run test-j2-06
```

Le test envoie simultanément deux corps portant le même UUID. Il vérifie ensuite le rejeu et un changement de version. Le document de test est supprimé à la fin.
