import crypto from "node:crypto";
import { MongoClient } from "mongodb";
import Redis from "ioredis";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";
const mongo = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017"
);
const redis = new Redis(process.env.REDIS_URI || "redis://127.0.0.1:6379");

async function request(method, route, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  return { status: response.status, payload: JSON.parse(text) };
}

await redis.del("synthese:SN-KOL-01");
await redis.del("cache:synthese:hits");
await redis.del("cache:synthese:misses");

const miss = await request("GET", "/synthese/SN-KOL-01");
if (miss.status !== 200 || miss.payload.source !== "mongo") {
  throw new Error("Premier appel cache-aside incorrect");
}

const hit = await request("GET", "/synthese/SN-KOL-01");
if (hit.status !== 200 || hit.payload.source !== "redis") {
  throw new Error("Second appel cache-aside incorrect");
}

const ttl = await redis.ttl("synthese:SN-KOL-01");
if (ttl < 1 || ttl > 89) {
  throw new Error(`TTL inattendu: ${ttl}`);
}

const id = crypto.randomUUID();
const created = await request("POST", "/inspections", {
  _id: id,
  ruche_id: "RU-0142",
  date: "2026-12-18T02:20:00Z",
  etat: "bon",
  observations: [{ type: "note", texte: "Test invalidation J3-02" }],
  version: 1
});
if (created.status !== 201) {
  throw new Error(`Creation attendue 201, recue ${created.status}`);
}

const exists = await redis.exists("synthese:SN-KOL-01");
if (exists !== 0) {
  throw new Error("Cache non invalide apres ecriture");
}

await mongo.connect();
await mongo.db("queenbee").collection("inspections").deleteMany({ _id: id });
await mongo.close();
await redis.del("synthese:SN-KOL-01");
await redis.quit();

console.log("J3-02 Cache-aside: OK");
console.log("Miss/Hit: 200 mongo/200 redis");
console.log("TTL: " + ttl + " secondes");
console.log("Invalidation apres POST: OK");
