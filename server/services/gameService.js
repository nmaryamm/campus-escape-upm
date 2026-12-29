import { COLLECTIBLE_DEFS, ENDINGS_META, GAME_LIMITS } from '../../shared/gameData.js';
import { SCENE_PUZZLE, decideEnding, isChoiceUnlocked } from '../../shared/storyRules.js';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { transaction } from '../db/database.js';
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

export function createGameService(db) {
  // ---------- Queries used in several places (all through Drizzle ORM) ----------

  /** The player's unfinished run, or undefined. */
  const findActiveRun = (userId) =>
    db.select().from(runs).where(and(eq(runs.userId, userId), eq(runs.status, 'active'))).get();

  const findSave = (runId) => db.select().from(savedGames).where(eq(savedGames.runId, runId)).get();

  /** Marks the player's unfinished run as abandoned and deletes its saved game. */
  function abandonActiveRuns(userId, now) {
    const activeRunIds = db.select({ id: runs.id }).from(runs).where(and(eq(runs.userId, userId), eq(runs.status, 'active')));
    db.delete(savedGames).where(inArray(savedGames.runId, activeRunIds)).run();
    db.update(runs)
      .set({ status: 'abandoned', finishedAt: now })
      .where(and(eq(runs.userId, userId), eq(runs.status, 'active')))
      .run();
  }

  /** Records a story choice. A conversation that was already answered keeps its first answer. */
  const insertChoice = (runId, sceneId, choiceId) =>
    db.insert(storyChoices).values({ runId, sceneId, choiceId }).onConflictDoNothing().run();

  const getUnlockedEndings = (userId) =>
    db
      .selectDistinct({ id: runs.endingId })
      .from(runs)
      .where(and(eq(runs.userId, userId), eq(runs.status, 'finished')))
      .all()
      .map((r) => r.id);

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
      .limit(15)
      .all();
  }

  function getOwnActiveRun(userId, runId) {
    const run = db.select().from(runs).where(and(eq(runs.id, runId), eq(runs.userId, userId), eq(runs.status, 'active'))).get();
    // Same answer for "does not exist" and "belongs to someone else".
    if (!run) throw new ApiError(404, 'This run is no longer active.');
    return run;
  }

  const getSolvedPuzzles = (runId) =>
    db
      .selectDistinct({ puzzleId: puzzleAttempts.puzzleId })
      .from(puzzleAttempts)
      .where(and(eq(puzzleAttempts.runId, runId), eq(puzzleAttempts.isCorrect, true)))
      .all()
      .map((r) => r.puzzleId);

  /** The run's choices as { sceneId: choiceId }. */
  const getChoices = (runId) =>
    Object.fromEntries(
      db.select().from(storyChoices).where(eq(storyChoices.runId, runId)).all().map((row) => [row.sceneId, row.choiceId])
    );

  const getProgress = (userId) => ({
    unlockedEndings: getUnlockedEndings(userId),
    unlockedAchievements: db
      .select({ id: userAchievements.achievementId })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId))
      .orderBy(userAchievements.unlockedAt)
      .all()
      .map((r) => r.id),
  });

  /** Rejects game results that could not have happened in a real run. */
  function assertBelievable(run, { minutesElapsed, collectibles, exit = null, hasKeycard = false }) {
    const solved = getSolvedPuzzles(run.id);
    const reject = () => {
      throw new ApiError(422, 'This result does not match your recorded progress.');
    };

    // The in-game clock runs at 1 minute per real second, and stops when paused.
    const realSeconds = (Date.now() - run.startedAt) / 1000;
    if (minutesElapsed > realSeconds + 5) reject();

    const save = findSave(run.id);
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

  function earnedAchievements(userId, endingId, result) {
    const earned = ['night_owl'];
    const escaped = ENDINGS_META[endingId].tone !== 'bad';
    if (escaped && result.escapeMinutes < GAME_LIMITS.speedrunMinutes) earned.push('speedrunner');
    if (result.batteryLeft > GAME_LIMITS.batterySaverPercent) earned.push('battery_saver');
    if (result.collectibles.length === COLLECTIBLE_DEFS.length) earned.push('collector');
    if (getUnlockedEndings(userId).length === Object.keys(ENDINGS_META).length) earned.push('ending_hunter');
    return earned;
  }

  return {
    getProgress,
    getLeaderboard,

    startRun(userId) {
      return transaction(db, () => {
        const now = Date.now();
        abandonActiveRuns(userId, now);
        const seed = newPuzzleSeed();
        const run = db.insert(runs).values({ userId, startedAt: now, puzzleSeed: seed }).returning({ id: runs.id }).get();
        return { runId: run.id, puzzles: describePuzzles(seed) };
      });
    },

    /** Puzzles for a game that is not recorded. The guest's browser keeps the seed. */
    createGuestPuzzles: () => describePuzzles(newPuzzleSeed()),

    /** Guests have no run: their answer is checked but nothing is stored. */
    attemptPuzzle(user, puzzleId, { runId, seed, answer }) {
      if (runId && !user) throw new ApiError(401, 'Please log in first.');
      const run = runId ? getOwnActiveRun(user.id, runId) : null;
      const result = checkPuzzle(puzzleId, answer, run ? run.puzzleSeed : seed);
      if (run) {
        db.insert(puzzleAttempts).values({ runId: run.id, puzzleId, isCorrect: result.correct, attemptedAt: Date.now() }).run();
      }
      return result;
    },

    getSave(userId) {
      const run = findActiveRun(userId);
      const save = run && findSave(run.id);
      if (!save) return null;
      return {
        runId: run.id,
        updatedAt: save.updatedAt,
        solvedPuzzles: getSolvedPuzzles(run.id),
        choices: getChoices(run.id),
        puzzles: describePuzzles(run.puzzleSeed),
        state: save.state, // the ORM turns the stored JSON text back into an object
      };
    },

    writeSave(userId, runId, state) {
      const run = getOwnActiveRun(userId, runId);
      assertBelievable(run, state);
      // Insert the saved game, or update it if this run already has one ("upsert").
      const updatedAt = Date.now();
      db.insert(savedGames)
        .values({ runId: run.id, state, updatedAt })
        .onConflictDoUpdate({ target: savedGames.runId, set: { state, updatedAt } })
        .run();
    },

    deleteSave(userId) {
      transaction(db, () => abandonActiveRuns(userId, Date.now()));
    },

    /** Each conversation can only be answered once. A repeat returns the first answer. */
    recordChoice(userId, runId, { sceneId, choiceId }) {
      const run = getOwnActiveRun(userId, runId);
      const canMeet = getSolvedPuzzles(run.id).includes(SCENE_PUZZLE[sceneId]);
      // The ID card is only reported in saves, so the server cannot check it at this moment.
      if (!canMeet || !isChoiceUnlocked(choiceId, getChoices(run.id), true)) {
        throw new ApiError(422, 'That choice is not available yet.');
      }
      insertChoice(run.id, sceneId, choiceId);
      return { choiceId: getChoices(run.id)[sceneId] };
    },

    finishRun(userId, runId, result) {
      return transaction(db, () => {
        const run = getOwnActiveRun(userId, runId);
        assertBelievable(run, {
          minutesElapsed: result.escapeMinutes,
          collectibles: result.collectibles,
          exit: result.exit,
        });
        const now = Date.now();
        const endingId = decideEnding(result.exit, getChoices(run.id), result.escapeMinutes);
        db.update(runs)
          .set({ status: 'finished', endingId, escapeMinutes: Math.floor(result.escapeMinutes), batteryLeft: result.batteryLeft, finishedAt: now })
          .where(eq(runs.id, run.id))
          .run();
        if (result.collectibles.length > 0) {
          db.insert(runCollectibles).values(result.collectibles.map((collectibleId) => ({ runId: run.id, collectibleId }))).run();
        }
        if (result.exit === 'clock_tower' && result.finalChoice) {
          insertChoice(run.id, 'clock_terminal', result.finalChoice);
        }
        db.delete(savedGames).where(eq(savedGames.runId, run.id)).run();

        // A badge the player already has is skipped (onConflictDoNothing), so only new ones are returned.
        const newAchievements = earnedAchievements(userId, endingId, result).filter(
          (achievementId) =>
            db.insert(userAchievements).values({ userId, achievementId, unlockedAt: now }).onConflictDoNothing().run().changes > 0
        );
        return { endingId, newAchievements, ...getProgress(userId) };
      });
    },
  };
}
