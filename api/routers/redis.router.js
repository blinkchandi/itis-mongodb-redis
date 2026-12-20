import { Router } from "express";
import { getRedis } from "../config/redis.js";

const router = Router();

router.get("/redis/ruches/:code/etat", async (req, res, next) => {
  try {
    const code = String(req.params.code);
    const redis = getRedis();
    let key = `ruche:last:${code}`;
    let data = await redis.hgetall(key);
    if (!data || Object.keys(data).length === 0) {
      key = `ruche:${code}`;
      data = await redis.hgetall(key);
    }
    if (!data || Object.keys(data).length === 0) {
      return res.status(404).json({ erreur: "etat ruche absent du cache Redis" });
    }
    const ttl = await redis.ttl(key);
    res.status(200).json({ source: "redis", key, ttl_seconds: ttl, data });
  } catch (error) {
    next(error);
  }
});

router.get("/redis/risques", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit || 20), 100);
    const redis = getRedis();
    let key = "ruche:risques";
    let raw = await redis.zrevrange(key, 0, limit - 1, "WITHSCORES");
    if (!raw.length) {
      key = "risque";
      raw = await redis.zrevrange(key, 0, limit - 1, "WITHSCORES");
    }
    const data = [];
    for (let i = 0; i < raw.length; i += 2) {
      data.push({ ruche_id: raw[i], score_risque: Number(raw[i + 1]) });
    }
    res.status(200).json({ source: "redis", key, count: data.length, data });
  } catch (error) {
    next(error);
  }
});

router.get("/redis/visites", async (_req, res, next) => {
  try {
    const redis = getRedis();
    let key = "visites:file";
    let items = await redis.lrange(key, 0, -1);
    if (!items.length) {
      key = "file:envois";
      items = await redis.lrange(key, 0, -1);
    }
    res.status(200).json({ source: "redis", key, count: items.length, data: items });
  } catch (error) {
    next(error);
  }
});

router.get("/redis/alertes", async (_req, res, next) => {
  try {
    const redis = getRedis();
    const keys = await redis.lrange("alertes:historique", 0, -1);
    const data = [];
    for (const key of keys) {
      const raw = await redis.get(key);
      if (raw) {
        try {
          data.push({ key, ...JSON.parse(raw) });
        } catch {
          data.push({ key, message: raw });
        }
      }
    }
    res.status(200).json({ source: "redis", count: data.length, data });
  } catch (error) {
    next(error);
  }
});

router.post("/redis/alertes/:site", async (req, res, next) => {
  try {
    const site = String(req.params.site);
    const { ruche_id, type, message } = req.body || {};
    if (typeof ruche_id !== "string" || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ erreur: "ruche_id et message sont requis" });
    }
    const payload = {
      site,
      ruche_id,
      type: typeof type === "string" && type.trim() ? type : "alerte_manuelle",
      message: message.trim(),
      date: new Date().toISOString()
    };
    const subscribers = await getRedis().publish(`alertes:${site}`, JSON.stringify(payload));
    res.status(201).json({
      source: "redis-pubsub",
      channel: `alertes:${site}`,
      subscribers_notified: subscribers,
      payload
    });
  } catch (error) {
    next(error);
  }
});

export default router;
