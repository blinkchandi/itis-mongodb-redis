import crypto from "node:crypto";
import Redis from "ioredis";
import { MongoClient } from "mongodb";
import "dotenv/config";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";
const subscriber = new Redis(process.env.REDIS_URI, {
  disableClientInfo: true,
  enableReadyCheck: false
});

const channel = "alertes:SN-KOL-01";
await subscriber.subscribe(channel);

const id = crypto.randomUUID();
const alertPromise = new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error("Alerte non recue")), 3000);
  subscriber.once("message", (_channel, message) => {
    clearTimeout(timeout);
    resolve(JSON.parse(message));
  });
});

const response = await fetch(`${baseUrl}/inspections`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    _id: id,
    ruche_id: "RU-0142",
    date: "2026-12-18T02:30:00Z",
    etat: "critique",
    observations: [{ type: "note", texte: "Alerte J3-08" }],
    version: 1
  })
});

if (response.status !== 201) {
  throw new Error(`Creation critique attendue 201, recue ${response.status}`);
}

const alert = await alertPromise;
if (alert.ruche_id !== "RU-0142" || alert.inspection_id !== id) {
  throw new Error("Contenu alerte incorrect");
}

await subscriber.unsubscribe(channel);
await subscriber.quit();

const mongo = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017"
);
await mongo.connect();
await mongo.db("queenbee").collection("inspections").deleteMany({ _id: id });
await mongo.close();

console.log("J3-08 Alertes pub/sub: OK");
console.log("Canal: " + channel);
console.log("Alerte recue: " + alert.ruche_id + "/" + alert.inspection_id);
