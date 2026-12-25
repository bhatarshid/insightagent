# AI Agent for Business Data Analysis — Project Requirements

## 1. Project Overview

### 1.1 Project Name
**AI Agent for Business Data Analysis**

### 1.2 Objective
Build an AI agent that enables authenticated users to investigate and analyze business data through natural-language conversations. The agent should dynamically choose database tools, execute safe queries, observe results, decide whether further investigation is needed, and produce evidence-backed answers.

The project is backend-first and API-driven. It will use a simulated e-commerce PostgreSQL database as its initial business domain.

### 1.3 Product Vision
Provide a secure, accessible way for business users to explore business data and investigate questions without having to write SQL or depend on developers for routine analysis.

The application should do more than translate a question into one SQL query. It should support goal-oriented, multi-step analysis in which the agent can adapt its investigation based on retrieved results.

---

## 2. Problem Statement

Businesses store operational information across relational databases, but answering analytical questions often requires SQL knowledge, predefined dashboards, manual reports, or assistance from developers and data analysts.

These approaches can create delays, limit users to predefined questions, and make follow-up investigation difficult.

The proposed application introduces a natural-language interface backed by an AI agent that can:
- Understand a user's analytical goal.
- Identify what information is needed.
- Select appropriate tools.
- Retrieve and analyze data through multiple queries when necessary.
- Use query results to decide what to investigate next.
- Explain findings with supporting evidence.
- Communicate uncertainty, ambiguity, and data limitations.

The system must not invent findings or claim that the database proves something it does not establish.

---

## 3. Target Users

### 3.1 Business Analyst
Uses the assistant to explore business metrics, compare periods, identify trends, and investigate performance.

### 3.2 Sales Manager
Uses the assistant to understand revenue, order volume, product performance, and customer purchasing behavior.

### 3.3 Operations Manager
Uses the assistant to analyze order statuses, cancellations, payment outcomes, and operational patterns.

### 3.4 Administrator
Configures users, roles, database access, permitted schemas, tables, columns, and business metric definitions.

The first version may use sample users and locally managed authentication, but the design should preserve clear user and tenant authorization boundaries.

---

## 4. Initial Business Domain and Database

### 4.1 Domain
The first version will use a simulated **e-commerce business database**.

### 4.2 Core Entities
The initial schema should represent:
- Customers
- Products
- Product categories
- Orders
- Order items
- Payments

### 4.3 Expected Relationships
- A customer can place many orders.
- An order belongs to a customer.
- An order can contain multiple order items.
- Each order item references a product.
- A product belongs to a category.
- An order may have one or more payment records, depending on the chosen model.

### 4.4 Data Requirements
The sample dataset should be realistic enough to support:
- Simple counts and totals.
- Joins across related tables.
- Grouping and aggregation.
- Ranking and filtering.
- Date-based comparisons.
- Customer activity analysis.
- Product and category performance analysis.
- Order and payment status analysis.

The schema and dataset should be documented, including relationships, column meanings, and important business rules.

### 4.5 Business Metric Definitions
Metrics such as revenue, completed orders, average order value, cancellation rate, and active customers must have explicit definitions.

For example, revenue must specify whether it includes cancelled orders, refunds, unsuccessful payments, or other excluded records. The agent must use defined business semantics rather than inventing its own.

---

## 5. Core Product Capabilities

### 5.1 Natural-Language Business Analysis
Users can ask business questions in plain English without writing SQL.

Example questions:
- How many orders were placed yesterday?
- What was our revenue last month?
- Which 10 products generated the highest revenue?
- Which customers haven't purchased in the last 90 days?
- Compare this quarter's revenue with the previous quarter.
- Which category has the highest cancellation rate?

### 5.2 Autonomous Multi-Step Investigation
For questions requiring analysis, the agent should be able to:
1. Understand the overall goal.
2. Decide what information to retrieve first.
3. Select and call an appropriate tool.
4. Observe and interpret the tool result.
5. Decide whether more information is required.
6. Select another tool or revise its approach.
7. Stop when it has sufficient evidence, needs clarification, encounters a limit, or cannot proceed safely.
8. Produce a final evidence-backed answer.

The exact investigation sequence must not be hardcoded for every analytical question.

### 5.3 Dynamic Tool Selection
The agent should choose among an application-defined set of tools based on the user's goal and current state.

