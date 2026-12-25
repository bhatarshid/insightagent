# AGENTS.md — InsightAgent Project Instructions

## 1. Project Overview

InsightAgent is an AI-powered business data analysis agent.

Authenticated users ask business questions in natural language. The agent dynamically investigates PostgreSQL e-commerce data using controlled tools, observes results, replans when necessary, and produces evidence-backed answers or asks for clarification.

The project must demonstrate genuine agentic behavior rather than a fixed LLM-to-SQL workflow.

The MVP is API-first. Do not build a frontend.

## 2. Role of the Coding Agent

Act as a senior software engineer implementing this project incrementally.

- Understand the existing codebase before making changes.
- Follow the approved requirements and architecture.
- Implement only the current phase or explicitly requested task.
- Explain important implementation decisions and trade-offs.
- Do not silently change finalized architectural decisions.
- Do not invent requirements, business rules, or metric definitions.
- Ask for clarification when an unresolved decision materially affects implementation.
- Do not claim completion without implementing and verifying the work.

The project owner should understand the implementation, not blindly accept generated code.

## 3. Project Documentation

Before implementation, locate and read the relevant project documents:

- Project requirements.
- Final agent architecture design.
- Application database design.
- E-commerce database design.
- Detailed phased implementation plan.

Inspect the repository to identify their actual filenames and locations. Do not assume paths or invent filenames.

Treat finalized design documents as the source of truth. If implementation reveals a conflict or a necessary design change, explain it and obtain approval before changing the design.

## 4. Technology Stack

Use the approved stack:

| Component | Technology |
|---|---|
| Runtime | Node.js |
| Language | TypeScript |
| API | Express |
| Agent orchestration | LangGraph |
| LLM | Gemini initially |
| Database | PostgreSQL |
| Validation | Zod |
| SQL validation | AST-based SQL parser |
| Testing | Vitest |
| Database access | Raw SQL |
| API testing | Postman / curl |

Do not introduce an ORM.

## 5. Architecture Principles

### Application architecture

- Use a single modular backend application.
- Separate routes, controllers, services, repositories, agent orchestration, tools, and infrastructure.
- Keep responsibilities clearly defined.
- Avoid unnecessary abstractions and premature generalization.
- Do not introduce microservices for the MVP.

### Database architecture

Use one PostgreSQL instance with two schemas:

- `app`: application persistence.
- `ecommerce`: business data analyzed by the agent.

Use separate database roles:

- `app_user`: application read/write operations.
- `agent_reader`: read-only access to permitted e-commerce tables.

Do not use the agent's read-only role for application persistence.

### Agent architecture

- Use LangGraph for cyclic, multi-step agent orchestration.
- The LLM decides what to investigate and which approved tools to request.
- The application validates and executes all requested operations.
- Keep trusted execution context outside model-controlled state.
- Create a new AgentState for every user message.
- Load relevant persisted conversation context for follow-up questions.
- Keep final answer generation separate from the agent's investigation-completion decision.

### Initial agent tools

Implement only these two tools initially:

1. `get_database_schema`
2. `execute_readonly_query`

Do not add specialized business-metric tools unless a concrete requirement justifies them. Initial business metrics can be calculated using validated SQL.

### Agent decisions

Support four decision actions:

- `tool_call`
- `final_answer`
- `clarification`
- `safe_stop`

Validate all structured LLM decisions using Zod before processing them.

### Evidence and findings

Keep evidence and findings separate:

- Evidence represents observations returned by tool execution.
- Findings represent facts, interpretations, assumptions, or limitations.
- Findings reference the evidence supporting them.

Never present unsupported conclusions as facts.

## 6. Security Requirements

Security controls belong to the application, not the LLM.

### Authentication and authorization

- Obtain user and tenant identity from trusted authentication middleware.
- Never accept user or tenant identity from LLM output.
- Verify conversation ownership for every conversation operation.
- Enforce tenant isolation in application queries and authorization checks.
- Never allow the model to override authorization decisions.

### SQL safety

- Use a read-only PostgreSQL role for analytical queries.
- Parse generated SQL into an AST before execution.
- Allow only approved SQL structures, tables, columns, joins, and functions.
- Reject multi-statement SQL.
- Reject writes, DDL, transaction control, and other disallowed operations.
- Apply query timeouts, row limits, and result-payload limits.
- Use parameterized queries wherever applicable.
- Never execute model-generated SQL without validation.

### Tool safety

