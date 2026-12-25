# InsightAgent
## Agent Architecture — Final Design Document

**Status:** Architecture Discussion Completed  
**Project:** AI Agent for Business Data Analysis  
**Initial Domain:** E-commerce Business Analytics

---

# 1. Project Overview

InsightAgent is an LLM-powered agent that enables users to investigate business data through natural-language conversations.

The initial implementation uses a simulated e-commerce PostgreSQL database containing:

- Customers
- Products
- Categories
- Orders
- Order Items
- Payments

Users can ask analytical questions without understanding database schemas or writing SQL.

The agent interprets the user's objective, determines what information is required, selects appropriate tools, retrieves business data, evaluates results, and decides whether further investigation is necessary.

The system supports dynamic, goal-oriented, multi-step investigations rather than fixed analytical workflows.

## 1.1 Example

**User:** Why did our revenue decrease last month?

The agent may:

1. Interpret the analytical goal.
2. Retrieve revenue for the relevant periods.
3. Compare the results.
4. Investigate order volume and average order value.
5. Identify possible contributors.
6. Perform additional queries if necessary.
7. Generate an evidence-backed explanation.

The investigation path is determined dynamically by the agent based on retrieved results.

---

# 2. Architectural Approach

## 2.1 Selected Architecture

**Single LLM-Powered Agent Decision Node using LangGraph StateGraph.**

The architecture uses one LLM-powered decision node instead of separate planner and decision-maker agents.

At every iteration, the decision node evaluates the current investigation context and chooses the next action.

Supported actions:

- `tool_call`
- `final_answer`
- `clarification`
- `safe_stop`

This approach keeps the initial architecture simple while supporting dynamic investigation and replanning.

## 2.2 Core Architectural Principle

The LLM decides what to investigate.

The application decides what is allowed.

The database provides evidence.

The agent uses that evidence to decide what to do next.

---

# 3. High-Level System Components

| Component | Responsibility |
|---|---|
| Client / API Consumer | Submit questions and receive responses |
| Express API | Authentication, request validation, conversation handling |
| LangGraph Orchestration | Agent state, graph execution, routing |
| Agent Decision Node | Determine the next investigation action |
| Tool Layer | Schema discovery and business data retrieval |
| Validation Layer | Tool validation, SQL validation, permissions |
| Database Execution | Execute approved SQL against PostgreSQL |
| Conversation Persistence | Store conversations and messages |
| Observability | Track execution, queries, errors and performance |
| LLM Provider | Generate decisions, SQL and final responses |

The MVP is API-first. No frontend is required.

---

# 4. Agent Execution Architecture

## 4.1 Core Execution Cycle

The agent follows this cycle:

**Agent Decision → Tool Validation → Tool Execution → Observation → Agent Decision**

The cycle continues until the investigation is complete, clarification is required, execution must stop, or a budget is exhausted.

## 4.2 Graph Nodes

| Node | Responsibility |
|---|---|
| `initializeRequest` | Initialize request state, context and execution budget |
| `agentDecision` | Ask the LLM to determine the next action |
| `validateToolCalls` | Validate tool requests and permissions |
| `executeTools` | Execute approved tool calls |
| `observeResults` | Record results, findings and evidence |
| `budgetExhausted` | Stop further execution when limits are reached |
| `finalizeResponse` | Generate the final evidence-backed answer |
| `clarificationResponse` | Return a clarification request |
| `safeStopResponse` | Handle unsupported requests and fatal failures |

## 4.3 Graph Flow

