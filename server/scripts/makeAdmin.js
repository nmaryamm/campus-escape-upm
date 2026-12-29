// Usage: npm run make-admin -- someone@example.com
// The account must already exist (register it in the game first).
// With DATABASE_URL in .env it changes the Supabase database, otherwise the local PGlite one.
// For the local one, stop `npm run dev` first: only one program at a time may open that folder.
import { eq } from 'drizzle-orm';
import { loadConfig } from '../config.js';
import { closeDatabase, openDatabase } from '../db/database.js';
import { users } from '../db/schema.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- <email of a registered player>');
  process.exit(1);
}
const config = loadConfig();
const db = await openDatabase(config.databaseUrl ? { url: config.databaseUrl } : { dir: config.databaseDir }).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
const changed = await db.update(users).set({ role: 'admin' }).where(eq(users.email, email)).returning({ id: users.id });
await closeDatabase(db);
if (changed.length === 0) {
  console.error('No player is registered with that email.');
  process.exit(1);
}
console.log('Done. That player is now an admin.');
