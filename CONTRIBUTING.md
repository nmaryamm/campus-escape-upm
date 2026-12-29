# How we work together

Rules and steps for the four of us, so nobody overwrites anybody's work.
**Short version:** work on your own branch, only change your own folders, and get every change into `main` through a Pull Request that someone else approves.

---

## 1. Branches

| Branch | Who | What |
|---|---|---|
| `main` | Nobody pushes here directly | The stable, tested game. Changes arrive only through Pull Requests. |
| `story-engine` | Member A (teyrayaoyao) | Story, game engine, clock, battery, inventory, endings, achievements |
| `minigames` | Member B (NuradibahMohdSaid) | The puzzles |
| `frontend-ui` | Member C (umaiirahsyamina) | Screens, HUD, menus, 3D campus, sound, phone layout |
| `backend-database` | Member D (nmaryamm) | Server, database (Drizzle ORM), security, admin panel |

For a bigger separate task you may make a short branch from your own, such as `minigames-memory-game`. Delete it after it is merged.

## 2. Who owns what

| Member | GitHub username | Branch |
|---|---|---|
| A (maintainer) | teyrayaoyao | `story-engine` |
| B | NuradibahMohdSaid | `minigames` |
| C | umaiirahsyamina | `frontend-ui` |
| D | nmaryamm | `backend-database` |

Member A (teyrayaoyao) is the maintainer: A merges approved Pull Requests into `main`.

| Folder / file | Owner | What is in it |
|---|---|---|
| `src/game/` | A | Game state, story, conversations |
| `src/main.js`, `src/player.js`, `src/guards.js` | A | Game loop, player, guards |
| `shared/storyRules.js` | A | Which choice leads to which ending |
| `tests/story.test.js` | A | Story tests |
| `src/puzzles/` | B | All puzzle windows |
| `src/ui/` | C | Menus, HUD, inventory, endings and badges screens, leaderboard, login window |
| `src/world/` | C | 3D campus, buildings, characters, textures |
| `src/utils/audio.js`, `src/index.css`, `index.html` | C | Sound, styles, the game page |
| `server/` | D | Express API, Drizzle ORM models and migrations, security |
| `src/services/` | D | Browser-to-server calls, autosave |
| `src/admin/`, `admin.html` | D | Admin panel |
| `shared/accountRules.js`, `drizzle.config.js`, `.env.example` | D | Account rules, ORM settings, settings example |
| `tests/` (except `story.test.js`) | D | Server tests |
| `README.md`, `docs/`, `CONTRIBUTING.md` | Everyone | Change only your own section |

### Shared files: ask first

These files are used by more than one member. **Before changing one, tell its owner in the group chat**, keep the change small, and make the owner a reviewer of your Pull Request.

| File | Why it is shared |
|---|---|
| `src/ui/hud.js` (owner C) | It has every screen, so story, puzzle and login changes often touch it |
| `src/main.js` (owner A) | It connects all the parts |
| `shared/gameData.js` (owner A) | Endings, achievements, items and limits. The server (D) reads it too |
| `server/services/puzzleService.js` (owner D) | The puzzle answers B designs are checked here |
| `package.json`, `package-lock.json` (owner D) | Adding a package changes them for everyone |

---

## 3. First-time setup

1. Install **Git** (https://git-scm.com/downloads), **Node.js LTS 22.13 or newer** (https://nodejs.org) and **VS Code** (https://code.visualstudio.com).
2. Accept the GitHub invite (check your email).
3. Tell Git who you are. Use your GitHub email, so your commits count for you:
   ```
   git config --global user.name "Your Name"
   git config --global user.email "the-email-you-use-on-github@example.com"
   ```
4. In VS Code, press **Ctrl+Shift+P**, choose **Git: Clone**, and paste `https://github.com/nmaryamm/campus-escape-upm.git`.
5. In the VS Code terminal (**Terminal → New Terminal**):
   ```
   npm install
   npm run dev
   ```
   Open http://localhost:3000. The game should load.
6. Turn on the push blocker. It stops you pushing to `main` by mistake:
   ```
   git config core.hooksPath .githooks
   ```
7. Go to your branch:
   ```
   git checkout story-engine     # A   (B: minigames, C: frontend-ui, D: backend-database)
   ```

## 4. Starting a new branch (only for an extra task)

```
git checkout minigames              # start from your own branch
git pull origin main                # with everyone's latest work
git checkout -b minigames-memory-game
```

## 5. Getting the latest `main`

Do this **every time before you start work**:

```
git checkout <your-branch>
git pull origin main
npm install                         # only needed if package.json changed, but always safe
```

## 6. Commit and push

```
npm test                            # all tests must pass
git add .
git commit -m "Add timer to memory card game"
git push                            # the first time: git push -u origin <your-branch>
```

**Commit messages:** start with a verb and say what changed.

| ✅ Good | ❌ Bad |
|---|---|
| `Add wire puzzle timer` | `update` |
| `Fix battery going below 0%` | `fix bug` |
| `Show leaderboard on phone screens` | `asdf` |
| `Move ending text into storyRules.js` | `final version 2` |

Commit small and often, at least at the end of every work session.

## 7. Open a Pull Request

1. Push your branch (step 6).
2. On GitHub, click the yellow **Compare & pull request** bar, or go to **Pull requests → New pull request**.
3. **base:** `main` ← **compare:** your branch.
4. Fill in the template: what changed, how you tested it, screenshots for anything visual.
5. On the right, under **Reviewers**, add at least one teammate, and the owner of any shared file you touched.
6. Click **Create pull request** and post the link in the group chat.

## 8. Merge conflicts

A conflict means two people changed the same lines. Git will not guess which one is right.

1. Get the latest `main` into your branch: `git pull origin main`
2. VS Code marks each conflict with buttons: **Accept Current** (yours), **Accept Incoming** (from `main`), **Accept Both**.
3. **If the file is not yours, ask its owner** before choosing.
4. For `package-lock.json`, accept either side, then run `npm install`. It rebuilds the file correctly.
5. When every conflict is fixed:
   ```
   npm test
   git add .
   git commit -m "Merge main into minigames"
   git push
   ```

To avoid conflicts: pull `main` often, keep Pull Requests small, and stay in your own folders.

## 9. Review and merge rules

- **Never push straight to `main`.** Only Pull Requests.
- **Never merge your own Pull Request.** At least one other member must approve it.
- The reviewer pulls the branch, runs `npm install` and `npm test`, plays the part that changed, and checks **Files changed** for edits outside the author's folders.
- The automatic **Tests** check (✅ / ❌ on the Pull Request) must be green.
- **Member A merges** after approval. Use **Create a merge commit**.
- Before a big merge, or before the demo, someone plays all four endings on the merged `main`.
- **Never force-push** (`git push --force`) to any shared branch. If `main` is ever force-pushed, the **Force-push rescue** check saves the old version as a `rescue/...` branch and opens an issue. Tell the team, and Member A restores it.

## 10. Secrets, settings and AI tools

- This game uses **no Firebase and no API keys**. The settings it has (port, session timeout) go in a `.env` file. Copy `.env.example` to `.env`; `.env` is never uploaded (`.gitignore` blocks it).
- Never put a password, token or key in code, in a commit, or in a screenshot.
- Never upload `node_modules/`, `dist/` or `server/data/` (the database). `.gitignore` already blocks them.
- **Google AI Studio:** never connect it to this repository, and never press **Force push**. It replaces everyone's work. You can still ask any AI for help: paste its code into your files in VS Code and commit as usual. Check the code before you commit it, and be ready to explain it in the demo.
