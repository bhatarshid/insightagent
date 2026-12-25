# Database Setup & Migrations

InsightAgent uses one PostgreSQL database (`insightagent`) with two schemas:

- **`app`** — Application and agent persistence (`tenants`, `users`, `conversations`, `messages`, `agent_runs`, `agent_decisions`, `tool_executions`, `evidence`, `findings`, `finding_evidence`). Managed by migrations in `database/migrations/app/`.
- **`ecommerce`** — Synthetic business data analyzed by the agent (`customers`, `categories`, `products`, `orders`, `order_items`, `payments`). Managed by `seed-generator/`.

## Running Migrations

Ensure PostgreSQL is running and your admin credentials are configured in `.env` (`DATABASE_URL`, `MIGRATION_DATABASE_URL`, or `PGHOST`/`PGPORT`/`PGDATABASE`/`PGUSER`/`PGPASSWORD`).

```bash
npm run db:migrate
```

Migrations are tracked in `app.schema_migrations` and each file runs inside its own transaction.

## Database Role Passwords

Migration `003_configure_database_roles.sql` creates `app_user` and `agent_reader` with `NOLOGIN` and least-privilege grants (no passwords are committed in SQL). After running migrations, set passwords as a PostgreSQL admin:

```sql
ALTER ROLE app_user WITH LOGIN PASSWORD '<strong-app-user-password>';
ALTER ROLE agent_reader WITH LOGIN PASSWORD '<strong-agent-reader-password>';
```

Then configure `.env`:

```env
APP_DATABASE_URL=postgresql://app_user:<strong-app-user-password>@localhost:5432/insightagent
ECOMMERCE_DATABASE_URL=postgresql://agent_reader:<strong-agent-reader-password>@localhost:5432/insightagent
```
