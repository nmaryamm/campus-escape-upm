# Hosting the game online

The hosted game has two parts:

```
Players' browsers  →  Render (Express server + game files)  →  Supabase (PostgreSQL database)
```

- **Supabase** keeps the database online. Its data stays when the server restarts.
- **Render** runs `npm start`, which serves the game and the API.

Both have free plans. Do Part 1 first, because Render needs the connection string from Supabase.

## Part 1: Supabase (the database)

1. Sign in at https://supabase.com and click **New project**.
2. Name it `campus-escape`, choose the region **Southeast Asia (Singapore)**, and click **Generate a password**. **Save this password somewhere safe.** It is the database password.
3. Wait about 2 minutes until the project is ready.
4. Click **Connect** at the top of the project page.
5. Under **Connection string**, choose **Session pooler** and copy the string. It looks like:
   ```
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   ```
6. Replace `[YOUR-PASSWORD]` with the password from step 2. If the password contains `@`, `#`, `/` or `%`, reset it to one with only letters and numbers (Project Settings → Database → Reset database password). Those characters break the string.

This string is a **secret**: anyone who has it can read and delete every account. Never put it in GitHub, a chat or a screenshot. Only the person doing the hosting needs it.

You do not need to create any tables. The server creates them the first time it starts.

### Try it from your laptop first (optional)

1. Copy `.env.example` to `.env` (if you have not already).
2. Put the string after `DATABASE_URL=` in `.env`.
3. Run `npm run dev`. The terminal should say `Database: Supabase (DATABASE_URL)`.
4. Register an account in the game, then open Supabase → **Table Editor** → `users`. Your account is there.

To go back to the local database, empty the `DATABASE_URL=` line again.

## Part 2: Render (the server)

1. Sign in at https://render.com with GitHub (the repo owner, nmaryamm).
2. Click **New** → **Web Service**, and pick the `campus-escape-upm` repository.
3. Fill in:

   | Setting | Value |
   |---|---|
   | Name | `campus-escape-upm` |
   | Region | Singapore |
   | Branch | `main` |
   | Build Command | `npm ci && npm run build` |
   | Start Command | `npm start` |
   | Instance Type | Free |

4. Under **Environment Variables**, add:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Supabase string from Part 1 |
   | `HOST` | `0.0.0.0` |
   | `TRUST_PROXY` | `1` |
   | `NODE_VERSION` | `24` |

   Render sets `PORT` by itself, so leave it out.

5. Click **Deploy Web Service**. After a few minutes the log ends with `Database: Supabase (DATABASE_URL)` and the game is at `https://campus-escape-upm.onrender.com` (or similar).

### Make yourself admin on the hosted game

1. Open the hosted game and register your account.
2. On your laptop, with the same `DATABASE_URL` in `.env`, run:
   ```
   npm run make-admin -- your-email@example.com
   ```
   (Or in Supabase → **Table Editor** → `users`, change your `role` to `admin`.)
3. Log out and in again on the hosted game.

## Updating the hosted game

Render rebuilds by itself every time something is merged into `main`. There is no deploy command. A pull request merged on GitHub is online a few minutes later.

If a change adds a migration (a new file in `server/db/migrations`), the server applies it to Supabase when it starts.

## Limits of the free plans

| | What happens | What to do |
|---|---|---|
| Render free | The server sleeps after 15 minutes without visitors. The next visit waits about a minute while it wakes up. | Open the game a few minutes before a demo. |
| Supabase free | A project with no activity for 7 days is paused. | Open the Supabase dashboard and click **Restore**. Nothing is lost. |

## Security notes

- The connection string is only in Render's settings and your `.env`, which is in `.gitignore`.
- The server connects to Supabase over SSL.
- Every table has **Row Level Security** switched on with no policies (see `.enableRLS()` in `server/db/schema.js`). Supabase's own web API can therefore read nothing; only our server, which owns the tables, can.
- `TRUST_PROXY=1` lets the server see each player's real address behind Render's proxy, so the login rate limit counts each player separately, and the session cookie is marked `Secure` (HTTPS only).
