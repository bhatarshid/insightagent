import { describe, expect, it, vi } from "vitest";
import { BadRequestError } from "../../../src/common/errors/app-error.js";
import { EvidenceFindingService } from "../../../src/services/evidence-finding.service.js";

const now = new Date("2026-01-01T00:00:00.000Z");

describe("EvidenceFindingService", () => {
  it("rejects fact findings without evidence references", async () => {
    const service = new EvidenceFindingService({
      evidenceRepository: { create: vi.fn(), listByAgentRun: vi.fn() },
      findingRepository: { create: vi.fn(), listByAgentRun: vi.fn() },
      findingEvidenceRepository: {
        link: vi.fn(),
        listEvidenceIdsByFinding: vi.fn(),
      },
    });

    await expect(
      service.recordFinding({
        agentRunId: "run-1",
        type: "fact",
        statement: "Revenue grew 20%",
        evidenceIds: [],
      })
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_FACT",
    });
  });

  it("allows assumptions and limitations without evidence references", async () => {
    const findingRepository = {
      create: vi.fn().mockResolvedValueOnce({
        id: "f-1",
        agentRunId: "run-1",
        type: "assumption",
        statement: "Single currency assumed",
        createdAt: now,
      }),
      listByAgentRun: vi.fn(),
    };
    const service = new EvidenceFindingService({
      evidenceRepository: { create: vi.fn(), listByAgentRun: vi.fn() },
      findingRepository,
      findingEvidenceRepository: {
        link: vi.fn(),
        listEvidenceIdsByFinding: vi.fn(),
      },
    });

    const result = await service.recordFinding({
      agentRunId: "run-1",
      type: "assumption",
      statement: "Single currency assumed",
    });

    expect(result.evidenceIds).toEqual([]);
    expect(result.type).toBe("assumption");
  });

  it("rejects findings referencing evidence from another run", async () => {
    const service = new EvidenceFindingService({
      evidenceRepository: {
        create: vi.fn(),
        listByAgentRun: vi.fn().mockResolvedValueOnce([
          {
            id: "ev-owned",
            agentRunId: "run-1",
            toolExecutionId: "te-1",
            description: "Valid",
            data: {},
            createdAt: now,
          },
        ]),
      },
      findingRepository: { create: vi.fn(), listByAgentRun: vi.fn() },
      findingEvidenceRepository: {
        link: vi.fn(),
        listEvidenceIdsByFinding: vi.fn(),
      },
    });

    await expect(
      service.recordFinding({
        agentRunId: "run-1",
        type: "fact",
        statement: "Cross-run claim",
        evidenceIds: ["ev-other-run"],
      })
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it("persists fact findings and links deduplicated valid evidence IDs", async () => {
    const link = vi.fn().mockResolvedValue({ findingId: "f-1", evidenceId: "ev-1" });
    const service = new EvidenceFindingService({
      evidenceRepository: {
        create: vi.fn(),
        listByAgentRun: vi.fn().mockResolvedValueOnce([
          {
            id: "ev-1",
            agentRunId: "run-1",
            toolExecutionId: "te-1",
            description: "Revenue query",
            data: { net_revenue: 1000 },
            createdAt: now,
          },
        ]),
      },
      findingRepository: {
        create: vi.fn().mockResolvedValueOnce({
          id: "f-1",
          agentRunId: "run-1",
          type: "fact",
          statement: "Net revenue is 1000",
          createdAt: now,
        }),
        listByAgentRun: vi.fn(),
      },
      findingEvidenceRepository: {
        link,
        listEvidenceIdsByFinding: vi.fn(),
      },
    });

    const result = await service.recordFinding({
      agentRunId: "run-1",
      type: "fact",
      statement: "Net revenue is 1000",
      evidenceIds: ["ev-1", "ev-1"],
    });

    expect(link).toHaveBeenCalledTimes(1);
    expect(link).toHaveBeenCalledWith("f-1", "ev-1");
    expect(result.evidenceIds).toEqual(["ev-1"]);
  });
});
