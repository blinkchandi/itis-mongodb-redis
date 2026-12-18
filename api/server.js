import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";
import { closeDatabase, connectDatabase, getDatabase } from "./db.js";
import { closeRedis, connectRedis, getRedis } from "./redis.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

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

const port = Number(process.env.PORT || 3000);
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const mongoDbName = process.env.MONGODB_DB || "queenbee";

const observationSchema = z.object({
  type: z.string().min(1),
  etat: z.string().optional(),
  niveau: z.number().min(0).max(5).optional(),
  photos: z.array(z.string()).optional(),
  texte: z.string().optional()
}).strict();

const inspectionSchema = z.object({
  _id: z.string().uuid().optional(),
  ruche_id: z.string().min(1),
  date: z.string().datetime({ offset: true }).optional(),
  etat: z.enum(["excellent", "bon", "moyen", "faible", "critique"]),
  observations: z.array(observationSchema).min(1),
  version: z.number().int().positive().optional()
}).strict();

function rejectOperatorKeys(value) {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  for (const [key, nested] of Object.entries(value)) {
    if (key.startsWith("$")) {
      return true;
    }
    if (rejectOperatorKeys(nested)) {
      return true;
    }
  }
  return false;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) {
    return false;
  }
  const actual = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(
    Buffer.from(actual, "hex"),
    Buffer.from(expected, "hex")
  );
}

function inspectionPayloadHash(parsedInspection) {
  const canonical = JSON.stringify({
    ruche_id: parsedInspection.ruche_id,
    date: parsedInspection.date || null,
    etat: parsedInspection.etat,
    observations: parsedInspection.observations,
    version: parsedInspection.version || 1
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function randomTtlSeconds(baseSeconds, spreadSeconds = 30) {
  return baseSeconds + Math.floor(Math.random() * spreadSeconds);
}

async function buildSiteSynthesis(site) {
  const db = getDatabase();
  const hives = await db.collection("hives").countDocuments({ site });
  const inspections = await db.collection("inspections").countDocuments({
    ruche_id: {
      $in: await db.collection("hives").distinct("code", { site })
    }
  });
  const measures = await db.collection("measures").aggregate([
    {
      $match: {
        ruche_id: {
          $in: await db.collection("hives").distinct("code", { site })
        }
      }
    },
    {
      $group: {
        _id: null,
        temperature_moyenne: { $avg: "$temperature" },
        humidite_moyenne: { $avg: "$humidite" },
        nombre_mesures: { $sum: 1 }
      }
    }
  ]).toArray();

  return {
    site,
    nombre_ruches: hives,
    nombre_inspections: inspections,
    temperature_moyenne: measures[0]?.temperature_moyenne || null,
    humidite_moyenne: measures[0]?.humidite_moyenne || null,
    nombre_mesures: measures[0]?.nombre_mesures || 0,
    generated_at: new Date().toISOString()
  };
}

async function invalidateSiteCachesForHives(hiveCodes) {
  if (!hiveCodes.length) {
    return;
  }
  const db = getDatabase();
  const sites = await db.collection("hives").distinct("site", {
    code: { $in: hiveCodes }
  });
  const redis = getRedis();
  for (const site of sites) {
    await redis.del(`synthese:${site}`);
  }
}

async function logRejectedDocument(req, reason, details = {}) {
  const db = getDatabase();
  await db.collection("rejected_documents").insertOne({
    occurred_at: new Date(),
    route: req.originalUrl,
    method: req.method,
    reason,
    payload_hash: crypto
      .createHash("sha256")
      .update(JSON.stringify(req.body || {}))
      .digest("hex"),
    details
  });
}

async function seedUsers(db) {
  const dirname = path.dirname(fileURLToPath(import.meta.url));
  const users = JSON.parse(
    fs.readFileSync(path.join(dirname, "..", "data", "users.json"), "utf8")
  );
  for (const user of users) {
    await db.collection("users").updateOne(
      { id: user.id },
      {
        $set: {
          ...user,
          login: user.email,
          password_hash: hashPassword("QueenBee123!")
        },
        $setOnInsert: { created_at: new Date() }
      },
      { upsert: true }
    );
  }
}

const swaggerSpec = {
    openapi: "3.0.3",
    info: {
      title: "QueenBee API",
      version: "1.0.0",
      description: "API MongoDB pour les inspections hors connexion"
    },
    servers: [{ url: `http://127.0.0.1:${port}` }],
    components: {
      schemas: {
        Inspection: {
          type: "object",
          required: ["ruche_id", "etat", "observations"],
          properties: {
            _id: { type: "string", format: "uuid" },
            ruche_id: { type: "string" },
            date: { type: "string", format: "date-time" },
            etat: {
              type: "string",
              enum: ["excellent", "bon", "moyen", "faible", "critique"]
            },
            observations: {
              type: "array",
              items: { type: "object" }
            },
            version: { type: "integer", minimum: 1 }
          }
        }
      }
    },
    paths: {
      "/health": {
        get: {
          summary: "Etat de l'API",
          responses: { 200: { description: "API operationnelle" } }
        }
      },
      "/sessions": {
        post: {
          summary: "Creer une session Redis",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["login"],
                  properties: { login: { type: "string" } }
                }
              }
            }
          },
          responses: {
            201: { description: "Session creee" },
            400: { description: "Login invalide" }
          }
        }
      },
      "/sessions/{jti}": {
        get: {
          summary: "Lire une session",
          parameters: [{ name: "jti", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Session valide" },
            404: { description: "Session expiree ou inconnue" }
          }
        },
        delete: {
          summary: "Revoquer une session",
          parameters: [{ name: "jti", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Session revoquee" },
            404: { description: "Session deja absente" }
          }
        }
      },
      "/synthese/{site}": {
        get: {
          summary: "Synthese cachee du tableau de bord",
          parameters: [{
            name: "site",
            in: "path",
            required: true,
            schema: { type: "string" }
          }],
          responses: {
            200: { description: "Synthese servie depuis Redis ou MongoDB" },
            400: { description: "Identifiant de site invalide" }
          }
        }
      },
      "/login": {
        post: {
          summary: "Authentification",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["login", "mot_de_passe"],
                  properties: {
                    login: { type: "string" },
                    mot_de_passe: { type: "string" }
                  }
                }
              }
            }
          },
          responses: {
            200: { description: "Authentification reussie" },
            400: { description: "Entree invalide" },
            401: { description: "Authentification refusee" }
          }
        }
      },
      "/inspections": {
        post: {
          summary: "Creer ou rejouer une inspection",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Inspection" }
              }
            }
          },
          responses: {
            201: { description: "Inspection creee" },
            200: { description: "Inspection deja recue" },
            400: { description: "Document invalide" },
            409: { description: "Conflit de version" }
          }
        }
      },
      "/inspections/{id}": {
        get: {
          summary: "Consulter une inspection",
          parameters: [{
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" }
          }],
          responses: {
            200: { description: "Inspection trouvee" },
            404: { description: "Inspection introuvable" }
          }
        }
      },
      "/ruches/{id}/inspections": {
        get: {
          summary: "Lister les inspections d'une ruche",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
            { name: "date", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "cursor_id", in: "query", schema: { type: "string" } }
          ],
          responses: {
            200: { description: "Liste paginee" },
            400: { description: "Curseur invalide" }
          }
        }
      }
    }
};