```mermaid
flowchart TD
    START([START]) --> INIT[Initialize Request State]
    INIT --> AGENT[Agent Decision Node]

    AGENT --> ROUTE{Agent Decision}

    ROUTE -->|Tool Calls| VALIDATE[Validate Tool Requests]

    VALIDATE -->|Valid| TOOLS[Execute Tools]
    VALIDATE -->|Recoverable Error| ERROR[Return Error Observation]
    VALIDATE -->|Budget Exhausted| LIMIT[Budget Exhausted]
    VALIDATE -->|Fatal Failure| STOP[Safe Stop]

    TOOLS --> OBSERVE[Observe Results]
    ERROR --> OBSERVE

    OBSERVE --> CHECK{Budget Available?}

    CHECK -->|Yes| AGENT
    CHECK -->|No| LIMIT

    ROUTE -->|Final Answer| FINAL[Finalize Response]
    ROUTE -->|Clarification| CLARIFY[Clarification Response]
    ROUTE -->|Safe Stop| STOP

    LIMIT --> FINAL

    FINAL --> END([END])
    CLARIFY --> END
    STOP --> END
```

## 4.4 Conditional Routing

After `agentDecision`:

| Decision | Destination |
|---|---|
| `tool_call` | `validateToolCalls` |
| `final_answer` | `finalizeResponse` |
| `clarification` | `clarificationResponse` |
| `safe_stop` | `safeStopResponse` |
| Invalid decision | Safe stop |

After `validateToolCalls`:

| Outcome | Destination |
|---|---|
| Valid | `executeTools` |
| Recoverable error | Error observation flow |
| Budget exhausted | `budgetExhausted` |
| Fatal failure | `safeStopResponse` |

After `observeResults`:

- Return to `agentDecision` if execution can continue.
- Route to `budgetExhausted` when execution limits are reached.

After `budgetExhausted`:

- Route to `finalizeResponse` to generate a partial answer where possible.

All response nodes terminate at `END`.

---

# 5. AgentState and State Management

## 5.1 Purpose

AgentState is the shared execution state passed between LangGraph nodes.

It maintains the user's analytical goal, conversation history, investigation progress, tool outcomes, evidence, findings and execution status.

## 5.2 Conceptual AgentState

```typescript
import type { BaseMessage } from "@langchain/core/messages";

export interface AgentState {
  // Request
  userQuestion: string;
  analyticalGoal?: string;

  // Conversation
  messages: BaseMessage[];

  // Investigation
  investigationSummary: string;
  findings: Finding[];
  evidence: Evidence[];

  // Tool execution
  toolResults: ToolResult[];
  executedQueries: QueryMetadata[];

  // Execution control
  currentDecision?: AgentDecision;
  status: AgentStatus;
  currentStep: number;
  queryCount: number;
  stopReason?: string;

  // Response
  clarificationRequest?: ClarificationRequest;
  finalAnswer?: string;
}
```

Supporting types:

```typescript
type AgentStatus =
  | "running"
  | "completed"
  | "needs_clarification"
  | "stopped"
  | "failed";

type AgentDecision =
  | "tool_call"
  | "final_answer"
  | "clarification"
  | "safe_stop";

type FindingType =
  | "fact"
  | "interpretation"
  | "assumption"
  | "limitation";

interface Finding {
  id: string;
  type: FindingType;
  statement: string;
  evidenceIds: string[];
}

interface Evidence {
  id: string;
  sourceTool: string;
  description: string;
  data: unknown;
}

interface ToolResult {
  toolCallId: string;
  toolName: string;
  status: "success" | "error";
  result?: unknown;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
  durationMs: number;
}

interface QueryMetadata {
  queryId: string;
  toolCallId: string;
  normalizedSql?: string;
  rowCount?: number;
  durationMs: number;
  status: "success" | "rejected" | "failed";
}

interface ClarificationRequest {
  question: string;
  reason: string;
  options?: string[];
}
```

This is the conceptual schema. The exact LangGraph state declaration and reducers will be implemented separately.

## 5.3 State Update Strategy

| Field | Update strategy |
|---|---|
| `userQuestion` | Overwrite |
| `analyticalGoal` | Overwrite |
| `messages` | Message reducer |
| `investigationSummary` | Overwrite |
| `findings` | Append |
| `evidence` | Append |
| `toolResults` | Append |
| `executedQueries` | Append |
| `currentDecision` | Overwrite |
| `status` | Overwrite |
| `currentStep` | Overwrite |
| `queryCount` | Overwrite |
| `stopReason` | Overwrite |
| `clarificationRequest` | Overwrite |
| `finalAnswer` | Overwrite |

