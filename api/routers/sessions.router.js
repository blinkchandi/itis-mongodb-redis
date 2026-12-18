import crypto from "node:crypto";
import { Router } from "express";
import { getRedis } from "../config/redis.js";

const router = Router();

router.post("/sessions", async (req, res, next) => {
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

router.get("/sessions/:jti", async (req, res, next) => {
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

router.delete("/sessions/:jti", async (req, res, next) => {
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

export default router;
