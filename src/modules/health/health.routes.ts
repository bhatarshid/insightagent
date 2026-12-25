import { Router } from "express";
import { getHealthController } from "./health.controller.js";

export function createHealthRouter(): Router {
  const router = Router();
  router.get("/", getHealthController);
  return router;
}
