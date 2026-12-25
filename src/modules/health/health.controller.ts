import type { Request, Response } from "express";
import { getHealthStatus, type HealthStatus } from "./health.service.js";

export function getHealthController(
  _req: Request,
  res: Response<HealthStatus>
): void {
  res.status(200).json(getHealthStatus());
}
