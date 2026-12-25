  # InsightAgent
## Detailed Phased Implementation Plan

**Project:** AI Agent for Business Data Analysis  
**Implementation approach:** Incremental, API-first, test-driven  
**Backend:** Node.js + TypeScript + Express  
**Agent orchestration:** LangGraph  
**LLM:** Gemini initially, with provider abstraction where justified  
**Database:** PostgreSQL  
**Validation:** Zod  
**SQL validation:** AST-based SQL parser  
**Testing:** Vitest  
**Database access:** Raw SQL; no ORM

---

# 1. Project Objective

Build an AI-powered business data analysis agent that allows authenticated users to ask questions about business data using natural language.

The agent should dynamically investigate the database, select appropriate tools, inspect results, decide whether additional investigation is required, and generate evidence-backed answers.

This must be a genuine agentic system, not simply an LLM that converts a question into one SQL query.

The central architectural principle is:

**The LLM decides what to investigate. The application decides what is allowed. The database provides the evidence. The agent uses that evidence to decide what to do next.**

## Expected capabilities

- Accept natural-language business questions through APIs.
- Dynamically select approved tools.
- Inspect database schema and business metadata.
- Generate SQL for analytical questions.
- Validate SQL before execution.
- Execute read-only queries against the e-commerce database.
- Perform multi-step investigations.
- Use previous results to decide subsequent actions.
- Replan when initial results are insufficient.
- Ask for clarification when necessary.
- Maintain conversation context.
- Store investigation history, tool executions, evidence, and findings.
- Generate answers grounded in database results.
- Enforce security, execution limits, and failure handling.

---

# 2. Implementation Principles

1. Complete one phase before moving to the next.
2. Understand the purpose of a component before implementing it.
3. Prefer simple implementations that satisfy the requirements.
4. Do not introduce unnecessary infrastructure or dependencies.
5. Use TypeScript throughout the backend.
6. Use raw SQL for PostgreSQL access.
7. Keep LLM decisions separate from application security decisions.
8. Validate all model-generated and externally supplied inputs.
9. Write tests alongside implementation.
10. Update documentation when implementation decisions change.

## Important architectural boundaries

- Express handles HTTP requests, authentication, and request validation.
- Application services coordinate business operations.
- LangGraph manages agent execution and state transitions.
- LLMs make investigation decisions.
- Application-defined tools provide controlled capabilities.
- SQL validation and execution are controlled by application code.
- PostgreSQL stores application data and business data in separate schemas.
- The finalizer generates the user-facing answer from collected evidence.

---

# 3. Phased Implementation

# Phase 1 — Backend Project Foundation

## Objective

Create a clean, maintainable Node.js and TypeScript backend that will serve as the foundation for all subsequent development.

This phase does not implement the AI agent.

## 1.1 Initialize the project

Implement:

- Initialize Node.js project.
- Configure TypeScript.
- Configure module system and build process.
- Configure development and production scripts.
- Configure environment variable loading.
- Configure linting and formatting.
- Add `.gitignore`.
- Add initial README.

Suggested dependencies:

- express
- typescript
- tsx
- zod
- dotenv
- pino
- pino-http
- vitest
- supertest

Select compatible versions and avoid adding packages without a clear requirement.

## 1.2 Establish project structure

Create a modular structure that separates infrastructure, HTTP handling, application logic, and agent functionality.

Suggested initial structure:

    src/
      app.ts
      server.ts

      config/
        env.ts

      modules/
        health/
          health.routes.ts
          health.controller.ts
          health.service.ts

      infrastructure/
        database/
        logging/

      middleware/
        error-handler.middleware.ts
        request-context.middleware.ts

      common/
        errors/
        types/
        utils/

    tests/
    scripts/
    docs/

The structure can evolve as modules are introduced. Do not create empty folders for every future component.

## 1.3 Configuration management

Implement:

- Environment variable validation with Zod.
- Separate development and production configuration.
- Centralized configuration access.
- No direct environment variable access throughout business logic.
- Safe handling of missing or invalid configuration.

Example environment variables:

    NODE_ENV=
    PORT=
    APP_DATABASE_URL=
    ECOMMERCE_DATABASE_URL=
    LLM_PROVIDER=
    LLM_API_KEY=
    LOG_LEVEL=

Secrets must never be committed to Git or included in application logs.

## 1.4 Express foundation

Implement:

