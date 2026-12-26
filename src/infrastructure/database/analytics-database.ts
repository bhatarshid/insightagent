import pg, { type Pool, type QueryResultRow } from "pg";
import type { Logger } from "pino";
import type {
  DatabasePoolConfig,
  DatabaseQueryResult,
  QueryExecutor,
  QueryParam,
} from "./database.types.js";

const DEFAULT_MAX_POOL_SIZE = 10;
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_STATEMENT_TIMEOUT_MS = 10_000;

export function buildAnalyticsPoolOptions(
  config: DatabasePoolConfig
): pg.PoolConfig {
  return {
    connectionString: config.connectionString,
    max: config.max ?? DEFAULT_MAX_POOL_SIZE,
    idleTimeoutMillis: config.idleTimeoutMillis ?? DEFAULT_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis:
      config.connectionTimeoutMillis ?? DEFAULT_CONNECTION_TIMEOUT_MS,
    statement_timeout:
      config.statementTimeoutMillis ?? DEFAULT_STATEMENT_TIMEOUT_MS,
    options:
      "-c default_transaction_read_only=on -c search_path=ecommerce -c timezone=UTC",
  };
}

export class AnalyticsDatabase implements QueryExecutor {
  private readonly pool: Pool;
  private readonly logger: Logger;

  constructor(config: DatabasePoolConfig, logger: Logger, pool?: Pool) {
    this.logger = logger;
    this.pool = pool ?? new pg.Pool(buildAnalyticsPoolOptions(config));

    this.pool.on("error", (err) => {
      this.logger.error(
        { err, pool: "analytics" },
        "Unexpected idle client error"
      );
    });
  }

  public async query<TRow extends QueryResultRow = QueryResultRow>(
    text: string,
    params: readonly QueryParam[] = []
  ): Promise<DatabaseQueryResult<TRow>> {
    const result = await this.pool.query<TRow>(text, [...params]);
    return {
      rows: result.rows,
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  public async ping(): Promise<boolean> {
    await this.pool.query("SELECT 1");
    return true;
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
