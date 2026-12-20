import { Router } from "express";
import { z } from "zod";
import { getDatabase, logRejectedDocument } from "../config/db.js";
import { rejectOperatorKeys } from "../config/security.js";

const router = Router();

const measureSchema = z.object({
  ruche_id: z.string().min(1),
  date: z.string().datetime({ offset: true }).optional(),
  temperature: z.number().min(-20).max(70),
  humidite: z.number().min(0).max(100),
  poids_kg: z.number().positive()
}).strict();

router.get("/measures", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit || 20), 200);
    if (!Number.isInteger(limit) || limit < 1) {
      return res.status(400).json({ erreur: "limite invalide" });
    }

    const filter = {};
    if (req.query.ruche_id) {
      filter.ruche_id = String(req.query.ruche_id);
    }
    if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) {
        const fromDate = new Date(String(req.query.from));
        if (Number.isNaN(fromDate.getTime())) {
          return res.status(400).json({ erreur: "date 'from' invalide" });
        }
        filter.date.$gte = fromDate;
      }
      if (req.query.to) {
        const toDate = new Date(String(req.query.to));
        if (Number.isNaN(toDate.getTime())) {
          return res.status(400).json({ erreur: "date 'to' invalide" });
        }
        filter.date.$lte = toDate;
      }
    }

    const col = getDatabase().collection("measures");
    const data = await col.find(filter).sort({ date: -1 }).limit(limit).toArray();
    res.status(200).json({ source: "mongodb", count: data.length, data });
  } catch (error) {
    next(error);
  }
});

router.get("/ruches/:id/measures", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit || 20), 200);
    if (!Number.isInteger(limit) || limit < 1) {
      return res.status(400).json({ erreur: "limite invalide" });
    }
    const rucheId = String(req.params.id);
    const col = getDatabase().collection("measures");

    const [data, stats] = await Promise.all([
      col.find({ ruche_id: rucheId }).sort({ date: -1 }).limit(limit).toArray(),
      col.aggregate([
        { $match: { ruche_id: rucheId } },
        {
          $group: {
            _id: "$ruche_id",
            total_mesures: { $sum: 1 },
            temperature_moyenne: { $avg: "$temperature" },
            humidite_moyenne: { $avg: "$humidite" },
            poids_moyen_kg: { $avg: "$poids_kg" }
          }
        }
      ]).toArray()
    ]);

    res.status(200).json({
      source: "mongodb",
      ruche_id: rucheId,
      resume: stats[0] || null,
      count: data.length,
      data
    });
  } catch (error) {
    next(error);
  }
});

router.post("/measures", async (req, res, next) => {
  try {
    if (rejectOperatorKeys(req.body)) {
      await logRejectedDocument(req, "operator-key-rejected");
      return res.status(400).json({ erreur: "entree invalide" });
    }
    const parsed = measureSchema.safeParse(req.body);
    if (!parsed.success) {
      await logRejectedDocument(req, "zod-measure-validation-rejected", {
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), code: i.code }))
      });
      return res.status(400).json({ erreur: "mesure invalide", details: parsed.error.issues });
    }

    const db = getDatabase();
    if (!await db.collection("hives").findOne({ code: parsed.data.ruche_id })) {
      await logRejectedDocument(req, "unknown-hive-rejected");
      return res.status(400).json({ erreur: "ruche inconnue" });
    }

    const doc = {
      ruche_id: parsed.data.ruche_id,
      date: parsed.data.date ? new Date(parsed.data.date) : new Date(),
      temperature: parsed.data.temperature,
      humidite: parsed.data.humidite,
      poids_kg: parsed.data.poids_kg
    };
    const result = await db.collection("measures").insertOne(doc);
    res.status(201).json({ source: "mongodb", _id: result.insertedId, data: doc });
  } catch (error) {
    if (error.code === 121) {
      await logRejectedDocument(req, "mongodb-validation-rejected");
      return res.status(400).json({ erreur: "validation MongoDB refusee" });
    }
    next(error);
  }
});

export default router;
