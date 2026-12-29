/**
 * Central game state module for Campus Escape UPM: After Dark.
 * Manages clock (12:00 AM - 6:00 AM), battery, collectibles, endings,
 * achievements, Story vs Free Roam mode, and player settings.
 */

import {
  ACHIEVEMENTS_META,
  COLLECTIBLE_DEFS,
  ENDINGS_META,
  GAME_LIMITS,
} from '../../shared/gameData.js';
import { decideEnding } from '../../shared/storyRules.js';

export { ACHIEVEMENTS_META, COLLECTIBLE_DEFS, ENDINGS_META };

const listeners = new Set();

export const gameState = {
  screen: 'loading', // loading | title | playing | ending
  mode: 'story', // story | freeroam
  paused: false,
  activeModal: null, // null | 'pc' | 'fuse' | 'keypad' | 'whiteboard' | 'endings' | 'achievements' | 'leaderboard' | 'login' | 'credits'

  // Clock & battery & stamina
  minutesElapsed: 0, // 0 = 12:00 AM, 360 = 6:00 AM (1 real sec = 1 game min)
  battery: 10, // %
  torchOn: true,
  stamina: 100, // 0..100
  exhausted: false,
  isRunning: false, // set by the player each frame
  powerBankCollected: false,
  usedChargerIds: [],
  isHiding: false,
  activeHideSpot: null,
  hideBpm: 80,
  hideCursor: 0.5,
  hideZoneStart: 0.38,
  hideZoneEnd: 0.62,
  hidePanic: 0,
  hideFeedback: null,
  hideFeedbackTone: 'calm', // 'calm' | 'miss' | 'warn'
  hideFeedbackNonce: 0,
  hideBeatPulse: 0,
  hideShakeNonce: 0,
  nearestThreatDist: 999,

  // Camera & bicycle
  cameraMode: 'chase', // chase | first | overhead
  onBicycle: false,
  activeBikeId: null,

  // Inventory & progress
  inventory: ['Phone Torch'],
  hasKeycard: false,
  collectibles: [], // array of collectible IDs
  labDoorUnlocked: false,
  powerRestored: false,
  serverDoorUnlocked: false,
  clockSecretOpen: false,
  voiceEventTriggered: false,

  // This game's random puzzles. The server sends new ones for every story run;
  // these are only what the title screen and Free Roam show before that.
  puzzles: {
    seed: 0,
    labCode: 'UPM',
    lockNumber: '1998',
    racks: [10, 5],
    wires: ['LIVE-A', 'AUX-B', 'HALL-C', 'EXIT-D'],
    terminals: ['HALL-C', 'EXIT-D', 'LIVE-A', 'AUX-B'],
  },

  // Guards, horror & checkpoint
  checkpoint: [-42, 0, -45], // Inside Ground-floor Computer Lab
  caughtExposure: 0, // 0..1.35s
  isCaughtScreen: false,
  caughtBy: 'Guard', // 'Guard' | '1998 Phantom'
  horrorIntensity: 0, // 0..1
  lastNoisePos: null,
  lastNoiseTime: 0,
  activeEnding: null,
  exit: null, // how the night ended: 'main_gate' | 'back_fence' | 'clock_tower' | 'lockdown'

  // Persistent meta
  unlockedEndings: [],
  unlockedAchievements: [],
  achievementToastQueue: [],
  user: null,
  savedGame: null, // the signed-in player's unfinished run, if any
  runId: null, // set while a signed-in player's story run is being recorded
  endingResult: null, // null | { status: 'saving' | 'saved' | 'error', message }

  // Settings
  settings: {
    volume: 0.75,
    sensitivity: 1.0,
    musicMuted: (() => {
      try {
        return typeof window !== 'undefined' && window.localStorage.getItem('upm_music_muted') === '1';
      } catch {
        return false;
      }
    })(),
  },

  // Ephemeral UI messages
  interactPrompt: null,
  bannerMessage: null,
  itemCallout: null,
  voiceSubtitle: null,

  // Storyline & Lore tracking (reset per run)
  choices: {}, // { sceneId: choiceId }, see shared/storyRules.js
  warnedExit: null, // the last exit warning shown, so a second press confirms it
  triggeredSmsIds: [],
  triggeredZoneIds: [],
  triggeredPaIds: [],
  discoveredClues: [],
  activeLoreId: null,
  activeNoticeId: null,
  activeNpcId: null,
  endingVariant: null, // null | 'submit' | 'purge'
  smsToast: null, // { id, sender, text, time, nonce }
  smsQueue: [],
};

export function subscribeState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyState() {
  for (const fn of listeners) {
    fn(gameState);
  }
}

export function formatClock(minutesElapsed) {
  const clamped = Math.max(0, Math.min(360, Math.floor(minutesElapsed)));
  const hr = Math.floor(clamped / 60);
  const min = clamped % 60;
  const displayHr = hr === 0 ? 12 : hr;
  return `${displayHr}:${min.toString().padStart(2, '0')} AM`;
}

