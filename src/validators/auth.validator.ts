import { z } from "zod";

export const createTenantSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "name must not be empty")
      .max(255, "name must be at most 255 characters"),
  })
  .strict();

export const createUserSchema = z
  .object({
    tenantId: z.string().uuid("tenantId must be a valid UUID"),
    email: z.string().trim().email("email must be a valid email address").max(255),
    displayName: z
      .string()
      .trim()
      .min(1, "displayName must not be empty")
      .max(255, "displayName must be at most 255 characters"),
    role: z
      .string()
      .trim()
      .min(1, "role must not be empty")
      .max(30, "role must be at most 30 characters")
      .default("analyst"),
  })
  .strict();

export const issueTokenSchema = z
  .object({
    tenantId: z.string().uuid("tenantId must be a valid UUID"),
    email: z.string().trim().email("email must be a valid email address").max(255),
  })
  .strict();

export type CreateTenantDto = z.infer<typeof createTenantSchema>;
export type CreateUserDto = z.infer<typeof createUserSchema>;
export type IssueTokenDto = z.infer<typeof issueTokenSchema>;
