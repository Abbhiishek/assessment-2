import { defineConfig } from 'drizzle-kit';

// Config for drizzle-kit (generate / studio). Migrations in this repo are
// applied by `npm run db:migrate` (src/db/migrate.ts) using the SQL in ./drizzle.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/app_db',
  },
});
