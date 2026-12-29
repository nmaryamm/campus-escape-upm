/**
 * Opens the PostgreSQL database through Drizzle ORM.
 *
 * Two places can hold the database, and the rest of the server cannot tell them apart:
 *   - Supabase (hosted PostgreSQL), when DATABASE_URL is set. This is what the hosted game uses.
 *   - PGlite, a full PostgreSQL that runs inside Node and keeps its data in a folder. This is what
 *     `npm run dev` uses on our laptops (no account needed) and what the tests use (in memory).
 *
 * openDatabase() returns the ORM object (`db`) that the services use:
 *   await db.select().from(users).where(eq(users.id, 1))
 * The raw connection is still at db.$client, for tests and maintenance only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { ACHIEVEMENTS_META, COLLECTIBLE_DEFS, ENDINGS_META, PUZZLE_DEFS } from '../../shared/gameData.js';
import * as schema from './schema.js';

const MIGRATIONS_FOLDER = fileURLToPath(new URL('./migrations', import.meta.url));

/**
 * Connects, brings the tables up to date (runs only the migrations this database has not had yet)
 * and fills the reference data.
 *   openDatabase({ url })  Supabase or any PostgreSQL server
 *   openDatabase({ dir })  PGlite, saved in that folder
 *   openDatabase()         PGlite in memory (tests)
 */
export async function openDatabase({ url, dir } = {}) {
  let db;
  if (url) {
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    const client = postgres(url, {
      ssl: local ? false : 'require', // Supabase only accepts encrypted connections
      prepare: false, // needed for Supabase's connection pooler
      max: 10,
      onnotice: () => {}, // hides "already exists, skipping" notes from the migrator
    });
    db = drizzlePostgres({ client, schema });
    await migratePostgres(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } else {
    if (dir) claimFolder(path.resolve(dir));
    const client = await PGlite.create(dir, { extensions: { citext } });
    db = drizzlePglite({ client, schema });
    await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
  }
  await copyReferenceData(db);
  return db;
}

/**
 * A PGlite folder may be open in only one program at a time: two programs would each keep their
 * own copy in memory and overwrite each other's changes. A lock file with the program's id stops that.
 */
function claimFolder(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const lockFile = path.join(dir, 'campus-escape.lock');
  const owner = Number(fs.existsSync(lockFile) && fs.readFileSync(lockFile, 'utf8'));
  if (owner && owner !== process.pid && isRunning(owner)) {
    throw new Error(
      'The local database is already open in another program (probably "npm run dev"). ' +
        'Stop that program with Ctrl+C first, then try again.'
    );
  }
  fs.writeFileSync(lockFile, String(process.pid));
  process.once('exit', () => {
    try {
      if (Number(fs.readFileSync(lockFile, 'utf8')) === process.pid) fs.rmSync(lockFile, { force: true });
    } catch {
      // already gone
    }
  });
}

function isRunning(pid) {
  try {
    process.kill(pid, 0); // sends nothing; only checks that the program exists
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** A fresh in-memory copy of a PGlite database, much faster than migrating a new one (used by the tests). */
export async function cloneDatabase(db) {
  return drizzlePglite({ client: await db.$client.clone(), schema });
}

export async function closeDatabase(db) {
  if (typeof db.$client.end === 'function') await db.$client.end(); // postgres-js
  else await db.$client.close(); // PGlite
}

/**
 * Runs fn(tx) so that either every change in it is saved, or none of them are.
 * Queries inside fn must use tx (not db), so they run on the transaction's connection.
 */
export function transaction(db, fn) {
  return db.transaction(fn);
}

/**
 * Makes other requests for the same player wait until this transaction ends, so two requests
 * cannot, for example, finish the same run twice. The lock is released automatically.
 */
export function lockPlayer(tx, userId) {
  return tx.execute(sql`SELECT pg_advisory_xact_lock(${userId})`);
}

/** True when PostgreSQL refused a row because a UNIQUE rule would be broken. */
export function isUniqueViolation(err) {
  return err?.code === '23505' || err?.cause?.code === '23505';
}

/** Copies endings, achievements, collectibles and puzzles from shared/gameData.js (insert, or update if already there). */
function copyReferenceData(db) {
  return transaction(db, async (tx) => {
    const upsert = (table, rows, fields) => {
      const set = Object.fromEntries(fields.map((f) => [f, sql.raw(`excluded.${table[f].name}`)]));
      return tx.insert(table).values(rows).onConflictDoUpdate({ target: table.id, set });
    };
    await upsert(
      schema.endings,
      Object.values(ENDINGS_META).map((e) => ({ id: e.id, title: e.title, isEscape: e.tone !== 'bad' })),
      ['title', 'isEscape']
    );
    await upsert(schema.achievements, ACHIEVEMENTS_META.map(({ id, title, description }) => ({ id, title, description })), ['title', 'description']);
    await upsert(schema.collectibles, COLLECTIBLE_DEFS.map(({ id, name, location }) => ({ id, name, location })), ['name', 'location']);
    await upsert(schema.puzzles, PUZZLE_DEFS.map(({ id, title }) => ({ id, title })), ['title']);
  });
}
