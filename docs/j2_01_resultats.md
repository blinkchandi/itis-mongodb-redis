# J2-01 — Résultats des pipelines d'agrégation

## Jeu exécuté

- 12 documents dans `hives`
- 4 documents dans `inspections`
- 115 200 documents dans `measures`
- Les dates de `inspections` ont été normalisées en BSON Date avant les calculs.

## (a) Moyennes par ruche et par jour

Le pipeline utilise `$match`, `$group`, `$dateToString` et `$sort`.

Exemple obtenu :

```text
{
  _id: { ruche_id: "RU-0211", jour: "2025-03-01" },
  temperature_moyenne: 39.19895833333333,
  humidite_moyenne: 48.47083333333333,
  poids_moyen: 18.252395833333335,
  nombre_mesures: 96
}
```

Chaque jour contient normalement 96 relevés par ruche. La ruche `RU-0211` montre une température moyenne plus élevée que les autres ruches du jour.
Le pipeline exécuté retourne **1 211 groupes ruche/jour** au total.

## (b) Ruches sans inspection depuis 30 jours

Le pipeline utilise `$lookup`, `$expr`, `$$NOW`, `$dateSubtract`, `$match` sur un tableau vide et `$project`.

Résultat : les 12 ruches sont retournées avec leur `code`, `site`, `espece` et `actif`. Les inspections du jeu initial sont toutes antérieures à plus de 30 jours par rapport à la date courante du moteur, donc aucune inspection récente ne correspond.

Limite du jeu : aucune ruche n'a d'inspection après juin 2025. Pour rendre le test plus proche d'une situation opérationnelle, il faudra ajouter des inspections récentes lors du scénario J2.

## (c) Rapport par site

Exemples significatifs :

| Site | Ruches | Ruches actives | Ruches inactives |
|---|---:|---:|---:|
| CM-ADA-01 | 2 | 2 | 0 |
| SN-KOL-01 | 2 | 2 | 0 |
| SN-ZIG-01 | 2 | 1 | 1 |
| CI-GBE-01 | 1 | 1 | 0 |
| CI-HAM-01 | 1 | 1 | 0 |
| CI-POR-01 | 1 | 1 | 0 |

Le pipeline compte correctement les ruches actives avec `$cond` et calcule les ruches inactives par soustraction.

## Option — Niveau moyen de varroa

Le pipeline utilise `$unwind`, `$match`, `$group` et `$sort`.

Résultat actuel :

```text
{ _id: "RU-0142", niveau_moyen: 1, nombre_observations: 1 }
```

Une seule observation varroa existe dans le jeu initial. Ce résultat ne permet pas de conclure sur une tendance générale.

## Commande de reproduction

```bash
Get-Content -Raw mongo/pipelines_j2.js |
  docker exec -i queenbee-mongodb mongosh queenbee --quiet
```
