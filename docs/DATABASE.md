# Database guide

How the Campus Escape database works, explained for the demo and the report.
The tables are defined as ORM models in [`server/db/schema.js`](../server/db/schema.js) and the diagram is [`database.png`](database.png).

## 1. What we use and why

- **SQLite**, used through **Drizzle ORM**. The whole database is one file: `server/data/campus.db`.
- **Why SQLite:** it is a real relational database (tables, keys, SQL, transactions), but it needs no separate server program, so every team member can run the game with only `npm install` and `npm run dev`.
- **Why relational (not Firebase):** our data is connected. A user has runs, and a run has puzzle attempts, items and choices. Foreign keys keep those links correct, and SQL can join them, for example to build the leaderboard.
- **Why an ORM:** the tables are defined once, as JavaScript models, and the code queries those models instead of writing SQL strings. Mistakes such as a wrong column name are caught early, and the ORM always sends values as parameters (see section 6).
- When the server starts, `openDatabase` in [`server/db/database.js`](../server/db/database.js) applies any migration the file has not had yet, then copies the fixed game data in.

## 2. The 12 tables

The diagram colours them in three groups.

### Accounts (blue)

| Table | One row is... | Important columns |
|---|---|---|
| `users` | one account | `username` and `email` are UNIQUE; `password_hash` (bcrypt, never the real password); `role` is `player` or `admin`; `is_active` 1 or 0 |
| `sessions` | one logged-in browser | `token_hash` is a SHA-256 hash of the cookie, never the cookie itself; `last_seen_at` is used for the 30-minute idle logout |
| `user_achievements` | one badge a player earned | primary key is `(user_id, achievement_id)`, so a badge can be earned only once |

### Recorded while playing (green)

| Table | One row is... | Important columns |
|---|---|---|
| `runs` | one Story Mode attempt | `status` is active, finished or abandoned; `ending_id`, `escape_minutes`, `battery_left` are filled in when it finishes; `puzzle_seed` makes this run's random puzzles |
| `saved_games` | the resume point of an unfinished run | `state` is JSON (time, battery, position, items...); deleted when the run ends |
| `puzzle_attempts` | one answer typed into a puzzle | `is_correct` 1 or 0 |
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
| `UNIQUE` | two accounts cannot share a username or email (`COLLATE NOCASE` means `Aiman` = `aiman`) |
| `CHECK` | `role` must be `player` or `admin`; `escape_minutes` must be 0–360; `battery_left` 0–15; a finished run must have an ending, time and battery |
| Partial unique index | `idx_runs_one_active`: a player can have only **one** unfinished run at a time |
| `json_valid(state)` | a saved game must be valid JSON |
| Transactions | `transaction()` in `database.js`: finishing a run updates several tables, and either all of it is saved or none of it is |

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

- **SQL injection:** every query goes through Drizzle ORM. It builds the SQL from the models and sends every value separately as a parameter (`?`), so user input is always treated as data and never as SQL. Test: `SQL injection text is treated as plain text` in `tests/auth.test.js`.
- **Passwords:** stored as bcrypt hashes (`$2b$12$...`). bcrypt is slow on purpose and adds a random salt, so two equal passwords get different hashes.
- **Sessions:** only a SHA-256 hash of the login token is stored. Someone who steals the database file still cannot log in as a player.
- **Least data out:** `listUsers` never selects `password_hash`, so it can never reach the browser.

## 7. The ORM (Drizzle)

An **ORM** (Object-Relational Mapper) lets the code work with tables as JavaScript objects instead of writing SQL text. We use **Drizzle ORM**.

### Models: a table written in JavaScript

From [`server/db/schema.js`](../server/db/schema.js):

```js
export const runs = sqliteTable('runs', {
  id: integer('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['active', 'finished', 'abandoned'] }).notNull().default('active'),
  batteryLeft: real('battery_left'),
  ...
}, () => [
  check('runs_battery_left_check', sql`battery_left BETWEEN 0 AND 15`),
  uniqueIndex('idx_runs_one_active').on(sql`user_id`).where(sql`status = 'active'`),
]);
```

The primary key, foreign key with CASCADE, CHECK rule and unique index from section 4 are all written here, in one place.

### Queries: ORM calls instead of SQL strings