- Express application initialization.
- JSON request parsing.
- Request ID / correlation ID.
- Centralized error handling.
- Not-found handling.
- Structured HTTP logging.
- Graceful server shutdown.

## 1.5 Health API

Implement:

    GET /health

It should report application health without exposing credentials or internal configuration.

A separate readiness check can verify database connectivity.

## 1.6 Testing

Add tests for:

- Application startup.
- Health endpoint.
- Invalid environment configuration.
- Unknown routes.
- Centralized error handling.

### Deliverables

- Running Express application.
- TypeScript configuration.
- Validated environment configuration.
- Structured logging.
- Error-handling foundation.
- Health endpoint.
- Initial automated tests.

### Acceptance criteria

- Application starts successfully.
- Invalid configuration prevents startup.
- Health endpoint works.
- Errors follow a consistent response format.
- Tests pass.
- No secrets are committed.

---

# Phase 2 — Database Integration and Application Persistence

## Objective

Connect the backend to PostgreSQL and implement the application database access layer.

The database schemas and table designs are assumed to be finalized before this phase.

## 2.1 Configure database connections

The PostgreSQL instance contains two schemas:

- `app`: application persistence.
- `ecommerce`: business data.

Configure separate database access roles:

- `app_user`: read/write access to application tables.
- `agent_reader`: read-only access to permitted e-commerce tables.

Create separate connection pools for application persistence and analytical queries.

Do not give the agent analytical connection access to application tables.

## 2.2 Implement database infrastructure

Create:

    infrastructure/
      database/
        app-database.ts
        analytics-database.ts
        database.types.ts

Responsibilities:

- Create connection pools.
- Configure pool limits.
- Configure connection timeouts.
- Handle connection errors.
- Expose controlled query methods.
- Support graceful pool shutdown.

Use parameterized queries for application database operations.

## 2.3 Implement database migrations

Use version-controlled SQL migration files.

Example:

    database/
      migrations/
        app/
        ecommerce/

Migrations should:

- Create schemas and tables.
- Add primary and foreign keys.
- Add constraints and indexes.
- Add comments.
- Configure database roles and permissions where appropriate.

Migrations must be repeatable in a controlled environment and tracked by version.

Do not make production schema changes manually without corresponding migration files.

## 2.4 Implement application repositories

Create repositories for the finalized application database tables:

- tenants
- users
- conversations
- messages
- agent_runs
- agent_decisions
- tool_executions
- evidence
- findings
- finding_evidence

Use raw SQL.

Keep SQL queries and database persistence logic inside repository modules rather than controllers or LangGraph nodes.

## 2.5 Verify database permissions

Test that:

- `app_user` can perform required application operations.
- `agent_reader` can read approved e-commerce tables.
- `agent_reader` cannot modify business data.
- `agent_reader` cannot read application tables.
- Unauthorized tables and columns are inaccessible.

## 2.6 Testing

Add:

- Repository unit tests where useful.
- Integration tests against PostgreSQL.
- Foreign-key constraint tests.
- Unique constraint tests.
- Database role and permission tests.

### Deliverables

- Working PostgreSQL connections.
- Migration system.
- Application repositories.
- Separate database roles.
- Database integration tests.

### Acceptance criteria

- Both database connections work independently.
- Application data can be persisted.
- Analytical database access is read-only.
- Database permissions match the intended boundaries.
- Migrations can initialize a clean environment.

---

# Phase 3 — Authentication, Authorization Context, and Conversation APIs

## Objective

Implement the API foundation required for authenticated users to interact with the agent.

The agent must never determine user identity or tenant permissions.

## 3.1 Authentication

Implement an authentication mechanism suitable for the initial release.

Requirements:

- Authenticated requests identify a user.
- User identity is verified by backend middleware.
- Tenant identity comes from trusted application data.
- Invalid or expired credentials are rejected.
- Authentication information is not passed to the LLM.

Do not rely on a user ID or tenant ID supplied in the question body.

## 3.2 Authorization context

Create a trusted execution context:

    interface ExecutionContext {
      userId: string;
      tenantId: string;
      maxAgentSteps: number;
      maxDatabaseQueries: number;
      deadlineAt: number;
    }

Construct this context from authenticated backend information and application configuration.

Never accept this object directly from the LLM.

## 3.3 Conversation APIs

Implement the initial API contracts:

    POST /api/v1/conversations
    GET  /api/v1/conversations
    GET  /api/v1/conversations/:conversationId
    GET  /api/v1/conversations/:conversationId/messages

Responsibilities:

