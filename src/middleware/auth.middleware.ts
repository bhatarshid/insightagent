import type { NextFunction, Request, Response } from "express";
import { verifyAuthToken, type JwtConfig } from "../common/auth/jwt.js";
import {
  ForbiddenError,
  UnauthorizedError,
} from "../common/errors/app-error.js";
import type { TenantRepository } from "../repositories/tenant.repository.js";
import type { UserRepository } from "../repositories/user.repository.js";

export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

export interface AuthMiddlewareDependencies {
  jwtConfig: JwtConfig;
  userRepository: Pick<UserRepository, "findById">;
  tenantRepository: Pick<TenantRepository, "findById">;
}

function extractBearerToken(headerValue: string | undefined): string {
  if (!headerValue) {
    throw new UnauthorizedError("Missing Authorization header", "UNAUTHORIZED");
  }

  const parts = headerValue.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) {
    throw new UnauthorizedError(
      "Authorization header must use Bearer scheme",
      "UNAUTHORIZED"
    );
  }

  return parts[1];
}

export function createAuthMiddleware(deps: AuthMiddlewareDependencies) {
  return async function authMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const token = extractBearerToken(req.headers.authorization);
      const claims = verifyAuthToken(token, deps.jwtConfig);

      const tenant = await deps.tenantRepository.findById(claims.tenantId);
      if (!tenant) {
        throw new UnauthorizedError("Invalid authentication context", "UNAUTHORIZED");
      }
      if (tenant.status !== "active") {
        throw new ForbiddenError("Tenant account is inactive", "TENANT_INACTIVE");
      }

      const user = await deps.userRepository.findById(
        claims.userId,
        claims.tenantId
      );
      if (!user) {
        throw new UnauthorizedError("Invalid authentication context", "UNAUTHORIZED");
      }
      if (user.status !== "active") {
        throw new ForbiddenError("User account is inactive", "USER_INACTIVE");
      }

      req.auth = {
        userId: user.id,
        tenantId: user.tenantId,
        role: user.role,
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}
