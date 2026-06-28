import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

/**
 * Connection string for the local Postgres (the same instance run by
 * docker-compose). Defaults to the `app_db` database — separate from the
 * `temporal` / `temporal_visibility` databases that the Temporal server owns.
 *
 * Override with DATABASE_URL in other environments.
 */
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/app_db';

// A single shared pool per process. Activities run in the Worker process and
// reuse this pool across invocations.
export const pool = new Pool({ connectionString: DATABASE_URL });

export const db = drizzle(pool, { schema });

export type Database = typeof db;

/** Close the pool on Worker shutdown. */
export async function closeDb(): Promise<void> {
  await pool.end();
}