- Create conversations.
- List conversations belonging to the authenticated user.
- Retrieve conversation details.
- Retrieve conversation history.
- Validate conversation ownership.
- Archive conversations.

Conversation deletion should archive the conversation initially, not hard-delete execution history.

## 3.4 Message persistence

Implement message creation and retrieval.

A user message is persisted before starting an agent run.

An assistant message is persisted when a response is produced.

Connect messages and agent runs using the finalized application database relationships.

## 3.5 API conventions

Define:

- Request and response formats.
- Validation error format.
- Authentication error format.
- Not-found format.
- Internal error format.
- Pagination conventions.

Use Zod for request validation.

### Deliverables

- Authentication middleware.
- Trusted execution context.
- Conversation APIs.
- Message persistence.
- Authorization checks.
- API integration tests.

### Acceptance criteria

- Unauthenticated requests are rejected.
- Users cannot access other users' conversations.
- Tenant identity cannot be overridden by request input.
- Conversation and message history persist correctly.

---

# Phase 4 — LLM Provider Integration and Structured Decisions

## Objective

Establish reliable communication with the LLM and implement the structured decision contract used by the agent.

Do not implement the complete agent loop yet.

## 4.1 LLM provider abstraction

Create a provider-independent interface for the operations required by InsightAgent.

Responsibilities:

- Send structured prompts.
- Receive model responses.
- Handle model configuration.
- Capture token usage where supported.
- Handle provider errors and rate limits.

Start with Gemini.

Avoid building a complex multi-provider framework before there is a real need for another provider.

## 4.2 Structured output

The model must return a validated decision rather than unrestricted instructions.

Implement the finalized decision contract:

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

Use Zod to validate the model response.

## 4.3 Decision validation

Handle:

- Malformed JSON.
- Missing required properties.
- Unsupported actions.
- Unknown tool names.
- Invalid tool arguments.
- Unexpected model responses.

Invalid decisions must not trigger tool execution.

## 4.4 Error handling

Handle:

- Provider connection errors.
- Timeouts.
- Rate limits.
- Authentication errors.
- Invalid model responses.
- Token limit errors.

Do not expose raw provider errors to users.

## 4.5 Testing

Test:

- Valid structured decisions.
- Invalid structured decisions.
- Provider failures.
- Timeout behavior.
- Unexpected response formats.

Use mocked LLM responses for deterministic tests.

### Deliverables

- LLM provider integration.
- Provider abstraction.
- Structured decision schema.
- Decision validation.
- Provider error handling.

### Acceptance criteria

- Application can communicate with the selected LLM.
- Valid decisions are parsed correctly.
- Invalid decisions are rejected.
- Provider failures are handled safely.
- No tool can execute from an unvalidated decision.

---

# Phase 5 — Schema Grounding and Business Metadata

## Objective

Allow the agent to discover the permitted database schema and understand the business meaning of available data.

The agent must not guess table names, column names, or metric definitions.

## 5.1 Physical schema metadata

Implement a schema inspection service using PostgreSQL system catalogs and information schema.

Retrieve only permitted information:

- Schema names.
- Table names.
- Column names.
- Data types.
- Nullability.
- Primary keys.
- Foreign keys.
- Relationships.
- Column and table comments.

Restrict inspection to the approved e-commerce schema.

## 5.2 Business metadata

Load the finalized business metadata from version-controlled YAML files.

The metadata should describe:

- Table meanings.
- Column meanings.
- Relationships and relevant join guidance.
- Business rules.
- Metric definitions.
- Important analytical constraints.

The physical database catalog describes the actual database structure. YAML provides business semantics.

Do not duplicate the entire physical schema in YAML.

## 5.3 Metadata loading and validation

Implement:

- YAML loading.
- Zod validation of loaded metadata.
- Startup validation or controlled reload.
- Clear errors for invalid metadata.
- Version-controlled metadata files.

## 5.4 Schema inspection tool

Implement the first approved agent tool:

    get_database_schema

It should accept validated arguments describing the schema information needed.

It must return only permitted metadata and should avoid sending the complete database schema unnecessarily.

## 5.5 Context preparation

Prepare a mechanism to provide relevant schema and business metadata to the LLM.

The agent should request schema information when needed.

Do not include every table, column, and business definition in every model call.

### Deliverables

- Schema inspection service.
- Business metadata files.
- Metadata validation.
- Schema retrieval tool.
- Relevant schema context for the LLM.

### Acceptance criteria

