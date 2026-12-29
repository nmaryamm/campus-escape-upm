-- The database design BEFORE Drizzle ORM (copied from the old server/db/schema.sql).
-- Tests use it to check that a database file made by that version still opens and keeps its data.
-- Campus Escape UPM: After Dark - SQLite schema
-- Foreign keys are switched on by node:sqlite for every connection.

-- ---------- Accounts ----------
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    INTEGER NOT NULL
);

-- Only a SHA-256 hash of the cookie token is stored, so a leaked database
-- cannot be used to take over a logged-in session.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- ---------- Reference data (copied from shared/gameData.js) ----------
CREATE TABLE IF NOT EXISTS endings (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  is_escape INTEGER NOT NULL CHECK (is_escape IN (0, 1))
);
CREATE TABLE IF NOT EXISTS achievements (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS collectibles (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  location TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS puzzles (
  id    TEXT PRIMARY KEY,
  title TEXT NOT NULL
);

-- ---------- Playing ----------
-- One row per Story Mode attempt.
CREATE TABLE IF NOT EXISTS runs (
  id             INTEGER PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'abandoned')),
  ending_id      TEXT REFERENCES endings(id),
  escape_minutes INTEGER CHECK (escape_minutes BETWEEN 0 AND 360),
  battery_left   REAL CHECK (battery_left BETWEEN 0 AND 15),
  started_at     INTEGER NOT NULL,
  puzzle_seed    INTEGER NOT NULL DEFAULT 0, -- this run's random puzzles are worked out from it
  finished_at    INTEGER,
  CHECK (status <> 'finished' OR (ending_id IS NOT NULL AND escape_minutes IS NOT NULL
         AND battery_left IS NOT NULL AND finished_at IS NOT NULL))
);
-- A player can only have one unfinished run at a time.
CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_one_active ON runs(user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_runs_leaderboard ON runs(status, escape_minutes);

-- The resume point for an unfinished run (deleted when the run ends).
CREATE TABLE IF NOT EXISTS saved_games (
  run_id     INTEGER PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  state      TEXT NOT NULL CHECK (json_valid(state)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id           INTEGER PRIMARY KEY,
  run_id       INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  puzzle_id    TEXT NOT NULL REFERENCES puzzles(id),
  is_correct   INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  attempted_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attempts_run ON puzzle_attempts(run_id, puzzle_id);

-- Many-to-many: which 1998 items were found in which run.
CREATE TABLE IF NOT EXISTS run_collectibles (
  run_id         INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  collectible_id TEXT NOT NULL REFERENCES collectibles(id),
  PRIMARY KEY (run_id, collectible_id)
);

CREATE TABLE IF NOT EXISTS story_choices (
  run_id    INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  scene_id  TEXT NOT NULL,
  choice_id TEXT NOT NULL,
  PRIMARY KEY (run_id, scene_id)
);

-- Many-to-many: which player has earned which achievement.
CREATE TABLE IF NOT EXISTS user_achievements (
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievements(id),
  unlocked_at    INTEGER NOT NULL,
  PRIMARY KEY (user_id, achievement_id)
);
