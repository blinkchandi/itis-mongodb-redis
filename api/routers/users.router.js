import { Router } from "express";
import { getPostgresPool } from "../config/postgres.js";

const router = Router();

router.get("/users", async (req, res, next) => {
  try {
    const conditions = [];
    const params = [];
    if (req.query.role) {
      params.push(String(req.query.role));
      conditions.push(`role = $${params.length}`);
    }
    if (req.query.pays) {
      params.push(String(req.query.pays));
      conditions.push(`pays = $${params.length}`);
    }
    if (req.query.site_id) {
      params.push(String(req.query.site_id));
      conditions.push(`site_id = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await getPostgresPool().query(
      `SELECT id, nom, prenom, email, role, pays, site_id, cooperative, mfa_active, actif
       FROM users
       ${where}
       ORDER BY id`,
      params
    );
    res.status(200).json({ source: "postgresql", count: rows.length, data: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/users/:id", async (req, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(
      `SELECT id, nom, prenom, email, role, pays, site_id, cooperative, mfa_active, actif
       FROM users
       WHERE id = $1`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ erreur: "utilisateur introuvable" });
    }
    res.status(200).json({ source: "postgresql", data: rows[0] });
  } catch (error) {
    next(error);
  }
});

export default router;
