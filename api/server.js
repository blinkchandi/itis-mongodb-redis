import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import swaggerUi from "swagger-ui-express";
import {
  closeDatabase,
  connectDatabase,
  getDatabase,
  seedUsers
} from "./config/db.js";
import { closePostgres, connectPostgres } from "./config/postgres.js";
import { closeRedis, connectRedis, getRedis } from "./config/redis.js";
import apiRouter from "./routers/index.js";
import { createSwaggerSpec } from "./swagger/swaggerSpec.js";

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const mongoDbName = process.env.MONGODB_DB || "queenbee";

const app = express();
app.use(express.json({ limit: "1mb" }));

// Limitation de débit globale (60 req/min/IP, fenêtre fixe Redis — J3-06)
app.use(async (req, res, next) => {
  if (req.path.startsWith("/docs") || req.path === "/openapi.json") {
    return next();
  }

  try {
    const ip = req.ip || "unknown";
    const ipId = crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
    const minute = Math.floor(Date.now() / 60000);
    const key = `debit:ip:${ipId}:${minute}`;
    const count = await getRedis().incr(key);
    if (count === 1) {
      await getRedis().expire(key, 120);
    }
    if (count > 60) {
      const retryAfter = 60 - (Math.floor(Date.now() / 1000) % 60);
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({
        erreur: "limite de debit depassee",
        retry_after_seconds: retryAfter
      });
    }
    next();
  } catch (error) {
    next(error);
  }
});

// Documentation OpenAPI / Swagger
const swaggerSpec = createSwaggerSpec(port);
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get("/openapi.json", (_req, res) => res.json(swaggerSpec));

// Routes métier
app.use(apiRouter);

// Gestionnaire global d'erreurs
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ erreur: "erreur interne" });
});

export async function startServer() {
  await connectDatabase(mongoUri, mongoDbName);
  await connectRedis();
  try {
    await connectPostgres();
  } catch (error) {
    console.warn("PostgreSQL indisponible au demarrage :", error.message);
  }
  await seedUsers(getDatabase());
  await getDatabase().collection("inspections").createIndex(
    { ruche_id: 1, date: -1, _id: -1 }
  );
  await getDatabase().collection("inspections").createIndex(
    { date: -1, _id: -1 }
  );
  return app.listen(port, host, () => {
    console.log(`QueenBee API: http://${host}:${port}`);
    console.log(`Swagger: http://${host}:${port}/docs`);
  });
}

export { app };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

process.on("SIGINT", async () => {
  await closeDatabase();
  await closeRedis();
  await closePostgres();
  process.exit(0);
});
