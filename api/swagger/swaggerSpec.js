export function createSwaggerSpec(port) {
  return {
    openapi: "3.0.3",
    info: {
      title: "QueenBee API — MongoDB, Redis & PostgreSQL/PostGIS",
      version: "2.0.0",
      description:
        "API unifiée de la plateforme apicole QueenBee : MongoDB (inspections & mesures IoT), PostgreSQL/PostGIS (sites, ruches, utilisateurs, récoltes) et Redis (cache, sessions, sécurité, structures & alertes Pub/Sub)."
    },
    servers: [{ url: `http://127.0.0.1:${port}` }],
    tags: [
      { name: "Système", description: "État de santé de l'API et des 3 bases de données" },
      { name: "Inspections (MongoDB)", description: "Visites terrain hors connexion, observations imbriquées et pagination curseur (UC-A01)" },
      { name: "Measures (MongoDB)", description: "Séries temporelles IoT : température, humidité et poids des ruches (UC-T02)" },
      { name: "Sites (PostgreSQL)", description: "Bassins apicoles, pays et profils climatiques (schéma Merise)" },
      { name: "Hives (PostgreSQL / PostGIS)", description: "Référentiel maître des ruches, tags normalisés et géométries PostGIS" },
      { name: "Users (PostgreSQL)", description: "Utilisateurs, rôles et coopératives (sans exposition de mot de passe)" },
      { name: "Récoltes (PostgreSQL)", description: "Déclarations de récoltes de miel, prédictions ML et validation" },
      { name: "Auth & Sessions (Redis)", description: "Authentification sécurisée (blocage 5 échecs) et sessions jti révocables (UC-T01)" },
      { name: "Synthèse & Temps réel (Redis)", description: "Cache tableau de bord, structures métier (Hash/ZSET/List) et alertes Pub/Sub (UC-G01 / UC-A02)" }
    ],
    components: {
      schemas: {
        Inspection: {
          type: "object",
          required: ["ruche_id", "etat", "observations"],
          properties: {
            _id: { type: "string", format: "uuid" },
            ruche_id: { type: "string", example: "RU-0142" },
            date: { type: "string", format: "date-time" },
            etat: {
              type: "string",
              enum: ["excellent", "bon", "moyen", "faible", "critique"]
            },
            observations: {
              type: "array",
              items: { type: "object" }
            },
            version: { type: "integer", minimum: 1 }
          }
        },
        Measure: {
          type: "object",
          required: ["ruche_id", "temperature", "humidite", "poids_kg"],
          properties: {
            ruche_id: { type: "string", example: "RU-0142" },
            date: { type: "string", format: "date-time" },
            temperature: { type: "number", minimum: -20, maximum: 70, example: 34.6 },
            humidite: { type: "number", minimum: 0, maximum: 100, example: 64.0 },
            poids_kg: { type: "number", exclusiveMinimum: 0, example: 25.8 }
          }
        },
        Site: {
          type: "object",
          properties: {
            id: { type: "string", example: "SN-KOL-01" },
            nom: { type: "string", example: "Rucher Savane Haute-Casamance (Kolda / Vélingara)" },
            pays: { type: "string", example: "Sénégal" },
            climat: { type: "string", example: "soudano_sahelien" },
            nombre_ruches: { type: "integer", example: 2 }
          }
        },
        Hive: {
          type: "object",
          properties: {
            code: { type: "string", example: "RU-0142" },
            site_id: { type: "string", example: "SN-KOL-01" },
            espece: { type: "string", example: "Apis mellifera adansonii" },
            actif: { type: "boolean", example: true },
            tags: { type: "array", items: { type: "string" } },
            position: {
              type: "object",
              properties: {
                type: { type: "string", example: "Point" },
                coordinates: { type: "array", items: { type: "number" }, example: [-14.9504, 12.8802] }
              }
            }
          }
        },
        User: {
          type: "object",
          properties: {
            id: { type: "string", example: "USR-001" },
            nom: { type: "string", example: "Diallo" },
            prenom: { type: "string", example: "Aminata" },
            email: { type: "string", format: "email", example: "aminata.diallo@cacmiel.sn" },
            role: { type: "string", enum: ["apiculteur", "coordinateur", "gestionnaire", "admin"] },
            pays: { type: "string", example: "Sénégal" },
            site_id: { type: "string", nullable: true, example: "SN-KOL-01" },
            cooperative: { type: "string", nullable: true, example: "COOP-SN-01" },
            mfa_active: { type: "boolean" },
            actif: { type: "boolean" }
          }
        },
        Recolte: {
          type: "object",
          properties: {
            id: { type: "string", example: "REC-2025-001" },
            ruche_id: { type: "string", example: "RU-0142" },
            site_id: { type: "string", example: "SN-KOL-01" },
            apiculteur_id: { type: "string", example: "USR-001" },
            date_recolte: { type: "string", format: "date-time" },
            poids_declare_kg: { type: "number", example: 11.4 },
            poids_predit_ml_kg: { type: "number", example: 11.8 },
            ecart_pct: { type: "number", example: -3.4 },
            statut_validation: { type: "string", enum: ["validee", "ecart_a_investiguer", "rejetee", "en_attente"] },
            flore_dominante: { type: "string", example: "Anacardium occidentale" }
          }
        },
        AlerteInput: {
          type: "object",
          required: ["ruche_id", "message"],
          properties: {
            ruche_id: { type: "string", example: "RU-0211" },
            type: { type: "string", example: "stress_thermique" },
            message: { type: "string", example: "Température interne critique détectée (> 39 °C)" }
          }
        }
      }
    },
    paths: {
      "/health": {
        get: {
          tags: ["Système"],
          summary: "État de l'API et des 3 bases (MongoDB, Redis, PostgreSQL)",
          responses: { 200: { description: "État des services" } }
        }
      },
      "/inspections": {
        post: {
          tags: ["Inspections (MongoDB)"],
          summary: "Créer ou rejouer une inspection (idempotente)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Inspection" }
              }
            }
          },
          responses: {
            201: { description: "Inspection créée" },
            200: { description: "Inspection déjà reçue (idempotence)" },
            400: { description: "Document invalide ou clé opérateur rejetée" },
            409: { description: "Conflit de version" }
          }
        }
      },
      "/inspections/{id}": {
        get: {
          tags: ["Inspections (MongoDB)"],
          summary: "Consulter une inspection par identifiant",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Inspection trouvée" },
            404: { description: "Inspection introuvable" }
          }
        }
      },
      "/ruches/{id}/inspections": {
        get: {
          tags: ["Inspections (MongoDB)"],
          summary: "Lister les inspections d'une ruche (pagination par curseur)",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", example: "RU-0142" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
            { name: "date", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "cursor_id", in: "query", schema: { type: "string" } }
          ],
          responses: {
            200: { description: "Liste paginée d'inspections" },
            400: { description: "Paramètres ou curseur invalide" }
          }
        }
      },
      "/measures": {
        get: {
          tags: ["Measures (MongoDB)"],
          summary: "Lister les mesures IoT (filtrables par ruche et plage de dates)",
          parameters: [
            { name: "ruche_id", in: "query", schema: { type: "string", example: "RU-0142" } },
            { name: "from", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "to", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 20 } }
          ],
          responses: {
            200: { description: "Liste des mesures" },
            400: { description: "Filtre invalide" }
          }
        },
        post: {
          tags: ["Measures (MongoDB)"],
          summary: "Enregistrer une nouvelle mesure IoT validée",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Measure" }
              }
            }
          },
          responses: {
            201: { description: "Mesure enregistrée" },
            400: { description: "Mesure invalide ou ruche inconnue" }
          }
        }
      },
      "/ruches/{id}/measures": {
        get: {
          tags: ["Measures (MongoDB)"],
          summary: "Relevés récents et moyennes agrégées d'une ruche",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", example: "RU-0142" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 20 } }
          ],
          responses: {
            200: { description: "Mesures et résumé statistique de la ruche" }
          }
        }
      },
      "/sites": {
        get: {
          tags: ["Sites (PostgreSQL)"],
          summary: "Lister tous les sites apicoles (PostgreSQL)",
          parameters: [
            { name: "pays", in: "query", schema: { type: "string", example: "Sénégal" } },
            { name: "climat", in: "query", schema: { type: "string", example: "soudano_sahelien" } }
          ],
          responses: { 200: { description: "Liste des sites" } }
        }
      },
      "/sites/{id}": {
        get: {
          tags: ["Sites (PostgreSQL)"],
          summary: "Consulter un site apicole par identifiant",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", example: "SN-KOL-01" } }],
          responses: {
            200: { description: "Détail du site" },
            404: { description: "Site introuvable" }
          }
        }
      },
      "/hives": {
        get: {
          tags: ["Hives (PostgreSQL / PostGIS)"],
          summary: "Lister les ruches avec géométries PostGIS et tags normalisés",
          parameters: [
            { name: "site", in: "query", schema: { type: "string", example: "SN-KOL-01" } },
            { name: "actif", in: "query", schema: { type: "boolean" } }
          ],
          responses: { 200: { description: "Liste des ruches" } }
        }
      },
      "/hives/{code}": {
        get: {
          tags: ["Hives (PostgreSQL / PostGIS)"],
          summary: "Consulter une ruche par son code métier",
          parameters: [{ name: "code", in: "path", required: true, schema: { type: "string", example: "RU-0142" } }],
          responses: {
            200: { description: "Détail de la ruche" },
            404: { description: "Ruche introuvable" }
          }
        }
      },
      "/users": {
        get: {
          tags: ["Users (PostgreSQL)"],
          summary: "Lister les utilisateurs (PostgreSQL, sans mot de passe)",
          parameters: [
            { name: "role", in: "query", schema: { type: "string", enum: ["apiculteur", "coordinateur", "gestionnaire", "admin"] } },
            { name: "pays", in: "query", schema: { type: "string", example: "Sénégal" } },
            { name: "site_id", in: "query", schema: { type: "string", example: "SN-KOL-01" } }
          ],
          responses: { 200: { description: "Liste des utilisateurs" } }
        }
      },
      "/users/{id}": {
        get: {
          tags: ["Users (PostgreSQL)"],
          summary: "Consulter un utilisateur par identifiant",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", example: "USR-001" } }],
          responses: {
            200: { description: "Détail de l'utilisateur" },
            404: { description: "Utilisateur introuvable" }
          }
        }
      },
      "/recoltes": {
        get: {
          tags: ["Récoltes (PostgreSQL)"],
          summary: "Lister les récoltes de miel (avec jointures sites & apiculteurs)",
          parameters: [
            { name: "site_id", in: "query", schema: { type: "string", example: "SN-KOL-01" } },
            { name: "ruche_id", in: "query", schema: { type: "string", example: "RU-0142" } },
            { name: "statut", in: "query", schema: { type: "string", enum: ["validee", "ecart_a_investiguer", "rejetee", "en_attente"] } }
          ],
          responses: { 200: { description: "Liste des récoltes" } }
        }
      },
      "/recoltes/{id}": {
        get: {
          tags: ["Récoltes (PostgreSQL)"],
          summary: "Consulter une récolte par identifiant",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", example: "REC-2025-001" } }],
          responses: {
            200: { description: "Détail de la récolte" },
            404: { description: "Récolte introuvable" }
          }
        }
      },
      "/login": {
        post: {
          tags: ["Auth & Sessions (Redis)"],
          summary: "Authentification protégée (blocage 429 après 5 échecs — Lua atomique)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["login", "mot_de_passe"],
                  properties: {
                    login: { type: "string", example: "aminata.diallo@cacmiel.sn" },
                    mot_de_passe: { type: "string", example: "QueenBee123!" }
                  }
                }
              }
            }
          },
          responses: {
            200: { description: "Authentification réussie" },
            400: { description: "Entrée invalide ou tentative d'injection" },
            401: { description: "Authentification refusée" },
            429: { description: "Compte ou IP temporairement bloqué (5 échecs)" }
          }
        }
      },
      "/sessions": {
        post: {
          tags: ["Auth & Sessions (Redis)"],
          summary: "Créer une session Redis avec jti (TTL 900 s)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["login"],
                  properties: { login: { type: "string", example: "aminata.diallo@cacmiel.sn" } }
                }
              }
            }
          },
          responses: {
            201: { description: "Session créée" },
            400: { description: "Login invalide" }
          }
        }
      },
      "/sessions/{jti}": {
        get: {
          tags: ["Auth & Sessions (Redis)"],
          summary: "Consulter une session active",
          parameters: [{ name: "jti", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Session valide" },
            404: { description: "Session expirée ou inconnue" }
          }
        },
        delete: {
          tags: ["Auth & Sessions (Redis)"],
          summary: "Révoquer immédiatement une session",
          parameters: [{ name: "jti", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Session révoquée" },
            404: { description: "Session déjà absente" }
          }
        }
      },
      "/synthese/{site}": {
        get: {
          tags: ["Synthèse & Temps réel (Redis)"],
          summary: "Synthèse du tableau de bord par site (cache-aside Redis)",
          parameters: [
            { name: "site", in: "path", required: true, schema: { type: "string", example: "SN-KOL-01" } },
            { name: "cache", in: "query", schema: { type: "string", enum: ["true", "false"] } }
          ],
          responses: {
            200: { description: "Synthèse servie depuis Redis ou MongoDB" },
            400: { description: "Identifiant de site invalide" }
          }
        }
      },
      "/redis/ruches/{code}/etat": {
        get: {
          tags: ["Synthèse & Temps réel (Redis)"],
          summary: "Dernier état d'une ruche en mémoire (Hash Redis)",
          parameters: [{ name: "code", in: "path", required: true, schema: { type: "string", example: "RU-0142" } }],
          responses: {
            200: { description: "Hash Redis retourné" },
            404: { description: "Ruche absente de Redis" }
          }
        }
      },
      "/redis/risques": {
        get: {
          tags: ["Synthèse & Temps réel (Redis)"],
          summary: "Classement des ruches par score de risque (Sorted Set Redis)",
          parameters: [{ name: "limit", in: "query", schema: { type: "integer", default: 20 } }],
          responses: { 200: { description: "Classement décroissant des risques" } }
        }
      },
      "/redis/visites": {
        get: {
          tags: ["Synthèse & Temps réel (Redis)"],
          summary: "Consulter la file des visites / envois (List Redis)",
          responses: { 200: { description: "Contenu de la file Redis" } }
        }
      },
      "/redis/alertes": {
        get: {
          tags: ["Synthèse & Temps réel (Redis)"],
          summary: "Consulter les alertes initiales stockées dans Redis",
          responses: { 200: { description: "Liste des alertes en mémoire" } }
        }
      },
      "/redis/alertes/{site}": {
        post: {
          tags: ["Synthèse & Temps réel (Redis)"],
          summary: "Publier une alerte temps réel sur le canal Pub/Sub alertes:<site>",
          parameters: [{ name: "site", in: "path", required: true, schema: { type: "string", example: "SN-ZIG-01" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AlerteInput" }
              }
            }
          },
          responses: {
            201: { description: "Alerte publiée sur Redis Pub/Sub" },
            400: { description: "Paramètres invalides" }
          }
        }
      }
    }
  };
}
