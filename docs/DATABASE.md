# Database guide

How the Campus Escape database works, explained for the demo and the report.
The tables are defined as ORM models in [`server/db/schema.js`](../server/db/schema.js) and the diagram is [`database.png`](database.png).

## 1. What we use and why

- **PostgreSQL**, used through **Drizzle ORM**.
  - **Online (hosted game):** the database is on **Supabase**, a hosted PostgreSQL service. The server connects to it with the `DATABASE_URL` connection string.
  - **On our laptops and in the tests:** **PGlite**, a full PostgreSQL that runs inside Node. It keeps its data in the folder `server/data/pglite`, so every team member can run the game with only `npm install` and `npm run dev`, with no account. The tests use it in memory.
  - Both are the same PostgreSQL, so the same tables, migrations and queries work in both places.
- **Why PostgreSQL:** it is a full relational database (tables, keys, SQL, transactions) that many players can use at the same time, and Supabase hosts it for free, so the hosted game keeps its data when the server restarts.
- **Why relational (not Firebase):** our data is connected. A user has runs, and a run has puzzle attempts, items and choices. Foreign keys keep those links correct, and SQL can join them, for example to build the leaderboard.
- **Why an ORM:** the tables are defined once, as JavaScript models, and the code queries those models instead of writing SQL strings. Mistakes such as a wrong column name are caught early, and the ORM always sends values as parameters (see section 6).
- When the server starts, `openDatabase` in [`server/db/database.js`](../server/db/database.js) applies any migration the database has not had yet, then copies the fixed game data in.

## 2. The 12 tables

The diagram colours them in three groups.

### Accounts (blue)

| Table | One row is... | Important columns |
|---|---|---|
| `users` | one account | `username` and `email` are UNIQUE; `password_hash` (bcrypt, never the real password); `role` is `player` or `admin`; `is_active` true or false |
| `sessions` | one logged-in browser | `token_hash` is a SHA-256 hash of the cookie, never the cookie itself; `last_seen_at` is used for the 30-minute idle logout |
| `user_achievements` | one badge a player earned | primary key is `(user_id, achievement_id)`, so a badge can be earned only once |

### Recorded while playing (green)

| Table | One row is... | Important columns |
|---|---|---|
| `runs` | one Story Mode attempt | `status` is active, finished or abandoned; `ending_id`, `escape_minutes`, `battery_left` are filled in when it finishes; `puzzle_seed` makes this run's random puzzles |
| `saved_games` | the resume point of an unfinished run | `state` is `jsonb` (time, battery, position, items...); deleted when the run ends |
| `puzzle_attempts` | one answer typed into a puzzle | `is_correct` true or false |
| `run_collectibles` | one 1998 item found in a run | primary key `(run_id, collectible_id)` |
| `story_choices` | one decision in a conversation | primary key `(run_id, scene_id)`, so each conversation is answered once per run |

### Fixed game data (brown)

`endings`, `achievements`, `collectibles`, `puzzles`. These are lookup tables. They are copied from [`shared/gameData.js`](../shared/gameData.js) every time the server starts, so the game code and the database always agree. Other tables point to them with foreign keys, so a run can only have an ending that really exists.

## 3. How the tables are connected

| Relationship | Type | How |
|---|---|---|
| A user has many runs | one-to-many | `runs.user_id` → `users.id` |
| A user has many sessions | one-to-many | `sessions.user_id` → `users.id` |
| A run has zero or one saved game | one-to-one (optional) | `saved_games.run_id` is both the primary key and the foreign key |
| A run has many puzzle attempts and story choices | one-to-many | `run_id` → `runs.id` |
| Runs and collectibles | **many-to-many** | joined by `run_collectibles` |
| Users and achievements | **many-to-many** | joined by `user_achievements` |
| A finished run has one ending | many-to-one | `runs.ending_id` → `endings.id` |

**Normalisation:** each fact is stored once. The leaderboard is not its own table: it is worked out from `runs` and `users` with a query, so it can never be out of date. Many-to-many links use junction tables instead of lists inside a column.

