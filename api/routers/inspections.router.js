import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { getDatabase, logRejectedDocument } from "../config/db.js";
import { getRedis } from "../config/redis.js";
import { rejectOperatorKeys } from "../config/security.js";
import { invalidateSiteCachesForHives } from "./synthese.router.js";

const router = Router();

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

router.post("/inspections", async (req, res, next) => {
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

router.get("/inspections/:id", async (req, res, next) => {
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

router.get("/ruches/:id/inspections", async (req, res, next) => {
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

export default router;