app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get("/openapi.json", (_req, res) => res.json(swaggerSpec));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.post("/sessions", async (req, res, next) => {
  try {
    const login = req.body?.login;
    if (typeof login !== "string" || login.length < 3) {
      return res.status(400).json({ erreur: "login invalide" });
    }

    const jti = crypto.randomUUID();
    const ttlSeconds = 900;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const redis = getRedis();
    await redis.hset(`session:${jti}`, {
      jti,
      login,
      expires_at: expiresAt
    });
    await redis.expire(`session:${jti}`, ttlSeconds);

    res.status(201).json({
      jti,
      expires_at: expiresAt,
      ttl_seconds: ttlSeconds
    });
  } catch (error) {
    next(error);
  }
});

app.get("/sessions/:jti", async (req, res, next) => {
  try {
    const key = `session:${req.params.jti}`;
    const session = await getRedis().hgetall(key);
    if (!session || Object.keys(session).length === 0) {
      return res.status(404).json({ erreur: "session introuvable ou expiree" });
    }
    const ttl = await getRedis().ttl(key);
    res.status(200).json({ ...session, ttl_seconds: ttl });
  } catch (error) {
    next(error);
  }
});

app.delete("/sessions/:jti", async (req, res, next) => {
  try {
    const deleted = await getRedis().del(`session:${req.params.jti}`);
    if (deleted === 0) {
      return res.status(404).json({ erreur: "session deja expiree ou inconnue" });
    }
    res.status(200).json({ revoked: true, jti: req.params.jti });
  } catch (error) {
    next(error);
  }
});