| What | Drizzle ORM (our code) | The SQL it sends |
|---|---|---|
| Read | `db.select().from(users).where(eq(users.email, email)).get()` | `SELECT ... FROM users WHERE email = ?` |
| Create | `db.insert(sessions).values({ tokenHash, userId, createdAt, lastSeenAt }).run()` | `INSERT INTO sessions (...) VALUES (?, ?, ?, ?)` |
| Update | `db.update(users).set(changes).where(eq(users.id, userId)).run()` | `UPDATE users SET ... WHERE id = ?` |
| Delete | `db.delete(users).where(eq(users.id, userId)).run()` | `DELETE FROM users WHERE id = ?` |
| Upsert | `db.insert(savedGames).values(...).onConflictDoUpdate({ target: savedGames.runId, set: {...} })` | `INSERT ... ON CONFLICT (run_id) DO UPDATE SET ...` |
| Join + count | `listUsers` in `adminService.js`: `.leftJoin(runs, ...).groupBy(users.id)` with `count(runs.id)` | `LEFT JOIN ... GROUP BY ...` |
| Transaction | `transaction(db, () => { ... })` → `db.transaction(...)` | `BEGIN IMMEDIATE ... COMMIT` (or `ROLLBACK`) |

The ORM also converts values: `is_active` 0/1 becomes `true`/`false`, and the saved game's JSON text becomes a JavaScript object.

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
2. Run `npm run db:generate`. drizzle-kit compares the models with the last migration and writes a new file in `server/db/migrations/`. The first one, `0000_initial.sql`, creates all 12 tables.
3. Start the server. `migrate()` runs only the migrations this database file has not had yet, and records them in the `__drizzle_migrations` table.

Every teammate's database file is updated automatically when they pull the new migration and start the game. A database made before we used the ORM is recognised and brought up to date without losing data; two tests check this.

### See it

`npm run db:studio` opens **Drizzle Studio**, a web page showing every table and row. It's good for the demo: register, play a bit, then refresh Studio and show the new rows.

## 8. See it live

```
npm run show-db
```

prints the accounts (with hashed passwords), the latest runs, choices and puzzle attempts, and one ORM relation query. `npm run db:studio` shows every table visually. In the demo: play a little, run it, and point at the new rows.

## 9. Questions the lecturer may ask

**Why not store the leaderboard in its own table?**
It would be a copy of data that is already in `runs`. A query builds it fresh every time, so it is always correct. An index on `runs(status, escape_minutes)` keeps it fast.

**What happens to a player's data when the admin deletes them?**
The `DELETE FROM users` statement deletes the user, and `ON DELETE CASCADE` deletes their sessions, runs, saved game, attempts, items, choices and badges automatically. The test `deleting an account also deletes its runs, saves and badges` checks this.

**What is the difference between Disable and Delete?**
Disable sets `is_active = 0` and logs the player out, but keeps their data, so it can be undone. Delete removes the data for good.

**How do you stop a player from cheating with two games at once?**
The partial unique index `idx_runs_one_active` allows only one `active` run per user. Starting a new game marks the old one `abandoned` inside a transaction.

**Why is `saved_games.state` JSON instead of columns?**
It is a snapshot the game reads back whole, never searched by its fields. The server validates every field (Zod, `savedState` in `validation.js`) before saving, and the CHECK makes sure it is valid JSON.

**What is a transaction and where do you use one?**
A group of changes that is saved all together or not at all. Finishing a run changes `runs`, `run_collectibles`, `story_choices`, `saved_games` and `user_achievements`; if anything fails halfway, nothing is saved.

**How did the database change when battery could go above 10%?**
SQLite cannot edit a CHECK rule, so `rebuildRunsTable` in `database.js` copies the rows into a new `runs` table with the new rule (0–15), inside a transaction. Old players keep their data. With the ORM, a change like this is now done by editing `schema.js` and running `npm run db:generate`, which writes a new migration file.

**Why did you use an ORM?**
The database design lives in one place (the models in `schema.js`), queries are checked against those models, values are always sent as parameters, and drizzle-kit writes migrations for us, so every teammate's database is updated the same way.

**Why Drizzle and not Prisma or Sequelize?**
Drizzle's queries read almost like SQL, so we still understand and can explain every query. It works synchronously with SQLite, so our transactions stayed simple. It also has no code-generation step, so `npm install` is all a teammate needs.

**Can the ORM do everything?**
Almost. The leaderboard's ranking uses a SQL window function (`ROW_NUMBER() OVER`), which Drizzle has no builder for, so that one expression uses Drizzle's `sql` helper inside an ORM query.

**What is a migration?**
A versioned SQL file that changes the database structure. drizzle-kit generates it from the models, and the server applies new ones at start-up and records them in `__drizzle_migrations`.
