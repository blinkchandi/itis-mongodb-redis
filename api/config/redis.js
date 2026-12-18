import Redis from "ioredis";
import "dotenv/config";

const redisUri = process.env.REDIS_URI || "redis://127.0.0.1:6379";

let redis;

export function getRedis() {
  if (!redis) {
    redis = new Redis(redisUri, {
      maxRetriesPerRequest: 2,
      lazyConnect: true,
      disableClientInfo: true
    });
  }
  return redis;
}

export async function connectRedis() {
  const client = getRedis();
  if (client.status === "wait") {
    await client.connect();
  }
  return client;
}

export async function closeRedis() {
  if (redis) {
    await redis.quit();
  }
}