app.get("/synthese/:site", async (req, res, next) => {
  try {
    const site = String(req.params.site);
    if (!/^[A-Z]{2}-[A-Z]{3}-[0-9]{2}$/.test(site)) {
      return res.status(400).json({ erreur: "identifiant de site invalide" });
    }
    if (req.query.cache === "false") {
      const synthesis = await buildSiteSynthesis(site);
      return res.status(200).json({ ...synthesis, source: "mongo-bypass" });
    }
    const redis = getRedis();
    const key = `synthese:${site}`;
    const cached = await redis.get(key);
    if (cached) {
      await redis.incr("cache:synthese:hits");
      return res.status(200).json({
        ...JSON.parse(cached),
        source: "redis"
      });
    }

    await redis.incr("cache:synthese:misses");
    const owner = crypto.randomUUID();
    const lockKey = `lock:synthese:${site}`;
    const acquired = await redis.set(lockKey, owner, "NX", "PX", 5000);

    if (acquired) {
      try {
        const synthesis = await buildSiteSynthesis(site);
        const ttl = randomTtlSeconds(60, 30);
        await redis.set(key, JSON.stringify(synthesis), "EX", ttl);
        return res.status(200).json({ ...synthesis, source: "mongo" });
      } finally {
        const lockOwner = await redis.get(lockKey);
        if (lockOwner === owner) {
          await redis.del(lockKey);
        }
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 30));
    const afterWait = await redis.get(key);
    if (afterWait) {
      await redis.incr("cache:synthese:hits");
      return res.status(200).json({
        ...JSON.parse(afterWait),
        source: "redis"
      });
    }

    const synthesis = await buildSiteSynthesis(site);
    res.status(200).json({ ...synthesis, source: "mongo-fallback" });
  } catch (error) {
    next(error);
  }
});

app.post("/login", async (req, res, next) => {
  try {
    if (rejectOperatorKeys(req.body)) {
      await logRejectedDocument(req, "operator-key-rejected");
      return res.status(400).json({ erreur: "entree invalide" });
    }
    const { login, mot_de_passe } = req.body;
    if (typeof login !== "string" || typeof mot_de_passe !== "string") {
      return res.status(400).json({ erreur: "entree invalide" });
    }

    const loginKeyId = crypto.createHash("sha256").update(login).digest("hex").slice(0, 16);
    const ipKeyId = crypto.createHash("sha256").update(req.ip || "unknown").digest("hex").slice(0, 16);
    const loginFailuresKey = `echecs:login:${loginKeyId}`;
    const ipFailuresKey = `echecs:ip:${ipKeyId}`;
    const windowSeconds = 900;
    const failureScript = `
      local count = redis.call("INCR", KEYS[1])
      if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
      return count
    `;
    const redis = getRedis();
    const loginFailures = await redis.eval(failureScript, 1, loginFailuresKey, windowSeconds);
    const ipFailures = await redis.eval(failureScript, 1, ipFailuresKey, windowSeconds);

    if (loginFailures > 5 || ipFailures > 5) {
      return res.status(429).json({
        erreur: "trop de tentatives",
        retry_after_seconds: Math.max(
          await redis.ttl(loginFailuresKey),
          await redis.ttl(ipFailuresKey)
        )
      });
    }

    const db = getDatabase();
    const user = await db.collection("users").findOne({ login });
    if (!user || !verifyPassword(mot_de_passe, user.password_hash)) {
      return res.status(401).json({ erreur: "authentification refusee" });
    }
    await redis.del(loginFailuresKey, ipFailuresKey);
    res.status(200).json({ ok: true, login: user.login, role: user.role });
  } catch (error) {
    next(error);
  }
});

if (process.env.J2_EXERCISE_INSECURE === "true") {
  app.post("/exercise/login-vulnerable", async (req, res, next) => {
    try {
      const db = getDatabase();
      const user = await db.collection("users").findOne({
        login: req.body.login,
        password_hash: req.body.mot_de_passe
      });
      res.status(200).json({ ok: Boolean(user), user: user?.login });
    } catch (error) {
      next(error);
    }
  });
}

