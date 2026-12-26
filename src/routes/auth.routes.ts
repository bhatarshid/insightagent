import { Router } from "express";
import {
  createAuthController,
  type AuthControllerDependencies,
} from "../controllers/auth.controller.js";

export function createAuthRouter(deps: AuthControllerDependencies): Router {
  const router = Router();
  const controller = createAuthController(deps);

  router.post("/tenants", controller.createTenant);
  router.post("/users", controller.createUser);
  router.post("/token", controller.issueToken);

  return router;
}
