// Settings for drizzle-kit, the tool that writes migration files from server/db/schema.js.
// After changing schema.js, run:  npm run db:generate
//
// `npm run db:studio` opens the database that DATABASE_URL points to (Supabase), or, without it,
// the local PGlite folder. Stop `npm run dev` first when using the local folder: only one
// program at a time may open it.
import { defineConfig } from 'drizzle-kit';

const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.js',
  out: './server/db/migrations',
  ...(url
    ? { dbCredentials: { url } }
    : { driver: 'pglite', dbCredentials: { url: process.env.DATABASE_DIR || 'server/data/pglite' } }),
});
