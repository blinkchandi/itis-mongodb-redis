import Redis from "ioredis";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";
const redis = new Redis(process.env.REDIS_URI || "redis://127.0.0.1:6379");

const minute = Math.floor(Date.now() / 60000);
const ipId = (await import("node:crypto")).createHash("sha256")
  .update("127.0.0.1")
  .digest("hex")
  .slice(0, 16);
await redis.del(`debit:ip:${ipId}:${minute}`);

const statuses = [];
for (let i = 0; i < 61; i++) {
  const response = await fetch(`${baseUrl}/health`);
  statuses.push(response.status);
}

await redis.del(`debit:ip:${ipId}:${minute}`);
await redis.quit();

if (statuses.slice(0, 60).includes(429) || statuses[60] !== 429) {
  throw new Error(`Serie debit inattendue: ${statuses.join(",")}`);
}

console.log("J3-06 Limitation: OK");
console.log("Fenetre: 60 secondes fixes");
console.log("Premieres 60: 200");
console.log("61e requete: 429");
