# Fiche de gouvernance des données — QueenBee

> **Références cahier des charges :** Chapitre 7 (`J3-09`), `J1-08`, `J2-09`, `J3-07`  
> **Dictionnaire détaillé :** [docs/dictionnaire.md](./dictionnaire.md)  
> **Principe directeur :** *Redis n'est jamais la source de vérité, et une donnée n'entre dans une base (ou dans un cache) que si on sait la décrire, la classer, la protéger, la tracer et décider combien de temps on la garde.*

---

## 1. Catalogue

Le détail exhaustif des champs, types JSON/BSON, exemples et sources **100 % publiques** (FAOSTAT, DAPSA, MINEPIA, ANADER, etc.) est documenté dans le dictionnaire de données : **[docs/dictionnaire.md](./dictionnaire.md)**.

### Collections et objets métier

| Objet / Collection | Stockage (Source de vérité) | Format | Usage | Responsable |
|---|---|---|---|---|
| `utilisateurs` | PostgreSQL *(copie de test `users`)* | JSON / SQL | Identité, rôles, accès et authentification | Responsable API |
| `ruches` (`hives`) | PostgreSQL + PostGIS *(copie MongoDB)* | JSON / BSON | Référentiel métier et localisation GeoJSON | Architecte données |
| `sites` | PostgreSQL + PostGIS | JSON / SQL | Bassins apicoles, coopératives, profils climatiques | Architecte données |
| `measures` | **MongoDB** (`queenbee.measures`) | JSON / BSON | Séries temporelles IoT (115 200 mesures générées) | Architecte données |
| `inspections` | **MongoDB** (`queenbee.inspections`) | JSON / BSON | Visites terrain hors connexion, observations et photos | Responsable API |
| `rejected_documents` | **MongoDB** (`queenbee.rejected_documents`) | JSON / BSON | Journal d'audit anonymisé (SHA-256) des documents refusés | Responsable gouvernance |
| `récoltes` | PostgreSQL | JSON / SQL | Suivi de la production apicole | Architecte données |
| `alertes` | MongoDB + Redis Pub/Sub | JSON | Incidents critiques et diffusion temps réel | Responsable Redis |

### Clés et canaux Redis catalogués *(renvoi : [docs/dictionnaire.md §5](./dictionnaire.md))*

| Motif de clé / Canal | Type Redis | Rôle |
|---|---|---|
| `synthese:<site>` | `String` (JSON) | Cache-aside du tableau de bord « rapport par site » (`J3-02`) |
| `lock:synthese:<site>` | `String` (UUID) | Verrou distribué anti-avalanche de requêtes (`J3-02`) |
| `cache:synthese:hits` / `misses` | `String` (compteur) | Mesure applicative du taux de succès du cache (`J3-03`) |
| `ruche:last:<code>` | `Hash` | Dernier état connu d'une ruche (`J3-01`) |
| `ruche:risques` | `Sorted Set` | Classement des ruches par score de risque (`J3-01`) |
| `visites:file` | `List` | File FIFO simple des visites à planifier (`J3-01`) |
| `session:<jti>` | `Hash` | Session applicative révocable par identifiant `jti` (`J3-04`) |
| `echecs:login:<empreinte>` / `echecs:ip:<empreinte>` | `String` (compteur Lua) | Blocage après 5 échecs d'authentification (`J3-05`, `UC-T01`) |
| `debit:ip:<empreinte>:<minute-unix>` | `String` (compteur) | Limitation de débit 60 req/min/IP (`J3-06`) |
| `alertes:<site>` | `Pub/Sub` | Canal éphémère de diffusion des alertes critiques (`J3-08`) |

---

## 2. Classification

| Niveau | Données concernées | Justification |
|---|---|---|
| **Publique** | Sources documentaires (FAOSTAT, DAPSA, MINEPIA, ANADER), espèces d'abeilles (`espece`), types de ruches, statistiques agrégées publiques. | Données issues de références 100 % publiques, sans risque d'identification ni d'atteinte matérielle. |
| **Interne** | Mesures capteurs (`temperature`, `humidite`, `poids_kg`), codes métier (`RU-*`, `SN-*`), état sanitaire, champs d'audit (`created_at`, `payload_hash`), synthèses par site. | Données opérationnelles utiles au suivi apicole mais réservées aux utilisateurs authentifiés de la plateforme. |
| **Sensible** | **Position GPS exacte des ruches** (`hives.position`), **photos d'inspection** (`observations[].photos`), jetons/sessions (`session:<jti>`), compteurs d'échecs (`echecs:*`). | La localisation GPS précise expose les ruchers au **vol de ruches** ; les photos peuvent révéler des lieux privés ou des métadonnées EXIF ; les jetons donnent accès à l'API. |
| **Personnelle** | Identité (nom, prénom, email) et rôle des apiculteurs/utilisateurs (`users`), adresses IP sources, photos comportant des visages. | Données permettant d'identifier directement ou indirectement une personne physique (soumises à minimisation et cadre légal). |

