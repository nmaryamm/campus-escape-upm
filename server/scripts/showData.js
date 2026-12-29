// Usage: npm run show-db
// Prints the stored accounts and the latest runs. It opens the file read-only, so it is safe while the game is running.
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { loadConfig } from '../config.js';
import * as schema from '../db/schema.js';

const { puzzleAttempts, runs, storyChoices, users } = schema;

const file = loadConfig().databaseFile;
if (!fs.existsSync(file)) {
  console.error('There is no database yet. Start the game once to create it.');
  process.exit(1);
}
const db = drizzle({ client: new Database(file, { readonly: true }), schema });

function show(title, rows) {
  console.log(`\n${title}`);
  if (rows.length) console.table(rows);
  else console.log('(empty)');
}

// Emails are left out because this is meant to be shown on a big screen.
show(
  'users (passwords are stored only as bcrypt hashes)',
  db
    .select({ id: users.id, username: users.username, role: users.role, passwordHash: sql`substr(${users.passwordHash}, 1, 20) || '...'` })
    .from(users)
    .orderBy(users.id)
    .all()
);

show(
  'runs (latest 5)',
  db
    .select({ id: runs.id, username: users.username, status: runs.status, ending: runs.endingId, escapeMinutes: runs.escapeMinutes })
    .from(runs)
    .innerJoin(users, eq(users.id, runs.userId))
    .orderBy(desc(runs.id))
    .limit(5)
    .all()
);

const latestRunIds = db.select({ id: runs.id }).from(runs).orderBy(desc(runs.id)).limit(5);
show(
  'story_choices (latest 5 runs)',
  db.select().from(storyChoices).where(inArray(storyChoices.runId, latestRunIds)).orderBy(desc(storyChoices.runId), storyChoices.sceneId).all()
);

show(
  'puzzle_attempts (latest 5)',
  db
    .select({ id: puzzleAttempts.id, runId: puzzleAttempts.runId, puzzle: puzzleAttempts.puzzleId, correct: puzzleAttempts.isCorrect })
    .from(puzzleAttempts)
    .orderBy(desc(puzzleAttempts.id))
    .limit(5)
    .all()
);

// The relations in schema.js let the ORM load a user together with their runs in one call.
const latestPlayer = db.query.users.findFirst({
  orderBy: desc(users.id),
  columns: { username: true },
  with: { runs: { columns: { id: true, status: true, endingId: true } } },
}).sync(); // better-sqlite3 is synchronous, so the query runs at once
if (latestPlayer) {
  console.log(`\nnewest account with its runs (ORM relations: db.query.users.findFirst({ with: { runs: true } }))`);
  console.log(JSON.stringify(latestPlayer, null, 2));
}
db.$client.close();
