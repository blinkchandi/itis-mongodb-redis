import { Router } from "express";
import { getPostgresPool } from "../config/postgres.js";

const router = Router();

function formatHiveRow(row) {
  return {
    code: row.code,
    site_id: row.site_id,
    espece: row.espece,
    actif: row.actif,
    tags: row.tags || [],
    position: {
      type: "Point",
      coordinates: [Number(row.longitude), Number(row.latitude)]
    }
  };
}

router.get("/hives", async (req, res, next) => {
  try {
    const conditions = [];
    const params = [];
    if (req.query.site) {
      params.push(String(req.query.site));
      conditions.push(`h.site_id = $${params.length}`);
    }
    if (req.query.actif === "true" || req.query.actif === "false") {
      params.push(req.query.actif === "true");
      conditions.push(`h.actif = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await getPostgresPool().query(
      `SELECT h.code, h.site_id, h.espece, h.actif,
              ST_X(h.position) AS longitude,
              ST_Y(h.position) AS latitude,
              COALESCE(array_agg(t.tag ORDER BY t.tag) FILTER (WHERE t.tag IS NOT NULL), '{}') AS tags
       FROM hives h
       LEFT JOIN hive_tags t ON t.hive_code = h.code
       ${where}
       GROUP BY h.code
       ORDER BY h.code`,
      params
    );
    const data = rows.map(formatHiveRow);
    res.status(200).json({ source: "postgresql+postgis", count: data.length, data });
  } catch (error) {
    next(error);
  }
});

router.get("/hives/:code", async (req, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(
      `SELECT h.code, h.site_id, h.espece, h.actif,
              ST_X(h.position) AS longitude,
              ST_Y(h.position) AS latitude,
              COALESCE(array_agg(t.tag ORDER BY t.tag) FILTER (WHERE t.tag IS NOT NULL), '{}') AS tags
       FROM hives h
       LEFT JOIN hive_tags t ON t.hive_code = h.code
       WHERE h.code = $1
       GROUP BY h.code`,
      [req.params.code]
    );
    if (!rows.length) {
      return res.status(404).json({ erreur: "ruche introuvable" });
    }
    res.status(200).json({ source: "postgresql+postgis", data: formatHiveRow(rows[0]) });
  } catch (error) {
    next(error);
  }
});

export default router;
