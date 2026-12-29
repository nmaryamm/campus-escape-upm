# Campus Escape UPM: After Dark

An interactive 3D story adventure for the browser, made for SSE3308 (K1).

You wake up at midnight locked inside the Faculty of Computer Science with 10% phone battery. Solve the puzzles, avoid the guards and the 1998 Phantom, and escape the campus before 6:00 AM. There are four endings, and what you say to the people you meet decides which one you get.

## Story choices

Each conversation can only be answered once per run. The text is in `src/game/dialogues.js`, and the rules are in `shared/storyRules.js`.

| Who | When | Choice | What it changes |
|---|---|---|---|
| Aina | She phones after you open the lab, until 2:30 AM | Ask her to drive here | From 3:00 AM the Back Fence becomes a safe escape (Morning Light) |
| | | Ask her to research 1998 | You can ask Pak Mat about Daniel |
| | | Say you are fine | No help from outside |
| Pak Mat | Walk up to him, or the first time he catches you | Tell the truth | He stops chasing you, and lets you out of the Server Room trap once |
| | | Ask about Daniel (needs the 1998 Student ID Card or Aina's research) | The same, and you can pass his message to Daniel |
| | | Lie | All guards see further and run faster |
| Daniel | The Server Room terminal, after you take the keycard | Promise to finish his project | The Phantom stops, but leaving before the Clock Tower gives Who Was That? |
| | | Refuse | The Phantom moves faster |
| | | Pass on Pak Mat's message (needs that conversation first) | The Phantom is gone, and every way out gives Morning Light |

The Clock Tower has its own final choice. The ending screen lists what each choice led to.

## Buildings, hiding and chargers

- The Library and the Lecture Hall have two floors, and the Cafeteria and the Guardhouse can be entered too. Press E at a door.
- Press E at a locker or booth to hide. Press Space when the marker is in the green zone to stay calm; if you panic, you burst out and make noise.
- Each green wall charger gives +3% battery once. The battery can reach 15%.
- Puan Rahmah (Library) and Dr. Faizal (Lecture Hall) answer questions. Their hints and the notes indoors count as story clues.

The rooms are in `src/world/interiors.js`, the furniture and the two characters in `src/world/interiorProps.js`, and their text in `src/game/story.js`.

## Random puzzles

Every new game gets its own lab password, fuse box wiring and Server Room code. The server picks a random seed, stores it in `runs.puzzle_seed`, and works out the puzzles from it, so a saved game keeps the same puzzles. The browser receives only the clues. The code is in `server/services/puzzleService.js`.

## Run the game

You need [Node.js](https://nodejs.org) 22.13 or newer. No database account is needed to run it on your laptop.

```
npm install
npm run dev
```

Then open http://localhost:3000. A local PostgreSQL database (PGlite) is created automatically in `server/data/pglite`. The hosted game uses Supabase instead: see [docs/DEPLOY.md](docs/DEPLOY.md).

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game and updates it while you edit `src/`. Restart it after editing `server/` |
| `npm run build` then `npm start` | Runs the finished version (use this for the demo) |
| `npm test` | Runs the automated tests |
| `npm run make-admin -- someone@example.com` | Makes a registered player an admin. Admins then open the admin panel at http://localhost:3000/admin.html (or Login → Open Admin Panel) |
| `npm run show-db` | Prints the stored accounts and latest runs |
| `npm run db:studio` | Opens Drizzle Studio, a visual browser for the database tables |

`make-admin`, `show-db` and `db:studio` open the same database as the game. For the **local** database, stop the game first (**Ctrl + C**): only one program at a time may open that folder, and the scripts will tell you if it is still open. With Supabase (`DATABASE_URL` in `.env`) they work while the game runs.
| `npm run db:generate` | After changing `server/db/schema.js`, writes a new migration file. The server applies it at the next start |

To change the port, the database or the session timeout, copy `.env.example` to `.env` and edit it.

## Technology

- **Frontend:** HTML, Tailwind CSS, JavaScript, Three.js, built with Vite
- **Backend:** Node.js and Express
- **Database:** PostgreSQL, through the **Drizzle ORM** (tables are defined as models in `server/db/schema.js`; migrations are made with `drizzle-kit`). Online it runs on **Supabase**; on laptops and in the tests it runs in **PGlite**
- **Hosting:** the Express server on Render, the database on Supabase ([docs/DEPLOY.md](docs/DEPLOY.md))

## Architecture

To present the project, follow the [demo script](docs/DEMO.md).

![Browser, Express server and PostgreSQL database](docs/architecture.png)

## Folders

```
src/       The game that runs in the browser
  game/      Game state, story text and conversations
  world/     3D campus, characters and collisions
  puzzles/   Puzzle windows
  ui/        Menus, conversations and in-game display
  admin/     Admin panel page (admin.html): accounts and leaderboard scores
  services/  Calls to the backend, login, autosave
shared/    Game data, story rules and account rules used by both browser and server
server/    Express backend
  db/        ORM models (schema.js), migrations and the connection
  middleware/ Security headers, sessions, rate limits
  routes/    API addresses
  services/  Game, account, puzzle and admin logic
tests/     Automated tests for the backend and the story
docs/      Diagrams and the demo script (DEMO.md)
```

## Database

![The 12 tables and their relationships](docs/database.png)

The tables are defined as Drizzle ORM models in `server/db/schema.js`, and `server/db/migrations/` holds the SQL that drizzle-kit generated from them. A plain-English guide to the tables, keys and CRUD is in [docs/DATABASE.md](docs/DATABASE.md).

| Table | Purpose |
|---|---|
| `users` | Accounts, hashed passwords, role (`player` or `admin`) |
| `sessions` | Logged-in sessions (hashed tokens) |
| `runs` | One row per Story Mode attempt, its puzzle seed and its result |
| `saved_games` | The resume point of an unfinished run |
| `puzzle_attempts` | Every puzzle answer tried in a run |
| `run_collectibles` | 1998 items found in each run |
| `story_choices` | Decisions made in each run |
| `user_achievements` | Badges earned by each player |
| `endings`, `achievements`, `collectibles`, `puzzles` | Reference data |

## API

| Method and address | Who | Purpose |
|---|---|---|
| `POST /api/auth/register`, `/login`, `/logout` | Everyone | Accounts |
| `GET /api/auth/me` | Everyone | Who is logged in |
| `GET /api/leaderboard` | Everyone | Best escape of each player |
| `POST /api/puzzles` | Everyone | Random puzzles for a guest's game |
| `POST /api/puzzles/:puzzleId/attempts` | Everyone | Check a puzzle answer |
| `GET /api/progress` | Players | Unlocked endings and badges |
| `POST /api/runs` | Players | Start a story run |
| `PUT /api/runs/:id/save` | Players | Create or update the saved game |
| `POST /api/runs/:id/choices` | Players | Record a story choice |
| `POST /api/runs/:id/finish` | Players | Record how the night ended |
| `GET`, `DELETE /api/save` | Players | Read or delete the saved game |
| `POST`, `GET /api/admin/users` | Admins | Create an account, list all accounts |
| `PATCH`, `DELETE /api/admin/users/:id` | Admins | Edit username, email, role or status; delete an account and its data |
| `DELETE /api/admin/runs/:id` | Admins | Remove a score |

## Security

| Method | How it is done |
|---|---|
| Authentication | Register and login with email and password |
| Authorization | `player` and `admin` roles, checked on the server |
| Password security | bcrypt hashing |
| Input validation | Checked in the browser, then again on the server with Zod |
| SQL injection | Every query goes through the Drizzle ORM, which always sends values as parameters, never as part of the SQL |
| XSS | Text is encoded before display, plus a Content-Security-Policy |
| Session security | HttpOnly, SameSite cookie; 30-minute idle timeout; logout deletes the session |
| CSRF | SameSite cookie and a required request header |
| Guessing attacks | Rate limits on login, registration and puzzles |
| Cheating | Puzzles are random and their answers are checked on the server, the server decides the ending from the recorded choices, and impossible results are rejected |

The 3D game itself runs in the player's browser, so a determined cheater could still send a believable fake time. Admins can delete suspicious scores.

## How we work together (GitHub)

Every member works on their own branch (`story-engine`, `minigames`, `frontend-ui`, `backend-database`) and changes reach `main` only through a reviewed Pull Request.
**Read [CONTRIBUTING.md](CONTRIBUTING.md)** for setup, folder ownership, commit and Pull Request steps, merge conflicts and the rules.
