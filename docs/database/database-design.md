# InsightAgent --- Application Database Design

**Status:** Approved\
**Scope:** Application persistence only\
**Database:** PostgreSQL\
**Project:** InsightAgent --- AI Agent for Business Data Analysis

------------------------------------------------------------------------

## 1. Purpose

This document defines the PostgreSQL schema used to persist
InsightAgent's own application data.

It is separate from the e-commerce database that the agent will analyze.

The application database stores:

-   Users and tenants
-   Conversations and messages
-   Agent execution runs
-   LLM decisions
-   Tool execution history
-   Investigation evidence
-   Analytical findings and their supporting evidence

The design follows the finalized InsightAgent architecture. It is
intended to be the reference for implementation and future project
discussions.

## 2. Design decisions

  -----------------------------------------------------------------------
  Area                                Decision
  ----------------------------------- -----------------------------------
  Database                            PostgreSQL

  Primary keys                        UUID

  Timestamps                          `TIMESTAMPTZ`, stored in UTC

  Structured data                     `JSONB`

  Message and finding text            `TEXT`

  User-to-tenant relationship         One user belongs to one tenant in
                                      the initial version

  Conversation ownership              A conversation belongs to one user
                                      and one tenant

  Agent execution                     Each user message triggers one
                                      agent run

  Agent decisions                     Stored separately from tool
                                      executions

  Tool executions                     Each execution belongs to the
                                      decision that requested it

  Evidence                            Stored separately from raw tool
                                      execution records

  Findings                            Stored separately and linked to
                                      supporting evidence

  Finding-to-evidence relationship    Many-to-many through a junction
                                      table

  Conversation deletion               Archive/soft-delete initially

  Execution history                   Retained for traceability and
                                      debugging

  Tenant isolation                    Enforced by the backend using
                                      trusted authenticated context
  -----------------------------------------------------------------------

## 3. Tables

The initial design contains ten tables:

  -----------------------------------------------------------------------
  Table                               Responsibility
  ----------------------------------- -----------------------------------
  `tenants`                           Organizations using InsightAgent

  `users`                             Authenticated users

  `conversations`                     Conversations created by users

  `messages`                          User questions and assistant
                                      responses

  `agent_runs`                        Individual agent executions

  `agent_decisions`                   Structured decisions returned by
                                      the LLM

  `tool_executions`                   Tool calls actually executed by the
                                      application

  `evidence`                          Relevant structured information
                                      collected during investigation

  `findings`                          Facts, interpretations, assumptions
                                      and limitations

  `finding_evidence`                  Links findings to supporting
                                      evidence
  -----------------------------------------------------------------------

## 4. Entity definitions

### 4.1 `tenants`

Represents an organization using InsightAgent.

  Column         PostgreSQL type   Description
  -------------- ----------------- -------------------------------------------
  `id`           UUID              Primary key
  `name`         VARCHAR(255)      Organization name
  `status`       VARCHAR(20)       Tenant status, such as active or inactive
  `created_at`   TIMESTAMPTZ       Creation timestamp
  `updated_at`   TIMESTAMPTZ       Last update timestamp

### 4.2 `users`

Represents an authenticated user. A user belongs to one tenant in the
initial version.

  Column           PostgreSQL type   Description
  ---------------- ----------------- -----------------------------------------
  `id`             UUID              Primary key
  `tenant_id`      UUID              Foreign key to `tenants.id`
  `email`          VARCHAR(255)      User email
  `display_name`   VARCHAR(255)      User's display name
  `role`           VARCHAR(30)       User role within the tenant
  `status`         VARCHAR(20)       User status, such as active or inactive
  `created_at`     TIMESTAMPTZ       Creation timestamp
  `updated_at`     TIMESTAMPTZ       Last update timestamp

**Constraint:** Email is unique within a tenant.

Authentication credentials and tokens are managed by the authentication
layer. They are not exposed to the agent.

### 4.3 `conversations`

Represents a conversation owned by a user.

  -----------------------------------------------------------------------
  Column                  PostgreSQL type         Description
  ----------------------- ----------------------- -----------------------
  `id`                    UUID                    Primary key

  `tenant_id`             UUID                    Foreign key to
                                                  `tenants.id`

  `user_id`               UUID                    Foreign key to
                                                  `users.id`

  `title`                 VARCHAR(255)            Conversation title

  `status`                VARCHAR(20)             Conversation status,
                                                  such as active or
                                                  archived

  `created_at`            TIMESTAMPTZ             Creation timestamp

  `updated_at`            TIMESTAMPTZ             Last activity timestamp
  -----------------------------------------------------------------------

### 4.4 `messages`

Stores user questions and assistant responses independently from agent
execution records.

  Column              PostgreSQL type   Description
  ------------------- ----------------- --------------------------------------
  `id`                UUID              Primary key
  `conversation_id`   UUID              Foreign key to `conversations.id`
  `role`              VARCHAR(20)       `user` or `assistant`
  `content`           TEXT              Message content
  `metadata`          JSONB             Optional structured message metadata
  `created_at`        TIMESTAMPTZ       Message timestamp