app.post("/inspections", async (req, res, next) => {
  try {
    if (rejectOperatorKeys(req.body)) {
      await logRejectedDocument(req, "operator-key-rejected");
      return res.status(400).json({ erreur: "entree invalide" });
    }
    const parsed = inspectionSchema.safeParse(req.body);
    if (!parsed.success) {
      await logRejectedDocument(req, "zod-validation-rejected", {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          code: issue.code
        }))
      });
      return res.status(400).json({
        erreur: "document invalide",
        details: parsed.error.issues
      });
    }

    const db = getDatabase();
    if (!await db.collection("hives").findOne({ code: parsed.data.ruche_id })) {
      await logRejectedDocument(req, "unknown-hive-rejected");
      return res.status(400).json({ erreur: "ruche inconnue" });
    }

    const id = parsed.data._id || crypto.randomUUID();
    const incomingVersion = parsed.data.version || 1;
    const now = new Date();
    const payloadHash = inspectionPayloadHash(parsed.data);
    const inspections = db.collection("inspections");
    const existing = await inspections.findOne({ _id: id });

    if (existing) {
      if (existing.version !== incomingVersion) {
        return res.status(409).json({
          erreur: "conflit",
          versionServeur: existing.version,
          versionRequise: incomingVersion
        });
      }
      if (existing.payload_hash && existing.payload_hash !== payloadHash) {
        return res.status(409).json({
          erreur: "conflit",
          versionServeur: existing.version,
          raison: "meme identifiant avec contenu different",
          resolution: "arbitrage manuel"
        });
      }
      return res.status(200).json({ _id: id, dejaRecue: true });
    }

    const document = {
      _id: id,
      ruche_id: parsed.data.ruche_id,
      date: parsed.data.date ? new Date(parsed.data.date) : now,
      etat: parsed.data.etat,
      observations: parsed.data.observations,
      version: incomingVersion,
      payload_hash: payloadHash,
      created_at: now,
      updated_at: now,
      origine: "api"
    };

    let result;
    try {
      result = await inspections.updateOne(
        { _id: id },
        { $setOnInsert: document },
        { upsert: true }
      );
    } catch (error) {
      if (error.code === 11000) {
        const concurrent = await inspections.findOne({ _id: id });
        if (
          concurrent &&
          concurrent.version === incomingVersion &&
          concurrent.payload_hash === payloadHash
        ) {
          return res.status(200).json({ _id: id, dejaRecue: true });
        }
        return res.status(409).json({
          erreur: "conflit concurrent",
          resolution: "arbitrage manuel"
        });
      }
      throw error;
    }

    if (result.upsertedCount === 0) {
      return res.status(200).json({ _id: id, dejaRecue: true });
    }
    await invalidateSiteCachesForHives([document.ruche_id]);
    if (document.etat === "critique") {
      const hive = await db.collection("hives").findOne({ code: document.ruche_id });
      if (hive?.site) {
        await getRedis().publish(
          `alertes:${hive.site}`,
          JSON.stringify({
            ruche_id: document.ruche_id,
            inspection_id: document._id,
            etat: document.etat,
            date: document.date.toISOString()
          })
        );
      }
    }
    res.status(201).json({ _id: id, dejaRecue: false });
  } catch (error) {
    if (error.code === 121) {
      await logRejectedDocument(req, "mongodb-validation-rejected");
      return res.status(400).json({ erreur: "validation MongoDB refusee" });
    }
    next(error);
  }
});

app.get("/inspections/:id", async (req, res, next) => {
  try {
    const inspection = await getDatabase()
      .collection("inspections")
      .findOne({ _id: req.params.id });
    if (!inspection) {
      return res.status(404).json({ erreur: "inspection introuvable" });
    }
    res.status(200).json(inspection);
  } catch (error) {
    next(error);
  }
});

app.get("/ruches/:id/inspections", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit || 20), 100);
    if (!Number.isInteger(limit) || limit < 1) {
      return res.status(400).json({ erreur: "limite invalide" });
    }

    const filter = { ruche_id: req.params.id };
    if (req.query.date && req.query.cursor_id) {
      const cursorDate = new Date(String(req.query.date));
      if (Number.isNaN(cursorDate.getTime())) {
        return res.status(400).json({ erreur: "curseur invalide" });
      }
      filter.$or = [
        { date: { $lt: cursorDate } },
        {
          date: cursorDate,
          _id: { $lt: String(req.query.cursor_id) }
        }
      ];
    }

    const inspections = await getDatabase()
      .collection("inspections")
      .find(filter)
      .sort({ date: -1, _id: -1 })
      .limit(limit)
      .toArray();

    const last = inspections.at(-1);
    res.status(200).json({
      data: inspections,
      nextCursor: last
        ? { date: last.date, cursor_id: last._id }
        : null
    });
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ erreur: "erreur interne" });
});

export async function startServer() {
  await connectDatabase(mongoUri, mongoDbName);
  await connectRedis();
  await seedUsers(getDatabase());
  await getDatabase().collection("inspections").createIndex(
    { ruche_id: 1, date: -1, _id: -1 }
  );
  await getDatabase().collection("inspections").createIndex(
    { date: -1, _id: -1 }
  );
  const host = process.env.HOST || "127.0.0.1";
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
  process.exit(0);
});
