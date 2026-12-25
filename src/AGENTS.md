# src/AGENTS.md — Backend Source Code Instructions

## 1. Purpose

This file defines coding conventions and architectural boundaries for all application source code under `src/`.

Follow the root `AGENTS.md` for project-wide requirements, technology choices, security rules, and implementation workflow.

When instructions conflict, follow the root `AGENTS.md`.

## 2. Backend Architecture

Use a modular, layered architecture within a single Node.js application.

Responsibilities should be separated into:

- **Routes:** Define API endpoints and connect them to controllers.
- **Controllers:** Handle HTTP requests and responses.
- **Services:** Implement application and business logic.
- **Repositories:** Handle database operations using raw SQL.
- **Agent:** Implement LangGraph orchestration and agent-specific logic.
- **Tools:** Expose controlled capabilities to the agent.
- **Validators:** Validate incoming requests and structured data using Zod.
- **Config:** Load and validate application configuration.
- **Middleware:** Handle cross-cutting HTTP concerns.
- **Shared utilities:** Provide reusable, framework-independent functionality.

Do not mix responsibilities between layers.

## 3. Suggested Source Structure

Use this structure as the initial organizational guide. Adjust it when implementation requirements justify a change.

```text
src/
├── app.ts
├── server.ts
│
├── config/
│
├── routes/
│
├── controllers/
│
├── services/
│
├── repositories/
│
├── middleware/
│
├── validators/
│
├── agent/
│   ├── graph/
│   ├── state/
│   ├── nodes/
│   ├── prompts/
│   └── decisions/
│
├── tools/
│   ├── schema/
│   └── database/
│
├── database/
│
├── types/
│
└── utils/
```

Do not create empty modules or directories before they are needed.

## 4. Layer Responsibilities

### Routes
- Define HTTP methods and endpoint paths.
- Apply the required middleware.
- Delegate request handling to controllers.
- Do not contain business logic or database queries.

### Controllers
- Extract validated request data.
- Access authenticated user and tenant context.
- Invoke the appropriate service.
- Return consistent HTTP responses.
- Do not implement agent orchestration or database queries.

### Services
- Implement application-level business logic.
- Coordinate repositories and other services.
- Enforce application workflows.
- Keep HTTP-specific concerns out of service logic.

### Repositories
- Execute database operations using raw SQL.
- Use parameterized queries.
- Return structured data.
- Do not contain HTTP or LLM-specific logic.
- Do not use an ORM.

### Agent
- Own LangGraph state, nodes, graph construction, and orchestration.
- Use the agreed four decision types: `tool_call`, `final_answer`, `clarification`, and `safe_stop`.
- Keep agent decisions separate from tool execution.
- Maintain bounded execution and follow the approved AgentState design.
- Do not directly access PostgreSQL outside the approved tool/application boundaries.

### Tools
- Expose controlled capabilities to the agent.
- Validate tool arguments using Zod.
- Return structured success or error observations.
- Never trust model-generated arguments without validation.
- Initially implement only:
  - `get_database_schema`
  - `execute_readonly_query`

### Validators
- Define reusable Zod schemas.
- Validate API requests, tool arguments, and LLM structured decisions.
- Keep validation rules close to the relevant feature where practical.

### Middleware
- Handle authentication, authorization context, request validation integration, and error handling.
- Never accept user or tenant identity from model-generated content.

## 5. Database Access

- Use PostgreSQL with raw SQL.
- Keep application persistence and e-commerce data access logically separated.
- Use the appropriate database connection and role for each operation.
- Application repositories must use the application database role.
- Agent-generated analytical queries must pass through the approved read-only database tool.
- Never expose unrestricted database access to the LLM.
- Use parameterized queries wherever applicable.
- Handle database errors without exposing internal details to API clients.

## 6. TypeScript and Coding Standards

- Enable and respect strict TypeScript settings.
- Prefer explicit types for public interfaces and function contracts.
- Avoid `any`; use `unknown` when the type is not known.
- Keep functions focused and reasonably small.
- Prefer composition over unnecessary inheritance.
- Avoid unnecessary abstractions and premature generalization.
- Use `async/await` for asynchronous operations.
- Handle errors explicitly.
- Avoid circular dependencies.
- Keep modules independently testable.

## 7. Error Handling

- Use consistent application error types.
- Separate validation, authorization, database, external-provider, and internal errors.
- Do not silently swallow exceptions.
- Do not expose stack traces, SQL internals, credentials, or sensitive configuration in API responses.
- Return structured errors from agent tools so recoverable failures can be observed by the agent.
- Fatal security or authorization failures must not be treated as ordinary recoverable tool errors.

## 8. Agent and LLM Integration

- Validate every structured LLM decision before processing it.
- Never execute a tool directly from unvalidated model output.
- Keep trusted execution context outside model-controlled state.
- Do not expose authentication tokens, database credentials, or secrets in prompts.
- Do not introduce unrestricted tool execution.
- Do not add private chain-of-thought storage.
- Keep final answer generation separate from the agent's investigation-completion decision.

## 9. Testing

- Use Vitest.
- Write unit tests for services, validators, decision handling, and agent logic.
- Write repository tests against PostgreSQL where database behavior matters.
- Test invalid inputs and failure paths, not only successful execution.
- Test SQL validation independently from SQL execution.
- Test that unauthorized or unsafe operations are rejected.
- Mock external LLM calls in unit tests.
- Keep tests deterministic wherever possible.

## 10. Dependency Rules

- Routes may depend on controllers.
- Controllers may depend on services.
- Services may depend on repositories and other services.
- Repositories may depend on database infrastructure.
- Agent nodes may depend on agent services and approved tools.
- Tools may depend on database infrastructure and validation schemas.
- Shared utilities must not depend on feature-specific modules.

Avoid reverse dependencies and circular imports.

## 11. Implementation Rules

Before implementing a feature:

1. Read the relevant project requirements and architecture documentation.
2. Identify the correct layer and module.
3. Reuse existing types, utilities, and services where appropriate.
4. Implement only what the current phase requires.
5. Add or update tests.
6. Run relevant tests and TypeScript checks.
7. Report files changed, implementation decisions, and verification results.

Do not implement future phases prematurely.

Do not introduce new infrastructure, libraries, abstractions, or architectural patterns without a concrete requirement.

## 12. Important Restrictions

- No frontend implementation in the MVP.
- No ORM.
- No direct LLM access to PostgreSQL.
- No unrestricted SQL execution.
- No model-controlled authentication or tenant authorization.
- No unnecessary microservices.
- No unnecessary Redis, vector database, or additional agent tools.
- No fabricated business rules or metric definitions.

When a requirement is unclear, ask before making an architectural decision that could affect the project.