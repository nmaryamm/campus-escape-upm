/**
 * Database models for Drizzle ORM. Each pgTable() below is one PostgreSQL table.
 *
 * This file is the single source of truth for the database design:
 *   - the server code queries these models (no hand-written SQL strings),
 *   - `npm run db:generate` turns changes here into a migration file in server/db/migrations,
 *   - the server applies new migrations when it starts (see database.js).
 *
 * The same tables run on Supabase (hosted PostgreSQL) and on PGlite (PostgreSQL inside Node,
 * used on our laptops and in the tests).
 *
 * Column names in the database stay snake_case (user_id); in JavaScript they are camelCase (userId).
 * Times are milliseconds since 1970 (Date.now()), which needs a bigint column.
 *
 * Every table ends in .enableRLS() (Row Level Security). Supabase also offers each table through its
 * own web API; with RLS on and no policies, that API can read nothing, so only our Express server
 * (which connects as the owner of the tables) can use them.
 */
import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/**
 * Text compared without caring about capitals, so "Aiman" and "aiman" count as the same name.
 * It comes from PostgreSQL's citext extension, which the first migration switches on.
 */
const textNoCase = customType({ dataType: () => 'citext' });

/** Milliseconds since 1970, read as a normal JavaScript number. */
const time = (name) => bigint(name, { mode: 'number' });

/** A numeric id that PostgreSQL fills in by itself (1, 2, 3, ...). */
const autoId = () => integer('id').primaryKey().generatedByDefaultAsIdentity();

// ---------- Accounts ----------

export const users = pgTable(
  'users',
  {
    id: autoId(),
    username: textNoCase('username').notNull().unique(),
    email: textNoCase('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(), // bcrypt hash, never the real password
    role: text('role', { enum: ['player', 'admin'] }).notNull().default('player'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: time('created_at').notNull(),
  },
  () => [check('users_role_check', sql`role IN ('player', 'admin')`)]
).enableRLS();

// Only a SHA-256 hash of the cookie token is stored, so a leaked database
// cannot be used to take over a logged-in session.
export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: time('created_at').notNull(),
    lastSeenAt: time('last_seen_at').notNull(),
  },
  (t) => [index('idx_sessions_user').on(t.userId)]
).enableRLS();

// ---------- Reference data (copied from shared/gameData.js when the server starts) ----------

export const endings = pgTable('endings', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  isEscape: boolean('is_escape').notNull(),
}).enableRLS();

export const achievements = pgTable('achievements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
}).enableRLS();

export const collectibles = pgTable('collectibles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  location: text('location').notNull(),
}).enableRLS();

export const puzzles = pgTable('puzzles', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
}).enableRLS();

// ---------- Playing ----------

/** One row per Story Mode attempt. */
export const runs = pgTable(
  'runs',
  {
    id: autoId(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['active', 'finished', 'abandoned'] }).notNull().default('active'),
    endingId: text('ending_id').references(() => endings.id),
    escapeMinutes: integer('escape_minutes'),
    batteryLeft: doublePrecision('battery_left'),
    startedAt: time('started_at').notNull(),
    puzzleSeed: bigint('puzzle_seed', { mode: 'number' }).notNull().default(0), // this run's random puzzles are worked out from it
    finishedAt: time('finished_at'),
  },
  (t) => [
    check('runs_status_check', sql`status IN ('active', 'finished', 'abandoned')`),
    check('runs_escape_minutes_check', sql`escape_minutes BETWEEN 0 AND 360`),
    check('runs_battery_left_check', sql`battery_left BETWEEN 0 AND 15`),
    // A finished run must have its result filled in.
    check(
      'runs_finished_check',
      sql`status <> 'finished' OR (ending_id IS NOT NULL AND escape_minutes IS NOT NULL AND battery_left IS NOT NULL AND finished_at IS NOT NULL)`
    ),
    // A player can only have one unfinished run at a time.
    uniqueIndex('idx_runs_one_active').on(t.userId).where(sql`status = 'active'`),
    index('idx_runs_leaderboard').on(t.status, t.escapeMinutes),
  ]
).enableRLS();