**Exemples justifiés :**
1. **Position GPS d'une ruche (`Sensible`)** : une coordonnée exacte divulguée facilite le vol de colonies ou de matériel apicole sur le terrain.
2. **Photo d'inspection (`Sensible / Personnelle`)** : peut contenir des métadonnées GPS (EXIF), des personnes identifiables ou l'environnement exact du rucher.
3. **Nom, prénom, email (`Personnelle`)** : identifie directement les bénéficiaires et coopérateurs ; ne doit jamais apparaître en clair dans les clés Redis ni dans les journaux d'erreurs.
4. **Températures et poids mesurés (`Interne`)** : séries techniques à faible risque d'identification directe, mais réservées à l'usage métier interne.

---

## 3. Qualité

### Règles appliquées et emplacement dans le code

| Règle de qualité | Où elle est codée | Effet |
|---|---|---|
| **Schéma JSON MongoDB (`collMod`)** sur `measures` et `inspections` | `mongo/j2_03_validation.js` | Vérifie les types BSON, `temperature` ∈ `[-20, 70]` °C, `humidite` ∈ `[0, 100]`, `poids_kg > 0`, UUID, `etat` énuméré, `observations` non vide et niveau varroa borné. |
| **Validation Zod & rejet des clés `$`** | `api/server.js` | Bloque avant MongoDB tout champ mal typé ou opérateur d'injection NoSQL (`$ne`, `$gt`, etc.) avec réponse HTTP `400`. |
| **Vérification `ruche_id`, idempotence & conflits** | `api/server.js` (`POST /inspections`) | Identifiant UUID client, écriture idempotente (`upsert` / `$setOnInsert`), contrôle optimiste via `version` (conflit → HTTP `409`). |
| **Anti-duplication du jeu de mesures** | `scripts/generate-measures.py` | Vérification préalable + `_id` BSON déterministe sur `(ruche_id, date)` garantissant 0 doublon sur 115 200 mesures. |
| **Journalisation des documents refusés** | `api/server.js`, `mongo/j2_09_governance.js`, `api/test_j2_09.js` | Enregistre chaque rejet dans `rejected_documents` (test automatisé via `npm run test-j2-09`). |

### Mesure de la qualité (indicateurs suivis)

- Nombre total de documents rejetés (`db.rejected_documents.countDocuments()`).
- Nombre de rejets par motif (`reason`).
- Pourcentage de rejets par rapport au nombre total d'écritures.
- Nombre de conflits de version (`409`).
- Taux d'inspections disposant de tous les champs de traçabilité (`created_at`, `updated_at`, `origine`, `payload_hash`, `version`).

---

## 4. Traçabilité

### Champs d'audit dans les inspections (`queenbee.inspections`)

Chaque inspection créée ou mise à jour via l'API comporte :
- `created_at` (Date BSON UTC de création) ;
- `updated_at` (Date BSON UTC de dernière modification) ;
- `origine` (provenance de la saisie, ex. `mobile_offline`, `api`) ;
- `payload_hash` (empreinte SHA-256 du contenu utile) ;
- `version` (entier incrémenté pour tracer l'historique des modifications et détecter les conflits).

> *Piste d'amélioration identifiée :* ajouter systématiquement `auteur_id` (identifiant technique opaque de l'utilisateur authentifié issu de la session `jti`) pour tracer l'auteur sans dupliquer d'email en clair.

### Journal des rejets (`queenbee.rejected_documents`)

Champs enregistrés : `occurred_at`, `route`, `method`, `reason`, `payload_hash` (SHA-256), `details` (erreurs techniques structurées sans texte libre inutile).  
**Protection des données :** les photos, observations complètes et données personnelles du document rejeté ne sont **jamais** stockées dans le journal.

### Durée de conservation des journaux

- Proposition opérationnelle : **90 jours à 12 mois** glissants (purge automatisable via un index TTL MongoDB sur `occurred_at`).
- Statut : **à vérifier et valider** avec le responsable métier / DPO selon les obligations légales locales.

---

## 5. Accès et sécurité

### Rôles applicatifs (principe du moindre privilège — cahier des charges commun)

| Rôle | Droits cibles |
|---|---|
| **Apiculteur** | Saisie et consultation de ses inspections et ruches assignées uniquement. |
| **Coordinateur** | Consultation/priorisation des ruches et tableaux de bord de sa coopérative/site. |
| **Gestionnaire** | Analytics consolidés multi-sites (données agrégées, sans accès inutile aux identités individuelles). |
| **Administrateur** | Gestion des comptes, audit (`rejected_documents`), sauvegardes et configuration système. |

