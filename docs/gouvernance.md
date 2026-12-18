# Fiche de gouvernance des données - QueenBee

## 1. Catalogue

| Objet | Source de vérité | Usage | Responsable proposé |
|---|---|---|---|
| utilisateurs | PostgreSQL | identité, rôles, accès | Responsable API |
| ruches | PostgreSQL/PostGIS | référentiel métier et géospatial | Architecte données |
| sites | PostgreSQL/PostGIS | coopératives, climat, localisation | Architecte données |
| mesures | MongoDB | séries capteurs | Responsable API |
| inspections | MongoDB | observations terrain | Responsable API |
| récoltes | PostgreSQL | production apicole | Architecte données |
| alertes | MongoDB puis Redis pour diffusion | incidents et notifications | Responsable Redis |

Clés Redis cataloguees :

- `synthese:<site>` : synthèse temporaire ;
- `session:<jti>` : session courte ;
- `echecs:login:<empreinte>` : compteur d'échecs ;
- `echecs:ip:<empreinte>` : compteur d'échecs ;
- `debit:ip:<empreinte>:<minute>` : compteur de débit ;
- `alertes:<site>` : canal Pub/Sub éphémère.

## 2. Classification

- **Sensible** : position GPS des ruches, observations terrain, photos ;
- **Personnelle** : identité, email et rôle des utilisateurs ;
- **Interne** : mesures capteurs agrégées ;
- **Temporaire** : clés Redis, sessions, compteurs ;
- **Public** : aucune donnée personnelle ne doit être publiée.

Exemples :

- position GPS d'une ruche : localisation potentiellement utilisable pour le vol ;
- photo d'inspection : peut contenir des personnes ou des éléments identifiants ;
- nom/prénom/email : donnée personnelle ;
- températures moyennes agrégées : données internes à faible identité.

## 3. Qualité

MongoDB applique des JSON Schema stricts sur `measures` et `inspections`.

Règles principales :

- types BSON vérifiés ;
- `temperature` entre -20 et 70 °C ;
- `humidite` entre 0 et 100 ;
- `poids_kg` strictement positif ;
- inspection avec UUID, état enuméré et observations non vides.

L'API applique Zod avant MongoDB, rejette les clés commençant par `$` et journalise les documents refusés dans `rejected_documents`.

Mesure :

- nombre de rejets ;
- rejets par raison ;
- conflits de version ;
- pourcentage d'écritures refusées.

## 4. Traçabilité

Les inspections MongoDB portent :

- `created_at` ;
- `updated_at` ;
- `origine` ;
- `payload_hash` ;
- `version`.

Le journal `rejected_documents` conserve la date, la route, la raison, la méthode et une empreinte du contenu. Il ne conserve pas le contenu personnel intégral refusé.

Les journaux doivent être conservés selon une durée à définir par le responsable métier.

## 5. Accès et sécurité

MongoDB utilise un accès local pendant le TP. En production, il faut créer des comptes dédiés avec droits limités aux opérations nécessaires.

Redis :

- accès local sur `127.0.0.1:6379` ;
- mot de passe via `.env` ;
- utilisateur ACL `queenbee_app` ;
- commandes administratives interdites ;
- utilisateur `default off`.

Les secrets ne sont pas suivis dans Git :

- `.env` est ignoré ;
- `.env.example` ne contient que des placeholders.

Les mots de passe utilisateurs sont stockés sous forme `salt:hash scrypt`, jamais en clair.

## 6. Cycle de vie et rétention

Durées Redis :

- synthèse : 60-89 secondes ;
- état ruche : 3600 secondes ;
- classement risque : 300 secondes ;
- file visites : 86400 secondes ;
- session : 900 secondes ;
- compteurs d'échecs : 900 secondes ;
- compteurs de débit : une minute plus expiration de sécurité.

MongoDB conserve les mesures et inspections selon la politique métier. Une politique de suppression/archivage doit être définie après validation du besoin légal et opérationnel.

Redis peut être supprimé sans perte de données source.

## 7. Conformité et souveraineté

Le cadre applicable dépend des pays hôtes et de l'établissement :

- Sénégal ;
- Côte d'Ivoire ;
- Cameroun ;
- règles de l'établissement ITIS ;
- cadre RGPD à identifier selon les personnes concernées.

À vérifier avec un référent juridique/DPO :

- consentement ou base légale ;
- finalité du traitement ;
- durée de conservation ;
- localisation des données ;
- droits d'accès, rectification et suppression ;
- transmission éventuelle hors pays hôte.

La position GPS et les photos doivent être minimisées. Les clés Redis ne contiennent ni mot de passe ni donnée personnelle brute.

## 8. Continuité

Source de vérité :

- PostgreSQL pour utilisateurs, ruches, sites, récoltes ;
- MongoDB pour inspections et mesures ;
- Redis uniquement comme accélérateur ou état temporaire.

Sauvegarde :

- `mongodump` avec archive gzip ;
- restauration dans une base de test ;
- 115 224 documents ont été restaurés sans échec.

En cas d'incident Redis :

- perdre les sessions, compteurs, cache et classement ;
- reconstruire depuis MongoDB/PostgreSQL ;
- ne pas considérer une alerte Pub/Sub perdue comme durable.

Objectif de perte acceptable à définir : probablement un objectif court pour Redis, plus strict pour MongoDB/PostgreSQL.

## 9. Responsabilités

| Responsabilité | Proposition |
|---|---|
| Modèle MongoDB | Architecte données |
| API et intégrité | Responsable API |
| Redis et performances | Responsable Redis |
| Dictionnaire et gouvernance | Responsable gouvernance |

Les responsabilités tournent librement dans le groupe. Toute modification doit être visible dans Git avec des commits identifiables.

## 10. Décisions et limites

Décisions importantes :

1. MongoDB porte les inspections polymorphes et les mesures volumineuses ;
2. Redis porte le cache, les compteurs, les sessions et les alertes éphémères ;
3. PostgreSQL/PostGIS reste le socle relationnel et géospatial.

Limites acceptées :

- Redis n'est pas une source durable ;
- l'environnement Docker est local et non hautement disponible ;
- les pays hôtes et la base juridique doivent être confirmés ;
- la réplication n'est pas démontrée sur ce Docker simple ;
- la politique de rétention finale reste à valider.
