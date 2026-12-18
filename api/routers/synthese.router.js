import crypto from "node:crypto";
import { Router } from "express";
import { getDatabase } from "../config/db.js";
import { getRedis } from "../config/redis.js";

const router = Router();

function randomTtlSeconds(baseSeconds, spreadSeconds = 30) {
  return baseSeconds + Math.floor(Math.random() * spreadSeconds);
}

async function buildSiteSynthesis(site) {
  const db = getDatabase();
  const hiveCodes = await db.collection("hives").distinct("code", { site });
  const hives = hiveCodes.length;
  const inspections = await db.collection("inspections").countDocuments({
    ruche_id: { $in: hiveCodes }
  });
  const measures = await db.collection("measures").aggregate([
    { $match: { ruche_id: { $in: hiveCodes } } },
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

export async function invalidateSiteCachesForHives(hiveCodes) {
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

router.get("/synthese/:site", async (req, res, next) => {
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

export default router;
