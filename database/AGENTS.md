# database/AGENTS.md — Database Instructions

## 1. Purpose

This file defines database development standards for InsightAgent.

Follow the root `AGENTS.md` for project-wide requirements and the approved database design documents for finalized schema decisions.

The database directory is responsible for:

- PostgreSQL schema definitions.
- Database migrations.
- Database initialization.
- Seed and sample data.
- Database metadata.
- Business rules and metric definitions.
- Database-related scripts.

Do not modify database designs without approval.

## 2. Database Architecture

InsightAgent uses one PostgreSQL database with two separate schemas:

### `app`

Stores application data, including:

- Tenants.
- Users.
- Conversations.
- Messages.
- Agent runs.
- Agent decisions.
- Tool executions.
- Evidence.
- Findings.
- Finding-evidence relationships.

Follow the approved application database design for table definitions, relationships, constraints, and indexes.

### `ecommerce`

Stores business data analyzed by InsightAgent.

Initial entities:

- `customers`
- `categories`
- `products`
- `orders`
- `order_items`
- `payments`

Follow the approved e-commerce database design when implementing these tables.

Do not mix application persistence tables with e-commerce business tables.

## 3. Database Directory Structure

Use the following structure as an initial guide:

```text
database/
├── migrations/
│   ├── app/
│   └── ecommerce/
│
├── seeds/
│   ├── app/
│   └── ecommerce/
│
├── metadata/
│   ├── business-rules/
│   └── metrics/
│
├── scripts/
│
└── README.md
```

Adjust the structure if the existing repository already follows a different convention.

Do not create empty files or directories before they are needed.

## 4. Database Migrations

- Use version-controlled SQL migration files.
- Keep migrations focused on one logical change.
- Use descriptive filenames.
- Maintain a clear migration execution order.
- Do not modify migrations that have already been applied to shared or persistent environments.
- Create a new migration to modify an existing schema.
- Ensure migrations are repeatable in the intended migration workflow.
- Include required constraints, indexes, comments, and permissions in the appropriate migrations.

Example filenames:

```text
001_create_app_schema.sql
002_create_application_tables.sql
003_create_ecommerce_schema.sql
004_create_ecommerce_tables.sql
```

The examples are illustrative. Follow the actual migration strategy adopted by the project.

## 5. Application Schema Rules

Follow the approved application database design.

Important conventions:

- Use UUID primary keys.
- Use `TIMESTAMPTZ` for timestamps.
- Store timestamps in UTC.
- Use explicit foreign-key constraints.
- Use appropriate unique constraints.
- Use JSONB for structured and variable-shaped data.
- Use TEXT for longer message, summary, finding, and error content.
- Create indexes based on approved query patterns.

The application database contains ten approved tables:

1. `tenants`
2. `users`
3. `conversations`
4. `messages`
5. `agent_runs`
6. `agent_decisions`
7. `tool_executions`
8. `evidence`
9. `findings`
10. `finding_evidence`

Do not add or remove tables without discussing the impact on the approved architecture.

## 6. E-commerce Schema Rules

Follow the approved e-commerce database design.

- Use realistic business relationships and constraints.
- Define primary keys and foreign keys explicitly.
- Use appropriate numeric types for monetary values.
- Use consistent timestamp handling.
- Use appropriate indexes for analytical query patterns.
- Include table and column descriptions using PostgreSQL `COMMENT ON`.
- Preserve referential integrity.

The sample data must support meaningful business analysis, including:

- Revenue analysis.
- Order analysis.
- Product and category performance.
- Customer analysis.
- Payment analysis.
- Refund analysis.
- Time-based comparisons.

Do not invent additional business entities or relationships without a requirement.

## 7. Business Metadata

Business rules and metric definitions must be stored in version-controlled YAML files.

Do not store these definitions only in application code or database comments.

Keep physical database metadata and business metadata separate:

| Information | Storage |
|---|---|
| Tables and columns | PostgreSQL |
| Physical relationships | Foreign keys |
| Table descriptions | PostgreSQL comments |
| Column descriptions | PostgreSQL comments |
| Business rules | YAML files |
| Metric definitions | YAML files |

### Finalized business definitions

**Revenue**

Revenue is calculated as delivered orders minus refunds.

**Active customer**

A customer is active if they have at least one delivered order.

These definitions must remain consistent across metadata, SQL generation, testing, and final answers.

If a definition needs to change, obtain approval and update its documentation and tests.

## 8. Seed and Sample Data

Sample data should be generated programmatically rather than manually inserted record by record.

Requirements:

- Use deterministic generation where practical.
- Preserve primary-key and foreign-key relationships.
- Generate realistic and internally consistent business records.
- Include enough data for meaningful analytical questions.
- Include a useful distribution of customers, products, categories, orders, and payments.
- Support delivered, cancelled, and other agreed order states.
- Include refund scenarios.
- Include different order dates to support time-based analysis.
- Ensure payment and refund amounts remain consistent with the approved business rules.

Seed scripts must be repeatable in a controlled development environment.

Do not overwrite existing data unexpectedly.

Do not fabricate real-world customer information. Use synthetic data only.

## 9. Database Roles and Permissions

Maintain separate database roles:

### `app_user`

- Used by application repositories.
- Can perform required application-table read/write operations.
- Must not receive unrestricted access to e-commerce data.

### `agent_reader`

- Used for analytical database queries.
- Must have read-only access.
- Must only access approved e-commerce tables and permitted schema metadata.
- Must not modify application or business data.

Do not grant unnecessary privileges.

Never place database credentials in YAML metadata, SQL seed files, source control, or LLM prompts.

## 10. SQL Standards

- Use readable and consistently formatted SQL.
- Use explicit column names in INSERT statements.
- Avoid `SELECT *` in application queries.
- Use parameterized values in application-generated SQL.
- Use appropriate indexes rather than adding indexes indiscriminately.
- Avoid unnecessary database-specific complexity.
- Keep migrations and seed scripts understandable.
- Use transactions for related operations where appropriate.

For agent-generated analytical SQL, follow the SQL validation and execution rules in the root `AGENTS.md`.

## 11. Database Metadata Discovery

The application must discover physical schema information dynamically.

Use PostgreSQL system catalogs to retrieve:

- Tables.
- Columns.
- Data types.
- Primary keys.
- Foreign keys.
- Relationships.
- Relevant constraints.

Use PostgreSQL comments to retrieve descriptions.

The `get_database_schema` tool is responsible for exposing approved schema information to the agent.

Do not maintain a second manually synchronized copy of the physical database schema.

Business rules and metric definitions remain in YAML metadata files.

## 12. Testing and Validation

Before considering database work complete:

- Verify migrations execute successfully.
- Verify primary and foreign keys.
- Verify unique and check constraints.
- Verify indexes exist where required.
- Verify database roles and permissions.
- Verify seed data respects referential integrity.
- Verify business metadata YAML files are valid.
- Test important business rules against representative sample data.
- Test that `agent_reader` cannot perform write operations.

Use a development or test database for destructive operations.

Never run destructive seed or migration operations against an environment without explicit approval.

## 13. Documentation

Maintain `database/README.md` with:

- Database setup instructions.
- Migration execution instructions.
- Seed data generation instructions.
- Database role setup.
- Schema overview.
- Business metadata location.
- Development reset instructions, if supported.

Keep documentation aligned with the actual implementation.

## 14. Implementation Rules

For database-related tasks:

1. Read the approved database design.
2. Inspect existing migrations and scripts.
3. Identify whether the change affects `app`, `ecommerce`, or both.
4. Create or update the relevant SQL files.
5. Preserve existing relationships and constraints.
6. Add or update seed data and metadata where necessary.
7. Validate migrations and permissions.
8. Run relevant database tests.
9. Report changes and verification results.

Do not implement future database requirements prematurely.

Do not introduce additional database technologies or unnecessary infrastructure.