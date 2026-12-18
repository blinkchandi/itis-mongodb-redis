export function createSwaggerSpec(port) {
  return {
    openapi: "3.0.3",
    info: {
      title: "QueenBee API",
      version: "1.0.0",
      description: "API MongoDB & Redis pour les inspections hors connexion et le suivi apicole"
    },
    servers: [{ url: `http://127.0.0.1:${port}` }],
    components: {
      schemas: {
        Inspection: {
          type: "object",
          required: ["ruche_id", "etat", "observations"],
          properties: {
            _id: { type: "string", format: "uuid" },
            ruche_id: { type: "string" },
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
        }
      }
    },
    paths: {
      "/health": {
        get: {
          summary: "Etat de l'API",
          responses: { 200: { description: "API operationnelle" } }
        }
      },
      "/sessions": {
        post: {
          summary: "Creer une session Redis",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["login"],
                  properties: { login: { type: "string" } }
                }
              }
            }
          },
          responses: {
            201: { description: "Session creee" },
            400: { description: "Login invalide" }
          }
        }
      },
      "/sessions/{jti}": {
        get: {
          summary: "Lire une session",
          parameters: [{ name: "jti", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Session valide" },
            404: { description: "Session expiree ou inconnue" }
          }
        },
        delete: {
          summary: "Revoquer une session",
          parameters: [{ name: "jti", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Session revoquee" },
            404: { description: "Session deja absente" }
          }
        }
      },
      "/synthese/{site}": {
        get: {
          summary: "Synthese cachee du tableau de bord",
          parameters: [{
            name: "site",
            in: "path",
            required: true,
            schema: { type: "string" }
          }],
          responses: {
            200: { description: "Synthese servie depuis Redis ou MongoDB" },
            400: { description: "Identifiant de site invalide" }
          }
        }
      },
      "/login": {
        post: {
          summary: "Authentification",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["login", "mot_de_passe"],
                  properties: {
                    login: { type: "string" },
                    mot_de_passe: { type: "string" }
                  }
                }
              }
            }
          },
          responses: {
            200: { description: "Authentification reussie" },
            400: { description: "Entree invalide" },
            401: { description: "Authentification refusee" },
            429: { description: "Trop de tentatives" }
          }
        }
      },
      "/inspections": {
        post: {
          summary: "Creer ou rejouer une inspection",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Inspection" }
              }
            }
          },
          responses: {
            201: { description: "Inspection creee" },
            200: { description: "Inspection deja recue" },
            400: { description: "Document invalide" },
            409: { description: "Conflit de version" }
          }
        }
      },
      "/inspections/{id}": {
        get: {
          summary: "Consulter une inspection",
          parameters: [{
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" }
          }],
          responses: {
            200: { description: "Inspection trouvee" },
            404: { description: "Inspection introuvable" }
          }
        }
      },
      "/ruches/{id}/inspections": {
        get: {
          summary: "Lister les inspections d'une ruche",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
            { name: "date", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "cursor_id", in: "query", schema: { type: "string" } }
          ],
          responses: {
            200: { description: "Liste paginee" },
            400: { description: "Curseur invalide" }
          }
        }
      }
    }
  };
}