- Agent can discover approved tables and columns.
- Relationships are correctly represented.
- Business definitions are available.
- Unauthorized schemas are not exposed.
- Invalid metadata is detected.
- Schema information is grounded in the actual PostgreSQL database.

---

# Phase 6 — SQL Generation, Validation, and Safe Execution

## Objective

Implement the second approved agent tool and establish a secure mechanism for executing analytical SQL.

This is one of the most security-sensitive phases.

## 6.1 SQL generation

The LLM generates SQL based on:

- Original question.
- Analytical goal.
- Relevant schema metadata.
- Business definitions.
- Previous investigation results.

The LLM must never connect directly to PostgreSQL.

## 6.2 SQL parsing

Integrate a PostgreSQL-compatible SQL parser that produces an Abstract Syntax Tree (AST).

Do not rely on regular expressions as the primary SQL security mechanism.

## 6.3 SQL validation pipeline

Create a dedicated SQL validation service.

Validate:

1. Exactly one SQL statement is present.
2. The statement is a permitted read-only query.
3. No data modification or schema modification is attempted.
4. All referenced schemas and tables are allowed.
5. All referenced columns are allowed.
6. Functions are permitted.
7. Joins and query structures comply with policy.
8. Disallowed system catalogs and internal schemas cannot be accessed.
9. Query complexity and resource constraints are acceptable.

Use a database read-only role as an additional security boundary.

Reject unsafe SQL even if the LLM requests its execution.

## 6.4 Query execution

Implement:

    execute_readonly_query

Responsibilities:

- Accept SQL through validated tool arguments.
- Run the SQL validation pipeline.
- Execute only approved queries.
- Use the read-only analytics connection.
- Apply statement timeouts.
- Enforce row limits.
- Enforce result payload limits.
- Record query duration and row count.
- Return structured results.

Do not return unrestricted database errors or internal details to the LLM.

## 6.5 Result handling

Implement consistent result formats.

Handle:

- Empty results.
- Large results.
- Truncated results.
- Query timeouts.
- Invalid SQL.
- Database failures.

When results are truncated, explicitly indicate that they are incomplete.

## 6.6 Testing

Test both permitted and rejected SQL.

Include attempts involving:

- INSERT, UPDATE, DELETE.
- DROP, ALTER, TRUNCATE.
- Multiple statements.
- Unauthorized tables.
- Unauthorized columns.
- Unauthorized schemas.
- Disallowed functions.
- Excessively expensive queries.
- Queries exceeding result limits.

Also test legitimate aggregations, joins, filters, grouping, and date comparisons.

### Deliverables

- SQL generation integration.
- AST parser integration.
- SQL validation service.
- Read-only query execution tool.
- Result normalization.
- SQL security tests.

### Acceptance criteria

- Valid analytical queries execute successfully.
- Unsafe queries are rejected before execution.
- Database-level read-only permissions remain effective.
- Query timeouts and result limits are enforced.
- Validation failures are recorded safely.
- SQL execution never bypasses application policy.

---

# Phase 7 — LangGraph Agent Orchestration and State Management

## Objective

Implement the actual agent using LangGraph.

This phase brings together the LLM, decision contract, tools, and execution controls.

## 7.1 Implement AgentState

Implement the finalized state design.

Core state:

    interface AgentState {
      userQuestion: string;
      analyticalGoal?: string;

      messages: BaseMessage[];

      investigationSummary: string;
      findings: Finding[];
      evidence: Evidence[];

      toolResults: ToolResult[];
      executedQueries: QueryMetadata[];

      currentDecision?: AgentDecision;
      status: AgentStatus;
      currentStep: number;
      queryCount: number;
      stopReason?: string;

      clarificationRequest?: ClarificationRequest;
      finalAnswer?: string;
    }

Implement the required supporting types:

- AgentStatus
- Finding
- Evidence
- ToolResult
- QueryMetadata
- ClarificationRequest

Implement LangGraph reducers for append-only and overwrite fields as finalized in the architecture design.

Keep trusted execution context outside model-controlled state.

## 7.2 Implement LangGraph nodes

Implement the initial graph nodes:

**Initialize request state**

- Accept the authenticated request.
- Set the initial question.
- Initialize counters and status.
- Prepare conversation context.

**Agent decision node**

- Build the decision context.
- Invoke the LLM.
- Validate its structured decision.
- Update state.

**Tool validation node**

- Verify requested tools are registered.
- Validate tool arguments.
- Check execution budgets.
- Reject unauthorized operations.

