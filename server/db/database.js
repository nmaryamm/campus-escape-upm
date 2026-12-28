import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  ACHIEVEMENTS_META,
  COLLECTIBLE_DEFS,
  ENDINGS_META,
  PUZZLE_DEFS,
} from '../../shared/gameData.js';

const SCHEMA = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** Opens the database file (or ':memory:' in tests) and prepares the tables. */
export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  upgradeOldDatabase(db);
  copyReferenceData(db);
  return db;
}

/** Adds what is missing from a database file made by an earlier version of the game. */
function upgradeOldDatabase(db) {
  const columns = db.prepare('PRAGMA table_info(runs)').all().map((c) => c.name);
  if (!columns.includes('puzzle_seed')) {
    db.exec('ALTER TABLE runs ADD COLUMN puzzle_seed INTEGER NOT NULL DEFAULT 0');
  }
  const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'runs'").get();
  if (sql.includes('battery_left BETWEEN 0 AND 10')) rebuildRunsTable(db);
}

/** SQLite cannot change a CHECK rule, so the rows are copied into a new table with the current rules. */
function rebuildRunsTable(db) {
  const columns =
    'id, user_id, status, ending_id, escape_minutes, battery_left, started_at, puzzle_seed, finished_at';
  // Without these, renaming and dropping the old table would also change the tables that refer to it.
  db.exec('PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON');
  try {
    transaction(db, () => {
      db.exec('ALTER TABLE runs RENAME TO runs_old');
      db.exec(SCHEMA);
      db.exec(`INSERT INTO runs (${columns}) SELECT ${columns} FROM runs_old`);
      db.exec('DROP TABLE runs_old');
      db.exec(SCHEMA); // the indexes went with the old table
    });
  } finally {
    db.exec('PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON');
  }
}

/** Runs fn so that either every change in it is saved, or none of them are. */
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function copyReferenceData(db) {
  const ending = db.prepare(`
    INSERT INTO endings (id, title, is_escape) VALUES (?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET title = excluded.title, is_escape = excluded.is_escape`);
  const achievement = db.prepare(`
    INSERT INTO achievements (id, title, description) VALUES (?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET title = excluded.title, description = excluded.description`);
  const collectible = db.prepare(`
    INSERT INTO collectibles (id, name, location) VALUES (?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, location = excluded.location`);
  const puzzle = db.prepare(`
    INSERT INTO puzzles (id, title) VALUES (?, ?)
    ON CONFLICT (id) DO UPDATE SET title = excluded.title`);

  transaction(db, () => {
    for (const e of Object.values(ENDINGS_META)) ending.run(e.id, e.title, e.tone === 'bad' ? 0 : 1);
    for (const a of ACHIEVEMENTS_META) achievement.run(a.id, a.title, a.description);
    for (const c of COLLECTIBLE_DEFS) collectible.run(c.id, c.name, c.location);
    for (const p of PUZZLE_DEFS) puzzle.run(p.id, p.title);
  });
}