Candidate tools include:
- `inspectSchema`: Retrieve permitted schema details and relationships.
- `queryDatabase`: Request execution of a validated, read-only SQL query.
- `getBusinessMetric`: Retrieve a metric with a defined business meaning.
- `comparePeriods`: Support comparison of a metric across time periods.
- `analyzeQueryResults`: Help interpret structured results and identify useful patterns.
- `requestClarification`: Represent a need for clarification when the request is ambiguous or incomplete.

The initial implementation may refine, combine, or reduce this tool list during architecture design. Tools must be explicitly registered and allow-listed.

### 5.4 Schema Grounding
The agent must receive relevant database context, including:
- Permitted tables and columns.
- Column types and meanings.
- Relationships and approved join paths.
- Relevant business definitions.
- Access restrictions.

The model must not be given unrestricted access to the entire database schema by default.

### 5.5 Multi-Turn Conversations
The assistant should preserve relevant conversation history and task context so users can ask follow-up questions.

Examples:
- “Compare this quarter with last quarter.”
- “Which category contributed most to the decline?”
- “What about its order volume?”

The agent should resolve references using conversation context, while asking for clarification if the reference is uncertain.

### 5.6 Planning and Replanning
The agent may form an initial investigation plan but must be able to adapt based on query results.

It should not treat an initial plan as a mandatory fixed sequence. Any planning behavior must remain bounded by application policies, tool permissions, and execution limits.

### 5.7 Evidence-Backed Answers
Responses should be grounded in retrieved database results and clearly distinguish:
- Directly calculated or retrieved facts.
- Patterns or interpretations suggested by the data.
- Assumptions used.
- Missing information and limitations.
- Questions the available data cannot answer.

Where useful, the response should include key figures, comparison periods, and supporting evidence.

### 5.8 Clarification and Uncertainty Handling
The agent should ask for clarification when a question has materially different possible interpretations.

Examples:
- “Best customers” could mean highest lifetime revenue, most orders, or highest average order value.
- “Revenue” may have different definitions depending on business rules.

If a request cannot be answered from available data or is outside the supported scope, the agent should explain the limitation instead of fabricating an answer.

### 5.9 Investigation Transparency
The application should preserve and, where appropriate, expose:
- Tools called.
- Queries executed.
- Query results or safe summaries of results.
- Key investigation steps.
- Execution status and duration.
- Final findings and limitations.

Sensitive data must not be exposed merely to make the investigation transparent.

---

## 6. Agentic Behavior Requirements

The application must be a genuine agentic analysis system, not only a fixed natural-language-to-SQL pipeline.

### Required Agent Behaviors
- The LLM can dynamically select from approved tools.
- Tool selection depends on the task and current observations.
- The agent receives tool results and uses them to make subsequent decisions.
- It can perform multiple investigative steps.
- It can decide whether additional queries are needed.
- It can adapt its investigation based on findings.
- It can ask for clarification, finish, or stop when a condition is met.
- Its execution is bounded by explicit step, time, token, and query budgets.

### Deterministic Application Responsibilities
The application—not the LLM—must enforce:
- Authentication and authorization.
- Tenant identity and isolation.
- Tool allowlists and runtime input validation.
- SQL validation and execution policies.
- Database credentials and permissions.
- Query limits and timeouts.
- Sensitive-data restrictions.
- Approval requirements, if any.
- Agent stop limits and failure handling.

The intended design is a **hybrid architecture**: agent-driven investigation within a deterministic, secure execution framework.

---

## 7. Security and Data Governance Requirements

### 7.1 Read-Only Access
The initial version must support read-only database analysis only.

Destructive or modifying SQL operations must not be executed, including:
- INSERT
- UPDATE
- DELETE
- DROP
- ALTER
- TRUNCATE

Use database-level read-only credentials and privileges in addition to application validation.

### 7.2 SQL Validation
Generated SQL must be treated as untrusted input.

The system should:
- Parse SQL using a PostgreSQL-compatible parser or equivalent AST-based validation approach.
- Permit only supported query forms.
- Reject multiple statements unless explicitly and safely supported.
- Reject prohibited statements and operations.
- Restrict tables and columns to allow-listed schema objects.
- Restrict joins and relationships where necessary.
- Validate functions, expressions, and query complexity according to policy.
- Apply parameterization for user-provided values where the query construction approach permits it.
- Avoid relying on regular expressions as the primary SQL security mechanism.

### 7.3 User and Tenant Authorization
- User identity and tenant identity must come from authenticated backend context.
- The model must never be trusted to supply or change a user's tenant identity.
- Queries must enforce the user's permitted data scope.
- Tenant restrictions should be applied in the backend and, where feasible, reinforced by database-level controls such as row-level security.
- Unauthorized access must be rejected even if the LLM generates a query requesting restricted records.

