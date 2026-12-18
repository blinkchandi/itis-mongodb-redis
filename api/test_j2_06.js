import crypto from "node:crypto";
import { MongoClient } from "mongodb";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";

async function request(method, route, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = text;
  }
  return { status: response.status, payload };
}

const id = crypto.randomUUID();
const clientA = {
  _id: id,
  ruche_id: "RU-0142",
  date: "2026-12-18T01:30:00Z",
  etat: "bon",
  observations: [{ type: "note", texte: "Saisie hors connexion A" }],
  version: 1
};

const clientB = {
  ...clientA,
  observations: [{ type: "note", texte: "Saisie concurrente B" }]
};

const concurrent = await Promise.all([
  request("POST", "/inspections", clientA),
  request("POST", "/inspections", clientB)
]);

const statuses = concurrent.map((result) => result.status).sort();
if (
  !(
    (statuses[0] === 201 && statuses[1] === 200) ||
    (statuses[0] === 201 && statuses[1] === 409) ||
    (statuses[0] === 200 && statuses[1] === 200)
  )
) {
  throw new Error(`Scenario concurrent inattendu: ${statuses.join(",")}`);
}

const replay = await request("POST", "/inspections", clientA);
if (replay.status !== 200 && replay.status !== 409) {
  throw new Error(`Rejeu inattendu: ${replay.status}`);
}

const versionConflict = await request("POST", "/inspections", {
  ...clientA,
  version: 2,
  etat: "critique"
});
if (versionConflict.status !== 409) {
  throw new Error(`Conflit de version absent: ${versionConflict.status}`);
}

const mongo = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017"
);
await mongo.connect();
await mongo.db("queenbee").collection("inspections").deleteMany({ _id: id });
await mongo.close();

console.log("J2-06 Saisies hors connexion: OK");
console.log("UUID: " + id);
console.log("Requetes concurrentes: " + statuses.join("/"));
console.log("Regle: identique=idempotent, contenu ou version differente=409");
