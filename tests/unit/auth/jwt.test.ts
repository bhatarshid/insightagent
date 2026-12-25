import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import {
  signAuthToken,
  verifyAuthToken,
  type JwtConfig,
} from "../../../src/common/auth/jwt.js";
import { UnauthorizedError } from "../../../src/common/errors/app-error.js";

const testConfig: JwtConfig = {
  secret: "a-very-strong-test-secret-that-is-over-32-chars",
  issuer: "insight-agent",
  audience: "insight-agent-api",
};

const samplePayload = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
};

describe("JWT auth utility", () => {
  it("signs and verifies a valid token", () => {
    const token = signAuthToken(samplePayload, testConfig, "1h");

    const verified = verifyAuthToken(token, testConfig);

    expect(verified).toEqual(samplePayload);
  });

  it("rejects an expired token with TOKEN_EXPIRED", () => {
    const token = signAuthToken(samplePayload, testConfig, -10);

    try {
      verifyAuthToken(token, testConfig);
      expect.unreachable("Expected verifyAuthToken to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(UnauthorizedError);
      expect((error as UnauthorizedError).statusCode).toBe(401);
      expect((error as UnauthorizedError).code).toBe("TOKEN_EXPIRED");
    }
  });

  it("rejects a token signed with a different secret", () => {
    const token = signAuthToken(samplePayload, {
      ...testConfig,
      secret: "another-completely-different-secret-over-32-chars",
    });

    expect(() => verifyAuthToken(token, testConfig)).toThrow(UnauthorizedError);
  });

  it("rejects a token with wrong issuer or audience", () => {
    const wrongIssuer = signAuthToken(samplePayload, {
      ...testConfig,
      issuer: "other-service",
    });
    const wrongAudience = signAuthToken(samplePayload, {
      ...testConfig,
      audience: "other-api",
    });

    expect(() => verifyAuthToken(wrongIssuer, testConfig)).toThrow(
      UnauthorizedError
    );
    expect(() => verifyAuthToken(wrongAudience, testConfig)).toThrow(
      UnauthorizedError
    );
  });

  it("rejects a malformed or empty token", () => {
    expect(() => verifyAuthToken("", testConfig)).toThrow(UnauthorizedError);
    expect(() => verifyAuthToken("not-a-jwt", testConfig)).toThrow(
      UnauthorizedError
    );
  });

  it("rejects a token with invalid or missing claims", () => {
    const missingTenant = jwt.sign({}, testConfig.secret, {
      algorithm: "HS256",
      subject: samplePayload.userId,
      issuer: testConfig.issuer,
      audience: testConfig.audience,
    });

    const nonUuidClaims = jwt.sign(
      { tenantId: "not-a-uuid" },
      testConfig.secret,
      {
        algorithm: "HS256",
        subject: "not-a-uuid",
        issuer: testConfig.issuer,
        audience: testConfig.audience,
      }
    );

    expect(() => verifyAuthToken(missingTenant, testConfig)).toThrow(
      UnauthorizedError
    );
    expect(() => verifyAuthToken(nonUuidClaims, testConfig)).toThrow(
      UnauthorizedError
    );
  });
});
