import { Router } from "express";
import { getDatabase } from "../config/db.js";
import { getPostgresPool } from "../config/postgres.js";
import { getRedis } from "../config/redis.js";

const router = Router();

router.get("/health", async (_req, res) => {
  const checks = { mongodb: "down", redis: "down", postgres: "down" };

  try {
    await getDatabase().command({ ping: 1 });
    checks.mongodb = "up";
  } catch {
    checks.mongodb = "down";
  }

  try {
    const pong = await getRedis().ping();
    checks.redis = pong === "PONG" ? "up" : "down";
  } catch {
    checks.redis = "down";
  }

  try {
    await getPostgresPool().query("SELECT 1");
    checks.postgres = "up";
  } catch {
    checks.postgres = "down";
  }

  const allUp = Object.values(checks).every((s) => s === "up");
  res.status(200).json({
    status: allUp ? "ok" : "degraded",
    services: checks
  });
});

export default router;