A user message can trigger an agent run. The resulting assistant message
is associated with that run.

### 4.5 `agent_runs`

One record represents one agent execution triggered by a user message.

  --------------------------------------------------------------------------
  Column                    PostgreSQL type         Description
  ------------------------- ----------------------- ------------------------
  `id`                      UUID                    Primary key

  `conversation_id`         UUID                    Foreign key to
                                                    `conversations.id`

  `user_message_id`         UUID                    Foreign key to
                                                    `messages.id`

  `assistant_message_id`    UUID, nullable          Foreign key to
                                                    `messages.id`; null
                                                    while execution is in
                                                    progress

  `status`                  VARCHAR(30)             `running`, `completed`,
                                                    `needs_clarification`,
                                                    `stopped` or `failed`

  `analytical_goal`         TEXT                    Interpreted analytical
                                                    objective

  `investigation_summary`   TEXT                    Current investigation
                                                    summary

  `current_step`            INTEGER                 Number of agent steps
                                                    executed

  `query_count`             INTEGER                 Number of database
                                                    queries executed

  `stop_reason`             TEXT, nullable          Reason execution stopped

  `started_at`              TIMESTAMPTZ             Execution start time

  `completed_at`            TIMESTAMPTZ, nullable   Execution completion
                                                    time

  `created_at`              TIMESTAMPTZ             Record creation
                                                    timestamp
  --------------------------------------------------------------------------

The assistant message reference is nullable because the run is created
before the final response exists.

### 4.6 `agent_decisions`

Stores each structured decision returned by the LLM.

  -----------------------------------------------------------------------
  Column                  PostgreSQL type         Description
  ----------------------- ----------------------- -----------------------
  `id`                    UUID                    Primary key

  `agent_run_id`          UUID                    Foreign key to
                                                  `agent_runs.id`

  `step_number`           INTEGER                 Decision sequence
                                                  within the run

  `action`                VARCHAR(30)             `tool_call`,
                                                  `final_answer`,
                                                  `clarification` or
                                                  `safe_stop`

  `decision_data`         JSONB                   Complete validated
                                                  structured decision

  `created_at`            TIMESTAMPTZ             Decision timestamp
  -----------------------------------------------------------------------

**Constraint:** `(agent_run_id, step_number)` is unique.

### 4.7 `tool_executions`

Stores what the application actually executed in response to an agent
decision.

  Column                PostgreSQL type          Description
  --------------------- ------------------------ -------------------------------------
  `id`                  UUID                     Primary key
  `agent_decision_id`   UUID                     Foreign key to `agent_decisions.id`
  `tool_name`           VARCHAR(100)             Name of the invoked tool
  `arguments`           JSONB                    Validated tool arguments
  `status`              VARCHAR(20)              `success` or `error`
  `result`              JSONB, nullable          Structured execution result
  `error_code`          VARCHAR(100), nullable   Sanitized error identifier
  `error_message`       TEXT, nullable           Sanitized error message
  `retryable`           BOOLEAN                  Whether the failure can be retried
  `duration_ms`         INTEGER                  Execution duration in milliseconds
  `created_at`          TIMESTAMPTZ              Execution timestamp

One decision can request multiple tool calls, so one decision can have
multiple tool execution records.

### 4.8 `evidence`

Stores relevant structured information collected during an
investigation.

  Column                PostgreSQL type   Description
  --------------------- ----------------- -------------------------------------
  `id`                  UUID              Primary key
  `agent_run_id`        UUID              Foreign key to `agent_runs.id`
  `tool_execution_id`   UUID              Foreign key to `tool_executions.id`
  `description`         TEXT              What the evidence represents
  `data`                JSONB             Structured evidence data
  `created_at`          TIMESTAMPTZ       Evidence collection timestamp

Evidence is a curated representation of relevant results. It is not
necessarily a copy of the complete tool execution result.

### 4.9 `findings`

Stores conclusions discovered during an investigation.

  -----------------------------------------------------------------------
  Column                  PostgreSQL type         Description
  ----------------------- ----------------------- -----------------------
  `id`                    UUID                    Primary key

  `agent_run_id`          UUID                    Foreign key to
                                                  `agent_runs.id`

  `type`                  VARCHAR(30)             `fact`,
                                                  `interpretation`,
                                                  `assumption` or
                                                  `limitation`

  `statement`             TEXT                    Finding description

  `created_at`            TIMESTAMPTZ             Finding creation
                                                  timestamp
  -----------------------------------------------------------------------

### 4.10 `finding_evidence`

Junction table connecting findings to the evidence that supports them.

  Column          PostgreSQL type   Description
  --------------- ----------------- ------------------------------
  `finding_id`    UUID              Foreign key to `findings.id`
  `evidence_id`   UUID              Foreign key to `evidence.id`

