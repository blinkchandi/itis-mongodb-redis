import { Router } from "express";
import { getPostgresPool } from "../config/postgres.js";

const router = Router();

router.get("/sites", async (req, res, next) => {
  try {
    const conditions = [];
    const params = [];
    if (req.query.pays) {
      params.push(String(req.query.pays));
      conditions.push(`s.pays = $${params.length}`);
    }
    if (req.query.climat) {
      params.push(String(req.query.climat));
      conditions.push(`s.climat = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await getPostgresPool().query(
      `SELECT s.id, s.nom, s.pays, s.climat, COUNT(h.code)::int AS nombre_ruches
       FROM sites s
       LEFT JOIN hives h ON h.site_id = s.id
       ${where}
       GROUP BY s.id
       ORDER BY s.id`,
      params
    );
    res.status(200).json({ source: "postgresql", count: rows.length, data: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/sites/:id", async (req, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(
      `SELECT s.id, s.nom, s.pays, s.climat, COUNT(h.code)::int AS nombre_ruches
       FROM sites s
       LEFT JOIN hives h ON h.site_id = s.id
       WHERE s.id = $1
       GROUP BY s.id`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ erreur: "site introuvable" });
    }
    res.status(200).json({ source: "postgresql", data: rows[0] });
  } catch (error) {
    next(error);
  }
});

export default router;
