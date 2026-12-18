// J2-03 — Validation JSON Schema des collections QueenBee.

const measuresSchema = {
  $jsonSchema: {
    bsonType: "object",
    required: ["ruche_id", "date", "temperature"],
    properties: {
      ruche_id: {
        bsonType: "string",
        minLength: 1
      },
      date: {
        bsonType: "date"
      },
      temperature: {
        bsonType: "number",
        minimum: -20,
        maximum: 70
      },
      humidite: {
        bsonType: "number",
        minimum: 0,
        maximum: 100
      },
      poids_kg: {
        bsonType: "number",
        minimum: 0,
        exclusiveMinimum: true
      }
    }
  }
};

const inspectionsSchema = {
  $jsonSchema: {
    bsonType: "object",
    required: ["ruche_id", "date", "etat", "observations"],
    properties: {
      ruche_id: {
        bsonType: "string",
        minLength: 1
      },
      date: {
        bsonType: "date"
      },
      etat: {
        bsonType: "string",
        enum: ["excellent", "bon", "moyen", "faible", "critique"]
      },
      observations: {
        bsonType: "array",
        minItems: 1,
        items: {
          bsonType: "object",
          required: ["type"],
          properties: {
            type: {
              bsonType: "string",
              minLength: 1
            },
            etat: { bsonType: "string" },
            niveau: {
              bsonType: "number",
              minimum: 0,
              maximum: 5
            },
            photos: {
              bsonType: "array",
              items: { bsonType: "string" }
            },
            texte: { bsonType: "string" }
          }
        }
      }
    }
  }
};

print("=== Application du validateur sur measures ===");
printjson(db.runCommand({
  collMod: "measures",
  validator: measuresSchema,
  validationLevel: "strict",
  validationAction: "error"
}));

print("=== Application du validateur sur inspections ===");
printjson(db.runCommand({
  collMod: "inspections",
  validator: inspectionsSchema,
  validationLevel: "strict",
  validationAction: "error"
}));

print("=== Test : measure invalide ===");
try {
  db.measures.insertOne({
    ruche_id: "RU-TEST",
    date: new Date(),
    temperature: 500,
    humidite: 65,
    poids_kg: 25
  });
  print("ERREUR : la mesure invalide a ete acceptee");
} catch (error) {
  print("Mesure invalide rejetee");
  print("Code : " + error.code);
  print("Message : " + error.message);
}

print("=== Test : inspection invalide ===");
try {
  db.inspections.insertOne({
    ruche_id: "RU-TEST",
    date: "2025-03-14",
    etat: "etat-inconnu",
    observations: []
  });
  print("ERREUR : l'inspection invalide a ete acceptee");
} catch (error) {
  print("Inspection invalide rejetee");
  print("Code : " + error.code);
  print("Message : " + error.message);
}