**Tool execution node**

- Execute approved tools.
- Record results and errors.
- Update execution counters.

**Observation node**

- Interpret tool outputs.
- Store relevant evidence.
- Update findings.
- Update the investigation summary.

**Routing**

Route according to the agent decision:

- Tool calls.
- Final answer.
- Clarification.
- Safe stop.

## 7.3 Implement the agent loop

The graph must support:

    Agent Decision
        |
        v
    Validate Tool Requests
        |
        v
    Execute Tools
        |
        v
    Observe Results
        |
        v
    Agent Decision Again

The agent must be able to select tools dynamically based on previous observations.

Do not hardcode a fixed SQL sequence for every question.

## 7.4 Multiple tool calls

The decision contract supports multiple tool calls.

Initially:

- Execute requested tools sequentially.
- Record each execution independently.
- Preserve execution order.
- Return each result as an observation.

Do not introduce parallel execution until its correctness and safety requirements are understood.

## 7.5 Stop conditions

Support:

- Investigation complete.
- Clarification required.
- Safe stop.
- Execution budget exhausted.
- Fatal failure.

### Deliverables

- LangGraph StateGraph.
- AgentState and reducers.
- Decision node.
- Tool validation and execution nodes.
- Observation node.
- Conditional routing.
- Dynamic investigation loop.

### Acceptance criteria

- Agent can dynamically select approved tools.
- Tool results influence subsequent decisions.
- Agent can execute multiple investigation steps.
- Agent can replan.
- Agent can stop correctly.
- Invalid decisions cannot bypass validation.
- Execution remains bounded.

---

# Phase 8 — Investigation, Evidence, and Conversation Continuity

## Objective

Make the agent capable of conducting meaningful multi-step business investigations and continuing analysis across user messages.

## 8.1 Investigation management

Implement structured investigation updates.

The agent should maintain:

- Analytical goal.
- Investigation summary.
- Findings.
- Evidence.
- Previous tool observations.
- Executed queries.

Do not rely only on free-form conversational messages.

## 8.2 Evidence management

Implement evidence persistence.

Each evidence item should contain:

- Evidence ID.
- Agent run ID.
- Source tool execution ID.
- Description.
- Curated structured data.
- Creation timestamp.

Evidence must be traceable to the tool execution that generated it.

Store relevant results rather than copying unrestricted database output into every evidence record.

## 8.3 Findings management

Implement findings with these types:

- fact
- interpretation
- assumption
- limitation

A finding can reference multiple evidence records.

Use the existing `finding_evidence` relationship.

Do not create unsupported findings without identifying the relevant evidence or explicitly marking the statement as an assumption or limitation.

## 8.4 Investigation summary

After each observation cycle:

- Update what has been established.
- Identify unanswered parts of the question.
- Record relevant assumptions.
- Identify limitations.
- Preserve information needed for the next decision.

Send a compact summary to the LLM rather than the complete historical execution record.

## 8.5 Conversation continuity

When a user asks a follow-up:

1. Authenticate the user.
2. Verify conversation ownership.
3. Load relevant previous messages.
4. Load relevant previous findings and evidence.
5. Create a new AgentState for the new user message.
6. Start a new agent run.
7. Preserve continuity where relevant.

A new user message creates a new run. Do not reuse an old execution state as though it were a new run.

## 8.6 Context management

Avoid sending the entire conversation and all previous query results to the LLM on every request.

Select relevant history and evidence for the current question.

### Deliverables

- Evidence service.
- Findings service.
- Investigation summary updates.
- Conversation context loader.
- Follow-up question support.
- Persistence integration.

### Acceptance criteria

- Multi-step investigations retain evidence.
- Findings reference evidence correctly.
- Follow-up questions can use relevant previous context.
- New messages create new agent runs.
- Conversation ownership is enforced.
- Context remains bounded.

---

# Phase 9 — Final Answer Generation and Clarification

## Objective

Generate reliable, user-facing analytical answers from the investigation results.

The agent's decision that investigation is complete must remain separate from final answer generation.

## 9.1 Implement finalization service

Implement a separate finalization operation.

Input:

- Original question.
- Analytical goal.
- Investigation summary.
- Findings.
- Evidence.
- Assumptions.
- Limitations.

The finalizer should generate the answer using only the available investigation evidence and relevant context.

## 9.2 Answer requirements

The answer should:

