// Usage: npm run show-db
// Prints the stored accounts and the latest runs.
// With DATABASE_URL in .env it reads Supabase, otherwise the local PGlite folder.
// For the local one, stop `npm run dev` first: only one program at a time may open that folder.
import fs from 'node:fs';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { loadConfig } from '../config.js';
import { closeDatabase, openDatabase } from '../db/database.js';
import { puzzleAttempts, runs, storyChoices, users } from '../db/schema.js';

const config = loadConfig();
if (!config.databaseUrl && !fs.existsSync(config.databaseDir)) {
  console.error('There is no database yet. Start the game once to create it.');
  process.exit(1);
}
const db = await openDatabase(config.databaseUrl ? { url: config.databaseUrl } : { dir: config.databaseDir }).catch((err) => {
  console.error(err.message);
  process.exit(1);
});

function show(title, rows) {
  console.log(`\n${title}`);
  if (rows.length) console.table(rows);
  else console.log('(empty)');
}

// Emails are left out because this is meant to be shown on a big screen.
show(
  'users (passwords are stored only as bcrypt hashes)',
  await db
    .select({ id: users.id, username: users.username, role: users.role, passwordHash: sql`substr(${users.passwordHash}, 1, 20) || '...'` })
    .from(users)
    .orderBy(users.id)
);

show(
  'runs (latest 5)',
  await db
    .select({ id: runs.id, username: users.username, status: runs.status, ending: runs.endingId, escapeMinutes: runs.escapeMinutes })
    .from(runs)
    .innerJoin(users, eq(users.id, runs.userId))
    .orderBy(desc(runs.id))
    .limit(5)
);

const latestRunIds = db.select({ id: runs.id }).from(runs).orderBy(desc(runs.id)).limit(5);
show(
  'story_choices (latest 5 runs)',
  await db.select().from(storyChoices).where(inArray(storyChoices.runId, latestRunIds)).orderBy(desc(storyChoices.runId), storyChoices.sceneId)
);

show(
  'puzzle_attempts (latest 5)',
  await db
    .select({ id: puzzleAttempts.id, runId: puzzleAttempts.runId, puzzle: puzzleAttempts.puzzleId, correct: puzzleAttempts.isCorrect })
    .from(puzzleAttempts)
    .orderBy(desc(puzzleAttempts.id))
    .limit(5)
);

// The relations in schema.js let the ORM load a user together with their runs in one call.
const latestPlayer = await db.query.users.findFirst({
  orderBy: desc(users.id),
  columns: { username: true },
  with: { runs: { columns: { id: true, status: true, endingId: true } } },
});
if (latestPlayer) {
  console.log(`\nnewest account with its runs (ORM relations: db.query.users.findFirst({ with: { runs: true } }))`);
  console.log(JSON.stringify(latestPlayer, null, 2));
}
await closeDatabase(db);
