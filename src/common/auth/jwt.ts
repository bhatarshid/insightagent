import jwt, { type SignOptions } from "jsonwebtoken";
import { z } from "zod";
import { UnauthorizedError } from "../errors/app-error.js";

const authTokenClaimsSchema = z.object({
  sub: z.string().uuid(),
  tenantId: z.string().uuid(),
});

export interface JwtConfig {
  secret: string;
  issuer?: string;
  audience?: string;
}

export interface AuthTokenPayload {
  userId: string;
  tenantId: string;
}

export function signAuthToken(
  payload: AuthTokenPayload,
  config: JwtConfig,
  expiresIn: SignOptions["expiresIn"] = "1h"
): string {
  const options: SignOptions = {
    algorithm: "HS256",
    subject: payload.userId,
    expiresIn,
  };

  if (config.issuer) {
    options.issuer = config.issuer;
  }

  if (config.audience) {
    options.audience = config.audience;
  }

  return jwt.sign({ tenantId: payload.tenantId }, config.secret, options);
}

export function verifyAuthToken(
  token: string,
  config: JwtConfig
): AuthTokenPayload {
  if (!token || token.trim().length === 0) {
    throw new UnauthorizedError("Missing authentication token", "INVALID_TOKEN");
  }

  let decoded: string | jwt.JwtPayload;

  try {
    decoded = jwt.verify(token, config.secret, {
      algorithms: ["HS256"],
      ...(config.issuer ? { issuer: config.issuer } : {}),
      ...(config.audience ? { audience: config.audience } : {}),
    });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError("Authentication token expired", "TOKEN_EXPIRED");
    }

    throw new UnauthorizedError("Invalid authentication token", "INVALID_TOKEN");
  }

  if (typeof decoded !== "object" || decoded === null) {
    throw new UnauthorizedError("Invalid authentication token", "INVALID_TOKEN");
  }

  const parsed = authTokenClaimsSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new UnauthorizedError("Invalid authentication token claims", "INVALID_TOKEN");
  }

  return {
    userId: parsed.data.sub,
    tenantId: parsed.data.tenantId,
  };
}
