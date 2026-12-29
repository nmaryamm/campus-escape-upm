# Demo script

About 10 minutes, plus questions. If you have less time, skip Part 5 and show only the diagrams in Part 4.

Each part lists what to **do**, what to **say**, and which rubric criteria it covers. Use your own words for the "say" lines. Share the parts between your group members, and let one person control the computer.

## Prepare the day before

1. In the game folder, run these one at a time:

   ```
   npm install
   npm run build
   npm start
   ```

2. Open http://localhost:3000 and register two accounts: one called `demo_story` and one called `demo_admin`. Use made-up emails, because the admin list in Part 5 shows them on the screen.
3. Stop the server with **Ctrl + C**, make the second account an admin (use the email you registered it with), then start the server again:

   ```
   npm run make-admin -- the-admin-email@example.com
   npm start
   ```

4. Log in as `demo_story` and make the saved game for Part 3:
   - Play Story Mode and open the lab.
   - Press **T** when Aina calls, and ask her to look up 1998.
   - Fix the fuse box, take the Old Floppy Disk from the crates inside the Cafeteria, unlock the Server Room and take the keycard.
   - **Do not read the green terminal.** Turn the torch off with **F**.
   - Still inside the Server Room, press **Esc**, then **Save & Quit to Title**.
5. Stop the server with **Ctrl + C**, then copy the folder `server/data` somewhere safe. Finishing the story uses up the saved game. After every rehearsal, stop the server, delete `server/data`, and put a fresh copy of your saved folder in its place.

**Careful:** while logged in as `demo_story`, do not click **Play Story Mode**. A new game replaces the saved one.

### How to solve the puzzles

The codes and the wiring are different in every new game, so practise the method instead of learning the answers. A saved game keeps its own puzzles.

| Puzzle | How to solve it | Example |
|---|---|---|
| Instructor PC | Type the lab code, then the lock number, from the whiteboard | `KTR` and `4821` give `KTR4821` |
| Fuse box | Join each wire to the terminal with the same name and colour | |
| Server Room keypad | Write each rack number as 4 binary digits, Rack A first | 10 and 5 give `10100101` |

Binary for every number the racks can show:

| | | | | |
|---|---|---|---|---|
| 1 = `0001` | 2 = `0010` | 3 = `0011` | 4 = `0100` | 5 = `0101` |
| 6 = `0110` | 7 = `0111` | 8 = `1000` | 9 = `1001` | 10 = `1010` |
| 11 = `1011` | 12 = `1100` | 13 = `1101` | 14 = `1110` | 15 = `1111` |

## Just before you start

- Run `npm start` and open http://localhost:3000. Log out, so the title screen says "Guest Session".
- Open a second terminal in the game folder, with large text.
- Open `docs/architecture.png` and `docs/database.png`.
- Check the sound and turn off notifications.
- Connect to the internet if you can. The game works without it, but the text uses plainer fonts.
- Plug in the laptop. The 3D game runs slower on battery.

## Part 1: Introduction (1 minute)

**Do:** Show the title screen.

**Say:** "Our project is an interactive story adventure called Campus Escape UPM: After Dark. You wake up at midnight, locked in the computer lab with 10% phone battery. You have to leave campus before 6:00 AM. There are four endings, and what you say to people decides which one you get."

## Part 2: Account and first puzzle (3 minutes)

*Covers: immersive experience, frontend, security*

| Do | Say |
|---|---|
| Click **Login**, then **Register**. Try the password `abc`. | "The form checks the password in the browser, and the server checks it again. Weak passwords are rejected." |
| Register a new account with a proper password. | "The password is stored as a bcrypt hash. We never store the real password." |
| Click **Play Story Mode** and go through the introduction. | "Every sound and 3D model is made by our code. There are no downloaded models." |
| Read the whiteboard, then unlock the Instructor PC. | "Every new game gets a random password, wiring and door code. The server creates them and checks the answers, so the answers are not in the browser code." |
| Press **T** when Aina calls. Choose any reply. | "Each choice is saved straight away, and you only get one answer per person." |
| Press **Esc**, then **Save & Quit to Title**. | "The game also saves by itself while you play." |

## Part 3: A choice that changes the ending (3 minutes)

*Covers: immersive experience, backend, system integration*

| Do | Say |
|---|---|
| Click **Account** and log out. Click **Login** and try `demo_story`'s email with a wrong password, then use the right one. | "The message does not say whether the email or the password was wrong, so it does not help someone guessing." |
| Click **Continue Your Escape**. | "This game was saved yesterday. It comes back from the database with the same time, items and choices." |
| Read the green terminal in the Server Room. Choose "I'll finish it. I promise." | "Daniel is the student who disappeared in 1998. I promised to help him, so the Phantom stops chasing me." |
| Point at the locked reply in the same conversation. | "This reply is locked. It needs a talk with the guard, Pak Mat, first. So one choice can open another." |
| Leave through the lab, take the bicycle just outside the door (**B**) and ride south to the Main Gate. Press **E**. | "The game warns me that I am about to break my promise." |
| Press **E** again. | "Normally this gate gives the happy ending. Because I broke the promise, I get a different one." |
| Scroll to "What your choices led to". | "This section shows what each choice caused. The server worked out the ending from its own record, not from what the browser claimed." |

