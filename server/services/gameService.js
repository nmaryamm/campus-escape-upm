import { COLLECTIBLE_DEFS, ENDINGS_META, GAME_LIMITS } from '../../shared/gameData.js';
import { SCENE_PUZZLE, decideEnding, isChoiceUnlocked } from '../../shared/storyRules.js';
import { transaction } from '../db/database.js';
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
  const sql = {
    insertRun: db.prepare('INSERT INTO runs (user_id, started_at, puzzle_seed) VALUES (?, ?, ?) RETURNING id'),
    activeRun: db.prepare(`SELECT * FROM runs WHERE user_id = ? AND status = 'active'`),
    ownActiveRun: db.prepare(`SELECT * FROM runs WHERE id = ? AND user_id = ? AND status = 'active'`),
    abandonRuns: db.prepare(`
      UPDATE runs SET status = 'abandoned', finished_at = ? WHERE user_id = ? AND status = 'active'`),
    finishRun: db.prepare(`
      UPDATE runs
      SET status = 'finished', ending_id = ?, escape_minutes = ?, battery_left = ?, finished_at = ?
      WHERE id = ?`),

    insertAttempt: db.prepare(
      'INSERT INTO puzzle_attempts (run_id, puzzle_id, is_correct, attempted_at) VALUES (?, ?, ?, ?)'
    ),
    solvedPuzzles: db.prepare(
      'SELECT DISTINCT puzzle_id FROM puzzle_attempts WHERE run_id = ? AND is_correct = 1'
    ),
    insertCollectible: db.prepare('INSERT INTO run_collectibles (run_id, collectible_id) VALUES (?, ?)'),
    insertChoice: db.prepare(`
      INSERT INTO story_choices (run_id, scene_id, choice_id) VALUES (?, ?, ?)
      ON CONFLICT DO NOTHING`),
    choices: db.prepare('SELECT scene_id, choice_id FROM story_choices WHERE run_id = ?'),

    upsertSave: db.prepare(`
      INSERT INTO saved_games (run_id, state, updated_at) VALUES (?, ?, ?)
      ON CONFLICT (run_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`),
    findSave: db.prepare('SELECT state, updated_at FROM saved_games WHERE run_id = ?'),
    deleteSave: db.prepare('DELETE FROM saved_games WHERE run_id = ?'),
    deleteUserSaves: db.prepare(
      'DELETE FROM saved_games WHERE run_id IN (SELECT id FROM runs WHERE user_id = ?)'
    ),

    unlockedEndings: db.prepare(
      `SELECT DISTINCT ending_id AS id FROM runs WHERE user_id = ? AND status = 'finished'`
    ),
    unlockedAchievements: db.prepare(
      'SELECT achievement_id AS id FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at'
    ),
    insertAchievement: db.prepare(`
      INSERT INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)
      ON CONFLICT DO NOTHING`),

    // Each player's single best escape.
    leaderboard: db.prepare(`
      WITH ranked AS (
        SELECT r.*, ROW_NUMBER() OVER (
                 PARTITION BY r.user_id ORDER BY r.escape_minutes, r.battery_left DESC, r.id) AS place
        FROM runs r
        JOIN endings e ON e.id = r.ending_id
        WHERE r.status = 'finished' AND e.is_escape = 1)
      SELECT ranked.id AS runId, u.username AS playerName, e.title AS endingTitle,
             ranked.escape_minutes AS escapeMinutes, ranked.battery_left AS batteryLeft,
             (SELECT COUNT(*) FROM run_collectibles c WHERE c.run_id = ranked.id) AS collectiblesCount,
             ranked.finished_at AS finishedAt
      FROM ranked
      JOIN users u ON u.id = ranked.user_id
      JOIN endings e ON e.id = ranked.ending_id
      WHERE ranked.place = 1 AND u.is_active = 1
      ORDER BY ranked.escape_minutes, ranked.battery_left DESC, ranked.id
      LIMIT 15`),
  };

  function getOwnActiveRun(userId, runId) {
    const run = sql.ownActiveRun.get(runId, userId);
    // Same answer for "does not exist" and "belongs to someone else".
    if (!run) throw new ApiError(404, 'This run is no longer active.');
    return run;
  }

  const getSolvedPuzzles = (runId) => sql.solvedPuzzles.all(runId).map((r) => r.puzzle_id);

  /** The run's choices as { sceneId: choiceId }. */
  const getChoices = (runId) =>
    Object.fromEntries(sql.choices.all(runId).map((row) => [row.scene_id, row.choice_id]));

  const getProgress = (userId) => ({
    unlockedEndings: sql.unlockedEndings.all(userId).map((r) => r.id),
    unlockedAchievements: sql.unlockedAchievements.all(userId).map((r) => r.id),
  });

  /** Rejects game results that could not have happened in a real run. */
  function assertBelievable(run, { minutesElapsed, collectibles, exit = null, hasKeycard = false }) {
    const solved = getSolvedPuzzles(run.id);
    const reject = () => {
      throw new ApiError(422, 'This result does not match your recorded progress.');
    };

    // The in-game clock runs at 1 minute per real second, and stops when paused.
    const realSeconds = (Date.now() - run.started_at) / 1000;
    if (minutesElapsed > realSeconds + 5) reject();

    const save = sql.findSave.get(run.id);
    if (save && minutesElapsed < JSON.parse(save.state).minutesElapsed - 1) reject();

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
    if (sql.unlockedEndings.all(userId).length === Object.keys(ENDINGS_META).length) earned.push('ending_hunter');
    return earned;
  }

  return {
    getProgress,
    getLeaderboard: () => sql.leaderboard.all(),

    startRun(userId) {
      return transaction(db, () => {
        const now = Date.now();
        sql.deleteUserSaves.run(userId);
        sql.abandonRuns.run(now, userId);
        const seed = newPuzzleSeed();
        return { runId: sql.insertRun.get(userId, now, seed).id, puzzles: describePuzzles(seed) };
      });
    },

    /** Puzzles for a game that is not recorded. The guest's browser keeps the seed. */
    createGuestPuzzles: () => describePuzzles(newPuzzleSeed()),

    /** Guests have no run: their answer is checked but nothing is stored. */
    attemptPuzzle(user, puzzleId, { runId, seed, answer }) {
      if (runId && !user) throw new ApiError(401, 'Please log in first.');
      const run = runId ? getOwnActiveRun(user.id, runId) : null;
      const result = checkPuzzle(puzzleId, answer, run ? run.puzzle_seed : seed);
      if (run) sql.insertAttempt.run(run.id, puzzleId, result.correct ? 1 : 0, Date.now());
      return result;
    },

    getSave(userId) {
      const run = sql.activeRun.get(userId);
      const save = run && sql.findSave.get(run.id);
      if (!save) return null;
      return {
        runId: run.id,
        updatedAt: save.updated_at,
        solvedPuzzles: getSolvedPuzzles(run.id),
        choices: getChoices(run.id),
        puzzles: describePuzzles(run.puzzle_seed),
        state: JSON.parse(save.state),
      };
    },

    writeSave(userId, runId, state) {
      const run = getOwnActiveRun(userId, runId);
      assertBelievable(run, state);
      sql.upsertSave.run(run.id, JSON.stringify(state), Date.now());
    },

    deleteSave(userId) {
      transaction(db, () => {
        sql.deleteUserSaves.run(userId);
        sql.abandonRuns.run(Date.now(), userId);
      });
    },

    /** Each conversation can only be answered once. A repeat returns the first answer. */
    recordChoice(userId, runId, { sceneId, choiceId }) {
      const run = getOwnActiveRun(userId, runId);
      const canMeet = getSolvedPuzzles(run.id).includes(SCENE_PUZZLE[sceneId]);
      // The ID card is only reported in saves, so the server cannot check it at this moment.
      if (!canMeet || !isChoiceUnlocked(choiceId, getChoices(run.id), true)) {
        throw new ApiError(422, 'That choice is not available yet.');
      }
      sql.insertChoice.run(run.id, sceneId, choiceId);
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
        sql.finishRun.run(endingId, Math.floor(result.escapeMinutes), result.batteryLeft, now, run.id);
        for (const id of result.collectibles) sql.insertCollectible.run(run.id, id);
        if (result.exit === 'clock_tower' && result.finalChoice) {
          sql.insertChoice.run(run.id, 'clock_terminal', result.finalChoice);
        }
        sql.deleteSave.run(run.id);

        const newAchievements = earnedAchievements(userId, endingId, result).filter(
          (id) => sql.insertAchievement.run(userId, id, now).changes > 0
        );
        return { endingId, newAchievements, ...getProgress(userId) };
      });
    },
  };
}