## 4. Rules the database itself enforces

Even if the server code had a bug, the database would still refuse bad data:

| Rule | Example in `schema.js` |
|---|---|
| Primary keys | every table has one, so every row can be found exactly |
| Foreign keys | a run cannot point to a user or ending that does not exist |
| `ON DELETE CASCADE` | deleting a user also deletes their sessions, runs, saved game, attempts, items, choices and badges |
| `UNIQUE` | two accounts cannot share a username or email (the `citext` column type means `Aiman` = `aiman`) |
| `CHECK` | `role` must be `player` or `admin`; `escape_minutes` must be 0–360; `battery_left` 0–15; a finished run must have an ending, time and battery |
| Partial unique index | `idx_runs_one_active`: a player can have only **one** unfinished run at a time |
| `jsonb` | a saved game must be valid JSON (PostgreSQL refuses anything else) |
| Transactions | `transaction()` in `database.js`: finishing a run updates several tables, and either all of it is saved or none of it is |
| Row locks for one player | `lockPlayer()` (`pg_advisory_xact_lock`): two requests for the same player wait for each other, so a run cannot be finished twice |
| Row Level Security | `.enableRLS()` on every table: Supabase's own web API can read nothing; only our server can |

The test `the database itself enforces its rules` in `tests/game.test.js` tries to break these rules with plain SQL and checks that PostgreSQL refuses.

## 5. CRUD: where the app Creates, Reads, Updates and Deletes

| | When it happens | Table | Code |
|---|---|---|---|
| **Create** | Player registers | `users` | `register` in `authService.js` |
| | Admin adds an account | `users` | `createUser` in `adminService.js` |
| | Player logs in | `sessions` | `startSession` in `authService.js` |
| | Player starts Story Mode | `runs` | `startRun` in `gameService.js` |
| | Player tries a puzzle | `puzzle_attempts` | `attemptPuzzle` |
| | Player answers a conversation | `story_choices` | `recordChoice` |
| | Game finishes | `run_collectibles`, `user_achievements` | `finishRun` |
| **Read** | Leaderboard | `runs` + `users` + `endings` (JOIN) | `leaderboard` query in `gameService.js` |
| | Continue a saved game | `saved_games` | `getSave` |
| | Endings and badges screens | `runs`, `user_achievements` | `getProgress` |
| | Admin account list | `users` + `runs` (LEFT JOIN, COUNT) | `listUsers` in `adminService.js` |
| **Update** | Autosave while playing | `saved_games` (insert or update, "upsert") | `writeSave` |
| | Game finishes | `runs` (status, ending, time, battery) | `finishRun` |
| | Every request while logged in | `sessions.last_seen_at` | `findUserBySession` |
| | Admin edits an account | `users` (username, email, role, is_active) | `updateUser` in `adminService.js` |
| **Delete** | Log out | `sessions` | `endSession` |
| | Game finishes | `saved_games` | `finishRun` |
| | Admin deletes a fake score | `runs` | `deleteRun` in `adminService.js` |
| | Admin deletes an account | `users`, and everything linked by CASCADE | `deleteUser` in `adminService.js` |

The **admin panel** (`/admin.html`) shows full CRUD on the `users` table in one screen.

## 6. Security in the database

- **SQL injection:** every query goes through Drizzle ORM. It builds the SQL from the models and sends every value separately as a parameter (`$1`, `$2`, ...), so user input is always treated as data and never as SQL. Test: `SQL injection text is treated as plain text` in `tests/auth.test.js`.
- **Passwords:** stored as bcrypt hashes (`$2b$12$...`). bcrypt is slow on purpose and adds a random salt, so two equal passwords get different hashes.
- **Sessions:** only a SHA-256 hash of the login token is stored. Someone who steals a copy of the database still cannot log in as a player.
- **Least data out:** `listUsers` never selects `password_hash`, so it can never reach the browser.
- **Row Level Security (Supabase):** Supabase also publishes every table through its own web API. Every table has RLS switched on with no policies, so that API returns nothing. Only our Express server, which connects as the owner of the tables, can read and change them.
- **Encrypted connection:** the server connects to Supabase over SSL (`ssl: 'require'` in `database.js`).
- **Secret connection string:** `DATABASE_URL` contains the database password. It lives only in `.env` on the server and in the hosting settings, never in GitHub (`.env` is in `.gitignore`).

