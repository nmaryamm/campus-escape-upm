/**
 * Connects the running game to the player's account: logging in, recording the
 * current run, autosaving, resuming and submitting the ending.
 *
 * Guests can play everything. They have no runId, so nothing is recorded.
 */
import { gameState, notifyState, resetRunState, unlockAchievementLocal } from '../game/state.js';
import * as api from './api.js';

let getPlayerPosition = () => [0, 0, 0];
let saveInFlight = null;
let saveAgain = false;

export function initSession(options) {
  getPlayerPosition = options.getPlayerPosition;
}

function clearAccount() {
  gameState.user = null;
  gameState.runId = null;
  gameState.savedGame = null;
  gameState.unlockedEndings = [];
  gameState.unlockedAchievements = [];
}

async function loadAccount(user) {
  const [progress, save] = await Promise.all([api.fetchProgress(), api.fetchSave()]);
  gameState.user = user;
  gameState.unlockedEndings = progress.unlockedEndings;
  gameState.unlockedAchievements = progress.unlockedAchievements;
  gameState.savedGame = save;
}

/** Restores the login after a page refresh. The game still opens if this fails. */
export async function restoreLogin() {
  try {
    const user = await api.fetchCurrentUser();
    if (user) await loadAccount(user);
  } catch (err) {
    console.warn('Continuing as guest:', err.message);
  }
}

export async function signIn(details) {
  await loadAccount(await api.login(details));
}

export async function signUp(details) {
  await loadAccount(await api.register(details));
}

export async function signOut() {
  await api.logout();
  clearAccount();
}

/** The run can no longer be recorded, but the player may keep playing. */
function detachRun(err) {
  gameState.runId = null;
  if (err.status === 401) {
    clearAccount();
    gameState.bannerMessage = 'You were logged out, so this run is no longer being saved.';
  } else {
    gameState.bannerMessage = 'This run was replaced by a newer one and is no longer being saved.';
  }
  notifyState();
}

const isRunLost = (err) => err.status === 401 || err.status === 404;

// ---------- Starting and resuming ----------

/** Throws if the server cannot be reached, because it creates the puzzles. */
export async function beginStoryRun() {
  await waitForSaves();
  let runId = null;
  let puzzles = null;
  let warning = null;
  if (gameState.user) {
    try {
      ({ runId, puzzles } = await api.startRun());
      gameState.savedGame = null;
    } catch (err) {
      if (err.status === 401) clearAccount();
      warning = `${err.message} This run will not be saved.`;
    }
  }
  puzzles ??= await api.createGuestPuzzles();
  resetRunState('story');
  gameState.puzzles = puzzles;
  gameState.runId = runId;
  if (warning) gameState.bannerMessage = warning;
}

/** Returns the position to resume from. Throws if the save cannot be loaded. */
export async function resumeStoryRun() {
  const save = await api.fetchSave();
  if (!save) {
    gameState.savedGame = null;
    throw new api.ApiError(404, 'There is no saved game to continue.');
  }
  resetRunState('story');
  const { position, ...saved } = save.state;
  Object.assign(gameState, saved);
  gameState.runId = save.runId;
  gameState.choices = save.choices;
  gameState.puzzles = save.puzzles;
  // Doors follow the puzzles the server saw being solved, not the save itself.
  gameState.labDoorUnlocked = save.solvedPuzzles.includes('lab_pc');
  gameState.powerRestored = save.solvedPuzzles.includes('fuse_box');
  gameState.serverDoorUnlocked = save.solvedPuzzles.includes('server_keypad');
  gameState.clockSecretOpen = gameState.collectibles.length >= 5;
  if (gameState.labDoorUnlocked) gameState.inventory.push('Lab Override Log');
  if (gameState.hasKeycard) gameState.inventory.push('Main Gate Keycard');
  gameState.bannerMessage = 'Welcome back. Your night continues where you left it.';
  return position;
}

// ---------- Autosave ----------

function captureState() {
  const [x, y, z] = getPlayerPosition();
  return {
    minutesElapsed: Math.min(360, gameState.minutesElapsed),
    battery: gameState.battery,
    torchOn: gameState.torchOn,
    powerBankCollected: gameState.powerBankCollected,
    hasKeycard: gameState.hasKeycard,
    voiceEventTriggered: gameState.voiceEventTriggered,
    collectibles: gameState.collectibles,
    position: [x, Math.max(0, y), z],
    checkpoint: gameState.checkpoint,
    triggeredSmsIds: gameState.triggeredSmsIds,
    triggeredZoneIds: gameState.triggeredZoneIds,
    triggeredPaIds: gameState.triggeredPaIds,
    discoveredClues: gameState.discoveredClues,
    usedChargerIds: gameState.usedChargerIds,
  };
}

/** Saves now. Only one save runs at a time; a newer one waits its turn. */
export function saveRun(options) {
  if (!gameState.runId || gameState.screen !== 'playing') return;
  if (saveInFlight) {
    saveAgain = true;
    return;
  }
  const runId = gameState.runId;
  saveInFlight = api
    .writeSave(runId, captureState(), options)
    .catch((err) => {
      if (isRunLost(err) && gameState.runId === runId) detachRun(err);
      else console.warn('Autosave failed:', err.message);
    })
    .finally(() => {
      saveInFlight = null;
      if (saveAgain) {
        saveAgain = false;
        saveRun();
      }
    });
}

async function waitForSaves() {
  while (saveInFlight) await saveInFlight;
}

/** Saves, then stops recording so the player can continue this run later. */
export async function leaveRun() {
  saveRun();
  await waitForSaves();
  gameState.runId = null;
  if (!gameState.user) return;
  try {
    gameState.savedGame = await api.fetchSave();
  } catch (err) {
    console.warn('Could not refresh the saved game:', err.message);
  }
}

// ---------- Puzzles, choices and endings ----------

export async function submitPuzzle(puzzleId, answer) {
  const runId = gameState.runId;
  try {
    return await api.attemptPuzzle(puzzleId, { runId, seed: gameState.puzzles.seed, answer });
  } catch (err) {
    if (runId && isRunLost(err)) {
      detachRun(err);
      return submitPuzzle(puzzleId, answer); // carry on as an unrecorded run
    }
    return { correct: false, message: err.message };
  }
}

/** Returns the choice that was recorded, or an error the player can retry. */
export async function submitChoice(sceneId, choiceId) {
  const runId = gameState.runId;
  if (!runId) return { choiceId };
  try {
    return await api.recordChoice(runId, sceneId, choiceId);
  } catch (err) {
    if (!isRunLost(err)) return { error: err.message };
    detachRun(err);
    return { choiceId }; // carry on as an unrecorded run
  }
}

export async function submitEnding() {
  const runId = gameState.runId;
  if (!runId) return;
  gameState.endingResult = { status: 'saving' };
  notifyState();
  const result = {
    exit: gameState.exit,
    escapeMinutes: Math.min(360, gameState.minutesElapsed),
    batteryLeft: Math.max(0, gameState.battery),
    collectibles: gameState.collectibles,
    finalChoice: gameState.endingVariant,
  };
  await waitForSaves();
  try {
    const progress = await api.finishRun(runId, result);
    gameState.unlockedEndings = progress.unlockedEndings;
    progress.newAchievements.forEach(unlockAchievementLocal);
    gameState.savedGame = null;
    if (gameState.runId === runId) {
      gameState.runId = null;
      gameState.endingResult = { status: 'saved' };
    }
  } catch (err) {
    if (gameState.runId === runId) gameState.endingResult = { status: 'error', message: err.message };
  }
  notifyState();
}
