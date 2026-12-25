import pg from "pg";
import type { DatabaseConfig } from "../types.js";

const { Pool } = pg;

export function createPool(config: DatabaseConfig): pg.Pool {
  const sslConfig = config.ssl ? { rejectUnauthorized: false } : undefined;

  if (config.connectionString) {
    return new Pool({
      connectionString: config.connectionString,
      ssl: sslConfig,
      max: 1,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    });
  }

  return new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    ssl: sslConfig,
    max: 1,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  });
}
