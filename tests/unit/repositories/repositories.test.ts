import { describe, expect, it, vi } from "vitest";
import type { QueryExecutor } from "../../../src/infrastructure/database/database.types.js";
import { AgentDecisionRepository } from "../../../src/repositories/agent-decision.repository.js";
import { AgentRunRepository } from "../../../src/repositories/agent-run.repository.js";
import { ConversationRepository } from "../../../src/repositories/conversation.repository.js";
import { EvidenceRepository } from "../../../src/repositories/evidence.repository.js";
import { FindingEvidenceRepository } from "../../../src/repositories/finding-evidence.repository.js";
import { FindingRepository } from "../../../src/repositories/finding.repository.js";
import { MessageRepository } from "../../../src/repositories/message.repository.js";
import { TenantRepository } from "../../../src/repositories/tenant.repository.js";
import { ToolExecutionRepository } from "../../../src/repositories/tool-execution.repository.js";
import { UserRepository } from "../../../src/repositories/user.repository.js";

const now = new Date("2026-01-01T00:00:00.000Z");

function createMockExecutor(): {
  executor: QueryExecutor;
  query: ReturnType<typeof vi.fn>;
} {
  const query = vi.fn();
  return {
    executor: { query } as unknown as QueryExecutor,
    query,
  };
}

