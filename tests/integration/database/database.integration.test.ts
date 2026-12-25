import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AnalyticsDatabase } from "../../../src/infrastructure/database/analytics-database.js";
import { AppDatabase } from "../../../src/infrastructure/database/app-database.js";
import { createLogger } from "../../../src/infrastructure/logging/logger.js";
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

const appDatabaseUrl = process.env.APP_DATABASE_URL;
const ecommerceDatabaseUrl = process.env.ECOMMERCE_DATABASE_URL;
const hasDatabaseUrls = Boolean(appDatabaseUrl && ecommerceDatabaseUrl);

describe.skipIf(!hasDatabaseUrls)(
  "PostgreSQL integration and role boundaries",
  () => {
    const logger = createLogger({ NODE_ENV: "test", LOG_LEVEL: "silent" });
    let appDb: AppDatabase;
    let analyticsDb: AnalyticsDatabase;
    const createdTenantIds: string[] = [];

    beforeAll(() => {
      appDb = new AppDatabase(
        { connectionString: appDatabaseUrl as string },
        logger
      );
      analyticsDb = new AnalyticsDatabase(
        { connectionString: ecommerceDatabaseUrl as string },
        logger
      );
    });

    afterAll(async () => {
      for (const tenantId of createdTenantIds) {
        await appDb.query(
          `DELETE FROM app.finding_evidence
           WHERE finding_id IN (
             SELECT f.id FROM app.findings f
             JOIN app.agent_runs ar ON ar.id = f.agent_run_id
             JOIN app.conversations c ON c.id = ar.conversation_id
             WHERE c.tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query(
          `DELETE FROM app.findings
           WHERE agent_run_id IN (
             SELECT ar.id FROM app.agent_runs ar
             JOIN app.conversations c ON c.id = ar.conversation_id
             WHERE c.tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query(
          `DELETE FROM app.evidence
           WHERE agent_run_id IN (
             SELECT ar.id FROM app.agent_runs ar
             JOIN app.conversations c ON c.id = ar.conversation_id
             WHERE c.tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query(
          `DELETE FROM app.tool_executions
           WHERE agent_decision_id IN (
             SELECT ad.id FROM app.agent_decisions ad
             JOIN app.agent_runs ar ON ar.id = ad.agent_run_id
             JOIN app.conversations c ON c.id = ar.conversation_id
             WHERE c.tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query(
          `DELETE FROM app.agent_decisions
           WHERE agent_run_id IN (
             SELECT ar.id FROM app.agent_runs ar
             JOIN app.conversations c ON c.id = ar.conversation_id
             WHERE c.tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query(
          `DELETE FROM app.agent_runs
           WHERE conversation_id IN (
             SELECT id FROM app.conversations WHERE tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query(
          `DELETE FROM app.messages
           WHERE conversation_id IN (
             SELECT id FROM app.conversations WHERE tenant_id = $1
           )`,
          [tenantId]
        );
        await appDb.query("DELETE FROM app.conversations WHERE tenant_id = $1", [
          tenantId,
        ]);
        await appDb.query("DELETE FROM app.users WHERE tenant_id = $1", [
          tenantId,
        ]);
        await appDb.query("DELETE FROM app.tenants WHERE id = $1", [tenantId]);
      }

      await appDb.close();
      await analyticsDb.close();
    });

    it("persists the full application entity graph and enforces unique constraints", async () => {
      const tenantRepo = new TenantRepository(appDb);
      const userRepo = new UserRepository(appDb);
      const conversationRepo = new ConversationRepository(appDb);
      const messageRepo = new MessageRepository(appDb);
      const runRepo = new AgentRunRepository(appDb);
      const decisionRepo = new AgentDecisionRepository(appDb);
      const toolRepo = new ToolExecutionRepository(appDb);
      const evidenceRepo = new EvidenceRepository(appDb);
      const findingRepo = new FindingRepository(appDb);
      const linkRepo = new FindingEvidenceRepository(appDb);

      const tenant = await tenantRepo.create({ name: "Integration Tenant" });
      createdTenantIds.push(tenant.id);

      const user = await userRepo.create({
        tenantId: tenant.id,
        email: "analyst@example.com",
        displayName: "Test Analyst",
        role: "analyst",
      });

      await expect(
        userRepo.create({
          tenantId: tenant.id,
          email: "analyst@example.com",
          displayName: "Duplicate Analyst",
          role: "analyst",
        })
      ).rejects.toThrow();

      const conversation = await conversationRepo.create({
        tenantId: tenant.id,
        userId: user.id,
        title: "Revenue check",
      });

      const userMessage = await messageRepo.create({
        conversationId: conversation.id,
        role: "user",
        content: "What is total revenue?",
      });

      const run = await runRepo.create({
        conversationId: conversation.id,
        userMessageId: userMessage.id,
      });

      const decision = await decisionRepo.create({
        agentRunId: run.id,
        stepNumber: 1,
        action: "tool_call",
        decisionData: { action: "tool_call", toolCalls: [] },
      });

      await expect(
        decisionRepo.create({
          agentRunId: run.id,
          stepNumber: 1,
          action: "final_answer",
          decisionData: { action: "final_answer" },
        })
      ).rejects.toThrow();

      const execution = await toolRepo.create({
        agentDecisionId: decision.id,
        toolName: "execute_readonly_query",
        arguments: { sql: "SELECT 1" },
        status: "success",
        result: { rows: [{ val: 1 }] },
        durationMs: 10,
      });

      const evidence = await evidenceRepo.create({
        agentRunId: run.id,
        toolExecutionId: execution.id,
        description: "Sample observation",
        data: { val: 1 },
      });

      const finding = await findingRepo.create({
        agentRunId: run.id,
        type: "fact",
        statement: "Sample fact",
      });

      await linkRepo.link(finding.id, evidence.id);
      const evidenceIds = await linkRepo.listEvidenceIdsByFinding(finding.id);
      expect(evidenceIds).toEqual([evidence.id]);

      const assistantMessage = await messageRepo.create({
        conversationId: conversation.id,
        role: "assistant",
        content: "Done",
      });

      const completed = await runRepo.complete(run.id, {
        status: "completed",
        assistantMessageId: assistantMessage.id,
        investigationSummary: "Completed",
        currentStep: 1,
        queryCount: 1,
      });
      expect(completed?.status).toBe("completed");
    });

    it("enforces read-only ecommerce boundaries for agent_reader", async () => {
      const result = await analyticsDb.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM ecommerce.orders"
      );
      expect(result.rows[0]).toBeDefined();

      await expect(
        analyticsDb.query("DELETE FROM ecommerce.orders WHERE FALSE")
      ).rejects.toThrow();

      await expect(
        analyticsDb.query("SELECT id FROM app.tenants LIMIT 1")
      ).rejects.toThrow();
    });

    it("prevents app_user from accessing ecommerce tables", async () => {
      await expect(
        appDb.query("SELECT id FROM ecommerce.orders LIMIT 1")
      ).rejects.toThrow();
    });
  }
);
