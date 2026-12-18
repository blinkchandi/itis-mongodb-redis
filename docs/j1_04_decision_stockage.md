# J1-04 — Décision de stockage des concepts QueenBee

## Synthèse

PostgreSQL/PostGIS est conservé pour les données métier fortement reliées et géographiques. MongoDB porte les données d'activité à volume élevé ou à structure variable. Redis est réservé aux données éphémères, rapides à reconstruire et directement utiles à l'application.

| Concept | Choix | Justification principale | Volume / fréquence | Structure / relations | Rôle en cas de perte |
|---|---|---|---|---|---|
| Utilisateurs | PostgreSQL | Cohérence forte pour l'identité, les rôles et les relations aux coopératives | Faible volume, lectures/modifications occasionnelles | Structure stable, relations fortes, contraintes d'unicité | Source de vérité |
| Ruches | PostgreSQL + PostGIS | Cœur du modèle, géométrie/position liée aux sites et aux récoltes | Volume limité, lectures fréquentes | Données reliées, mises à jour centralisées | Source de vérité |
| Sites | PostgreSQL + PostGIS | Sites, coopératives et zones géographiques sont stables et fortement liés | Volume limité, lectures fréquentes | Relations multiples, géométrie complexe | Source de vérité |
| Mesures | MongoDB | Séries temporelles volumineuses écrites fréquemment, sur 400 ruches | 96 relevés/ruche/jour : environ 115 200 pour le jeu de test | Documents homogènes, historique consulté par ruche ou période | Source de vérité du TP pour les relevés |
| Inspections | MongoDB | Capture hors connexion, synchronisation idempotente et observations polymorphes | Volume moyen, écritures par événement, lectures par ruche | Observations et photos lus comme un agrégat | Source de vérité du TP pour les inspections |
| Récoltes | PostgreSQL | Liées aux ruches, aux sites, aux apiculteurs et aux périodes | Volume limité à moyen, agrégations métier | Relations fortes, contraintes et calculs transactionnels | Source de vérité |
| Alertes | Redis | Diffusion rapide aux services connectés et compteurs temporaires | Volume variable, accès immédiat, courte durée | Messages/pub-sub, listes, compteurs éphémères | Jamais source de vérité ; reconstruites depuis MongoDB/PostgreSQL |

## Décisions de modélisation

- **Utilisateurs, ruches, sites et récoltes** restent dans PostgreSQL/PostGIS. Ces données servent de socle relationnel et bénéficient des clés étrangères, des contraintes, des transactions et de PostGIS.
- **Mesures** sont stockées dans MongoDB avec un document par relevé. Ce modèle correspond au volume IoT, aux écritures simples et aux index composés par ruche et date.
- **Inspections** sont stockées dans MongoDB avec les observations imbriquées. La synchronisation hors connexion peut écrire un agrégat complet et conserver un `_id` UUID choisi par le client.
- **Alertes** sont publiées dans Redis pour une diffusion immédiate. Elles ne constituent pas un historique durable : une alerte durable devra être conservée dans la base source appropriée.
- **MongoDB doit référencer les sites et les ruches par identifiant** dans les données du TP. L'identifiant doit être résolu dans PostgreSQL/PostGIS plutôt que dupliqué avec toutes les métadonnées du site.

## Justification orale

Le choix n'est pas "MongoDB partout" : PostgreSQL/PostGIS reste la source de vérité du cœur métier et géospatial. MongoDB apporte un gain réel pour l'écriture et la consultation de grands historiques de relevés ainsi que pour les inspections hors connexion avec des observations variables. Redis apporte un gain réel sur les accès temporaires, les sessions, les compteurs et la diffusion d'alertes, mais ne conserve jamais les données de référence.
