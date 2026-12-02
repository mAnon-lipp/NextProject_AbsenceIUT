import 'server-only';

import { Pool } from 'pg';
import type { Pool as PgPool } from 'pg';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL must be set to connect to Supabase PostgreSQL.');
}

const globalForPostgres = globalThis as typeof globalThis & {
  postgresPool?: PgPool;
};

export const db =
  globalForPostgres.postgresPool ??
  new Pool({
    connectionString: databaseUrl,
    max: 1,
    ssl: { rejectUnauthorized: false },
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPostgres.postgresPool = db;
}

export async function queryRows<T>(
  query: string,
  values: (string | number | boolean | Date | null)[] = [],
): Promise<T[]> {
  const result = await db.query(query, values);
  return result.rows as T[];
}