- Directly answer the user's question.
- Present important numerical results.
- Explain relevant comparisons.
- Distinguish facts from interpretations.
- Disclose assumptions.
- Disclose missing information.
- Disclose incomplete investigations.
- Avoid unsupported causal claims.
- Avoid inventing figures or explanations.

## 9.3 Clarification handling

When the agent returns a clarification decision:

- Persist the clarification request.
- Mark the run as `needs_clarification`.
- Return the clarification question.
- Do not generate an unsupported answer.

Examples:

- Ambiguous metric definitions.
- Unclear time periods.
- Unclear meaning of a phrase such as "best customers".
- Ambiguous references in follow-up questions.

## 9.4 Safe stop handling

When the agent cannot continue safely:

- Preserve investigation history.
- Record the stop reason.
- Return a safe explanation.
- Include partial results only when they are supported by evidence.

## 9.5 API integration

Implement:

    POST /api/v1/conversations/:conversationId/messages

This endpoint should:

1. Validate the request.
2. Authenticate the user.
3. Verify conversation ownership.
4. Persist the user message.
5. Create an agent run.
6. Execute the agent.
7. Finalize or produce a clarification response.
8. Persist the assistant message.
9. Return the response and relevant execution metadata.

The initial API can be synchronous. Introduce asynchronous execution only if execution duration and operational needs justify it.

### Deliverables

- Finalization service.
- Clarification handling.
- Safe-stop responses.
- Main agent message API.
- Assistant message persistence.

### Acceptance criteria

- Simple analytical questions produce grounded answers.
- Multi-step questions produce evidence-backed answers.
- Ambiguous questions request clarification.
- Partial investigations disclose limitations.
- Assistant responses are persisted correctly.

---

# Phase 10 — Security, Reliability, and Observability Hardening

## Objective

Bring the implementation closer to production standards by addressing the security and reliability requirements across the complete application.

Some basic controls are already implemented in earlier phases. This phase verifies and hardens them end-to-end.

## 10.1 Authorization and tenant isolation

Verify:

- Every protected API checks authentication.
- Conversation ownership is enforced.
- Tenant context comes from trusted backend information.
- Repository operations respect tenant boundaries.
- LLM decisions cannot modify authorization context.
- Analytical database access follows approved policies.

Use database-level isolation controls where appropriate.

## 10.2 SQL security

Verify:

- AST validation is mandatory.
- Only approved schemas, tables, columns, and functions are accessible.
- Multi-statement queries are rejected.
- Read-only credentials are used.
- Query timeouts are enforced.
- Result limits are enforced.
- Sensitive fields are restricted.

Application validation and database permissions must work together.

## 10.3 Execution budgets

Implement and verify:

- Maximum agent steps.
- Maximum database queries.
- Maximum execution duration.
- Maximum token usage.
- Maximum result rows.
- Maximum tool output size.
- Bounded retry behavior.

When a limit is reached:

- Stop additional tool execution.
- Preserve collected evidence.
- Record the stop reason.
- Return a partial answer when possible.
- Clearly disclose incomplete investigation.

## 10.4 Failure handling

Handle:

- LLM provider failures.
- Database failures.
- SQL validation failures.
- Tool execution failures.
- Malformed tool arguments.
- Invalid model responses.
- Timeouts.
- Empty results.
- Repeated tool calls.
- Agent loops.
- Budget exhaustion.

Classify failures into recoverable and fatal categories.

Recoverable errors can be returned as tool observations so the agent can adapt.

Fatal authorization and policy failures must safely terminate execution.

## 10.5 Observability

Use structured logs and execution metadata.

Capture:

- Request ID.
- Conversation ID.
- Agent run ID.
- User and tenant identifiers where appropriate.
- Agent step.
- Decision action.
- Tool name.
- Tool execution status.
- Query duration.
- Row count.
- SQL validation outcome.
- LLM provider and model.
- Token usage where available.
- Overall execution duration.
- Error code.

Do not log secrets, authentication tokens, or unnecessary business data.

## 10.6 Operational reliability

Implement:

- Graceful shutdown.
- Database pool cleanup.
- Health and readiness checks.
- Safe error responses.
- Connection and request timeouts.
- Controlled retries.
- Dependency failure handling.

### Deliverables

- Verified tenant isolation.
- Hardened SQL security.
- Execution budget enforcement.
- Failure classification.
- Structured observability.
- Operational health checks.

### Acceptance criteria

