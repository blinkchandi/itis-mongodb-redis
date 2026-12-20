import { Router } from "express";
import { getPostgresPool } from "../config/postgres.js";

const router = Router();

router.get("/recoltes", async (req, res, next) => {
  try {
    const conditions = [];
    const params = [];
    if (req.query.site_id) {
      params.push(String(req.query.site_id));
      conditions.push(`r.site_id = $${params.length}`);
    }
    if (req.query.ruche_id) {
      params.push(String(req.query.ruche_id));
      conditions.push(`r.ruche_id = $${params.length}`);
    }
    if (req.query.statut) {
      params.push(String(req.query.statut));
      conditions.push(`r.statut_validation = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await getPostgresPool().query(
      `SELECT r.id, r.ruche_id, r.site_id, s.nom AS site_nom, r.apiculteur_id,
              u.prenom || ' ' || u.nom AS apiculteur_nom,
              r.date_recolte, r.poids_declare_kg::float, r.poids_predit_ml_kg::float,
              r.ecart_pct::float, r.statut_validation, r.flore_dominante
       FROM recoltes r
       JOIN sites s ON s.id = r.site_id
       JOIN users u ON u.id = r.apiculteur_id
       ${where}
       ORDER BY r.date_recolte DESC`,
      params
    );
    res.status(200).json({ source: "postgresql", count: rows.length, data: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/recoltes/:id", async (req, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(
      `SELECT r.id, r.ruche_id, r.site_id, s.nom AS site_nom, r.apiculteur_id,
              u.prenom || ' ' || u.nom AS apiculteur_nom,
              r.date_recolte, r.poids_declare_kg::float, r.poids_predit_ml_kg::float,
              r.ecart_pct::float, r.statut_validation, r.flore_dominante
       FROM recoltes r
       JOIN sites s ON s.id = r.site_id
       JOIN users u ON u.id = r.apiculteur_id
       WHERE r.id = $1`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ erreur: "recolte introuvable" });
    }
    res.status(200).json({ source: "postgresql", data: rows[0] });
  } catch (error) {
    next(error);
  }
});

export default router;
