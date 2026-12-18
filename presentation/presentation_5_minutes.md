# QueenBee — MongoDB, Redis et gouvernance

## Diapositive 1 — 0:00 à 0:30

# Choix du stockage

- PostgreSQL/PostGIS : cœur métier et géospatial
- MongoDB : inspections et mesures volumineuses
- Redis : cache, sessions, compteurs et alertes

Réponse fil rouge : un stockage n'est choisi que si son usage est prouvé par des requêtes et des mesures.

---

## Diapositive 2 — 0:30 à 1:30

# MongoDB

- 12 ruches
- 4 inspections initiales
- 115 200 mesures
- index `{ ruche_id: 1, date: -1 }`
- observations imbriquées dans les inspections
- JSON Schema, écriture idempotente, conflits de version

Preuve : 1 211 groupes ruche/jour obtenus avec un pipeline d'agrégation.

---

## Diapositive 3 — 1:30 à 2:30

# Redis

- hachage : dernier état d'une ruche
- ensemble trié : classement des risques
- liste : file de visites
- cache-aside : `synthese:<site>`
- sessions avec `jti`
- blocage après cinq échecs
- limitation 60 requêtes/min/IP
- alertes Pub/Sub

Redis n'est pas une source de vérité.

---

## Diapositive 4 — 2:30 à 3:30

# PostgreSQL/PostGIS

- utilisateurs
- ruches
- sites
- récoltes
- géométries et relations métier

PostgreSQL/PostGIS reste dans le cœur relationnel commun. MongoDB ne duplique pas les référentiels stables.

---

## Diapositive 5 — 3:30 à 4:15

# Mesures obtenues

| Mesure | Résultat |
|---|---|
| Cache sans cache | 75,82 ms |
| Cache avec cache | 5,34 ms |
| Hit rate | 99 % |
| Requêtes MongoDB | 100 vs 1 |
| Sauvegarde | 115 224 documents restaurés |
| Injection | 400 |
| Conflit | 409 |

---

## Diapositive 6 — 4:15 à 5:00

# Gouvernance et conclusion

Décisions :

1. classification des données sensibles ;
2. Redis éphémère ;
3. traçabilité, JSON Schema et journal des rejets.

Limite :

- Docker local, pas un cluster de production ;
- cadre légal à confirmer dans les pays hôtes ;
- durée de rétention finale à valider.