- Security boundaries are enforced independently of the LLM.
- Execution cannot continue indefinitely.
- Failures are handled predictably.
- Logs provide enough information to investigate failures.
- Sensitive data and secrets are not leaked.

---

# Phase 11 — Evaluation and Comprehensive Testing

## Objective

Verify that InsightAgent is analytically useful, genuinely agentic, secure, and reliable.

Testing only whether the APIs return HTTP 200 is insufficient.

## 11.1 Unit testing

Test individual components:

- Configuration validation.
- Authentication and authorization.
- Repositories.
- Metadata loader.
- Schema inspection.
- SQL parser and validator.
- Query execution.
- Tool argument validation.
- Decision validation.
- State reducers.
- Investigation services.
- Finalization service.

Mock external LLM calls in deterministic unit tests.

## 11.2 Integration testing

Test complete interactions:

- API to PostgreSQL.
- Conversation persistence.
- Agent run persistence.
- Tool execution persistence.
- Evidence and finding persistence.
- Schema retrieval.
- SQL validation and execution.
- LLM integration through a controlled test boundary.

## 11.3 Functional evaluation dataset

Create a fixed dataset of analytical questions.

Include:

**Basic questions**

- How many orders were placed?
- What was the revenue last month?
- Which products generated the most revenue?

**Aggregation and grouping**

- Which category generated the highest revenue?
- What is the average order value?
- How many orders were placed in each month?

**Date comparisons**

- Compare this quarter's revenue with the previous quarter.
- Which month had the highest order volume?

**Customer analysis**

- Which customers have not purchased in the last 90 days?
- Which customers generated the highest lifetime revenue?

**Operational analysis**

- Which category has the highest cancellation rate?
- How many payments failed?

**Multi-step investigation**

- Revenue declined this month. Which category contributed most to the decline?
- Which products explain the change in category revenue?

**Clarification**

- Show me the best customers.
- Compare performance with the previous period.

## 11.4 Agent behavior evaluation

Verify:

- Appropriate tool selection.
- Correct use of schema information.
- Correct use of tool observations.
- Additional investigation when justified.
- Replanning when initial results are insufficient.
- No unnecessary repeated queries.
- Appropriate stopping behavior.
- Clarification when required.
- Evidence-backed final responses.

## 11.5 Security testing

Test:

- Destructive SQL rejection.
- Unauthorized table access.
- Unauthorized column access.
- Multi-statement rejection.
- Tenant isolation.
- Conversation ownership.
- Prompt injection attempts.
- Invalid tool arguments.
- Query timeout enforcement.
- Result size enforcement.
- Secret and error leakage.

## 11.6 Quality evaluation

Measure:

- Answer correctness.
- SQL validity.
- Query result correctness.
- Evidence accuracy.
- Tool-selection quality.
- Clarification quality.
- Appropriate abstention.
- Investigation efficiency.
- Execution latency.
- Token usage and cost.

Do not rely exclusively on LLM-based grading. Compare analytical answers against known expected results computed from the database.

### Deliverables

- Unit test suite.
- Integration test suite.
- Security test suite.
- Fixed evaluation dataset.
- Evaluation report.
- Documented known limitations.

### Acceptance criteria

- Core functionality is covered by automated tests.
- Analytical answers match expected database results.
- Multi-step behavior is demonstrated.
- Security tests pass.
- Regressions can be detected using the fixed evaluation dataset.

---

# Phase 12 — Deployment, Documentation, and Project Finalization

## Objective

Prepare the project so another developer can set it up, run it, understand its architecture, and demonstrate its capabilities.

## 12.1 Environment and deployment configuration

Prepare:

- Production environment configuration.
- Secure secret management.
- Production database configuration.
- Database migration procedure.
- Logging configuration.
- Health and readiness checks.
- Graceful shutdown.
- Deployment instructions.

Containerization can be introduced if it makes local setup and deployment more reproducible.

## 12.2 Documentation

Create and maintain:

- Project README.
- Requirements document.
- Architecture document.
- Application database design.
- E-commerce database design.
- API documentation.
- Environment setup guide.
- Database migration and seeding guide.
- Security documentation.
- Testing and evaluation guide.
- Troubleshooting guide.

Keep documentation consistent with the implemented system.

## 12.3 API documentation

Document:

- Authentication.
- Conversation creation.
- Conversation retrieval.
- Message submission.
- Message history.
- Investigation metadata where exposed.
- Request and response schemas.
- Error responses.
- Example requests.

## 12.4 Demonstration scenarios

