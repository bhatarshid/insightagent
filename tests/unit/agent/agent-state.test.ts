import { END, START, StateGraph } from "@langchain/langgraph";
import { describe, expect, it } from "vitest";
import {
  AgentStateAnnotation,
  createInitialAgentState,
} from "../../../src/agent/state/agent-state.js";

describe("AgentState", () => {
  it("creates a fresh initial state per user message without trusted auth context", () => {
    const state = createInitialAgentState("What was net revenue last month?", [
      { role: "assistant", content: "Previous context" },
    ]);

    expect(state.userQuestion).toBe("What was net revenue last month?");
    expect(state.status).toBe("running");
    expect(state.currentStep).toBe(0);
    expect(state.queryCount).toBe(0);
    expect(state.messages).toEqual([
      { role: "assistant", content: "Previous context" },
      { role: "user", content: "What was net revenue last month?" },
    ]);
    expect(state.findings).toEqual([]);
    expect(state.evidence).toEqual([]);
    expect(state.toolResults).toEqual([]);
    expect(state.executedQueries).toEqual([]);
    expect(state).not.toHaveProperty("tenantId");
    expect(state).not.toHaveProperty("userId");
  });

  it("appends collection fields and overwrites scalar fields in a LangGraph StateGraph", async () => {
    const graph = new StateGraph(AgentStateAnnotation)
      .addNode("step1", () => ({
        currentStep: 1,
        investigationSummary: "first summary",
        evidence: [
          {
            id: "ev-1",
            toolName: "execute_readonly_query" as const,
            description: "First",
            data: { count: 1 },
          },
        ],
        findings: [
          { id: "f-1", type: "fact" as const, statement: "A", evidenceIds: ["ev-1"] },
        ],
      }))
      .addNode("step2", () => ({
        currentStep: 2,
        status: "completed" as const,
        investigationSummary: "updated summary",
        evidence: [
          {
            id: "ev-2",
            toolName: "execute_readonly_query" as const,
            description: "Second",
            data: { count: 2 },
          },
        ],
        findings: [
          { id: "f-2", type: "limitation" as const, statement: "B", evidenceIds: [] },
        ],
      }))
      .addEdge(START, "step1")
      .addEdge("step1", "step2")
      .addEdge("step2", END)
      .compile();

    const finalState = await graph.invoke(
      createInitialAgentState("Test question")
    );

    expect(finalState.currentStep).toBe(2);
    expect(finalState.status).toBe("completed");
    expect(finalState.investigationSummary).toBe("updated summary");
    expect(finalState.evidence.map((e) => e.id)).toEqual(["ev-1", "ev-2"]);
    expect(finalState.findings.map((f) => f.id)).toEqual(["f-1", "f-2"]);
  });
});