/** The resume point for an unfinished run (deleted when the run ends). */
export const savedGames = pgTable('saved_games', {
  runId: integer('run_id').primaryKey().references(() => runs.id, { onDelete: 'cascade' }),
  state: jsonb('state').notNull(), // PostgreSQL checks it is valid JSON and gives it back as an object
  updatedAt: time('updated_at').notNull(),
}).enableRLS();

export const puzzleAttempts = pgTable(
  'puzzle_attempts',
  {
    id: autoId(),
    runId: integer('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
    puzzleId: text('puzzle_id').notNull().references(() => puzzles.id),
    isCorrect: boolean('is_correct').notNull(),
    attemptedAt: time('attempted_at').notNull(),
  },
  (t) => [index('idx_attempts_run').on(t.runId, t.puzzleId)]
).enableRLS();

/** Many-to-many: which 1998 items were found in which run. */
export const runCollectibles = pgTable(
  'run_collectibles',
  {
    runId: integer('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
    collectibleId: text('collectible_id').notNull().references(() => collectibles.id),
  },
  (t) => [primaryKey({ columns: [t.runId, t.collectibleId] })]
).enableRLS();

/** Each conversation can be answered once per run. */
export const storyChoices = pgTable(
  'story_choices',
  {
    runId: integer('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
    sceneId: text('scene_id').notNull(),
    choiceId: text('choice_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.sceneId] })]
).enableRLS();

/** Many-to-many: which player has earned which achievement. */
export const userAchievements = pgTable(
  'user_achievements',
  {
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    achievementId: text('achievement_id').notNull().references(() => achievements.id),
    unlockedAt: time('unlocked_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })]
).enableRLS();

// ---------- Relations ----------
// These tell the ORM how the tables connect, so `db.query` can load related rows,
// for example a user together with their runs: db.query.users.findFirst({ with: { runs: true } }).

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  runs: many(runs),
  achievements: many(userAchievements),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const runsRelations = relations(runs, ({ one, many }) => ({
  user: one(users, { fields: [runs.userId], references: [users.id] }),
  ending: one(endings, { fields: [runs.endingId], references: [endings.id] }),
  savedGame: one(savedGames),
  puzzleAttempts: many(puzzleAttempts),
  collectibles: many(runCollectibles),
  choices: many(storyChoices),
}));

export const savedGamesRelations = relations(savedGames, ({ one }) => ({
  run: one(runs, { fields: [savedGames.runId], references: [runs.id] }),
}));

export const puzzleAttemptsRelations = relations(puzzleAttempts, ({ one }) => ({
  run: one(runs, { fields: [puzzleAttempts.runId], references: [runs.id] }),
  puzzle: one(puzzles, { fields: [puzzleAttempts.puzzleId], references: [puzzles.id] }),
}));

export const runCollectiblesRelations = relations(runCollectibles, ({ one }) => ({
  run: one(runs, { fields: [runCollectibles.runId], references: [runs.id] }),
  collectible: one(collectibles, { fields: [runCollectibles.collectibleId], references: [collectibles.id] }),
}));

export const storyChoicesRelations = relations(storyChoices, ({ one }) => ({
  run: one(runs, { fields: [storyChoices.runId], references: [runs.id] }),
}));

export const userAchievementsRelations = relations(userAchievements, ({ one }) => ({
  user: one(users, { fields: [userAchievements.userId], references: [users.id] }),
  achievement: one(achievements, { fields: [userAchievements.achievementId], references: [achievements.id] }),
}));

export const endingsRelations = relations(endings, ({ many }) => ({ runs: many(runs) }));
export const achievementsRelations = relations(achievements, ({ many }) => ({ earnedBy: many(userAchievements) }));
export const collectiblesRelations = relations(collectibles, ({ many }) => ({ foundIn: many(runCollectibles) }));
export const puzzlesRelations = relations(puzzles, ({ many }) => ({ attempts: many(puzzleAttempts) }));