Prepare reproducible demonstrations showing:

1. A simple analytical question.
2. A question requiring joins and aggregation.
3. A question requiring multiple investigation steps.
4. An investigation that adapts after observing results.
5. A follow-up question using previous context.
6. An ambiguous question that triggers clarification.
7. A rejected unsafe SQL request.
8. A partial investigation caused by an execution limit.

## 12.5 Final review

Verify:

- Fresh environment setup.
- Database initialization.
- Sample data generation.
- Backend startup.
- API execution.
- Agent execution.
- Automated tests.
- Security boundaries.
- Documentation accuracy.

### Deliverables

- Reproducible setup.
- Production configuration.
- Complete documentation.
- API examples.
- Demonstration scenarios.
- Final project review.

### Acceptance criteria

- Another developer can set up the project using the documentation.
- The project can be run locally.
- Core demonstrations work reliably.
- Tests pass.
- Security controls are documented and verified.
- Known limitations are clearly stated.

---

# 4. Overall Phase Checklist

| Phase | Description | Completion criteria |
|---|---|---|
| 1 | Backend Project Foundation | Express and TypeScript foundation working |
| 2 | Database Integration | Both database connections and repositories working |
| 3 | Authentication and Conversations | Secure conversation APIs working |
| 4 | LLM Integration | Validated structured decisions working |
| 5 | Schema Grounding | Agent can retrieve schema and business metadata |
| 6 | SQL Generation and Execution | Secure read-only query tool working |
| 7 | LangGraph Orchestration | Dynamic agent loop working |
| 8 | Investigation and Continuity | Evidence and follow-up context working |
| 9 | Final Answer Generation | Evidence-backed answers and clarification working |
| 10 | Security and Reliability | End-to-end controls and observability working |
| 11 | Evaluation and Testing | Functional, agent, and security tests passing |
| 12 | Finalization | Reproducible setup and project documentation complete |

# 5. Suggested Implementation Order

The phases should be implemented sequentially.

Within each phase, use this development cycle:

1. **Understand:** Explain the component, why it is required, and where it fits in the architecture.
2. **Design:** Agree on interfaces, responsibilities, and data flow.
3. **Implement:** Build the smallest complete version.
4. **Test:** Add unit and integration tests.
5. **Review:** Check correctness, security, and consistency with the architecture.
6. **Document:** Update relevant project documentation.
7. **Complete:** Verify acceptance criteria before starting the next phase.

Do not implement multiple unfinished phases simultaneously.

# 6. Final MVP Definition

InsightAgent's MVP is complete when:

- Authenticated users can ask natural-language business questions through APIs.
- The agent can dynamically choose approved tools.
- It can inspect the permitted e-commerce schema.
- It can generate and execute validated read-only SQL.
- It can perform multi-step investigations.
- It can use observations to replan.
- It can maintain conversation continuity.
- It can persist decisions, tool executions, evidence, and findings.
- It can ask clarification questions.
- It can generate evidence-backed answers.
- It can stop within execution limits.
- Tenant authorization and SQL security are enforced.
- Functional, agent behavior, and security tests pass.
- The application can be set up and demonstrated using documented instructions.

---

# 7. Scope Boundaries

To keep the initial project achievable, do not introduce these capabilities unless a concrete requirement emerges:

- Frontend application.
- Redis or a separate caching infrastructure.
- Vector database or RAG pipeline.
- Multiple specialized analytical agents.
- Complex multi-agent orchestration.
- Arbitrary plugin ecosystem.
- Autonomous database modifications.
- Unnecessary microservices.
- Complex distributed job infrastructure.
- Premature parallel tool execution.

The initial system should remain a single well-structured backend application with a controlled agent execution loop.

# 8. Architecture Reference

The following finalized design decisions are authoritative during implementation:

- AgentState and reducers.
- Four-action AgentDecision contract.
- Compact decision context and prompt.
- Two initial tools: `get_database_schema` and `execute_readonly_query`.
- AST-based SQL validation and read-only execution.
- Structured evidence and findings.
- Bounded execution and failure handling.
- New AgentState for each user message.
- Separate finalization service.
- Trusted backend execution context.
- PostgreSQL application and e-commerce schemas.

If implementation reveals a genuine architectural issue, document the issue and propose a change before altering the agreed design.

**Final principle:** Build a working, tested, secure system incrementally. Do not optimize for the number of technologies or features. Optimize for correctness, explainability, maintainability, and demonstrated agentic behavior.