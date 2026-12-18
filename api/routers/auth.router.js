import crypto from "node:crypto";
import { Router } from "express";
import { getDatabase, logRejectedDocument } from "../config/db.js";
import { getRedis } from "../config/redis.js";
import { rejectOperatorKeys, verifyPassword } from "../config/security.js";

const router = Router();

const FAILURE_SCRIPT = `
  local count = redis.call("INCR", KEYS[1])
  if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
  return count
`;

router.post("/login", async (req, res, next) => {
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

    const redis = getRedis();
    const loginFailures = await redis.eval(FAILURE_SCRIPT, 1, loginFailuresKey, windowSeconds);
    const ipFailures = await redis.eval(FAILURE_SCRIPT, 1, ipFailuresKey, windowSeconds);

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
  router.post("/exercise/login-vulnerable", async (req, res, next) => {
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

export default router;