### Comptes MongoDB et Redis

- **MongoDB** : accès local lié à `127.0.0.1:27017` pendant le TP. En production : compte applicatif dédié avec droits limités à `readWrite` sur `queenbee` uniquement (aucun droit `dbAdmin`/`userAdmin`).
- **Redis (`J3-07`, `docker-compose.override.yml`, `redis/init-secure.sh`)** :
  - lié uniquement à `127.0.0.1:6379` avec `protected-mode yes` ;
  - authentification obligatoire (`requirepass`, refus `NOAUTH` sans identifiants) ;
  - utilisateur `default off` ;
  - utilisateur ACL dédié `queenbee_app` limité aux commandes applicatives nécessaires (commandes administratives comme `FLUSHALL` et `ACL` interdites → `NOPERM`).

### Secrets et chiffrement

- **Secrets hors dépôt Git** : `.env` est ignoré dans `.gitignore` ; `.env.example` ne contient que des placeholders (`POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `REDIS_APP_PASSWORD`, `REDIS_URI`).
- **Mots de passe utilisateurs** : hachés avec `scrypt` + sel individuel (`salt:hash`), jamais stockés en clair.
- **Clés Redis** : logins et adresses IP transformés en empreintes SHA-256 tronquées (`echecs:login:<empreinte>`, `debit:ip:<empreinte>:*`).
- **Chiffrement en transit et au repos** : HTTP local en TP ; **HTTPS/TLS obligatoire** en production entre clients, API, MongoDB et Redis, accompagné du chiffrement disque/volumes au repos.

---

## 6. Cycle de vie et rétention

### Durées de vie Redis (TTL)

| Clé Redis | TTL | Justification |
|---|---:|---|
| `synthese:<site>` | `60–89 s` (variable) | Fraîcheur du tableau de bord + protection anti-avalanche par jitter |
| `lock:synthese:<site>` | `5 s` (`PX 5000`) | Libération rapide en cas de crash du worker constructeur |
| `ruche:risques` | `300 s` | Recalcul régulier du classement de risque depuis les sources |
| `session:<jti>` | `900 s` (≤ jeton) | Expiration automatique et révocation immédiate par `DELETE` |
| `echecs:login:*` / `echecs:ip:*` | `900 s` | Fenêtre de blocage temporaire après 5 tentatives (`UC-T01`) |
| `debit:ip:*:<minute>` | `120 s` | Fenêtre fixe de 60 s + marge de sécurité d'expiration |
| `ruche:last:<code>` | `3600 s` | Copie temporaire du dernier état connu |
| `visites:file` | `86400 s` | File journalière des visites à planifier |
| `alertes:<site>` | Éphémère (0 s) | Diffusion Pub/Sub non persistée |

### Rétention et suppression MongoDB

- **Mesures brutes (`measures`)** : volume estimé à ~14 millions de documents/an pour 400 ruches. Politique recommandée : conservation des mesures brutes **12 mois**, puis agrégation journalière archivée et purge des relevés bruts anciens (ex. via index TTL ou job d'archivage).
- **Inspections (`inspections`)** : conservation pendant la durée de suivi de la ruche/coopérative, puis archivage ou anonymisation des champs identifiants/photos.
- **Suppression et droits des personnes** : suppression ou anonymisation sur demande (droit à l'effacement) à encadrer par procédure applicative. **Durées définitives à valider avec le responsable métier / DPO.**
- **Redis** : peut être purgé intégralement à tout moment sans aucune perte de donnée source.

---

## 7. Conformité et souveraineté

### Cadre applicable *(à vérifier avec un référent juridique / DPO)*

Les données concernent des bénéficiaires et coopératives situés dans trois pays pilotes ainsi que l'établissement porteur :
- **Sénégal** (loi sur la protection des données personnelles — CDP) ;
- **Côte d'Ivoire** (loi sur la protection des données — ARTCI) ;
- **Cameroun** (cadre national cybersécurité / protection des données) ;
- **Établissement ITIS / Union européenne** (RGPD, si traitement ou hébergement impliquant des résidents/entités UE).

Points **à vérifier** avec le DPO / juriste de BeeAfrica avant mise en production :
- base légale et recueil du **consentement** des apiculteurs (notamment pour les photos et la géolocalisation) ;
- finalité explicite du traitement et information des bénéficiaires ;
- durées légales de conservation par pays ;
- localisation de l'hébergement et encadrement d'éventuels transferts transfrontaliers ;
- modalités d'exercice des droits (accès, rectification, opposition, effacement).

### Minimisation appliquée dans le code

- Aucune donnée personnelle brute dans les clés Redis (`echecs:*`, `debit:*` utilisent des empreintes SHA-256 tronquées).
- Aucune donnée personnelle ni photo dans `rejected_documents` (empreinte SHA-256 uniquement).
- Accès aux coordonnées GPS (`hives.position`) et aux photos à restreindre aux rôles habilités (et suppression des métadonnées EXIF recommandée à l'upload).
- *Point d'amélioration identifié :* dans `session:<jti>`, remplacer le champ `login` (email) par un identifiant technique opaque `user_id`.

---

## 8. Continuité

### Source de vérité

- **PostgreSQL + PostGIS** : utilisateurs, sites, coopératives, ruches (référentiel maître), récoltes.
- **MongoDB** : inspections et mesures IoT (plus journal `rejected_documents`).
- **Redis** : **jamais source de vérité** (uniquement accélérateur et état temporaire).

### Sauvegarde et restauration testées (`J2-08`)

- Sauvegarde réalisée avec `mongodump --db queenbee --archive=/tmp/queenbee.backup.archive --gzip`.
- Restauration vérifiée dans la base isolée `queenbee_test` avec `mongorestore --nsFrom='queenbee.*' --nsTo='queenbee_test.*' --drop`.
- **Résultat vérifié :** **115 224 documents restaurés** (`12` hives, `4` inspections, `115 200` measures, `8` users), **0 échec**, et tous les index restaurés.

### Impact d'une panne et objectif de perte acceptable (RPO)

- **Panne Redis** : perte uniquement des caches (`synthese:*`), sessions actives (reconnexion requise), compteurs temporaires et alertes Pub/Sub en transit. Tout est reconstruit automatiquement depuis MongoDB/PostgreSQL. Les alertes critiques ne doivent pas reposer uniquement sur Pub/Sub sans persistance MongoDB.
- **Panne MongoDB / PostgreSQL** : RPO/RTO cibles **à définir avec le métier** ; en production, déploiement d'un **Replica Set MongoDB à 3 membres** avec écritures `w: "majority"` et sauvegardes automatisées hors site.

---

## 9. Responsabilités

Un propriétaire de données est désigné par collection / périmètre (rôles tournants dans le groupe, contributions tracées dans l'historique Git) :

| Collection / Périmètre | Propriétaire de données (Rôle — Membre du groupe) | Responsabilité principale |
|---|---|---|
| `hives` & `measures` (MongoDB) | **Architecte données** *(nom à compléter avant rendu)* | Schéma de documents, index, volumétrie, cohérence avec PostgreSQL |
| `inspections` (MongoDB) | **Responsable API** *(nom à compléter avant rendu)* | Validation Zod/schéma, idempotence hors connexion, sécurité des entrées |
| Clés et canaux **Redis** | **Responsable Redis & performances** *(nom à compléter avant rendu)* | Cache, TTL, ACL Redis, mesures de gain et alertes |
| `rejected_documents` & Dictionnaire | **Responsable gouvernance & qualité** *(nom à compléter avant rendu)* | Catalogue, classification, indicateurs de qualité et conformité |

---

## 10. Décisions et limites

### Les 3 décisions de gouvernance les plus importantes

1. **Classification et protection stricte des données sensibles/personnelles** : identification des GPS de ruches (vol), photos et identités ; hachage `scrypt` des mots de passe, empreintes SHA-256 dans les clés Redis et dans `rejected_documents` (zéro donnée personnelle en clair dans les journaux/clés).
2. **Redis strictement éphémère et sécurisé par moindre privilège** : Redis n'est jamais source de vérité ; chaque clé a un TTL borné ; `default off` et compte ACL dédié `queenbee_app` sans commandes administratives (`J3-07`).
3. **Qualité et traçabilité appliquées dans le code** : double validation (Zod + JSON Schema MongoDB), rejet des clés `$`, écriture hors connexion idempotente avec `version`, champs d'audit (`created_at`, `updated_at`, `origine`, `payload_hash`) et journalisation systématique des rejets dans `rejected_documents`.

### Limites assumées et ce qui reste à faire

- **Environnement local pédagogique** : Docker mono-nœud sans haute disponibilité ni réplication réelle (`w: "majority"` expliqué mais non démontré sur cluster).
- **Cadre juridique à valider** : consultation d'un DPO / juriste nécessaire pour formaliser le consentement, les durées de rétention et la souveraineté dans les 3 pays hôtes (Sénégal, Côte d'Ivoire, Cameroun).
- **Durcissements production restants** : activer TLS/HTTPS de bout en bout, créer un compte MongoDB applicatif à droits limités, ajouter `auteur_id` sur `inspections`, remplacer `login` par `user_id` dans `session:<jti>`, et automatiser la purge/archivage des mesures brutes et des journaux.