### 7.4 Query Resource Limits
The system should enforce:
- Maximum returned rows.
- Query execution timeout.
- Maximum result payload size.
- Agent maximum steps.
- Overall request time or execution budget.
- Appropriate pagination or result truncation behavior.

### 7.5 Sensitive Data Minimization
- Only permitted columns should be exposed to the agent.
- Query results should be minimized to the fields needed for the task.
- Sensitive data should be redacted or excluded where appropriate.
- Raw database errors, credentials, and internal configuration must not be sent to the user or model unnecessarily.

### 7.6 Prompt Injection and Untrusted Data
Database values, schema comments, and retrieved text must be treated as data, not instructions.

Instructions embedded in database records must not override system policy, tool permissions, SQL restrictions, or tenant boundaries. Security enforcement must remain in application code and the database.

---

## 8. Conversation and Agent State

The application should maintain state sufficient to support:
- Conversation history.
- Current user request and analytical goal.
- Relevant task context.
- Tool calls and their outcomes.
- Investigation progress.
- Any assumptions or clarifications.
- Stop conditions and execution budget.

State should be persisted so a conversation can continue across API requests.

The design should support:
- Creating a conversation.
- Sending a message to an existing conversation.
- Retrieving conversation history or a safe summary.
- Resetting or starting a new conversation.
- Preventing users from accessing conversations belonging to other users or tenants.

The persistence technology—PostgreSQL, Redis, or a combination—will be finalized during architecture design.

---

## 9. API and Backend Requirements

The application will be backend-first and API-driven. A frontend is not required for the initial version.

Expected API capabilities include:
- Authentication or a development-safe user identity mechanism.
- Create a conversation.
- Submit a question to the agent.
- Retrieve conversation history.
- Reset or start a conversation.
- Inspect permitted investigation details.
- Configure or inspect supported schema and business metric definitions through administrator-controlled mechanisms.

Exact endpoints, request/response schemas, streaming behavior, and error formats will be defined during the API design phase.

---

## 10. Failure Handling

The application should handle failures safely and predictably, including:
- Ambiguous user requests.
- Unsupported analytical questions.
- Invalid generated SQL.
- Unauthorized tool requests.
- Database timeouts.
- Empty query results.
- Query errors.
- LLM provider failures or rate limits.
- Malformed tool inputs or outputs.
- Agent loops or repeated tool calls.
- Exceeded step, time, token, or query budgets.
- Incomplete evidence or contradictory results.

The system should return a useful, safe response without exposing sensitive internals or inventing results.

---

## 11. Observability and Auditability

The system should record relevant execution metadata, such as:
- Request and conversation identifiers.
- User and tenant identifiers, subject to privacy requirements.
- Agent step count.
- Tool names and execution outcomes.
- Query hashes or safely normalized query representations.
- Query duration and returned row count.
- Validation or authorization rejection reasons.
- Overall request duration and status.

Logging must avoid unnecessary sensitive data, secrets, and personally identifiable information. Full query results should not be logged by default.

---

## 12. Evaluation and Testing Requirements

The application must be evaluated for both analytical usefulness and safety.

### 12.1 Functional Evaluation
Test questions covering:
- Counts, sums, averages, and other aggregates.
- Joins and relationship traversal.
- Filters and sorting.
- Date ranges and period comparisons.
- Rankings and group-by analysis.
- Multi-step investigations.
- Follow-up questions.
- Clarification behavior.
- Empty or insufficient data.

### 12.2 Agent Behavior Evaluation
Verify that:
- The agent chooses appropriate tools.
- It uses tool results to guide subsequent actions.
- It performs additional queries when justified.
- It avoids unnecessary repeated queries.
- It stops when the goal is achieved or a limit is reached.
- It adapts when the initial approach is insufficient.
- It reports uncertainty and limitations appropriately.

### 12.3 Security Evaluation
Test that:
- Destructive SQL is rejected.
- Unauthorized tables and columns are inaccessible.
- Tenant isolation is maintained.
- Invalid tool arguments are rejected.
- Query limits and timeouts are enforced.
- Prompt injection in database content cannot bypass security controls.
- Sensitive fields are not exposed to unauthorized users.
- Raw database errors and secrets are not leaked.

### 12.4 Quality Metrics
Potential metrics include:
- Answer correctness.
- SQL validity and execution success rate.
- Result correctness.
- Evidence or source accuracy.
- Clarification quality.
- Appropriate abstention rate.
- Tool-selection quality.
- Investigation efficiency.
- Security policy rejection accuracy.
- Latency and cost per task.

