# tests/AGENTS.md — Testing Instructions

## 1. Purpose

This file defines testing standards for InsightAgent.

Follow the root `AGENTS.md` for project-wide requirements and the approved architecture and database designs for expected behavior.

The purpose of testing is to verify:

- Functional correctness.
- Agent decision-making and orchestration.
- SQL safety and database security.
- Evidence-backed answers.
- Conversation continuity.
- Failure handling and execution limits.
- Reliability of application components.

Do not write tests merely to increase coverage numbers. Tests must verify meaningful behavior.

## 2. Testing Stack

Use:

- Vitest for unit and integration tests.
- PostgreSQL for database integration tests.
- Zod schemas for validation tests.
- Mocked LLM providers for deterministic agent tests.
- HTTP requests using an appropriate test client for API tests.

Do not introduce another testing framework without approval.

## 3. Suggested Test Structure

Use the following structure as an initial guide:

```text
tests/
├── unit/
│   ├── services/
│   ├── repositories/
│   ├── validators/
│   ├── agent/
│   └── tools/
│
├── integration/
│   ├── api/
│   ├── database/
│   ├── agent/
│   └── tools/
│
├── security/
│   ├── authentication/
│   ├── authorization/
│   ├── sql/
│   └── tenant-isolation/
│
├── fixtures/
│
└── helpers/
```

Follow the existing repository structure if it already has an established testing convention.

Do not create empty directories or test files before they are needed.

## 4. Unit Tests

Unit tests must verify individual components independently.

Prioritize testing:

### Services
- Business logic.
- Input handling.
- Expected outputs.
- Error handling.
- Dependency interactions.

### Validators
- Valid inputs.
- Invalid inputs.
- Missing required fields.
- Incorrect data types.
- Unexpected properties.
- Boundary conditions.

### Repositories
- SQL parameter construction.
- Result mapping.
- Error propagation.
- Expected database interactions.

Mock database connections where a real database is not necessary.

### Agent components
- AgentState initialization.
- State updates and reducers.
- Decision validation.
- Decision routing.
- Execution budget checks.
- Investigation summary updates.
- Finding and evidence handling.

### Tools
- Argument validation.
- Successful execution.
- Structured error responses.
- Permission enforcement.
- Execution limits.

## 5. Agent Testing

Agent behavior must be tested independently of live LLM responses.

Mock the LLM provider to return controlled structured decisions.

Test all four supported decision types:

1. `tool_call`
2. `final_answer`
3. `clarification`
4. `safe_stop`

Verify:

- Valid decisions are processed correctly.
- Invalid decisions are rejected.
- Tool calls are validated before execution.
- Multiple tool calls execute sequentially.
- Tool observations are added to the agent state.
- The agent can make another decision after observing tool results.
- Finalization occurs only after the agent requests a final answer or execution reaches an appropriate limit.
- Clarification and safe-stop decisions terminate the current run correctly.

Test agent loops with deterministic mock responses.

Do not depend on live LLM output for ordinary unit tests.

## 6. SQL Validation and Security Tests

SQL safety is a critical part of InsightAgent.

Test the SQL parser and validation layer independently from database execution.

Include both allowed and rejected SQL examples.

### Allowed query scenarios

- Basic SELECT queries.
- Approved WHERE conditions.
- Approved aggregations.
- Approved GROUP BY and ORDER BY.
- Approved joins.
- Approved subqueries, if supported by the validator.
- Approved database functions.

### Rejected query scenarios

- INSERT.
- UPDATE.
- DELETE.
- DROP.
- ALTER.
- CREATE.
- TRUNCATE.
- Multiple SQL statements.
- Access to unauthorized tables.
- Access to unauthorized columns.
- Disallowed functions.
- Transaction-control statements.
- Other unsupported SQL structures.

Also test:

- Malformed SQL.
- SQL parser errors.
- Unexpected SQL syntax.
- Query timeout behavior.
- Result row limits.
- Result payload limits.

Never assume that a query is safe merely because it begins with SELECT.

## 7. Database Integration Tests

Use a dedicated test PostgreSQL database.

Integration tests must verify actual database behavior, including:

- Migrations.
- Table creation.
- Primary keys.
- Foreign keys.
- Unique constraints.
- Indexes.
- Repository operations.
- Transaction behavior.
- Database role permissions.
- Read-only analytical access.

Use synthetic test data.

Tests must not depend on production data or modify a development database unexpectedly.

Ensure test setup and cleanup are controlled and predictable.

## 8. API Integration Tests

Test the Express API through HTTP requests.

Verify:

- Successful requests.
- Invalid request payloads.
- Missing authentication.
- Invalid authentication.
- Unauthorized conversation access.
- Tenant isolation.
- Conversation creation.
- Message submission.
- Agent execution.
- Clarification responses.
- Final answer responses.
- Error response consistency.

Verify that authenticated identity comes from trusted middleware rather than request payloads or LLM output.

## 9. Conversation and Persistence Tests

Verify:

- Messages are persisted correctly.
- Each user message creates the expected agent run.
- Agent runs are associated with the correct conversation.
- Decisions and tool executions are persisted.
- Evidence and findings are associated with the correct run.
- Finding-evidence relationships are maintained.
- Assistant messages are linked to their corresponding runs.
- Follow-up requests load relevant conversation history.
- Users cannot access another user's conversations.

Test partially completed and failed agent runs as well as successful runs.

## 10. Evidence and Answer Tests

Verify:

- Evidence is created from successful tool executions.
- Findings reference valid evidence IDs.
- Multiple findings can reference the same evidence.
- A finding can reference multiple evidence records.
- Facts and interpretations are represented separately.
- Assumptions and limitations are preserved.
- Final answers are grounded in available findings and evidence.
- Unsupported claims are not presented as verified facts.
- Partial investigations are disclosed appropriately.

Do not test an answer only by comparing exact LLM-generated wording. Prefer assertions about required information, evidence references, and response structure.

## 11. Failure Handling and Execution Limits

Test:

- Invalid tool arguments.
- Invalid LLM decisions.
- Recoverable database failures.
- Non-recoverable authorization failures.
- LLM provider failures.
- Tool execution failures.
- Retry limits.
- Agent step limits.
- Database query limits.
- Execution deadline.
- Token budget exhaustion.
- Result row and payload limits.

Verify that:

- Recoverable errors can be returned as observations.
- Fatal errors stop execution safely.
- Exhausted budgets prevent further tool execution.
- Previously collected evidence is preserved.
- Partial answers are returned when appropriate.

## 12. Mocking Guidelines

Mock external dependencies when testing isolated application behavior.

Examples:

- LLM provider.
- External APIs.
- Database connections in unit tests.
- Time-dependent functionality.

Do not mock the component whose actual behavior the test is intended to verify.

For example:

- SQL validation tests should exercise the actual SQL validator.
- Repository integration tests should use PostgreSQL.
- Database permission tests should use actual database roles.
- Agent orchestration tests can use a mocked LLM provider.

Keep mocks deterministic and explicit.

## 13. Test Data and Fixtures

- Use synthetic data only.
- Keep fixtures small and focused.
- Use predictable identifiers and timestamps where useful.
- Maintain referential integrity.
- Avoid dependence on random values unless randomness is controlled.
- Reuse shared fixtures only when they improve clarity.
- Do not duplicate large datasets unnecessarily.

Use separate fixtures for unit and integration tests where appropriate.

## 14. Test Naming and Organization

Use descriptive test names that explain expected behavior.

Prefer:

```typescript
it("rejects UPDATE statements in analytical queries", async () => {
  // Test implementation
});
```

Avoid vague names such as:

```typescript
it("works", async () => {
  // Test implementation
});
```

Group related test cases using `describe`.

Keep tests readable and focused on one behavior.

## 15. Coverage Expectations

Prioritize coverage of critical behavior rather than pursuing an arbitrary percentage.

High-priority areas:

- Authentication and tenant isolation.
- SQL AST validation.
- Database permissions.
- Tool argument validation.
- Agent decision validation.
- Agent execution limits.
- Evidence and finding relationships.
- Conversation persistence.
- Failure handling.

Do not exclude important code from coverage simply to improve reported results.

## 16. Running and Reporting Tests

After implementing a feature:

1. Run relevant unit tests.
2. Run relevant integration tests.
3. Run security tests when applicable.
4. Run TypeScript checks.
5. Run the broader test suite when practical.
6. Report any failures honestly.

When reporting test results, include:

- Tests executed.
- Tests passed and failed.
- Important scenarios verified.
- Known gaps.
- Any tests that could not be executed and why.

Never claim tests passed without actually running them.

## 17. Implementation Restrictions

- Do not introduce unnecessary testing frameworks.
- Do not depend on live LLM responses for deterministic unit tests.
- Do not use production databases for tests.
- Do not disable security checks to make tests pass.
- Do not write brittle tests that depend on exact LLM wording.
- Do not hide failing tests.
- Do not change application behavior solely to satisfy an incorrect test.

Tests must validate the approved requirements and architecture, not redefine them.