The `messages` and `toolResults` fields are both maintained.

- `messages` provides conversation and tool interaction history for the LLM.
- `toolResults` provides structured execution records for the application.

Assumptions are represented as findings with type `assumption`, so a separate assumptions array is unnecessary.

## 5.4 Trusted Execution Context

Application-controlled information remains outside model-controlled AgentState.

```typescript
interface ExecutionContext {
  userId: string;
  tenantId: string;
  maxAgentSteps: number;
  maxDatabaseQueries: number;
  deadlineAt: number;
}
```

The application supplies and enforces this context. The LLM cannot modify user identity, permissions or execution limits.

---

# 6. Agent Decision Contract

## 6.1 Purpose

The Agent Decision Contract defines the structured output expected from the LLM whenever `agentDecision` executes.

## 6.2 Supported Decisions

1. `tool_call`
2. `final_answer`
3. `clarification`
4. `safe_stop`

## 6.3 Proposed Structure

```typescript
type AgentDecision =
  | {
      action: "tool_call";
      toolCalls: {
        toolName: string;
        arguments: Record<string, unknown>;
      }[];
    }
  | {
      action: "final_answer";
    }
  | {
      action: "clarification";
      question: string;
      reason: string;
    }
  | {
      action: "safe_stop";
      reason: string;
    };
```

The actual runtime schema will be validated using Zod.

## 6.4 Decision Rules

- Every decision must contain a supported action.
- Tool requests must contain valid tool names and arguments.
- Multiple tool calls are allowed in a single decision.
- The application validates every tool request before execution.
- Tool calls execute sequentially initially.
- `final_answer` signals that investigation is complete.
- The actual final answer is generated by a separate finalization node.
- Private chain-of-thought is not requested or stored.

---

# 7. Agent Decision Context and Prompt

The LLM should receive only the information required to make the next investigation decision.

## 7.1 Information Provided

| Context | Information |
|---|---|
| System instructions | Agent role, responsibilities and decision rules |
| User question | Original analytical question |
| Analytical goal | Interpreted objective |
| Investigation summary | Current investigation progress |
| Findings | Relevant facts and interpretations |
| Evidence | Relevant structured evidence |
| Recent observations | Recent tool execution results |
| Available tools | Tool descriptions, input schemas and constraints |

## 7.2 Context Management

The complete execution history remains in AgentState.

However, the LLM does not receive the complete history on every iteration.

Instead, it receives:

- Investigation summary
- Relevant findings and evidence
- Recent tool observations
- Original user question
- Analytical goal
- Available tools

This controls token consumption and avoids unnecessarily large prompts.

The actual system prompt and decision rules will be defined during implementation.

---

# 8. Tool Architecture

## 8.1 Selected Initial Tools

The MVP will expose two application-defined tools.

| Tool | Responsibility |
|---|---|
| `get_database_schema` | Retrieve permitted database schema information |
| `execute_readonly_query` | Execute validated, read-only SQL queries |

Business metrics, period comparisons and other analytical operations will initially be performed using SQL.

Specialized analytical tools can be introduced later if required.

## 8.2 Tool Execution Principles

- Tools are registered by the application.
- The agent can only request registered tools.
- Tool arguments are validated using Zod.
- Tool permissions are enforced by the application.
- Tool outputs use structured formats.
- Errors are returned in a controlled format.
- The LLM cannot directly invoke internal services or database connections.

---

# 9. SQL Generation and Execution

## 9.1 Selected Approach

**LLM-generated SQL with application-side validation.**

The LLM generates SQL based on the analytical goal and available schema information.

The application validates and executes the query.

## 9.2 SQL Execution Flow

1. Agent identifies the required information.
2. Agent retrieves schema information when necessary.
3. LLM generates SQL.
4. Application parses SQL into an AST.
5. Application validates query structure and permissions.
6. Approved SQL executes against PostgreSQL.
7. Query results are returned as tool observations.

