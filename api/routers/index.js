import { Router } from "express";
import authRouter from "./auth.router.js";
import healthRouter from "./health.router.js";
import inspectionsRouter from "./inspections.router.js";
import sessionsRouter from "./sessions.router.js";
import syntheseRouter from "./synthese.router.js";

const router = Router();

router.use(healthRouter);
router.use(sessionsRouter);
router.use(syntheseRouter);
router.use(authRouter);
router.use(inspectionsRouter);

export default router;