**Primary key:** `(finding_id, evidence_id)`.

This supports a many-to-many relationship: a finding can reference
multiple evidence records, and one evidence record can support multiple
findings.

## 5. Entity relationships

``` mermaid
erDiagram
    TENANTS ||--o{ USERS : contains
    USERS ||--o{ CONVERSATIONS : owns
    CONVERSATIONS ||--o{ MESSAGES : contains
    CONVERSATIONS ||--o{ AGENT_RUNS : has
    MESSAGES ||--o| AGENT_RUNS : triggers
    MESSAGES o|--o| AGENT_RUNS : responds_to
    AGENT_RUNS ||--o{ AGENT_DECISIONS : produces
    AGENT_DECISIONS ||--o{ TOOL_EXECUTIONS : requests
    AGENT_RUNS ||--o{ EVIDENCE : collects
    TOOL_EXECUTIONS ||--o{ EVIDENCE : generates
    AGENT_RUNS ||--o{ FINDINGS : produces
    FINDINGS ||--o{ FINDING_EVIDENCE : references
    EVIDENCE ||--o{ FINDING_EVIDENCE : supports
```

### Relationship summary

  Relationship                       Cardinality
  ---------------------------------- --------------------
  Tenant → Users                     One-to-many
  User → Conversations               One-to-many
  Conversation → Messages            One-to-many
  Conversation → Agent runs          One-to-many
  User message → Agent run           One-to-zero-or-one
  Agent run → Assistant response     One-to-zero-or-one
  Agent run → Agent decisions        One-to-many
  Agent decision → Tool executions   One-to-many
  Agent run → Evidence               One-to-many
  Tool execution → Evidence          One-to-many
  Agent run → Findings               One-to-many
  Finding ↔ Evidence                 Many-to-many

## 6. Constraints, indexes and data representation

### Primary and foreign keys

-   Every main entity uses a UUID primary key.
-   Relationships use explicit foreign-key constraints.
-   `finding_evidence` uses a composite primary key.
-   Decision sequence numbers are unique within an agent run.
-   User email is unique within a tenant.

### Data types

-   Use `TIMESTAMPTZ` for timestamps and store timestamps in UTC.
-   Use `JSONB` for structured decisions, tool arguments, tool results,
    evidence data and optional message metadata.
-   Use `TEXT` for message content, summaries, finding statements and
    error messages.
-   Use appropriate `VARCHAR` lengths for identifiers and status values.

### Initial indexes

Create indexes to support the expected access patterns:

-   `users(tenant_id, email)`
-   `conversations(tenant_id, user_id, updated_at)`
-   `messages(conversation_id, created_at)`
-   `agent_runs(conversation_id, created_at)`
-   `agent_decisions(agent_run_id, step_number)`
-   `tool_executions(agent_decision_id, created_at)`
-   `evidence(agent_run_id)`
-   `findings(agent_run_id)`
-   `finding_evidence(evidence_id)`

Primary keys and unique constraints create their own indexes. Additional
indexes should be confirmed against actual queries during
implementation.

## 7. Data lifecycle and retention

For the initial version:

1.  Deleting a conversation means archiving it rather than immediately
    deleting its records.
2.  Agent runs, decisions, tool executions, evidence and findings are
    retained for traceability and debugging.
3.  No automatic data-purging or complex retention policy is introduced
    initially.
4.  Access to conversations and their execution history is checked
    against the authenticated user's ownership and tenant context.
5.  Tenant isolation is enforced by the backend and database access
    controls, never by instructions supplied to the LLM.

## 8. Important implementation considerations

### Separate execution results from evidence

`tool_executions.result` stores the structured result returned by a
tool.

`evidence.data` stores the relevant structured information selected for
the investigation.

This avoids requiring every raw tool result to become evidence while
preserving the execution history.

### Separate LLM decisions from application execution

`agent_decisions` records what the LLM requested.

`tool_executions` records what the application actually executed.

This distinction is important for auditing, debugging and security.

### Trusted identity

The authenticated user's ID and tenant ID must come from the backend
authentication context. They must never be accepted from LLM-generated
tool arguments as proof of identity or authorization.

## 9. Scope boundaries

This document covers only the application database.

The separate e-commerce database will contain the business entities that
InsightAgent analyzes, initially:

-   Customers
-   Products
-   Categories
-   Orders
-   Order items
-   Payments

Its schema, relationships, business metrics, business rules and sample
data will be designed separately.

## 10. Implementation deliverables

Once this design is used as the implementation baseline, the application
database work will produce:

1.  PostgreSQL DDL scripts for all ten tables.
2.  Primary keys, foreign keys, unique constraints and indexes.
3.  Appropriate status constraints and validation rules.
4.  Seed data for application-level development and testing.
5.  Database access functions using raw SQL.

------------------------------------------------------------------------

**Document status:** Approved application database design baseline.

Changes to this design should be discussed and reflected in this
document so it remains the reference for future InsightAgent
implementation work.
