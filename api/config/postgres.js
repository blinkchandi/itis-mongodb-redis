import pg from "pg";

const { Pool } = pg;

let pool;

export function getPostgresPool() {
  if (!pool) {
    pool = new Pool({
      host: process.env.POSTGRES_HOST || "127.0.0.1",
      port: Number(process.env.POSTGRES_PORT || 5432),
      database: process.env.POSTGRES_DB || "queenbee",
      user: process.env.POSTGRES_USER || "queenbee",
      password: process.env.POSTGRES_PASSWORD || "change-me",
      max: 10,
      connectionTimeoutMillis: 5000
    });
  }
  return pool;
}

export async function connectPostgres() {
  const client = getPostgresPool();
  await client.query("SELECT 1");
  return client;
}

export async function closePostgres() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
