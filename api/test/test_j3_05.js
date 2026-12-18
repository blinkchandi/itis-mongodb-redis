import Redis from "ioredis";
import crypto from "node:crypto";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";
const redis = new Redis(process.env.REDIS_URI || "redis://127.0.0.1:6379");
const login = `test-${crypto.randomUUID()}@queenbee.test`;
const loginKeyId = crypto.createHash("sha256").update(login).digest("hex").slice(0, 16);
const ipKeyId = crypto.createHash("sha256").update("127.0.0.1").digest("hex").slice(0, 16);

await redis.del(`echecs:login:${loginKeyId}`, `echecs:ip:${ipKeyId}`);
await redis.quit();

async function attempt(password) {
  const response = await fetch(`${baseUrl}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login, mot_de_passe: password })
  });
  return response.status;
}

const statuses = [];
for (let i = 0; i < 6; i++) {
  statuses.push(await attempt("mot-de-passe-invalide"));
}

if (statuses.slice(0, 5).includes(429) || statuses[5] !== 429) {
  throw new Error(`Serie blocage inattendue: ${statuses.join(",")}`);
}

await redis.del(`echecs:login:${loginKeyId}`, `echecs:ip:${ipKeyId}`);

console.log("J3-05 Blocage: OK");
console.log("Six tentatives: " + statuses.join(","));
console.log("Attente avant blocage: 5 echecs");
console.log("Sixieme tentative: 429");
