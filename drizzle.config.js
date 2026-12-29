// Settings for drizzle-kit, the tool that writes migration files from server/db/schema.js.
// After changing schema.js, run:  npm run db:generate
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './server/db/schema.js',
  out: './server/db/migrations',
  dbCredentials: { url: process.env.DATABASE_FILE || 'server/data/campus.db' },
});