## 9.3 SQL Validation

The validation layer must enforce:

- Read-only query operations
- Allowed tables
- Allowed columns
- Allowed joins
- Allowed functions
- Supported query structures
- No multi-statement execution
- Query timeouts
- Result row and payload limits

The database connection must use a read-only database user.

The LLM generates SQL but never executes it directly.

---

# 10. Investigation and Evidence Management

## 10.1 Evidence Collection

Every successful tool execution can produce structured evidence.

Each evidence item contains:

- Unique evidence ID
- Source tool
- Description
- Relevant structured query results

Only relevant query results are stored in evidence.

Result-size limits must be enforced. Large results must be reduced or truncated while retaining appropriate metadata and clearly indicating any omitted data.

## 10.2 Findings

Findings represent conclusions drawn during the investigation.

Supported types:

| Type | Meaning |
|---|---|
| `fact` | Directly supported by retrieved data |
| `interpretation` | Explanation derived from observed facts |
| `assumption` | Condition assumed during analysis |
| `limitation` | Missing information or restriction affecting the conclusion |

Findings reference evidence IDs.

## 10.3 Investigation Updates

After tool execution:

1. Store relevant results as evidence.
2. Record tool outcomes.
3. Update findings where appropriate.
4. Update the investigation summary.
5. Provide relevant observations to the next Agent Decision.

The LLM determines whether additional investigation is required.

---

# 11. Execution Control and Failure Handling

## 11.1 Execution Limits

The application enforces:

- Maximum agent steps
- Maximum database queries
- Maximum execution time
- Maximum token usage
- Maximum result rows
- Maximum tool output size
- Bounded retries

Actual limits remain application-controlled.

## 11.2 Failure Classification

### Recoverable Failures

Examples:

- Invalid SQL
- Invalid tool arguments
- Temporary database errors
- Recoverable tool execution failures

These can be returned as observations so the agent can revise its investigation.

### Non-Recoverable Failures

Examples:

- Authorization violations
- Fatal policy violations
- Unrecoverable infrastructure failures

These result in safe termination.

## 11.3 Budget Exhaustion

When an execution budget is exhausted:

1. Stop additional tool execution.
2. Preserve previously collected evidence.
3. Generate a partial answer where possible.
4. Clearly disclose that the investigation was incomplete.

The system should not discard useful evidence merely because the execution budget was reached.

---

# 12. Conversation and Follow-Up Architecture

## 12.1 Conversation Persistence

Conversations and messages are persisted in PostgreSQL.

Each conversation has a unique ID and belongs to an authenticated user.

## 12.2 AgentState Lifecycle

**A new AgentState is created for every user message.**

Previous conversation context is loaded when needed.

The lifecycle is:

1. User submits a message with a conversation ID.
2. Application validates conversation ownership.
3. Application retrieves relevant previous messages and findings.
4. A fresh AgentState is initialized.
5. The agent processes the new message.
6. The response and relevant execution information are persisted.
7. The response is returned to the user.

## 12.3 Follow-Up Questions

The agent should understand follow-up questions using relevant previous context.

Example:

**User:** Why did revenue decrease last month?

**Agent:** Revenue decreased by 15%, primarily because average order value declined.

**User:** Which product category contributed most?

The agent should interpret the second question in the context of the previous investigation.

Previous findings and evidence can be reused when relevant, avoiding unnecessary repeated queries.

---

# 13. Final Answer Architecture

## 13.1 Separate Finalization LLM Call

The `finalizeResponse` node makes a separate LLM call.

The Agent Decision node only decides when the investigation is complete. It does not generate the final answer.

## 13.2 Finalization Context

The finalization node receives:

- Original user question
- Analytical goal
- Investigation summary
- Findings
- Supporting evidence
- Assumptions
- Limitations

## 13.3 Response Requirements

The final answer should:

- Directly address the user's question.
- Present relevant findings.
- Ground factual claims in retrieved evidence.
- Distinguish facts from interpretations.
- Disclose assumptions and limitations.
- Avoid unsupported causal claims.
- Clearly identify incomplete investigations.