export function resetRunState(mode = 'story') {
  gameState.mode = mode;
  gameState.runId = null;
  gameState.endingResult = null;
  gameState.paused = false;
  gameState.activeModal = null;
  gameState.minutesElapsed = 0;
  gameState.battery = 10;
  gameState.torchOn = true;
  gameState.stamina = 100;
  gameState.exhausted = false;
  gameState.isRunning = false;
  gameState.powerBankCollected = false;
  gameState.usedChargerIds = [];
  gameState.isHiding = false;
  gameState.activeHideSpot = null;
  gameState.hideShakeNonce = 0;
  gameState.hideBpm = 80;
  gameState.hideCursor = 0.5;
  gameState.hideZoneStart = 0.38;
  gameState.hideZoneEnd = 0.62;
  gameState.hidePanic = 0;
  gameState.hideFeedback = null;
  gameState.hideFeedbackTone = 'calm';
  gameState.hideFeedbackNonce = 0;
  gameState.hideBeatPulse = 0;
  gameState.nearestThreatDist = 999;
  gameState.onBicycle = false;
  gameState.activeBikeId = null;
  gameState.inventory = ['Phone Torch'];
  gameState.hasKeycard = mode === 'freeroam';
  gameState.collectibles = [];
  gameState.labDoorUnlocked = mode === 'freeroam';
  gameState.powerRestored = mode === 'freeroam';
  gameState.serverDoorUnlocked = mode === 'freeroam';
  gameState.clockSecretOpen = false;
  gameState.voiceEventTriggered = false;
  gameState.checkpoint = mode === 'freeroam' ? [-26, 0, -42] : [-42, 0, -45];
  gameState.caughtExposure = 0;
  gameState.isCaughtScreen = false;
  gameState.caughtBy = 'Guard';
  gameState.horrorIntensity = 0;
  gameState.lastNoisePos = null;
  gameState.lastNoiseTime = 0;
  gameState.activeEnding = null;
  gameState.exit = null;
  gameState.choices = {};
  gameState.warnedExit = null;
  gameState.interactPrompt = null;
  gameState.voiceSubtitle = null;
  gameState.triggeredSmsIds = [];
  gameState.triggeredZoneIds = [];
  gameState.triggeredPaIds = [];
  gameState.discoveredClues = [];
  gameState.activeLoreId = null;
  gameState.activeNoticeId = null;
  gameState.activeNpcId = null;
  gameState.endingVariant = null;
  gameState.smsToast = null;
  gameState.smsQueue = [];
  gameState.bannerMessage =
    mode === 'freeroam'
      ? 'Free Roam Mode: Explore all 300m of UPM campus freely.'
      : '12:00 AM — You woke up locked in the Computer Lab. Check the whiteboard & unlock the PC!';
  notifyState();
}

export function queueSms(id, sender, text) {
  if (gameState.triggeredSmsIds.includes(id)) return false;
  gameState.triggeredSmsIds.push(id);
  gameState.smsToast = {
    id,
    sender,
    text,
    time: formatClock(gameState.minutesElapsed),
    nonce: Date.now() + Math.random(),
  };
  notifyState();
  return true;
}

export function recordClue(clueId) {
  if (!gameState.discoveredClues.includes(clueId)) {
    gameState.discoveredClues.push(clueId);
  }
}

export function addItemToInventory(label) {
  if (!gameState.inventory.includes(label)) {
    gameState.inventory.push(label);
    notifyState();
  }
}

export function collectHiddenArtifact(id) {
  if (gameState.collectibles.includes(id)) return false;
  const def = COLLECTIBLE_DEFS.find((c) => c.id === id);
  gameState.collectibles.push(id);
  recordClue(id);
  const count = gameState.collectibles.length;
  gameState.itemCallout = {
    text: `Item found: ${def ? def.name : '1998 Relic'} (${count}/5)`,
    nonce: Date.now(),
  };

  if (count >= 5) {
    gameState.clockSecretOpen = true;
    gameState.bannerMessage =
      'All 5 items found! A secret chamber unlocked beneath the Clock Tower!';
    if (isGuestStoryRun()) unlockAchievementLocal('collector');
  }
  notifyState();
  return true;
}

export function unlockAchievementLocal(id) {
  if (gameState.unlockedAchievements.includes(id)) return false;
  gameState.unlockedAchievements.push(id);
  gameState.achievementToastQueue.push(id);
  notifyState();
  return true;
}

/** Signed-in runs get their unlocks from the server; Free Roam never unlocks anything. */
function isGuestStoryRun() {
  return gameState.mode === 'story' && !gameState.runId;
}

/** Ends the night. Which ending it becomes depends on the player's choices. */
export function endNight(exit) {
  if (gameState.screen === 'ending') return;
  const endingId = decideEnding(exit, gameState.choices, gameState.minutesElapsed);
  gameState.exit = exit;
  gameState.activeEnding = endingId;
  gameState.screen = 'ending';
  gameState.activeModal = null;
  gameState.paused = false;

  if (!isGuestStoryRun()) {
    notifyState();
    return;
  }

  if (!gameState.unlockedEndings.includes(endingId)) {
    gameState.unlockedEndings.push(endingId);
  }

  unlockAchievementLocal('night_owl');

  const isEscape =
    endingId === 'morning_light' ||
    endingId === 'who_was_that' ||
    endingId === 'the_lost_batch';

  if (isEscape && gameState.minutesElapsed < GAME_LIMITS.speedrunMinutes) {
    unlockAchievementLocal('speedrunner');
  }
  if (gameState.battery > GAME_LIMITS.batterySaverPercent) {
    unlockAchievementLocal('battery_saver');
  }
  if (gameState.collectibles.length >= 5) {
    unlockAchievementLocal('collector');
  }
  if (gameState.unlockedEndings.length >= 4) {
    unlockAchievementLocal('ending_hunter');
  }

  notifyState();
}
