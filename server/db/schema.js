/**
 * Database models for Drizzle ORM. Each sqliteTable() below is one table.
 *
 * This file is the single source of truth for the database design:
 *   - the server code queries these models (no hand-written SQL strings),
 *   - `npm run db:generate` turns changes here into a migration file in server/db/migrations,
 *   - the server applies new migrations when it starts (see database.js).
 *
 * Column names in the database stay snake_case (user_id); in JavaScript they are camelCase (userId).
 */
import { relations, sql } from 'drizzle-orm';
import { check, customType, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Text compared without caring about capitals, so "Aiman" and "aiman" count as the same name. */
const textNoCase = customType({ dataType: () => 'text COLLATE NOCASE' });

/** A 0/1 column that JavaScript sees as false/true. */
const bool = (name) => integer(name, { mode: 'boolean' });

// ---------- Accounts ----------

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey(),
    username: textNoCase('username').notNull().unique(),
    email: textNoCase('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(), // bcrypt hash, never the real password
    role: text('role', { enum: ['player', 'admin'] }).notNull().default('player'),
    isActive: bool('is_active').notNull().default(true),
    createdAt: integer('created_at').notNull(),
  },
  () => [
    check('users_role_check', sql`role IN ('player', 'admin')`),
    check('users_is_active_check', sql`is_active IN (0, 1)`),
  ]
);

// Only a SHA-256 hash of the cookie token is stored, so a leaked database
// cannot be used to take over a logged-in session.
export const sessions = sqliteTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
  },
  (t) => [index('idx_sessions_user').on(t.userId)]
);

// ---------- Reference data (copied from shared/gameData.js when the server starts) ----------

export const endings = sqliteTable(
  'endings',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    isEscape: bool('is_escape').notNull(),
  },
  () => [check('endings_is_escape_check', sql`is_escape IN (0, 1)`)]
);

export const achievements = sqliteTable('achievements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
});

export const collectibles = sqliteTable('collectibles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  location: text('location').notNull(),
});

export const puzzles = sqliteTable('puzzles', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
});

// ---------- Playing ----------

/** One row per Story Mode attempt. */
export const runs = sqliteTable(
  'runs',
  {
    id: integer('id').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['active', 'finished', 'abandoned'] }).notNull().default('active'),
    endingId: text('ending_id').references(() => endings.id),
    escapeMinutes: integer('escape_minutes'),
    batteryLeft: real('battery_left'),
    startedAt: integer('started_at').notNull(),
    puzzleSeed: integer('puzzle_seed').notNull().default(0), // this run's random puzzles are worked out from it
    finishedAt: integer('finished_at'),
  },
  () => [
    check('runs_status_check', sql`status IN ('active', 'finished', 'abandoned')`),
    check('runs_escape_minutes_check', sql`escape_minutes BETWEEN 0 AND 360`),
    check('runs_battery_left_check', sql`battery_left BETWEEN 0 AND 15`),
    // A finished run must have its result filled in.
    check(
      'runs_finished_check',
      sql`status <> 'finished' OR (ending_id IS NOT NULL AND escape_minutes IS NOT NULL AND battery_left IS NOT NULL AND finished_at IS NOT NULL)`
    ),
    // A player can only have one unfinished run at a time.
    uniqueIndex('idx_runs_one_active').on(sql`user_id`).where(sql`status = 'active'`),
    index('idx_runs_leaderboard').on(sql`status`, sql`escape_minutes`),
  ]
);

/** The resume point for an unfinished run (deleted when the run ends). */
export const savedGames = sqliteTable(
  'saved_games',
  {
    runId: integer('run_id').primaryKey().references(() => runs.id, { onDelete: 'cascade' }),
    state: text('state', { mode: 'json' }).notNull(), // stored as JSON text, read back as an object
    updatedAt: integer('updated_at').notNull(),
  },
  () => [check('saved_games_state_check', sql`json_valid(state)`)]
);

export const puzzleAttempts = sqliteTable(
  'puzzle_attempts',
  {
    id: integer('id').primaryKey(),
    runId: integer('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
    puzzleId: text('puzzle_id').notNull().references(() => puzzles.id),
    isCorrect: bool('is_correct').notNull(),
    attemptedAt: integer('attempted_at').notNull(),
  },
  (t) => [
    check('puzzle_attempts_is_correct_check', sql`is_correct IN (0, 1)`),
    index('idx_attempts_run').on(t.runId, t.puzzleId),
  ]
);

/** Many-to-many: which 1998 items were found in which run. */
export const runCollectibles = sqliteTable(
  'run_collectibles',
  {
    runId: integer('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
    collectibleId: text('collectible_id').notNull().references(() => collectibles.id),
  },
  (t) => [primaryKey({ columns: [t.runId, t.collectibleId] })]
);

/** Each conversation can be answered once per run. */
export const storyChoices = sqliteTable(
  'story_choices',
  {
    runId: integer('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
    sceneId: text('scene_id').notNull(),
    choiceId: text('choice_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.sceneId] })]
);

/** Many-to-many: which player has earned which achievement. */
export const userAchievements = sqliteTable(
  'user_achievements',
  {
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    achievementId: text('achievement_id').notNull().references(() => achievements.id),
    unlockedAt: integer('unlocked_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })]
);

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