If Pak Mat stops you on the way, answer him. It makes a good extra moment and does not change this ending.

## Part 4: How it is built (2 minutes)

*Covers: backend, database, documentation*

| Do | Say |
|---|---|
| Show `architecture.png`. | "The browser runs the game. It talks to our Express server with JSON. Every request goes through the security checks, the routes, the validation and then the services, which use the database." |
| Show `database.png`. | "We have 12 tables. A user has many runs. Each run has its puzzle attempts, its items and its story choices, joined by foreign keys." |
| Open the Supabase dashboard → **Table Editor** → `runs`, `story_choices` and `users`. (On the local database instead: stop the server with **Ctrl + C**, then run `npm run show-db`.) | "Here is the game we just played: the ending, the promise, and the hashed passwords. The database is PostgreSQL on Supabase." |

**CRUD examples, if asked:** registering *creates* a user, the leaderboard *reads* runs, autosave *updates* the saved game, and finishing a run *deletes* its saved game.

## Part 5: Security and tests (1 minute)

*Covers: security, code quality and testing*

| Do | Say |
|---|---|
| While logged in as `demo_story`, open http://localhost:3000/admin.html. | "A normal player is refused. The page asks the server, and the server checks the role on every admin request." |
| Go back, log in as `demo_admin`, open **Login → Open Admin Panel**. | "This is full CRUD on the users table. An admin sees every account; passwords are not sent, not even the hashes." |
| Create `demo_extra` with the form, Edit its username, then Delete it. | "Create hashes the password with bcrypt, like registration. Update is an UPDATE statement. Delete also removes the player's runs, saved game and badges, because the foreign keys use ON DELETE CASCADE." |
| In the second terminal, run `npm test`. | "We have automated tests for accounts, security, saved games, scores and the story rules." |

**Finish with:** "That is Campus Escape UPM. Thank you. We are happy to take questions."

## Questions you may get

**How do you stop SQL injection?**
We use the Drizzle ORM, so we never build SQL from text. The ORM always sends values as parameters, so the input is treated as data and never as part of the SQL. We have a test that tries it.

**How do you stop XSS?**
Player text is encoded before it is shown, and a Content-Security-Policy stops scripts that are not ours.

**How do login sessions work?**
The server gives the browser a random token in a cookie. JavaScript cannot read it. The database stores only a hash of the token. Sessions end after 30 minutes without activity, or when you log out.

**Can players cheat?**
Puzzle answers are random for each game and checked on the server, and it rejects impossible results, such as a time longer than the player has really been playing. The 3D game runs in the browser, so someone could still send a believable fake time. An admin can delete that score.

**How are the puzzles random?**
The server picks a random number for each new game and stores it with the run. It works out all three puzzles from that number, so a saved game shows the same puzzles when you continue.

**Why PostgreSQL and Supabase?**
PostgreSQL is a full relational database with foreign keys, constraints and transactions, and Supabase hosts it online for free, so the hosted game keeps its data. On our laptops and in the tests the same PostgreSQL runs inside Node (PGlite), so nobody needs an account to work on the project.

**Can someone read our tables through Supabase's own API?**
No. Row Level Security is switched on for every table with no policies, so Supabase's web API sees nothing. Only our Express server, which owns the tables, can use them. The connection string is a secret that lives only in the hosting settings, never in GitHub.

**Why an ORM, and which one?**
Drizzle ORM. The tables are JavaScript models in `server/db/schema.js`, the queries are ORM calls instead of SQL strings, and drizzle-kit writes the migrations. It reads almost like SQL, so we still understand what each query does. Run `npm run db:studio` to show the tables visually.

**What did you use AI for?**
Answer this one honestly, following your lecturer's rules. The idea started in Google AI Studio, and AI also helped with the code. Be ready to explain the parts each of you worked on.

## If something goes wrong

| Problem | What to do |
|---|---|
| "Port 3000 is already in use" | Close the other terminal that is running the game, then run `npm start` again |
| "The game has not been built yet" | Run `npm run build`, then `npm start` |
| There is no **Continue Your Escape** button | Stop the server, delete `server/data`, put your copy in its place, then start it again |
| "Too many failed logins" | Wait 15 minutes, or restart the server. It allows 10 failed logins |
| You were logged out | Log in again. Sessions end after 30 minutes without activity |
| ".env not found. Continuing without it." | This is normal. Ignore it |
| A guard catches you | You return to the last checkpoint. Keep playing |
| The game is slow | Close other programs and make the browser window smaller |
