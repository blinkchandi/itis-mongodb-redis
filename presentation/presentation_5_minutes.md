# QueenBee — Présentation 10 minutes en 6 diapositives

> **Support PowerPoint associé :** [QueenBee-Presentation-MongoDB-Redis.pptx](./QueenBee-Presentation-MongoDB-Redis.pptx)  
> **Durée :** 10 minutes (6 diapositives · ~1 min 30 par diapositive)  
> **Équipe :** ITIS Évry · Mastère 1 Développement · 18 décembre 2026

---

## Diapositive 1 — 0:00 à 1:15 · Contexte BeeAfrica & Réponse fil rouge

### QueenBee : de la donnée terrain à la plateforme accélérée et gouvernée

- **Contexte :** Association **BeeAfrica** — 25 coopératives, 300 apiculteurs, 400 ruches connectées, 8 sites pilotes (Sénégal, Côte d'Ivoire, Cameroun).
- **Réponse à la question fil rouge :**
  - **PostgreSQL + PostGIS** garantit le cœur métier relationnel et géospatial.
  - **MongoDB** absorbe le terrain hors connexion (`UC-A01`) et le flux IoT (`UC-T02`).
  - **Redis** accélère et sécurise l'éphémère (cache, sessions, compteurs, alertes).
- **Chiffres clés :** `115 200` mesures IoT · Gain cache **×14,2** · `115 224` docs restaurés · Stack **100 % Dockerisée**.

---

## Diapositive 2 — 1:15 à 3:15 · MongoDB : Modèle, Pipelines & API Clean Code (`J1`–`J2`)

### Imbriquer le terrain, absorber l'IoT et sécuriser l'API

- **Modèle (`J1-05`) :** `inspections` avec `observations[]` polymorphes imbriquées (1 écriture atomique vs 3–4 tables SQL) ; `measures` (`115 200` docs, 96/ruche/jour, Bucket journalier ~12 Ko en prod) ; `hives` référençant `site`.
- **Requêtes & Pipelines (`J1-03`, `J2-01`, `J2-02`) :** `$elemMatch` varroa, `1 211` groupes ruche/jour, `$lookup` 30 jours (`$$NOW`), `$match` en tête (`IXSCAN` + `PROJECTION_COVERED`).
- **API Clean Code (`api/`) :** architecture modulaire (`config/`, `routers/`, `swagger/`, `test/`), validation **Zod + JSON Schema**, rejet clés `$` (**`400`**), hors connexion idempotent (`UUID`, `version`, conflit **`409`**), pagination curseur `(date, _id)`.

![Swagger OpenAPI de l'API QueenBee](../static/images/api.png)
![Requête $elemMatch sur observations imbriquées](../static/images/requete3eleMatch.png)

---

## Diapositive 3 — 3:15 à 5:00 · Redis : Cache, Sécurité ACL & Alertes (`J3-01` à `J3-08`)

### Accélérer et sécuriser sans jamais stocker la vérité

1. **Structures métier (`J3-01`) :** `ruche:last:<code>` (Hash, 3600 s), `ruche:risques` (Sorted Set, 300 s), `visites:file` (List FIFO, 86400 s).
2. **Cache tableau de bord (`J3-02`) :** `synthese:<site>` (TTL variable 60–89 s + verrou propriétaire `lock:synthese:<site>`), invalidation automatique sur `POST /inspections`.
3. **Sécurité & ACL (`J3-04` à `J3-07`) :** sessions `session:<jti>` (900 s), blocage après **5 échecs** (`429`, script Lua atomique), débit **60 req/min/IP**, Redis durci (`default off`, ACL `queenbee_app`, `NOAUTH` / `NOPERM`).
4. **Alertes Pub/Sub (`J3-08`) :** diffusion temps réel sur `alertes:<site>` à chaque inspection critique (éphémère).

---

## Diapositive 4 — 5:00 à 6:30 · Base relationnelle & Portabilité Docker (`J1-04`)

### Tableau de décision stockage & automatisation complète

| Moteur | Entités / Collections | Justification technique | Source de vérité |
|---|---|---|---|
| **PostgreSQL + PostGIS** | `sites` (25), `users` (8), `hives` (12), `hive_tags` (37), `recoltes` (5) | Normalisation Merise (1NF/2NF/3NF), FK/CHECK, ACID, PostGIS SRID 4326 | **Oui** (cœur métier) |
| **MongoDB 7** | `inspections`, `measures` (115 200), `hives` (copie), `rejected_documents` | Hors connexion (`UUID`), observations polymorphes, flux IoT massif | **Oui** (terrain & IoT) |
| **Redis 7** *(ACL)* | `synthese:*`, `session:*`, `echecs:*`, `debit:*`, `alertes:*` | RAM < 1 ms, TTL natifs, Lua atomique, Pub/Sub | **Jamais** (éphémère) |

- **Portabilité 100 % Docker :** `cp .env.example .env && docker compose up -d --build` lance les 3 bases, distribue automatiquement les données (`data-bootstrap` Merise + 115 200 mesures + Redis, **0 doublon**) et démarre l'API. Tests directs via `docker exec queenbee-api npm run test-*` sans `npm install` local.

---

## Diapositive 5 — 6:30 à 8:15 · Résultats mesurés (`J3-03`, `J1-07`, `J2-08`)

### Preuves chiffrées avant / après (sur 115 200 mesures)

| Mesure | Avant / Sans optimisation | Après / Optimisé | Résultat clé |
|---|---:|---:|---|
| **Cache Redis `J3-03`** (100 req `/synthese/SN-KOL-01`) | `75,82 ms` | **`5,34 ms`** | **×14,2 plus rapide (-93 %)** |
| **Requêtes MongoDB & Hit rate (`J3-03`)** | `100` agrégations | **`1`** agrégation · **`99 %`** hits | **-99 % charge base** · `INFO stats` `122/6` |
| **Index composé `J1-07`** `{ ruche_id: 1, date: -1 }` | `COLLSCAN` `24 ms` (10 docs) | `IXSCAN` **`7 ms`** (3 docs) | **×3,4** · tri mémoire supprimé |
| **Sauvegarde `J2-08`** (`mongodump`/`restore`) | `115 224` docs (`queenbee`) | **`115 224`** docs (`queenbee_test`) | **0 échec** · index préservés |
| **Sécurité API & Redis** | Injection / Conflit / NoAuth | **`400`** · **`409`** · **`NOAUTH`** | `FLUSHALL` → **`NOPERM`** |

> Rapport complet d'une page : [docs/rapport_mesure.pdf](../docs/rapport_mesure.pdf).

---

## Diapositive 6 — 8:15 à 10:00 · Gouvernance, Limites & Conclusion (`J1-08`, `J2-09`, `J3-09`)

### Trois décisions appliquées dans le code et limites assumées

1. **Classification & protection :** GPS sensible (vol `UC-CY04`), photos/identités protégées, sources référentielles **100 % publiques** (FAOSTAT, DAPSA, MINEPIA, ANADER), `scrypt` + SHA-256 dans Redis.
2. **Redis éphémère & moindre privilège :** jamais source de vérité, TTL bornés, `default off`, ACL `queenbee_app`, secrets hors Git (`.env`).
3. **Qualité & traçabilité :** Zod + JSON Schema, champs d'audit (`created_at`, `payload_hash`, `version`), journal `rejected_documents` sans donnée personnelle brute (SHA-256).

- **Limites assumées :** Docker mono-nœud (sans HA ni réplication réelle), benchmark `J3-03` en loopback, `J1-07` à rejouer sur 115 200 mesures, cadre légal (3 pays + RGPD) et rétention à valider avec un DPO.
- **Pistes production :** Replica Set (`w: "majority"`), TLS/HTTPS, Bucket journalier / Time Series, file durable (Redis Streams / MQTT).
