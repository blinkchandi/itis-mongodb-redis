import Redis from "ioredis";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";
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

const created = await request("POST", "/sessions", {
  login: "aminata.diallo@cacmiel.sn"
});
if (created.status !== 201) {
  throw new Error(`Creation session inattendue: ${created.status}`);
}

const jti = created.payload.jti;
const key = `session:${jti}`;
if (await redis.type(key) !== "hash") {
  throw new Error("Session Redis non stockee en hachage");
}

const ttl = await redis.ttl(key);
if (ttl < 1 || ttl > 900) {
  throw new Error(`TTL session invalide: ${ttl}`);
}

const read = await request("GET", `/sessions/${jti}`);
if (read.status !== 200) {
  throw new Error(`Lecture session inattendue: ${read.status}`);
}

const revoked = await request("DELETE", `/sessions/${jti}`);
if (revoked.status !== 200 || revoked.payload.revoked !== true) {
  throw new Error("Revoquerion session echoue");
}

const afterRevocation = await request("GET", `/sessions/${jti}`);
if (afterRevocation.status !== 404) {
  throw new Error("Session revoquee encore lisible");
}

await redis.quit();
console.log("J3-04 Sessions: OK");
console.log("Type Redis: hash");
console.log("TTL: <= 900 secondes");
console.log("Revocation: 200 puis 404");
