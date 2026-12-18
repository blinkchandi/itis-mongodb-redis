# J2-03 — Validation de schéma JSON

## Script

Le script [mongo/j2_03_validation.js](../mongo/j2_03_validation.js) applique les validateurs aux collections existantes avec `collMod`.

Les options utilisées sont :

- `validationLevel: "strict"` : tous les documents insérés ou remplacés doivent respecter le schéma ;
- `validationAction: "error"` : MongoDB refuse l'opération invalide ;
- les contrôles sont appliqués uniquement aux écritures nouvelles ou mises à jour.

## Collection `measures`

Champs obligatoires :

- `ruche_id` : chaîne non vide ;
- `date` : date BSON ;
- `temperature` : nombre entre -20 °C et 70 °C ;
- `humidite` : nombre entre 0 % et 100 %, si présent ;
- `poids_kg` : nombre strictement positif, si présent (`minimum: 0` avec `exclusiveMinimum: true`).

Document invalide testé :

```javascript
{
  ruche_id: "RU-TEST",
  date: new Date(),
  temperature: 500,
  humidite: 65,
  poids_kg: 25
}
```

La température dépasse la borne maximale de 70 °C. MongoDB doit retourner une erreur de validation avec le code `121`.

## Collection `inspections`

Champs obligatoires :

- `ruche_id` : chaîne non vide ;
- `date` : date BSON ;
- `etat` : enum limité à `excellent`, `bon`, `moyen`, `faible` ou `critique` ;
- `observations` : tableau contenant au moins une observation.

Chaque observation contient obligatoirement un `type`. Les propriétés optionnelles `etat`, `niveau`, `photos` et `texte` sont typées.

Document invalide testé :

```javascript
{
  ruche_id: "RU-TEST",
  date: "2025-03-14",
  etat: "etat-inconnu",
  observations: []
}
```

L'insertion est rejetée pour plusieurs raisons : `date` est une chaîne, `etat` n'est pas dans l'enum et `observations` est vide.

## Résultats observés

Les deux `collMod` retournent `{ ok: 1 }`.

- mesure avec `temperature: 500` : rejetée avec le code `121`;
- inspection avec une date chaîne, un état hors enum et un tableau vide : rejetée avec le code `121`;
- aucun document de test portant `ruche_id: "RU-TEST"` ne doit être conservé.

## Contexte qualité

Le schéma MongoDB constitue une deuxième défense après les contrôles applicatifs.

- MongoDB protège l'intégrité des données directement stockées.
- L'API devra aussi rejeter les entrées invalides avant l'envoi à MongoDB.
- Aucun document de test invalide ne doit rester en base.
