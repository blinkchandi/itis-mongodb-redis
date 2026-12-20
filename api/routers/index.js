import { Router } from "express";
import authRouter from "./auth.router.js";
import healthRouter from "./health.router.js";
import hivesRouter from "./hives.router.js";
import inspectionsRouter from "./inspections.router.js";
import measuresRouter from "./measures.router.js";
import recoltesRouter from "./recoltes.router.js";
import redisRouter from "./redis.router.js";
import sessionsRouter from "./sessions.router.js";
import sitesRouter from "./sites.router.js";
import syntheseRouter from "./synthese.router.js";
import usersRouter from "./users.router.js";

const router = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(sessionsRouter);
router.use(inspectionsRouter);
router.use(measuresRouter);
router.use(sitesRouter);
router.use(hivesRouter);
router.use(usersRouter);
router.use(recoltesRouter);
router.use(syntheseRouter);
router.use(redisRouter);

export default router;
