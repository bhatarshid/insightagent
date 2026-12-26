import { describe, expect, it } from "vitest";
import { loadEvalCases } from "../../../scripts/run-evals.js";
import { SqlValidatorService } from "../../../src/services/sql-validator.service.js";

describe("eval-cases.yaml", () => {
  it("contains valid, unique cases and every referenceSql passes AST validation", async () => {
    const cases = await loadEvalCases();
    const validator = new SqlValidatorService();
    const ids = new Set<string>();

    expect(cases.length).toBeGreaterThanOrEqual(10);

    for (const evalCase of cases) {
      expect(ids.has(evalCase.id)).toBe(false);
      ids.add(evalCase.id);

      if (evalCase.referenceSql) {
        const result = validator.validate(evalCase.referenceSql);
        expect(result.valid, `Case ${evalCase.id}: ${result.valid ? "" : result.message}`).toBe(true);
      }
    }
  });
});
