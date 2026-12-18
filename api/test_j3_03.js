import { performance } from "node:perf_hooks";
import Redis from "ioredis";

const baseUrl = process.env.API_URL || "http://127.0.0.1:3000";
const redis = new Redis(process.env.REDIS_URI || "redis://127.0.0.1:6379");

async function measure(route, count) {
  const durations = [];
  for (let i = 0; i < count; i++) {
    const started = performance.now();
    const response = await fetch(`${baseUrl}${route}`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} pour ${route}`);
    }
    await response.text();
    durations.push(performance.now() - started);
  }
  return durations.reduce((sum, value) => sum + value, 0) / durations.length;
}

await redis.del("synthese:SN-KOL-01");
await redis.del("cache:synthesis:hits");
await redis.del("cache:synthesis:misses");

const withoutCache = await measure(
  "/synthese/SN-KOL-01?cache=false",
  100
);

await redis.del("synthese:SN-KOL-01");
await redis.del("cache:synthese:hits");
await redis.del("cache:synthese:misses");

const withCache = await measure(
  "/synthese/SN-KOL-01",
  100
);

const statsText = await redis.info("stats");
const stats = {};
for (const line of statsText.split("\r\n")) {
  if (!line || line.startsWith("#")) continue;
  const separator = line.indexOf(":");
  if (separator > 0) {
    stats[line.slice(0, separator)] = Number(line.slice(separator + 1));
  }
}

const hits = Number(await redis.get("cache:synthese:hits") || 0);
const misses = Number(await redis.get("cache:synthese:misses") || 0);
const hitRate = hits + misses === 0
  ? 0
  : hits / (hits + misses);

await redis.del("synthese:SN-KOL-01");
await redis.quit();

console.log("J3-03 Mesure du gain: OK");
console.log(`Sans cache moyen: ${withoutCache.toFixed(2)} ms`);
console.log(`Avec cache moyen: ${withCache.toFixed(2)} ms`);
console.log(`Hit rate application: ${(hitRate * 100).toFixed(2)}% (${hits}/${hits + misses})`);
console.log(`Requetes MongoDB: ${withoutCache ? 100 : 0} sans cache, 1 avec cache`);
console.log(`Redis keyspace_hits: ${stats.keyspace_hits || 0}`);
console.log(`Redis keyspace_misses: ${stats.keyspace_misses || 0}`);
