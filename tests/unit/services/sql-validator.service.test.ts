import { describe, expect, it } from "vitest";
import { SqlValidatorService } from "../../../src/services/sql-validator.service.js";

describe("SqlValidatorService", () => {
  const validator = new SqlValidatorService();

  it("allows valid read-only analytical SELECT queries with joins, aggregations, and CTEs", () => {
    const result = validator.validate(`
      WITH delivered_orders AS (
        SELECT id, customer_id, total_amount
        FROM ecommerce.orders
        WHERE status = 'delivered'
      ),
      refunds_by_order AS (
        SELECT order_id, SUM(refunded_amount) AS total_refunded
        FROM ecommerce.payments
        WHERE status = 'succeeded'
        GROUP BY order_id
      )
      SELECT
        COUNT(DISTINCT d.customer_id) AS active_customers,
        ROUND(SUM(d.total_amount - COALESCE(r.total_refunded, 0)), 2) AS net_revenue
      FROM delivered_orders d
      LEFT JOIN refunds_by_order r ON r.order_id = d.id;
    `);

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.referencedTables).toEqual([
        "ecommerce.orders",
        "ecommerce.payments",
      ]);
      expect(result.sql.endsWith(";")).toBe(false);
    }
  });

  it("allows unqualified approved table names since search_path is ecommerce", () => {
    const result = validator.validate(
      "SELECT COUNT(*) FROM customers WHERE status = 'active'"
    );

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.referencedTables).toEqual(["ecommerce.customers"]);
    }
  });

  it("rejects empty queries and malformed SQL", () => {
    expect(validator.validate("   ")).toMatchObject({
      valid: false,
      code: "EMPTY_QUERY",
    });

    expect(validator.validate("SELECT FROM WHERE")).toMatchObject({
      valid: false,
      code: "SQL_PARSE_ERROR",
    });
  });

  it("rejects multiple SQL statements", () => {
    const result = validator.validate(
      "SELECT id FROM ecommerce.orders; DROP TABLE ecommerce.orders;"
    );

    expect(result).toMatchObject({
      valid: false,
      code: "MULTIPLE_STATEMENTS",
    });
  });

  it("rejects DML, DDL, and transaction control statements", () => {
    const disallowed = [
      "INSERT INTO ecommerce.customers (first_name, last_name, email) VALUES ('a', 'b', 'c@d.com')",
      "UPDATE ecommerce.orders SET status = 'cancelled'",
      "DELETE FROM ecommerce.orders",
      "DROP TABLE ecommerce.orders",
      "ALTER TABLE ecommerce.orders ADD COLUMN foo TEXT",
      "TRUNCATE TABLE ecommerce.orders",
      "CREATE TABLE ecommerce.hack (id INT)",
      "BEGIN",
    ];

    for (const sql of disallowed) {
      expect(validator.validate(sql)).toMatchObject({
        valid: false,
        code: "DISALLOWED_STATEMENT",
      });
    }
  });

  it("rejects data-modifying CTEs", () => {
    const result = validator.validate(`
      WITH deleted AS (
        DELETE FROM ecommerce.orders RETURNING id
      )
      SELECT id FROM deleted
    `);

    expect(result).toMatchObject({
      valid: false,
      code: "DISALLOWED_STATEMENT",
    });
  });

  it("rejects unauthorized schemas and tables", () => {
    expect(
      validator.validate("SELECT id FROM app.users")
    ).toMatchObject({
      valid: false,
      code: "UNAUTHORIZED_SCHEMA",
    });

    expect(
      validator.validate("SELECT * FROM pg_catalog.pg_tables")
    ).toMatchObject({
      valid: false,
      code: "UNAUTHORIZED_SCHEMA",
    });

    expect(
      validator.validate("SELECT * FROM information_schema.tables")
    ).toMatchObject({
      valid: false,
      code: "UNAUTHORIZED_SCHEMA",
    });

    expect(
      validator.validate("SELECT id FROM ecommerce.secret_table")
    ).toMatchObject({
      valid: false,
      code: "UNAUTHORIZED_TABLE",
    });
  });

  it("rejects disallowed and schema-qualified functions", () => {
    expect(
      validator.validate("SELECT pg_sleep(10)")
    ).toMatchObject({
      valid: false,
      code: "DISALLOWED_FUNCTION",
    });

    expect(
      validator.validate("SELECT pg_catalog.pg_read_file('/etc/passwd')")
    ).toMatchObject({
      valid: false,
      code: "DISALLOWED_FUNCTION",
    });
  });

  it("rejects SELECT FOR UPDATE locking clauses", () => {
    expect(
      validator.validate("SELECT id FROM ecommerce.orders FOR UPDATE")
    ).toMatchObject({
      valid: false,
      code: "DISALLOWED_STATEMENT",
    });
  });

  it("enforces maximum query length and join complexity limits", () => {
    const strictValidator = new SqlValidatorService({
      maxQueryLength: 60,
      maxJoins: 1,
    });

    expect(
      strictValidator.validate(
        "SELECT id FROM ecommerce.orders WHERE status = 'delivered' AND total_amount > 100"
      )
    ).toMatchObject({
      valid: false,
      code: "QUERY_TOO_LONG",
    });

    const joinValidator = new SqlValidatorService({ maxJoins: 1 });
    expect(
      joinValidator.validate(`
        SELECT o.id
        FROM ecommerce.orders o
        JOIN ecommerce.customers c ON c.id = o.customer_id
        JOIN ecommerce.payments p ON p.order_id = o.id
      `)
    ).toMatchObject({
      valid: false,
      code: "QUERY_TOO_COMPLEX",
    });
  });
});
