import './index.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AINA_STOPS_CALLING, isAinaWaiting } from '../shared/storyRules.js';
import {
  endNight,
  gameState,
  notifyState,
  queueSms,
  resetRunState,
  subscribeState,
} from './game/state.js';
import {
  beginStoryRun,
  initSession,
  leaveRun,
  restoreLogin,
  resumeStoryRun,
  saveRun,
  submitEnding,
} from './services/session.js';
import { buildCampusWorld } from './world/campusBuilder.js';
import { createLightPool } from './world/lightPool.js';
import { createPlayerController } from './player.js';
import { createGuardsSystem } from './guards.js';
import { createPuzzleUI } from './puzzles/puzzles.js';
import { createDialogueUI } from './ui/dialogue.js';
import { createHudUI } from './ui/hud.js';
import { audio } from './utils/audio.js';
import { blockPullToRefresh, isTouchDevice } from './utils/touch.js';

blockPullToRefresh();

const appEl = document.getElementById('app');

// Isolated WebGL viewport container
const viewportEl = document.createElement('div');
viewportEl.id = 'viewport';
viewportEl.className = 'fixed inset-0 z-10';
appEl.appendChild(viewportEl);

// Detect software WebGL (SwiftShader / llvmpipe / WARP) using renderer string
const isSoftwareGl = (() => {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isTouchDevice ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // tick() redraws the shadows every second frame
viewportEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  620
);

// Procedural Studio PMREM Environment Map
const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
pmremGenerator.dispose();

// Build 300m Night Campus
const worldData = buildCampusWorld(scene, renderer);

// UI & Puzzle Layers
const puzzles = createPuzzleUI(appEl);
const dialogue = createDialogueUI(appEl);

let player = null;
const guardsSystem = createGuardsSystem(scene, worldData, {
  onCaughtRespawn: () => player?.respawnAtCheckpoint(),
  onMeetPakMat: () => dialogue.open('pak_mat', { caught: true }),
});

// Created after the world and the Phantom, so it finds all of their lights
const NEAREST_LIGHTS = 10;
const updateLightPool = createLightPool(scene, NEAREST_LIGHTS);
const CAMPUS_CENTRE = new THREE.Vector3(0, 5, -34);

let isStarting = false;

/** Runs a start action once, even if the button is clicked twice. */
async function enterGame(prepare) {
  if (isStarting) return;
  isStarting = true;
  try {
    const { position, openPrologue } = await prepare();
    for (const bike of worldData.bikes) {
      bike.position.copy(bike.home);
      bike.mesh.rotation.y = 0;
    }
    if (worldData.doors) {
      for (const door of worldData.doors.values()) {
        door.isOpen = false;
        door.currentAngle = 0;
        door.targetAngle = 0;
        door.pivot.rotation.y = 0;
        door.collider.enabled = true;
      }
    }
    guardsSystem.resetThreats();
    player.respawnAtCheckpoint();
    if (position) player.placeAt(position);
    gameState.screen = 'playing';
    notifyState();
    if (openPrologue) puzzles.openModal('prologue');
  } finally {
    isStarting = false;
  }
}

const startGame = (mode) =>
  enterGame(async () => {
    if (mode === 'story') {
      await beginStoryRun();
      return { openPrologue: true };
    }
    resetRunState('freeroam');
    return {};
  });

const continueGame = () => enterGame(async () => ({ position: await resumeStoryRun() }));

const hud = createHudUI(appEl, worldData, {
  onStartGame: startGame,
  onContinueGame: continueGame,
  onQuitToTitle: async () => {
    if (document.pointerLockElement) document.exitPointerLock();
    await leaveRun();
    gameState.paused = false;
    gameState.activeModal = null;
    gameState.screen = 'title';
    notifyState();
  },
  onToggleMode: async () => {
    if (gameState.mode === 'story') {
      await leaveRun();
      gameState.mode = 'freeroam';
      gameState.choices = {}; // choices only matter in Story Mode
      gameState.labDoorUnlocked = true;
      gameState.serverDoorUnlocked = true;
      gameState.powerRestored = true;
      gameState.hasKeycard = true;
      gameState.bannerMessage = 'Switched to Free Roam: all campus doors and gates are open!';
      notifyState();
    } else if (gameState.savedGame) {
      await continueGame();
    } else {
      await startGame('story');
    }
  },
  onCycleCamera: () => player?.cycleCameraMode(),
  onMobileMove: (x, y) => player?.setMobileMove(x, y),
  onMobileRun: (on) => player?.setMobileRun(on),
  isMobileRunOn: () => Boolean(player?.isMobileRunOn()),
  onMobileInteract: () => player?.tryInteract(),
  onMobileTorch: () => player?.toggleTorch(),
  onMobileJump: () => player?.triggerJump(),
  onMobileBike: () => player?.toggleBicycle(),
  onAnswerCall: () => player?.answerCall(),
  onBreathPulse: () => player?.attemptBreathPulse(),
  onExitHide: () => player?.exitHidingSpot(false),
});

player = createPlayerController(scene, camera, renderer.domElement, worldData, {
  openModal: (modalName, payload) => puzzles.openModal(modalName, payload),
  closeModal: () => (gameState.activeModal === 'dialogue' ? dialogue.close() : puzzles.closeModal()),
  openDialogue: (sceneId) => dialogue.open(sceneId),
});

initSession({ getPlayerPosition: () => player.playerGroup.position.toArray() });

if (!isSoftwareGl) {
  renderer.compile(scene, camera);
}

const AUTOSAVE_SECONDS = 20;
let autosaveAccum = 0;

// Update the UI, save after every story milestone and submit endings
let lastMilestone = '';
let lastScreen = gameState.screen;
subscribeState(() => {
  puzzles.render();
  dialogue.render();
  hud.syncUI();

  const milestone = [
    gameState.runId,
    gameState.labDoorUnlocked,
    gameState.powerRestored,
    gameState.serverDoorUnlocked,
    gameState.hasKeycard,
    gameState.powerBankCollected,
    gameState.collectibles.length,
    gameState.usedChargerIds.length,
  ].join('|');
  if (milestone !== lastMilestone) {
    lastMilestone = milestone;
    saveRun();
  }

  if (gameState.screen !== lastScreen) {
    lastScreen = gameState.screen;
    if (gameState.screen === 'ending') submitEnding();
  }
});

// Last save when the tab is closed or refreshed
window.addEventListener('pagehide', () => saveRun({ keepalive: true }));

// Handle Window Resize
function fitToWindow() {
  window.scrollTo(0, 0);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', fitToWindow);
// Phones report the final size only after the turning animation
window.addEventListener('orientationchange', () => window.setTimeout(fitToWindow, 400));

// Load saved account & progression, then run loading bar
async function bootstrap() {
  hud.syncUI();
  await restoreLogin();

  const stages = [
    [25, 'Generating 300m night campus...'],
    [55, 'Placing street lamps & 1998 artifacts...'],
    [82, 'Deploying security guard patrol routes...'],
    [100, 'Ready for night patrol'],
  ];

  for (const [pct, text] of stages) {
    hud.setLoadingProgress(pct, text);
    await new Promise((r) => window.setTimeout(r, 110));
  }

  gameState.screen = 'title';
  notifyState();
}

bootstrap();

// Frame loop with Software WebGL pacing
const clock = new THREE.Clock();
let frameId = 0;
let hudTickAccum = 0;
let drawShadows = true;

function afterDraw(cb) {
  const gl = renderer.getContext();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
    if (status === gl.UNSIGNALED) {
      frameId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      frameId = window.setTimeout(cb, 80);
    }
  };
  frameId = window.setTimeout(poll, 5);
}

function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  worldData.updateWorld(
    elapsed,
    camera,
    gameState.screen === 'playing' ? player.playerGroup.position : null
  );

  if (gameState.screen === 'playing') {
    const activePlay =
      !gameState.paused &&
      gameState.activeModal === null &&
      !gameState.isCaughtScreen;

    if (activePlay) {
      // 1 real second = 1 game minute
      gameState.minutesElapsed += dt;

      if (gameState.mode === 'story') {
        const { choices, minutesElapsed } = gameState;
        if (minutesElapsed >= AINA_STOPS_CALLING && gameState.labDoorUnlocked && !choices.aina_call) {
          if (queueSms('sms_missed_call', 'Aina', "You're not picking up. I'm going to assume you are asleep at home. Please be asleep at home.")) {
            audio.playSmsChime();
          }
        }
        if (isAinaWaiting(choices, minutesElapsed)) {
          if (queueSms('sms_aina_here', 'Aina', "I'm at the back fence. Headlights off. There is someone standing on the road behind me, so hurry.")) {
            audio.playSmsChime();
          }
        }
        if (gameState.minutesElapsed >= 240) {
          if (
            queueSms(
              'sms_4am',
              'Pak Mat (Security)',
              '4:00 AM — Two hours till dawn. Hurry out before the backup lockdown seals.'
            )
          ) {
            audio.playSmsChime();
          }
        }
        if (
          gameState.minutesElapsed >= 300 &&
          !gameState.triggeredPaIds.includes('pa_5am')
        ) {
          gameState.triggeredPaIds.push('pa_5am');
          audio.playStaticVoice();
          gameState.voiceSubtitle = 'Final hour... Main Gate locks at 6:00 AM.';
          notifyState();
        }
        if (gameState.minutesElapsed >= 360) {
          endNight('lockdown');
        }
      }

      if (gameState.torchOn && gameState.battery > 0) {
        gameState.battery = Math.max(0, gameState.battery - dt * 0.135);
        if (gameState.battery <= 0) {
          gameState.battery = 0;
          gameState.torchOn = false;
          gameState.bannerMessage = 'Phone battery hit 0%! Find the Power Bank near Lecture Hall or navigate in the dark.';
          notifyState();
        }
      }

      autosaveAccum += dt;
      if (autosaveAccum >= AUTOSAVE_SECONDS) {
        autosaveAccum = 0;
        saveRun();
      }

      hudTickAccum += dt;
      if (hudTickAccum >= 0.08) {
        hudTickAccum = 0;
        hud.syncUI();
      }
    }

    player.update(dt, elapsed);
    guardsSystem.update(
      dt,
      elapsed,
      player.playerGroup.position,
      player.getLookDirection()
    );
    hud.updateHideMiniGame();
    hud.updateWorldPrompt(player.getActiveInteractTarget(), camera, elapsed);
    hud.renderMinimap(
      player.playerGroup.position,
      player.playerGroup.rotation.y,
      guardsSystem.guards
    );
  } else {
    hud.updateWorldPrompt(null, camera, elapsed);
    // Cinematic slow orbiting camera over the night campus for Loading/Title/Ending
    player.playerGroup.visible = false;
    const angle = elapsed * 0.085;
    camera.position.set(
      Math.cos(angle) * 72,
      25 + Math.sin(elapsed * 0.18) * 3,
      -26 + Math.sin(angle) * 72
    );
    camera.lookAt(CAMPUS_CENTRE);
  }

  updateLightPool(gameState.screen === 'playing' ? player.playerGroup.position : CAMPUS_CENTRE);
  // Redrawing every shadow is a large part of each frame, and half as often looks the same
  if (drawShadows) renderer.shadowMap.needsUpdate = true;
  drawShadows = !drawShadows;
  renderer.render(scene, camera);

  if (isSoftwareGl) {
    afterDraw(tick);
  } else {
    frameId = window.requestAnimationFrame(tick);
  }
}

frameId = window.requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  window.cancelAnimationFrame(frameId);
  window.clearTimeout(frameId);
  player?.destroy();
  renderer.dispose();
});
