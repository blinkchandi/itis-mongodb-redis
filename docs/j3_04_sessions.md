# J3-04 — Sessions Redis et révocation

## Session

Une session est identifiée par un UUID `jti`.

Clé Redis :

```text
session:<jti>
```

Type : hachage.

Champs :

- `jti` ;
- `login` ;
- `expires_at`.

TTL : 900 secondes.

## API

Créer :

```text
POST /sessions
{"login":"aminata.diallo@cacmiel.sn"}
```

Lire :

```text
GET /sessions/:jti
```

Révoquer :

```text
DELETE /sessions/:jti
```

## Cycle de vie

1. l'API génère un UUID ;
2. elle écrit un hachage Redis ;
3. elle applique `EXPIRE` à 900 secondes ;
4. elle retourne le `jti` ;
5. une lecture vérifie que la clé existe ;
6. Redis expire la clé ou une suppression explicite la retire.

Le TTL Redis ne peut pas dépasser le délai du jeton présenté dans `expires_at`. La date doit être recalculée côté serveur à la création.

## Révocation

`DELETE /sessions/:jti` supprime directement la clé.

- après suppression : lecture `404`;
- Redis purge aussi la clé à expiration ;
- aucun objet source n'est placé dans Redis sauf les données minimales nécessaires.