## 7. The ORM (Drizzle)

An **ORM** (Object-Relational Mapper) lets the code work with tables as JavaScript objects instead of writing SQL text. We use **Drizzle ORM**.

### Models: a table written in JavaScript

From [`server/db/schema.js`](../server/db/schema.js):

```js
export const runs = pgTable('runs', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['active', 'finished', 'abandoned'] }).notNull().default('active'),
  batteryLeft: doublePrecision('battery_left'),
  ...
}, (t) => [
  check('runs_battery_left_check', sql`battery_left BETWEEN 0 AND 15`),
  uniqueIndex('idx_runs_one_active').on(t.userId).where(sql`status = 'active'`),
]).enableRLS();
```

The primary key, foreign key with CASCADE, CHECK rule and unique index from section 4 are all written here, in one place.

### Queries: ORM calls instead of SQL strings

| What | Drizzle ORM (our code) | The SQL it sends |
|---|---|---|
| Read | `await db.select().from(users).where(eq(users.email, email))` | `SELECT ... FROM users WHERE email = $1` |
| Create | `await db.insert(sessions).values({ tokenHash, userId, createdAt, lastSeenAt })` | `INSERT INTO sessions (...) VALUES ($1, $2, $3, $4)` |
| Update | `await db.update(users).set(changes).where(eq(users.id, userId))` | `UPDATE users SET ... WHERE id = $1` |
| Delete | `await db.delete(users).where(eq(users.id, userId)).returning(...)` | `DELETE FROM users WHERE id = $1 RETURNING ...` |
| Upsert | `db.insert(savedGames).values(...).onConflictDoUpdate({ target: savedGames.runId, set: {...} })` | `INSERT ... ON CONFLICT (run_id) DO UPDATE SET ...` |
| Join + count | `listUsers` in `adminService.js`: `.leftJoin(runs, ...).groupBy(users.id)` with `count(runs.id)` | `LEFT JOIN ... GROUP BY ...` |
| Transaction | `transaction(db, async (tx) => { ... })` → `db.transaction(...)` | `BEGIN ... COMMIT` (or `ROLLBACK`) |

Every query is `await`ed, because the database answers over a network connection (Supabase) or from WebAssembly (PGlite). Inside a transaction every query uses `tx` instead of `db`, so all of them run on the transaction's connection.

The ORM also converts values: the saved game's `jsonb` becomes a JavaScript object, and the `bigint` time columns become normal numbers.

The leaderboard uses `ROW_NUMBER() OVER (...)`, a SQL *window function* that Drizzle has no builder for. That one expression is written with Drizzle's `sql` helper, which still sends values as parameters. Everything around it (the CTE, the joins, the filters and the sorting) is built by the ORM.

### Relations

The `relations(...)` blocks at the end of `schema.js` tell the ORM how tables connect, so it can load related rows in one call:

```js
db.query.users.findFirst({ with: { runs: true } })   // a user together with all their runs
```

`npm run show-db` uses this at the end of its output.

### Migrations

A **migration** is a file of SQL that changes the database from one version to the next.

1. Change a model in `schema.js`.
2. Run `npm run db:generate`. drizzle-kit compares the models with the last migration and writes a new file in `server/db/migrations/`. `0000_enable_citext.sql` switches on the `citext` extension, and `0001_initial.sql` creates all 12 tables with their keys, rules, indexes and Row Level Security.
3. Start the server. `migrate()` runs only the migrations this database has not had yet, and records them in the `drizzle.__drizzle_migrations` table.

Supabase and every teammate's local database are updated automatically when the server starts with the new migration.

### See it

