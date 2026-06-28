// Minimal migration runner: applies the SQL files in ../../drizzle in order.
// Run with `npm run db:migrate` against the local docker Postgres (app_db).

import { readFileSync } from 'fs';
import { join } from 'path';
import { pool } from './client';

const MIGRATIONS = ['0000_init.sql'];

async function main() {
  for (const file of MIGRATIONS) {
    const path = join(__dirname, '../../drizzle', file);
    console.log(`applying ${file} ...`);
    await pool.query(readFileSync(path, 'utf8'));
  }
  console.log('migrations applied');
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
