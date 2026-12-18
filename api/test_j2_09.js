import { MongoClient } from "mongodb";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";

const response = await fetch(`${baseUrl}/inspections`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    ruche_id: "RU-INCONNUE",
    etat: "etat-inconnu",
    observations: []
  })
});

if (response.status !== 400) {
  throw new Error(`Rejet attendu 400, reçu ${response.status}`);
}

const mongo = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017"
);
await mongo.connect();
const count = await mongo.db("queenbee")
  .collection("rejected_documents")
  .countDocuments({ route: "/inspections" });
await mongo.close();

if (count < 1) {
  throw new Error("Journal des rejets vide");
}

console.log("J2-09 Qualite/traçabilité: OK");
console.log("Requete invalide: 400");
console.log("Documents rejetés journalisés: " + count);