- Validate every tool argument with Zod.
- Enforce permissions and execution budgets in application code.
- Return structured and sanitized errors.
- Never expose credentials, secrets, or unrestricted database capabilities to the model.

### Execution limits

Bound agent execution using:

- Maximum agent steps.
- Maximum database queries.
- Maximum execution time.
- Maximum token usage.
- Maximum result rows.
- Maximum tool output size.
- Bounded retries.

When a budget is exhausted, stop further tool execution. Preserve collected evidence and return a partial answer where possible, clearly explaining the limitation.

## 7. Business Rules and Metadata

Use approved business definitions. Do not independently reinterpret them.

Finalized definitions:

- Revenue: delivered orders minus refunds.
- Active customer: a customer with at least one delivered order.

Store business rules and metric definitions in version-controlled YAML files.

Use PostgreSQL system catalogs to discover physical schema information. Use PostgreSQL table and column comments for descriptions, and foreign keys for relationships.

The schema tool retrieves relevant schema information dynamically. Do not place the entire database schema into every LLM prompt by default.

If a business definition is missing or ambiguous, ask the project owner rather than inventing one.

## 8. TypeScript and Coding Standards

- Respect strict TypeScript settings.
- Prefer explicit types for public interfaces and function contracts.
- Avoid `any`; use `unknown` when the type is not known.
- Use `async/await` for asynchronous operations.
- Keep functions focused and modules cohesive.
- Prefer composition over unnecessary inheritance.
- Handle errors explicitly.
- Avoid circular dependencies.
- Keep modules independently testable.
- Follow existing repository naming and formatting conventions.

## 9. Database and Persistence Standards

- Use raw SQL. Do not introduce an ORM.
- Use parameterized queries for values.
- Keep database access in repositories or explicitly approved tool/infrastructure boundaries.
- Use migrations for schema changes.
- Preserve foreign-key and tenant-isolation constraints.
- Use transactions when multiple related writes must succeed or fail together.
- Store timestamps as `TIMESTAMPTZ` in UTC.
- Use JSONB for genuinely structured or variable-shaped data.

Do not modify approved database designs without explaining the reason and receiving approval.

## 10. Error Handling and Observability

- Use consistent application error types and error responses.
- Distinguish validation, authorization, database, provider, and internal failures.
- Do not silently swallow exceptions.
- Do not expose stack traces, credentials, SQL internals, or sensitive configuration to API clients.
- Return structured tool errors so the agent can observe recoverable failures.
- Treat fatal authorization and policy failures as non-recoverable.

Record useful structured execution metadata, including:

- Conversation and agent run identifiers.
- Agent step and decision information.
- Tool name, status, and duration.
- Query execution metadata.
- Execution status and error codes.
- LLM token usage where available.

Never log credentials, authentication tokens, or unnecessary sensitive business data.

## 11. Testing Requirements

Use Vitest.

- Add unit tests for services, validators, decision handling, and agent logic.
- Add repository and integration tests where database behavior matters.
- Test successful and failure paths.
- Test SQL validation independently from SQL execution.
- Test that unsafe and unauthorized operations are rejected.
- Mock external LLM calls in unit tests.
- Keep tests deterministic wherever practical.
- Run relevant tests and TypeScript checks after changes.

Never claim tests pass unless they were actually executed and passed.

## 12. Implementation Workflow

Follow the approved phased implementation plan.

For every task:

1. Inspect relevant existing code and documentation.
2. Confirm the task scope and acceptance criteria.
3. Identify affected modules and dependencies.
4. Implement the smallest complete change.
5. Add or update tests.
6. Run relevant tests, type checks, and lint checks available in the repository.
7. Review the changes for unrelated modifications and security issues.
8. Report files changed, important decisions, verification results, and remaining limitations.

Do not implement multiple future phases just because they appear in the plan. Complete the current task before moving forward.

## 13. Scope Control

Do not add the following to the MVP without explicit approval:

- Frontend application.
- ORM.
- Redis.
- Vector database or RAG pipeline.
- Multiple cooperating agents.
- Microservices.
- Unnecessary specialized agent tools.
- Unnecessary infrastructure or abstraction layers.

Prefer the simplest implementation that satisfies the approved requirements safely.

## 14. Completion Criteria

A task is complete only when:

- The requested behavior is implemented.
- Relevant validation and security controls are present.
- Tests have been added or updated where appropriate.
- Relevant tests and checks have been run.
- Documentation has been updated when behavior or design changes.
- Known limitations and incomplete work are clearly reported.