Example response structure:

**Answer:** Revenue decreased by 15% compared with the previous month.

**Key findings:**
- Order volume remained relatively stable.
- Average order value decreased by 15%.

**Explanation:** The decrease in average order value appears to be the primary contributor.

**Limitations:** The available data does not establish the underlying reason customers spent less per order.

---

# 14. Security and Observability

## 14.1 Security Responsibilities

| Area | Responsibility |
|---|---|
| Authentication | Express backend |
| User identity | Trusted authenticated context |
| Tenant identity | Backend-controlled |
| Database access | Read-only PostgreSQL user |
| SQL validation | AST-based validation |
| Table and column access | Application allowlists |
| Tool validation | Zod schemas |
| Execution limits | Application-controlled |
| Error handling | Sanitized internal errors |
| Secrets | Never exposed to the LLM |

Additional requirements:

- No model-controlled authorization.
- No unrestricted database access.
- No direct LLM database execution.
- No exposure of credentials or sensitive internal configuration.

## 14.2 Structured Execution Logging

Maintain structured execution logs for every agent run.

The logs should include:

| Information | Purpose |
|---|---|
| Conversation ID | Identify the conversation |
| Execution ID | Identify an individual agent run |
| Agent step | Track decision cycles |
| Agent decision | Track selected actions |
| Tool name | Identify executed tools |
| Tool status | Track success or failure |
| Tool duration | Measure performance |
| Query metadata | Track database operations |
| Execution status | Identify final outcome |
| Error code | Diagnose failures |
| LLM token usage | Monitor consumption |

Do not log credentials, authorization tokens or unnecessary sensitive business data.

---

# 15. Initial Technology Stack

| Component | Technology |
|---|---|
| Runtime | Node.js |
| Language | TypeScript |
| API Framework | Express |
| Agent Orchestration | LangGraph |
| LLM | Gemini or another supported provider |
| Database | PostgreSQL |
| Validation | Zod |
| SQL Validation | SQL parser with AST-based validation |
| Testing | Vitest |
| Database Access | Raw SQL |
| API Client | Postman / curl |

The LLM integration should support provider abstraction where practical.

---

# 16. Finalized Architecture Decisions

| Area | Decision |
|---|---|
| Agent architecture | Single LLM-powered decision node |
| Orchestration | Cyclic LangGraph StateGraph |
| AgentState | Shared state across graph nodes |
| State updates | Append and overwrite reducers as appropriate |
| Messages | Keep separate from structured tool results |
| Agent decisions | Four structured actions |
| Multiple tool calls | Allowed |
| Tool execution | Sequential initially |
| Decision context | Summary, relevant evidence and recent observations |
| Tools | Schema inspection and read-only SQL execution |
| SQL generation | LLM-generated SQL |
| SQL execution | Application validation and controlled execution |
| Evidence | Structured relevant query results |
| Findings | Facts, interpretations, assumptions and limitations |
| Execution control | Application-enforced limits |
| Budget exhaustion | Partial evidence-based answer |
| Conversation lifecycle | Fresh AgentState per user message |
| Follow-up context | Relevant history and previous findings |
| Final response | Separate LLM finalization call |
| Database access | Read-only PostgreSQL |
| Observability | Structured execution logs |

---

# 18. Implementation Readiness

This document defines the agreed architecture for InsightAgent.

The following implementation-level details will be established when their respective components are implemented:

- Exact LangGraph state schema and reducers.
- Exact Zod schemas for Agent Decisions and tools.
- Agent Decision system prompt.
- Tool input/output contracts.
- SQL parser configuration and validation rules.
- PostgreSQL schema and business metric definitions.
- Conversation persistence schema.
- Execution logging implementation.

These are implementation details of the agreed architecture, not additional architecture topics.

**Core execution cycle:**

Agent Decision → Tool Validation → Tool Execution → Observation → Agent Decision

This is the foundation of InsightAgent.