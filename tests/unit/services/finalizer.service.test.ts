import { describe, expect, it, vi } from "vitest";
import { createInitialAgentState } from "../../../src/agent/state/agent-state.js";
import { FinalizerService } from "../../../src/services/finalizer.service.js";

const now = new Date("2026-01-01T00:00:00.000Z");

const sampleEvidence = [
  {
    id: "ev-1",
    agentRunId: "run-1",
    toolExecutionId: "te-1",
    description: "Query returned 1 row(s).",
    data: { rows: [{ net_revenue: "58420.75" }], rowCount: 1, truncated: false },
    createdAt: now,
  },
];

describe("FinalizerService", () => {
  it("generates a grounded answer from collected evidence without exposing raw prompts", async () => {
    const generateText = vi.fn().mockResolvedValueOnce({
      text: "Net revenue is 58,420.75 based on delivered orders minus refunds.",
      model: "gemini-2.5-flash",
      usage: { inputTokens: 80, outputTokens: 20, totalTokens: 100 },
    });

    const service = new FinalizerService({ llmProvider: { generateText } });

    const result = await service.finalize({
      userQuestion: "What is net revenue?",
      finalState: {
        ...createInitialAgentState("What is net revenue?"),
        status: "running",
        currentDecision: { action: "final_answer" },
        investigationSummary: "Step 1: query returned 1 row(s).",
      },
      persistedEvidence: sampleEvidence,
    });

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(result.responseType).toBe("answer");
    expect(result.content).toContain("58,420.75");
  });

  it("returns clarification question directly without calling the LLM", async () => {
    const generateText = vi.fn();
    const service = new FinalizerService({ llmProvider: { generateText } });

    const result = await service.finalize({
      userQuestion: "Show revenue",
      finalState: {
        ...createInitialAgentState("Show revenue"),
        status: "needs_clarification",
        clarificationRequest: {
          question: "Which date range do you want to analyze?",
          reason: "Date range is missing",
        },
      },
      persistedEvidence: [],
    });

    expect(generateText).not.toHaveBeenCalled();
    expect(result.responseType).toBe("clarification");
    expect(result.content).toBe("Which date range do you want to analyze?");
  });

  it("returns safe_stop without calling LLM when stopped with no evidence", async () => {
    const generateText = vi.fn();
    const service = new FinalizerService({ llmProvider: { generateText } });

    const result = await service.finalize({
      userQuestion: "Show future sales",
      finalState: {
        ...createInitialAgentState("Show future sales"),
        status: "stopped",
        stopReason: "Maximum database queries reached",
      },
      persistedEvidence: [],
    });

    expect(generateText).not.toHaveBeenCalled();
    expect(result.responseType).toBe("safe_stop");
    expect(result.content).toContain("Maximum database queries reached");
  });

  it("generates a partial answer when stopped with collected evidence", async () => {
    const generateText = vi.fn().mockResolvedValueOnce({
      text: "Partial finding: net revenue is 58,420.75. Investigation stopped early due to query limit.",
      model: "gemini-2.5-flash",
    });
    const service = new FinalizerService({ llmProvider: { generateText } });

    const result = await service.finalize({
      userQuestion: "Compare net revenue across regions",
      finalState: {
        ...createInitialAgentState("Compare net revenue across regions"),
        status: "stopped",
        stopReason: "Maximum database queries reached",
      },
      persistedEvidence: sampleEvidence,
    });

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(result.responseType).toBe("partial_answer");
    expect(result.metadata.stopReason).toBe("Maximum database queries reached");
  });

  it("falls back safely when finalizer text generation throws", async () => {
    const generateText = vi.fn().mockRejectedValueOnce(new Error("boom"));
    const service = new FinalizerService({ llmProvider: { generateText } });

    const result = await service.finalize({
      userQuestion: "What is net revenue?",
      finalState: {
        ...createInitialAgentState("What is net revenue?"),
        status: "running",
        currentDecision: { action: "final_answer" },
      },
      persistedEvidence: sampleEvidence,
    });

    expect(result.responseType).toBe("answer");
    expect(result.metadata.finalizerFallback).toBe(true);
    expect(result.content).toContain("1 evidence record(s)");
  });
});