`npm run db:studio` opens **Drizzle Studio**, a web page showing every table and row. It's good for the demo: register, play a bit, then refresh Studio and show the new rows. With `DATABASE_URL` set it shows Supabase. Without it, it opens the local folder; stop `npm run dev` first, because only one program at a time may open that folder. Supabase's own **Table Editor** shows the same tables.

## 8. See it live

```
npm run show-db
```

prints the accounts (with hashed passwords), the latest runs, choices and puzzle attempts, and one ORM relation query. `npm run db:studio` shows every table visually. In the demo: play a little, run it, and point at the new rows. For the local database, stop `npm run dev` first (the same rule as Studio); for Supabase it can run at any time.

## 9. Questions the lecturer may ask

**Why not store the leaderboard in its own table?**
It would be a copy of data that is already in `runs`. A query builds it fresh every time, so it is always correct. An index on `runs(status, escape_minutes)` keeps it fast.

**What happens to a player's data when the admin deletes them?**
The `DELETE FROM users` statement deletes the user, and `ON DELETE CASCADE` deletes their sessions, runs, saved game, attempts, items, choices and badges automatically. The test `deleting an account also deletes its runs, saves and badges` checks this.

**What is the difference between Disable and Delete?**
Disable sets `is_active = false` and logs the player out, but keeps their data, so it can be undone. Delete removes the data for good.

**How do you stop a player from cheating with two games at once?**
The partial unique index `idx_runs_one_active` allows only one `active` run per user. Starting a new game marks the old one `abandoned` inside a transaction.

**Why is `saved_games.state` JSON instead of columns?**
It is a snapshot the game reads back whole, never searched by its fields. The server validates every field (Zod, `savedState` in `validation.js`) before saving, and the `jsonb` type makes sure it is valid JSON.

**What is a transaction and where do you use one?**
A group of changes that is saved all together or not at all. Finishing a run changes `runs`, `run_collectibles`, `story_choices`, `saved_games` and `user_achievements`; if anything fails halfway, nothing is saved.

**How would you change a rule, for example the battery limit?**
Edit the CHECK in `schema.js` and run `npm run db:generate`. drizzle-kit writes a migration with `ALTER TABLE runs DROP CONSTRAINT ... ADD CONSTRAINT ...`, and every database (Supabase and the laptops) gets it the next time the server starts. The data stays.

**Why did you move from SQLite to PostgreSQL?**
To host the game online. SQLite is one file next to the server, and free hosting services delete that file when they restart. Supabase keeps a PostgreSQL database online for free. Because we use an ORM, the queries kept the same shape: the models in `schema.js` changed from `sqliteTable` to `pgTable`, and each query now uses `await`, because PostgreSQL answers over a connection.

**Why PGlite on the laptops instead of Supabase?**
Every teammate can run the game and the tests without an account or internet, and nobody's testing touches the real online data. PGlite is real PostgreSQL, so what works locally works on Supabase.

**What is Row Level Security?**
A PostgreSQL feature that decides which rows each database user may see. Supabase publishes tables through its own web API; with RLS on and no policies, that API sees nothing. Our server connects as the owner of the tables, so it is not affected.

**Why did you use an ORM?**
The database design lives in one place (the models in `schema.js`), queries are checked against those models, values are always sent as parameters, and drizzle-kit writes migrations for us, so every teammate's database is updated the same way.

**Why Drizzle and not Prisma or Sequelize?**
Drizzle's queries read almost like SQL, so we still understand and can explain every query. It supports both PGlite and Supabase with the same models, and it has no code-generation step, so `npm install` is all a teammate needs.

**Can the ORM do everything?**
Almost. The leaderboard's ranking uses a SQL window function (`ROW_NUMBER() OVER`), which Drizzle has no builder for, so that one expression uses Drizzle's `sql` helper inside an ORM query.

**What is a migration?**
A versioned SQL file that changes the database structure. drizzle-kit generates it from the models, and the server applies new ones at start-up and records them in `drizzle.__drizzle_migrations`.
