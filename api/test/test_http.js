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
  let payload = text;
  try {
    payload = JSON.parse(text);
  } catch {}
  return { status: response.status, payload };
}

const openapi = await request("GET", "/openapi.json");
if (openapi.status !== 200) {
  throw new Error("Swagger OpenAPI inaccessible");
}
if (!openapi.payload.paths["/inspections"]) {
  throw new Error("Route Swagger /inspections absente");
}

const loginNormal = await request("POST", "/login", {
  login: "aminata.diallo@cacmiel.sn",
  mot_de_passe: "QueenBee123!"
});
if (loginNormal.status !== 200) {
  throw new Error(`Login normal inattendu: ${loginNormal.status}`);
}

const injectionBlocked = await request("POST", "/login", {
  login: "aminata.diallo@cacmiel.sn",
  mot_de_passe: { $ne: null }
});
if (injectionBlocked.status !== 400) {
  throw new Error(`Injection NoSQL non bloquee: ${injectionBlocked.status}`);
}

const exercise = await request("POST", "/exercise/login-vulnerable", {
  login: "aminata.diallo@cacmiel.sn",
  mot_de_passe: { $ne: null }
});
if (exercise.status !== 200 || !exercise.payload.ok) {
  throw new Error("Exercice d'injection NoSQL incomplet");
}

const id = crypto.randomUUID();
const inspection = {
  _id: id,
  ruche_id: "RU-0142",
  date: "2026-12-17T16:00:00Z",
  etat: "bon",
  observations: [{ type: "note", texte: "Test HTTP J2-04/J2-05" }],
  version: 1
};

const created = await request("POST", "/inspections", inspection);
if (created.status !== 201) {
  throw new Error(`Creation inattendue: ${created.status}`);
}

const replay = await request("POST", "/inspections", inspection);
if (replay.status !== 200) {
  throw new Error(`Rejeu inattendu: ${replay.status}`);
}

const conflict = await request("POST", "/inspections", {
  ...inspection,
  version: 2,
  etat: "critique"
});
if (conflict.status !== 409) {
  throw new Error(`Conflit inattendu: ${conflict.status}`);
}

const getInspection = await request("GET", `/inspections/${id}`);
if (getInspection.status !== 200) {
  throw new Error(`GET inattendu: ${getInspection.status}`);
}

const pagination = await request(
  "GET",
  "/ruches/RU-0142/inspections?limit=5"
);
if (pagination.status !== 200 || !Array.isArray(pagination.payload.data)) {
  throw new Error("Pagination curseur incorrecte");
}

const mongo = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017"
);
await mongo.connect();
await mongo.db("queenbee").collection("inspections").deleteMany({
  _id: id
});
await mongo.close();

console.log("J2-04/J2-05 HTTP: OK");
console.log("Swagger routes: " + Object.keys(openapi.payload.paths).join(", "));
console.log("Injection bloquee: 400");
console.log("Creation/Rejeu: 201/200");
console.log("Conflit: 409");
console.log("GET/Pagination: 200");
