import { z } from "zod";

export const businessRuleSchema = z
  .object({
    id: z.string().trim().min(1),
    description: z.string().trim().min(1),
  })
  .strict();

export const tableGuidanceSchema = z
  .object({
    meaning: z.string().trim().min(1),
    joinGuidance: z.string().trim().min(1),
  })
  .strict();

export const businessRulesFileSchema = z
  .object({
    version: z.number().int().positive(),
    schema: z.literal("ecommerce"),
    rules: z.array(businessRuleSchema).min(1),
    tableGuidance: z.record(z.string(), tableGuidanceSchema),
  })
  .strict();

export const metricDefinitionSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    definition: z.string().trim().min(1),
    tables: z.array(z.string().trim().min(1)).min(1),
    guidance: z.string().trim().min(1),
  })
  .strict();

export const metricsFileSchema = z
  .object({
    version: z.number().int().positive(),
    schema: z.literal("ecommerce"),
    metrics: z.array(metricDefinitionSchema).min(1),
  })
  .strict();

export type BusinessRule = z.infer<typeof businessRuleSchema>;
export type TableGuidance = z.infer<typeof tableGuidanceSchema>;
export type BusinessRulesFile = z.infer<typeof businessRulesFileSchema>;
export type MetricDefinition = z.infer<typeof metricDefinitionSchema>;
export type MetricsFile = z.infer<typeof metricsFileSchema>;

export interface BusinessMetadata {
  schema: "ecommerce";
  rules: BusinessRule[];
  tableGuidance: Record<string, TableGuidance>;
  metrics: MetricDefinition[];
}