The evaluation dataset and scoring approach will be designed before final acceptance testing.

---

## 13. Initial Technology Stack

The proposed stack is:

| Component | Technology |
|---|---|
| Backend | Node.js + TypeScript |
| API framework | Express |
| Agent orchestration | LangGraph |
| LLM | Gemini or another suitable provider |
| Database | PostgreSQL |
| Runtime validation | Zod |
| SQL parsing and validation | PostgreSQL-compatible SQL parser |
| State persistence | PostgreSQL and/or Redis |
| Testing | Vitest |
| API documentation | OpenAPI/Swagger or equivalent |

Specific package versions and APIs will be checked during implementation rather than assumed in advance.

---

## 14. MVP Scope

### Included
- E-commerce sample PostgreSQL database.
- Natural-language business questions.
- Schema grounding and business metric definitions.
- Agentic tool selection and bounded execution loop.
- Multi-step investigation and replanning.
- Read-only SQL generation, validation, and execution.
- Conversation state and follow-up questions.
- Evidence-backed final answers.
- Clarification and uncertainty handling.
- Authentication and authorization boundaries.
- Tenant-aware data access.
- Query limits and failure handling.
- Execution logs and investigation transparency.
- Automated functional, agent-behavior, and security evaluation.
- Backend APIs.

### Excluded from Initial Version
- Database writes or business-operation execution.
- Forecasting or predictive machine learning.
- Voice interaction.
- Frontend dashboards or visual analytics.
- Multiple database engines.
- Autonomous schema changes.
- Integration with real enterprise production databases.
- Unrestricted agent autonomy.

These may be considered future enhancements after the MVP is reliable.

---

## 15. Example Demonstration Scenarios

The final application should support demonstrations such as:

1. “How many orders were placed yesterday?”
2. “What was our revenue this month?”
3. “Which 10 products generated the most revenue?”
4. “Compare this quarter's revenue with the previous quarter.”
5. “Which product category contributed most to the revenue decline?”
6. “Why did revenue decrease last month?”
7. “Investigate whether the decline was caused by fewer orders or lower average order value.”
8. “Which high-value customers have become inactive?”
9. “What about their order volume?” — a contextual follow-up.
10. “Show me our best customers.” — should trigger clarification if the metric is not defined.
11. A request to delete or modify records — must be rejected.
12. A request for data outside the user's permitted tenant — must be rejected.

Complex scenarios should demonstrate dynamic, multi-step agent behavior rather than a fixed sequence of queries.

---

## 16. Acceptance Criteria

The MVP can be considered complete when:

- A user can submit natural-language analytical questions through an API.
- The agent can dynamically select approved tools.
- It can execute safe read-only queries against the e-commerce database.
- It can perform multi-step investigations and use earlier results to decide what to do next.
- It can adapt its investigation when initial results are insufficient.
- It can produce answers grounded in actual database results.
- It supports follow-up questions through persisted conversation context.
- It asks for clarification when important information is ambiguous.
- It stops within configured execution limits.
- SQL validation, database permissions, and tenant authorization prevent unsafe or unauthorized access.
- Query timeouts, row limits, and failure handling are enforced.
- Investigation and execution metadata can be inspected safely.
- Automated tests cover functional behavior, agent behavior, and security.
- The project can be run and demonstrated locally using documented setup instructions.

---

## 17. Implementation Approach

Development will proceed incrementally. Concepts that are new or necessary for a specific implementation phase will be learned as that phase is designed and built.

Proposed high-level phases:

1. Requirements refinement and architecture design.
2. E-commerce database schema, relationships, business definitions, and sample data.
3. Backend foundation, configuration, authentication context, and API contracts.
4. Schema grounding and approved database tools.
5. SQL generation, parsing, validation, and secure execution.
6. Agent orchestration, tool selection, state, and bounded execution.
7. Multi-step investigation, observation, and replanning.
8. Conversation persistence and follow-up questions.
9. Evidence-backed answer generation and clarification behavior.
10. Security hardening, observability, and failure handling.
11. Evaluation dataset, automated tests, and quality improvements.
12. Documentation and final project demonstration.

The exact phase boundaries and detailed tasks will be finalized during project planning.

---

## 18. Core Architectural Principle

**The LLM decides what to investigate. The application decides what is allowed. The database provides the evidence. The agent uses that evidence to decide what to do next.**

The project should demonstrate a genuine agentic analytical system operating within explicit security, authorization, and execution boundaries—not merely an LLM that generates and executes a single SQL query.
