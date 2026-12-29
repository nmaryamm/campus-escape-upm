/**
 * Opens the database through Drizzle ORM.
 *
 * openDatabase() returns the ORM object (`db`) that the services use:
 *   db.select().from(users).where(eq(users.id, 1)).get()
 * The raw SQLite connection is still at db.$client, for tests and maintenance only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { ACHIEVEMENTS_META, COLLECTIBLE_DEFS, ENDINGS_META, PUZZLE_DEFS } from '../../shared/gameData.js';
import * as schema from './schema.js';

const MIGRATIONS_FOLDER = fileURLToPath(new URL('./migrations', import.meta.url));

/** Opens the database file (or ':memory:' in tests), brings its tables up to date and fills the reference data. */
export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const client = new Database(file);
  client.pragma('foreign_keys = ON'); // SQLite only checks foreign keys (and CASCADE) when this is on

  const db = drizzle({ client, schema });
  upgradePreOrmDatabase(client);
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER }); // runs only the migrations this file has not had yet
  copyReferenceData(db);
  return db;
}

/**
 * Runs fn so that either every change in it is saved, or none of them are.
 * The services use one SQLite connection, so every query inside fn is part of the transaction.
 */
export function transaction(db, fn) {
  return db.transaction(() => fn(), { behavior: 'immediate' });
}

/** Copies endings, achievements, collectibles and puzzles from shared/gameData.js (insert, or update if already there). */
function copyReferenceData(db) {
  const upsert = (table, rows, fields) => {
    const set = Object.fromEntries(fields.map((f) => [f, sql.raw(`excluded.${table[f].name}`)]));
    db.insert(table).values(rows).onConflictDoUpdate({ target: table.id, set }).run();
  };
  transaction(db, () => {
    upsert(
      schema.endings,
      Object.values(ENDINGS_META).map((e) => ({ id: e.id, title: e.title, isEscape: e.tone !== 'bad' })),
      ['title', 'isEscape']
    );
    upsert(schema.achievements, ACHIEVEMENTS_META.map(({ id, title, description }) => ({ id, title, description })), ['title', 'description']);
    upsert(schema.collectibles, COLLECTIBLE_DEFS.map(({ id, name, location }) => ({ id, name, location })), ['name', 'location']);
    upsert(schema.puzzles, PUZZLE_DEFS.map(({ id, title }) => ({ id, title })), ['title']);
  });
}

// ---------- Databases made before the ORM ----------
// Earlier versions created the tables from a schema.sql file. Such a file has the tables but no
// record of migrations, so it is brought up to the first migration and then marked as migrated.

function upgradePreOrmDatabase(client) {
  const tableExists = (name) =>
    client.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
  if (!tableExists('users') || tableExists('__drizzle_migrations')) return;

  const [first] = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  const columns = client.prepare('PRAGMA table_info(runs)').all().map((c) => c.name);
  if (!columns.includes('puzzle_seed')) {
    client.exec('ALTER TABLE runs ADD COLUMN puzzle_seed INTEGER NOT NULL DEFAULT 0');
  }
  const { sql: runsSql } = client.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'runs'").get();
  if (runsSql.includes('battery_left BETWEEN 0 AND 10')) rebuildRunsTable(client, first.sql);

  // Record the first migration as done, so migrate() does not try to create the tables again.
  client.exec('CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id INTEGER PRIMARY KEY, hash text NOT NULL, created_at numeric)');
  client.prepare('INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES (?, ?)').run(first.hash, first.folderMillis);
}

/** SQLite cannot change a CHECK rule, so the rows are copied into a new runs table made by the first migration. */
function rebuildRunsTable(client, statements) {
  const runsStatements = statements.filter((s) => /^CREATE (UNIQUE )?(TABLE `runs`|INDEX `\w+` ON `runs`)/.test(s.trim()));
  const columns = 'id, user_id, status, ending_id, escape_minutes, battery_left, started_at, puzzle_seed, finished_at';
  // Without these, renaming and dropping the old table would also change the tables that refer to it.
  client.pragma('foreign_keys = OFF');
  client.pragma('legacy_alter_table = ON');
  try {
    client.transaction(() => {
      client.exec('ALTER TABLE runs RENAME TO runs_old');
      client.exec('DROP INDEX IF EXISTS idx_runs_one_active');
      client.exec('DROP INDEX IF EXISTS idx_runs_leaderboard');
      for (const statement of runsStatements) client.exec(statement);
      client.exec(`INSERT INTO runs (${columns}) SELECT ${columns} FROM runs_old`);
      client.exec('DROP TABLE runs_old');
    })();
  } finally {
    client.pragma('legacy_alter_table = OFF');
    client.pragma('foreign_keys = ON');
  }
}
