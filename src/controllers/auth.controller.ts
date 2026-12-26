import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { signAuthToken, type JwtConfig } from "../common/auth/jwt.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../common/errors/app-error.js";
import type { TenantRepository } from "../repositories/tenant.repository.js";
import type { UserRepository } from "../repositories/user.repository.js";
import {
  createTenantSchema,
  createUserSchema,
  issueTokenSchema,
} from "../validators/auth.validator.js";

function parseOrThrow<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  input: unknown
): z.infer<TSchema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new ValidationError(message, "VALIDATION_ERROR");
  }
  return result.data;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export interface AuthControllerDependencies {
  jwtConfig: JwtConfig;
  tenantRepository: Pick<TenantRepository, "create" | "findById">;
  userRepository: Pick<UserRepository, "create" | "findByTenantAndEmail">;
}

export function createAuthController(deps: AuthControllerDependencies) {
  return {
    createTenant: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const body = parseOrThrow(createTenantSchema, req.body);
        const tenant = await deps.tenantRepository.create({ name: body.name });
        res.status(201).json({ data: tenant });
      } catch (error) {
        next(error);
      }
    },

    createUser: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const body = parseOrThrow(createUserSchema, req.body);
        const tenant = await deps.tenantRepository.findById(body.tenantId);
        if (!tenant) {
          throw new NotFoundError("Tenant not found", "TENANT_NOT_FOUND");
        }
        if (tenant.status !== "active") {
          throw new ForbiddenError("Tenant account is inactive", "TENANT_INACTIVE");
        }

        try {
          const user = await deps.userRepository.create({
            tenantId: body.tenantId,
            email: body.email.toLowerCase(),
            displayName: body.displayName,
            role: body.role,
          });
          res.status(201).json({ data: user });
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new BadRequestError(
              "A user with this email already exists in the tenant",
              "USER_ALREADY_EXISTS"
            );
          }
          throw error;
        }
      } catch (error) {
        next(error);
      }
    },

    issueToken: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const body = parseOrThrow(issueTokenSchema, req.body);
        const tenant = await deps.tenantRepository.findById(body.tenantId);
        if (!tenant) {
          throw new NotFoundError("Tenant not found", "TENANT_NOT_FOUND");
        }
        if (tenant.status !== "active") {
          throw new ForbiddenError("Tenant account is inactive", "TENANT_INACTIVE");
        }

        const user = await deps.userRepository.findByTenantAndEmail(
          body.tenantId,
          body.email.toLowerCase()
        );
        if (!user) {
          throw new NotFoundError("User not found", "USER_NOT_FOUND");
        }
        if (user.status !== "active") {
          throw new ForbiddenError("User account is inactive", "USER_INACTIVE");
        }

        const expiresIn = "24h";
        const token = signAuthToken(
          { userId: user.id, tenantId: user.tenantId },
          deps.jwtConfig,
          expiresIn
        );

        res.status(200).json({
          data: {
            token,
            expiresIn,
            user,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  };
}