describe("application repositories (unit)", () => {
  it("TenantRepository creates and maps tenant rows with parameterized SQL", async () => {
    const { executor, query } = createMockExecutor();
    query.mockResolvedValueOnce({
      rows: [
        {
          id: "t-1",
          name: "Acme",
          status: "active",
          created_at: now,
          updated_at: now,
        },
      ],
      rowCount: 1,
    });

    const repo = new TenantRepository(executor);
    const tenant = await repo.create({ name: "Acme" });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO app.tenants"),
      ["Acme", "active"]
    );
    expect(tenant).toEqual({
      id: "t-1",
      name: "Acme",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
  });

  it("UserRepository scopes findById by tenantId and returns null when missing", async () => {
    const { executor, query } = createMockExecutor();
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const repo = new UserRepository(executor);
    const user = await repo.findById("u-1", "t-1");

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE id = $1 AND tenant_id = $2"),
      ["u-1", "t-1"]
    );
    expect(user).toBeNull();
  });

  it("ConversationRepository scopes lookup and soft-archives conversations", async () => {
    const { executor, query } = createMockExecutor();
    query.mockResolvedValueOnce({
      rows: [
        {
          id: "c-1",
          tenant_id: "t-1",
          user_id: "u-1",
          title: "Revenue Q1",
          status: "archived",
          created_at: now,
          updated_at: now,
        },
      ],
      rowCount: 1,
    });

    const repo = new ConversationRepository(executor);
    const archived = await repo.archive("c-1", "t-1", "u-1");

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'archived'"),
      ["c-1", "t-1", "u-1"]
    );
    expect(archived?.status).toBe("archived");
  });

  it("MessageRepository serializes metadata as JSONB", async () => {
    const { executor, query } = createMockExecutor();
    query.mockResolvedValueOnce({
      rows: [
        {
          id: "m-1",
          conversation_id: "c-1",
          role: "user",
          content: "Total revenue?",
          metadata: { source: "api" },
          created_at: now,
        },
      ],
      rowCount: 1,
    });

    const repo = new MessageRepository(executor);
    const msg = await repo.create({
      conversationId: "c-1",
      role: "user",
      content: "Total revenue?",
      metadata: { source: "api" },
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO app.messages"),
      ["c-1", "user", "Total revenue?", JSON.stringify({ source: "api" })]
    );
    expect(msg.metadata).toEqual({ source: "api" });
  });

  it("AgentRunRepository completes a run with assistant message linkage", async () => {
    const { executor, query } = createMockExecutor();
    query.mockResolvedValueOnce({
      rows: [
        {
          id: "r-1",
          conversation_id: "c-1",
          user_message_id: "m-1",
          assistant_message_id: "m-2",
          status: "completed",
          analytical_goal: "Compute revenue",
          investigation_summary: "Done",
          current_step: 2,
          query_count: 1,
          stop_reason: null,
          started_at: now,
          completed_at: now,
          created_at: now,
        },
      ],
      rowCount: 1,
    });

    const repo = new AgentRunRepository(executor);
    const run = await repo.complete("r-1", {
      status: "completed",
      assistantMessageId: "m-2",
      investigationSummary: "Done",
      currentStep: 2,
      queryCount: 1,
      completedAt: now,
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE app.agent_runs"),
      ["r-1", "completed", "m-2", "Done", 2, 1, null, now]
    );
    expect(run?.assistantMessageId).toBe("m-2");
    expect(run?.status).toBe("completed");
  });

  it("AgentDecisionRepository persists structured decisions", async () => {
    const { executor, query } = createMockExecutor();
    const decisionData = { action: "final_answer" };
    query.mockResolvedValueOnce({
      rows: [
        {
          id: "d-1",
          agent_run_id: "r-1",
          step_number: 2,
          action: "final_answer",
          decision_data: decisionData,
          created_at: now,
        },
      ],
      rowCount: 1,
    });

    const repo = new AgentDecisionRepository(executor);
    const decision = await repo.create({
      agentRunId: "r-1",
      stepNumber: 2,
      action: "final_answer",
      decisionData,
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO app.agent_decisions"),
      ["r-1", 2, "final_answer", JSON.stringify(decisionData)]
    );
    expect(decision.stepNumber).toBe(2);
  });

  it("ToolExecutionRepository stores execution results and nullable error fields", async () => {
    const { executor, query } = createMockExecutor();
    query.mockResolvedValueOnce({
      rows: [
        {
          id: "te-1",
          agent_decision_id: "d-1",
          tool_name: "execute_readonly_query",
          arguments: { sql: "SELECT 1" },
          status: "success",
          result: { rows: [{ "?column?": 1 }] },
          error_code: null,
          error_message: null,
          retryable: false,
          duration_ms: 12,
          created_at: now,
        },
      ],
      rowCount: 1,
    });

    const repo = new ToolExecutionRepository(executor);
    const execution = await repo.create({
      agentDecisionId: "d-1",
      toolName: "execute_readonly_query",
      arguments: { sql: "SELECT 1" },
      status: "success",
      result: { rows: [{ "?column?": 1 }] },
      durationMs: 12,
    });

    expect(execution.toolName).toBe("execute_readonly_query");
    expect(execution.retryable).toBe(false);
    expect(execution.durationMs).toBe(12);
  });

  it("EvidenceRepository, FindingRepository, and FindingEvidenceRepository persist and link records", async () => {
    const { executor, query } = createMockExecutor();
    query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "ev-1",
            agent_run_id: "r-1",
            tool_execution_id: "te-1",
            description: "Revenue summary",
            data: { total: 1000 },
            created_at: now,
          },
        ],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "f-1",
            agent_run_id: "r-1",
            type: "fact",
            statement: "Total revenue is 1000",
            created_at: now,
          },
        ],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ finding_id: "f-1", evidence_id: "ev-1" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ evidence_id: "ev-1" }],
        rowCount: 1,
      });

    const evidenceRepo = new EvidenceRepository(executor);
    const findingRepo = new FindingRepository(executor);
    const linkRepo = new FindingEvidenceRepository(executor);

    const ev = await evidenceRepo.create({
      agentRunId: "r-1",
      toolExecutionId: "te-1",
      description: "Revenue summary",
      data: { total: 1000 },
    });
    const finding = await findingRepo.create({
      agentRunId: "r-1",
      type: "fact",
      statement: "Total revenue is 1000",
    });
    const link = await linkRepo.link(finding.id, ev.id);
    const linkedIds = await linkRepo.listEvidenceIdsByFinding(finding.id);

    expect(link).toEqual({ findingId: "f-1", evidenceId: "ev-1" });
    expect(linkedIds).toEqual(["ev-1"]);
  });
});
