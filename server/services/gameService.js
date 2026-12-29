import { COLLECTIBLE_DEFS, ENDINGS_META, GAME_LIMITS } from '../../shared/gameData.js';
import { SCENE_PUZZLE, decideEnding, isChoiceUnlocked } from '../../shared/storyRules.js';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { lockPlayer, transaction } from '../db/database.js';
import { endings, puzzleAttempts, runCollectibles, runs, savedGames, storyChoices, userAchievements, users } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { checkPuzzle, describePuzzles, newPuzzleSeed } from './puzzleService.js';

// What a player must have done before leaving this way is believable.
const EXIT_REQUIREMENTS = {
  main_gate: { puzzles: ['lab_pc', 'server_keypad'] },
  back_fence: { puzzles: ['lab_pc'] },
  clock_tower: { puzzles: ['lab_pc', 'server_keypad'], allCollectibles: true },
  lockdown: { puzzles: [] },
};

/**
 * In the helpers below, `q` is where the query runs: the database (db) or an open transaction (tx).
 * Inside a transaction every query must use tx, so all of them are saved or undone together.
 */
export function createGameService(db) {
  // ---------- Queries used in several places (all through Drizzle ORM) ----------

  const findSave = async (q, runId) => (await q.select().from(savedGames).where(eq(savedGames.runId, runId)))[0];

  /** Marks the player's unfinished run as abandoned and deletes its saved game. */
  async function abandonActiveRuns(q, userId, now) {
    const activeRunIds = q.select({ id: runs.id }).from(runs).where(and(eq(runs.userId, userId), eq(runs.status, 'active')));
    await q.delete(savedGames).where(inArray(savedGames.runId, activeRunIds));
    await q
      .update(runs)
      .set({ status: 'abandoned', finishedAt: now })
      .where(and(eq(runs.userId, userId), eq(runs.status, 'active')));
  }

  /** Records a story choice. A conversation that was already answered keeps its first answer. */
  const insertChoice = (q, runId, sceneId, choiceId) =>
    q.insert(storyChoices).values({ runId, sceneId, choiceId }).onConflictDoNothing();

  const getUnlockedEndings = async (q, userId) =>
    (
      await q
        .selectDistinct({ id: runs.endingId })
        .from(runs)
        .where(and(eq(runs.userId, userId), eq(runs.status, 'finished')))
    ).map((r) => r.id);

  /**
   * Each player's single best escape, fastest first.
   * Step 1 (the "ranked" CTE): number every finished escape of each player, best first.
   * Step 2: keep only number 1 of each active player, joined with the names.
   */
  function getLeaderboard() {
    const ranked = db.$with('ranked').as(
      db
        .select({
          id: runs.id,
          userId: runs.userId,
          endingId: runs.endingId,
          escapeMinutes: runs.escapeMinutes,
          batteryLeft: runs.batteryLeft,
          finishedAt: runs.finishedAt,
          // ROW_NUMBER is a SQL window function; Drizzle has no builder for it, so it is written in sql``.
          place: sql`ROW_NUMBER() OVER (PARTITION BY ${runs.userId} ORDER BY ${runs.escapeMinutes}, ${runs.batteryLeft} DESC, ${runs.id})`.as('place'),
        })
        .from(runs)
        .innerJoin(endings, eq(endings.id, runs.endingId))
        .where(and(eq(runs.status, 'finished'), eq(endings.isEscape, true)))
    );
    const itemsFound = db.$count(runCollectibles, eq(runCollectibles.runId, ranked.id));
    return db
      .with(ranked)
      .select({
        runId: ranked.id,
        playerName: users.username,
        endingTitle: endings.title,
        escapeMinutes: ranked.escapeMinutes,
        batteryLeft: ranked.batteryLeft,
        collectiblesCount: itemsFound,
        finishedAt: ranked.finishedAt,
      })
      .from(ranked)
      .innerJoin(users, eq(users.id, ranked.userId))
      .innerJoin(endings, eq(endings.id, ranked.endingId))
      .where(and(eq(ranked.place, 1), eq(users.isActive, true)))
      .orderBy(asc(ranked.escapeMinutes), desc(ranked.batteryLeft), asc(ranked.id))
      .limit(15);
  }

  async function getOwnActiveRun(q, userId, runId) {
    const [run] = await q.select().from(runs).where(and(eq(runs.id, runId), eq(runs.userId, userId), eq(runs.status, 'active')));
    // Same answer for "does not exist" and "belongs to someone else".
    if (!run) throw new ApiError(404, 'This run is no longer active.');
    return run;
  }

  const getSolvedPuzzles = async (q, runId) =>
    (
      await q
        .selectDistinct({ puzzleId: puzzleAttempts.puzzleId })
        .from(puzzleAttempts)
        .where(and(eq(puzzleAttempts.runId, runId), eq(puzzleAttempts.isCorrect, true)))
    ).map((r) => r.puzzleId);

  /** The run's choices as { sceneId: choiceId }. */
  const getChoices = async (q, runId) =>
    Object.fromEntries((await q.select().from(storyChoices).where(eq(storyChoices.runId, runId))).map((row) => [row.sceneId, row.choiceId]));

  const getProgress = async (q, userId) => ({
    unlockedEndings: await getUnlockedEndings(q, userId),
    unlockedAchievements: (
      await q
        .select({ id: userAchievements.achievementId })
        .from(userAchievements)
        .where(eq(userAchievements.userId, userId))
        .orderBy(userAchievements.unlockedAt)
    ).map((r) => r.id),
  });

  /** Rejects game results that could not have happened in a real run. */
  async function assertBelievable(q, run, { minutesElapsed, collectibles, exit = null, hasKeycard = false }) {
    const solved = await getSolvedPuzzles(q, run.id);
    const reject = () => {
      throw new ApiError(422, 'This result does not match your recorded progress.');
    };

    // The in-game clock runs at 1 minute per real second, and stops when paused.
    const realSeconds = (Date.now() - run.startedAt) / 1000;
    if (minutesElapsed > realSeconds + 5) reject();

    const save = await findSave(q, run.id);
    if (save && minutesElapsed < save.state.minutesElapsed - 1) reject();

    // Only the 1998 ID card is inside the starting lab; the note is in the Server Room.
    if (collectibles.some((id) => id !== 'col_student_id') && !solved.includes('lab_pc')) reject();
    if (collectibles.includes('col_handwritten_note') && !solved.includes('server_keypad')) reject();
    if (hasKeycard && !solved.includes('server_keypad')) reject();

    if (exit) {
      const needs = EXIT_REQUIREMENTS[exit];
      if (!needs.puzzles.every((p) => solved.includes(p))) reject();
      if (needs.allCollectibles && collectibles.length < COLLECTIBLE_DEFS.length) reject();
    }
  }

  async function earnedAchievements(q, userId, endingId, result) {
    const earned = ['night_owl'];
    const escaped = ENDINGS_META[endingId].tone !== 'bad';
    if (escaped && result.escapeMinutes < GAME_LIMITS.speedrunMinutes) earned.push('speedrunner');
    if (result.batteryLeft > GAME_LIMITS.batterySaverPercent) earned.push('battery_saver');
    if (result.collectibles.length === COLLECTIBLE_DEFS.length) earned.push('collector');
    if ((await getUnlockedEndings(q, userId)).length === Object.keys(ENDINGS_META).length) earned.push('ending_hunter');
    return earned;
  }

  return {
    getProgress: (userId) => getProgress(db, userId),
    getLeaderboard,

    startRun(userId) {
      return transaction(db, async (tx) => {
        await lockPlayer(tx, userId);
        const now = Date.now();
        await abandonActiveRuns(tx, userId, now);
        const seed = newPuzzleSeed();
        const [run] = await tx.insert(runs).values({ userId, startedAt: now, puzzleSeed: seed }).returning({ id: runs.id });
        return { runId: run.id, puzzles: describePuzzles(seed) };
      });
    },

    /** Puzzles for a game that is not recorded. The guest's browser keeps the seed. */
    createGuestPuzzles: () => describePuzzles(newPuzzleSeed()),

    /** Guests have no run: their answer is checked but nothing is stored. */
    async attemptPuzzle(user, puzzleId, { runId, seed, answer }) {
      if (runId && !user) throw new ApiError(401, 'Please log in first.');
      const run = runId ? await getOwnActiveRun(db, user.id, runId) : null;
      const result = checkPuzzle(puzzleId, answer, run ? run.puzzleSeed : seed);
      if (run) {
        await db.insert(puzzleAttempts).values({ runId: run.id, puzzleId, isCorrect: result.correct, attemptedAt: Date.now() });
      }
      return result;
    },

    async getSave(userId) {
      const [run] = await db.select().from(runs).where(and(eq(runs.userId, userId), eq(runs.status, 'active')));
      const save = run && (await findSave(db, run.id));
      if (!save) return null;
      return {
        runId: run.id,
        updatedAt: save.updatedAt,
        solvedPuzzles: await getSolvedPuzzles(db, run.id),
        choices: await getChoices(db, run.id),
        puzzles: describePuzzles(run.puzzleSeed),
        state: save.state, // jsonb comes back as an object
      };
    },

    async writeSave(userId, runId, state) {
      const run = await getOwnActiveRun(db, userId, runId);
      await assertBelievable(db, run, state);
      // Insert the saved game, or update it if this run already has one ("upsert").
      const updatedAt = Date.now();
      await db
        .insert(savedGames)
        .values({ runId: run.id, state, updatedAt })
        .onConflictDoUpdate({ target: savedGames.runId, set: { state, updatedAt } });
    },

    async deleteSave(userId) {
      await transaction(db, async (tx) => {
        await lockPlayer(tx, userId);
        await abandonActiveRuns(tx, userId, Date.now());
      });
    },

    /** Each conversation can only be answered once. A repeat returns the first answer. */
    async recordChoice(userId, runId, { sceneId, choiceId }) {
      const run = await getOwnActiveRun(db, userId, runId);
      const canMeet = (await getSolvedPuzzles(db, run.id)).includes(SCENE_PUZZLE[sceneId]);
      // The ID card is only reported in saves, so the server cannot check it at this moment.
      if (!canMeet || !isChoiceUnlocked(choiceId, await getChoices(db, run.id), true)) {
        throw new ApiError(422, 'That choice is not available yet.');
      }
      await insertChoice(db, run.id, sceneId, choiceId);
      return { choiceId: (await getChoices(db, run.id))[sceneId] };
    },

    finishRun(userId, runId, result) {
      return transaction(db, async (tx) => {
        await lockPlayer(tx, userId); // a second "finish" for the same run waits, then finds it already finished
        const run = await getOwnActiveRun(tx, userId, runId);
        await assertBelievable(tx, run, {
          minutesElapsed: result.escapeMinutes,
          collectibles: result.collectibles,
          exit: result.exit,
        });
        const now = Date.now();
        const endingId = decideEnding(result.exit, await getChoices(tx, run.id), result.escapeMinutes);
        await tx
          .update(runs)
          .set({ status: 'finished', endingId, escapeMinutes: Math.floor(result.escapeMinutes), batteryLeft: result.batteryLeft, finishedAt: now })
          .where(eq(runs.id, run.id));
        if (result.collectibles.length > 0) {
          await tx.insert(runCollectibles).values(result.collectibles.map((collectibleId) => ({ runId: run.id, collectibleId })));
        }
        if (result.exit === 'clock_tower' && result.finalChoice) {
          await insertChoice(tx, run.id, 'clock_terminal', result.finalChoice);
        }
        await tx.delete(savedGames).where(eq(savedGames.runId, run.id));

        // A badge the player already has is skipped (onConflictDoNothing returns no row), so only new ones are kept.
        const newAchievements = [];
        for (const achievementId of await earnedAchievements(tx, userId, endingId, result)) {
          const added = await tx
            .insert(userAchievements)
            .values({ userId, achievementId, unlockedAt: now })
            .onConflictDoNothing()
            .returning({ id: userAchievements.achievementId });
          if (added.length > 0) newAchievements.push(achievementId);
        }
        return { endingId, newAchievements, ...(await getProgress(tx, userId)) };
      });
    },
  };
}
