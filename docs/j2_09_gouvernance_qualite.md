# J2-09 — Qualité et traçabilité

## Règles de qualité

Les règles appliquées sont :

- schéma JSON MongoDB sur `measures` et `inspections` ;
- validation Zod dans l'API ;
- rejet des clés commençant par `$` ;
- vérification de l'identifiant de ruche ;
- identification UUID et champ `version` ;
- bornes de température, humidité, poids et niveau varroa.

## Journal des documents refusés

Collection MongoDB : `rejected_documents`.

Chaque rejet contient :

- `occurred_at` ;
- `route` ;
- `method` ;
- `reason` ;
- `payload_hash` ;
- `details` sans texte libre inutile.

Le journal ne conserve pas directement les photos, observations ou données personnelles du document refusé. Il conserve seulement une empreinte SHA-256.

## Champs de traçabilité

Chaque inspection créée par l'API contient :

- `created_at` ;
- `updated_at` ;
- `origine` ;
- `payload_hash` ;
- `version`.

## Test

```powershell
npm.cmd run test-j2-09
```

Le test envoie une inspection invalide à l'API, vérifie `400`, puis confirme qu'une entrée existe dans `rejected_documents`.

## Mesure de qualité

Indicateurs minimaux :

- nombre de documents rejetés ;
- nombre de rejets par raison ;
- pourcentage de rejets par rapport aux écritures ;
- nombre de conflits de version ;
- nombre d'inspections avec champs de traçabilité.
