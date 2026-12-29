import { Vector3 } from 'three';
import {
  ACHIEVEMENTS_META,
  COLLECTIBLE_DEFS,
  ENDINGS_META,
  formatClock,
  gameState,
  notifyState,
} from '../game/state.js';
import { getAftermath, getSideObjectives, isSceneAvailable } from '../game/dialogues.js';
import { ENRICHED_ENDING_VARIANTS, TOTAL_STORY_CLUES } from '../game/story.js';
import {
  ACCOUNT_MESSAGES,
  EMAIL_PATTERN,
  USERNAME_PATTERN,
  checkNewPassword,
} from '../../shared/accountRules.js';
import { fetchLeaderboard } from '../services/api.js';
import { signIn, signOut, signUp, submitEnding } from '../services/session.js';
import { audio } from '../utils/audio.js';
import { escapeHtml } from '../utils/html.js';
import { isAinaWaiting } from '../../shared/storyRules.js';
import { GAME_LIMITS } from '../../shared/gameData.js';

/** Removes keyboard keys such as "(E)" from a text, for players without a keyboard. */
const withoutKeys = (text) => text.replace(/\s*\([A-Z]\)/g, '').replace(/, E\)/g, ')');

const OBJECTIVE_SECONDS = 7; // how long a new objective stays open on a phone

const BATTERY_SEGMENTS = 10; // each one is 1.5% of the 15% maximum
const BATTERY_CRITICAL = 2; // at or below this the battery turns red and the screen edge glows

/** "1h 48m to dawn" (6:00 AM ends the night). */
function formatTimeToDawn(minutesElapsed) {
  const left = Math.max(0, GAME_LIMITS.maxMinutes - Math.floor(minutesElapsed));
  const h = Math.floor(left / 60);
  const m = left % 60;
  if (left === 0) return 'Dawn';
  return `${h ? `${h}h ` : ''}${h && !m ? '' : `${m}m `}to dawn`;
}

/** Names that fit on the small map. The expanded map shows the full names. */
const MINIMAP_SHORT_NAMES = {
  'FCS Lab': 'FCS',
  'Main Hall': 'Hall',
  'Lecture Hall': 'Lecture',
  Cafeteria: 'Cafe',
  'Sports Field': 'Field',
  'Main Gate': 'Gate',
};

/**
 * Full UI & HUD controller:
 * Loading Screen, Title Screen, In-Game HUD + Minimap + Mobile Touch Controls,
 * Pause Menu, Ending Screens (including Cliffhanger Phone Screen),
 * Achievement Toasts, and Endings/Achievements/Leaderboard/Login/Credits modals.
 */
export function createHudUI(container, worldData, callbacks) {
  const uiLayer = document.createElement('div');
  uiLayer.id = 'hud-layer';
  uiLayer.className = 'fixed inset-0 z-20 pointer-events-none';
  container.appendChild(uiLayer);

  uiLayer.innerHTML = `
    <!-- Low battery / torch off darkness vignette -->
    <div id="darkness-vignette" class="fixed inset-0 pointer-events-none hidden" style="background: radial-gradient(circle at center, rgba(3,6,14,0.32) 0%, rgba(2,4,10,0.88) 72%);"></div>

    <!-- Critical battery: the screen edge glows red (see .animate-battery-glow in index.css) -->
    <div id="battery-glow" class="animate-battery-glow fixed inset-0 pointer-events-none hidden" style="box-shadow: inset 0 0 140px rgba(190,18,60,0.5);"></div>

    <!-- Horror proximity crimson vignette -->
    <div id="horror-vignette" class="fixed inset-0 pointer-events-none" style="opacity: 0; background: radial-gradient(circle at center, rgba(127,29,29,0) 48%, rgba(127,29,29,0.72) 100%);"></div>

    <!-- PA Voice Glitch Overlay -->
    <div id="voice-glitch-layer" class="fixed inset-0 pointer-events-none hidden z-30">
      <div class="animate-glitch-slice absolute top-[18%] left-0 right-0 h-3 bg-cyan-400/25"></div>
      <div class="animate-glitch-slice absolute top-[46%] left-0 right-0 h-2 bg-rose-500/25"></div>
      <div class="animate-glitch-slice absolute top-[72%] left-0 right-0 h-4 bg-sky-300/20"></div>
      <div class="absolute bottom-28 left-1/2 -translate-x-1/2 rounded-xl border border-rose-500/60 bg-slate-950/95 px-5 py-3 text-center shadow-2xl">
        <div class="text-[10px] font-mono uppercase tracking-widest text-rose-400">Campus PA Speaker · Static</div>
        <div id="voice-subtitle-text" class="mt-0.5 font-mono text-base font-bold text-slate-100"></div>
      </div>
    </div>

    <!-- Caught Flash Overlay -->
    <div id="caught-flash" class="fixed inset-0 z-40 hidden items-center justify-center bg-rose-950/90 pointer-events-auto">
      <div class="rounded-2xl border-2 border-rose-500 bg-slate-950 px-8 py-6 text-center shadow-2xl max-w-md mx-4">
        <div id="caught-title" class="font-display text-4xl font-bold tracking-wider text-rose-400">CAUGHT!</div>
        <p id="caught-desc" class="mt-2 text-sm text-slate-200">A security guard caught you in their torchlight.</p>
        <p class="mt-1 font-mono text-xs text-slate-400">Returning to last checkpoint...</p>
      </div>
    </div>

    <!-- Achievement Toast -->
    <div id="achievement-toast" class="fixed top-20 right-4 z-50 hidden max-w-xs rounded-xl border border-amber-400/60 bg-slate-900 px-4 py-3 shadow-2xl pointer-events-none">
      <div class="flex items-center gap-3">
        <span id="toast-icon" class="text-2xl">🏆</span>
        <div>
          <div class="text-[10px] font-mono uppercase tracking-widest text-amber-400">Achievement Unlocked</div>
          <div id="toast-title" class="text-sm font-display font-bold text-slate-100"></div>
          <div id="toast-desc" class="text-xs text-slate-400"></div>
        </div>
      </div>
    </div>

    <!-- In-Game Active HUD -->
    <div id="gameplay-hud" class="fixed inset-0 hidden pointer-events-none">
      <!-- Top-Left: status card (clock, battery, stamina) and objective card -->
      <div id="hud-status" class="absolute top-[88px] sm:top-3 left-3 flex w-[300px] max-w-[calc(100vw-24px)] flex-col items-stretch gap-2.5 pointer-events-auto">
        <div id="hud-vitals" class="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/85 px-4 py-3.5 shadow-lg">
          <div class="flex items-baseline justify-between gap-3">
            <span id="hud-clock" class="font-mono text-[28px] font-bold leading-none text-slate-50">12:00 AM</span>
            <span id="hud-dawn" class="text-xs text-slate-300">6h to dawn</span>
          </div>
          <div id="hud-battery" class="flex items-center gap-2.5 text-slate-100">
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="3" width="10" height="19" rx="2"/><path d="M10 3V1.5h4V3"/></svg>
            <div id="hud-battery-bar" class="grid flex-1 grid-cols-10 gap-[3px]" aria-hidden="true">
              ${'<span class="block h-2.5 rounded-[2px] bg-slate-800"></span>'.repeat(BATTERY_SEGMENTS)}
            </div>
            <span id="hud-battery-text" class="min-w-[38px] text-right font-mono text-[13px] font-bold">10%</span>
          </div>
          <div id="hud-battery-status" class="flex items-center justify-between gap-3 text-xs text-slate-300">
            <span id="hud-battery-torch">Torch on</span>
            <span id="hud-battery-note"></span>
          </div>
          <div id="hud-stamina" class="flex items-center gap-2.5 text-emerald-400">
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>
            <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
              <div id="hud-stamina-fill" class="h-full rounded-full bg-current" style="width: 100%"></div>
            </div>
            <span id="hud-stamina-text" class="min-w-[64px] text-right text-xs text-slate-300">Rested</span>
          </div>
        </div>
        <div id="hud-objective-card" class="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-950/85 px-4 py-3.5 shadow-lg">
          <div class="flex items-center justify-between gap-3">
            <span id="hud-objective-step" class="font-mono text-xs font-bold uppercase tracking-[0.08em] text-sky-300">Current objective</span>
            <div class="flex items-center gap-3">
              <div id="hud-objective-pips" class="flex gap-1" aria-hidden="true">
                ${'<span class="block h-1 w-[18px] rounded-sm bg-slate-700"></span>'.repeat(5)}
              </div>
              <button id="btn-objective-toggle" class="font-mono text-[11px] text-slate-400 hover:text-slate-200">Hide</button>
            </div>
          </div>
          <p id="hud-objective-text" class="text-sm leading-snug text-slate-100"></p>
          <div id="hud-side-objectives" class="space-y-1 border-t border-slate-800 pt-2 text-xs leading-snug text-amber-300"></div>
        </div>
        <button id="btn-answer-call" class="hidden rounded-xl border border-emerald-400 bg-emerald-950 px-3.5 py-2 text-left text-xs font-semibold text-emerald-100 shadow-lg hover:bg-emerald-900">
          📞 Aina is calling. Answer (T)
        </button>
      </div>

      <!-- Top-Right Controls -->
      <div id="hud-buttons" class="absolute top-3 right-3 flex flex-wrap justify-end items-center gap-1.5 pointer-events-auto">
        <button id="btn-toggle-mode" class="rounded-full border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white shadow-lg">
          Story Mode
        </button>
        <button id="btn-cycle-camera" class="rounded-full border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white shadow-lg">
          Cam: Chase
        </button>
        <button id="btn-guide" class="rounded-full border border-sky-500/50 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:border-sky-400 hover:text-white shadow-lg">
          ? Guide (H)
        </button>
        <button id="btn-pause" class="rounded-full border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-white shadow-lg">
          Pause (Esc)
        </button>
      </div>

      <!-- Top-Center Story / Event Banner -->
      <div id="hud-banner" class="hidden absolute top-64 sm:top-48 xl:top-14 left-1/2 -translate-x-1/2 max-w-md w-[90vw] rounded-xl border border-sky-500/40 bg-slate-950/92 px-4 py-2 text-center text-xs font-medium text-slate-100 shadow-xl"></div>

      <!-- Item Found Pop Callout -->
      <div id="hud-item-callout" class="hidden absolute top-72 sm:top-24 left-1/2 rounded-xl border border-amber-400/70 bg-amber-950/95 px-5 py-2.5 font-display text-sm font-bold text-amber-200 shadow-2xl"></div>

      <!-- Guard Detection Warning Bar -->
      <div id="hud-detection-wrap" class="hidden absolute top-80 sm:top-28 left-1/2 -translate-x-1/2 w-56 rounded-lg border border-rose-500/60 bg-slate-950/95 p-2 text-center">
        <div class="text-[10px] font-mono uppercase tracking-widest text-rose-400">Guard Torchlight! Hide!</div>
        <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div id="hud-detection-bar" class="h-full bg-rose-500" style="width: 0%"></div>
        </div>
      </div>

      <!-- First-Person Crosshair -->
      <div id="fps-crosshair" class="hidden fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-slate-100/80"></div>

      <!-- Center-Bottom Interaction Prompt (fallback when target is behind camera) -->
      <div id="hud-interact-prompt" class="hidden absolute bottom-20 left-1/2 -translate-x-1/2 rounded-xl border border-sky-400/60 bg-slate-950/95 px-4 py-2 font-mono text-xs font-bold text-sky-200 shadow-xl"></div>

      <!-- World-Anchored Floating Interaction Keycap Prompt -->
      <div id="hud-world-prompt" class="hidden fixed top-0 left-0 z-20 pointer-events-none will-change-transform">
        <div id="world-prompt-pill" class="flex items-center gap-2 rounded-xl border border-sky-400/75 bg-slate-950/92 px-2.5 py-1.5 shadow-[0_6px_22px_rgba(2,6,23,0.85)] backdrop-blur-sm">
          <span id="world-prompt-key" class="flex h-6 min-w-6 items-center justify-center rounded-md border border-sky-300/70 bg-sky-400 px-1.5 font-mono text-xs font-extrabold leading-none text-slate-950 shadow-sm">E</span>
          <span id="world-prompt-label" class="whitespace-nowrap font-mono text-[11px] font-bold tracking-wide text-slate-100">Open Door</span>
        </div>
        <div id="world-prompt-caret" class="mx-auto -mt-1 h-2 w-2 rotate-45 border-r border-b border-sky-400/75 bg-slate-950/92"></div>
      </div>

      <!-- Hiding Locker/Booth Frame Overlay -->
      <div id="hide-frame-overlay" class="hidden fixed inset-0 pointer-events-none z-10" style="background: linear-gradient(90deg, rgba(2,6,23,0.92) 0%, rgba(2,6,23,0.42) 14%, rgba(2,6,23,0.08) 28%, rgba(2,6,23,0.08) 72%, rgba(2,6,23,0.42) 86%, rgba(2,6,23,0.92) 100%), repeating-linear-gradient(180deg, rgba(2,6,23,0.58) 0px, rgba(2,6,23,0.58) 5px, rgba(2,6,23,0) 5px, rgba(2,6,23,0) 36px);"></div>

      <!-- Hiding Heartbeat Management Panel -->
      <div id="hud-hide-panel" class="hidden absolute bottom-8 left-1/2 -translate-x-1/2 z-30 w-[320px] sm:w-[376px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-700/90 bg-slate-950/92 p-3.5 shadow-2xl pointer-events-auto">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div id="hide-heart-wrap" class="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-950/50 transition-transform duration-75">
              <svg id="hide-heart-svg" viewBox="0 0 24 24" class="h-5 w-5 text-emerald-400" fill="currentColor" aria-hidden="true">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
              </svg>
            </div>
            <div>
              <div class="flex items-baseline gap-1.5">
                <span id="hide-bpm-value" class="font-mono text-xl font-bold leading-none text-emerald-300">84</span>
                <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">BPM</span>
              </div>
              <div id="hide-threat-label" class="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-300">Quiet outside...</div>
            </div>
          </div>
          <div class="text-right">
            <div id="hide-feedback-text" class="font-mono text-[11px] font-semibold text-emerald-300">Steady breath</div>
            <div id="hide-torch-hint" class="hidden font-mono text-[10px] text-amber-300/90">F: Torch off calms faster</div>
          </div>
        </div>

        <!-- Horizontal Breath Rhythm Gauge -->
        <div class="relative mt-3 h-5 w-full overflow-hidden rounded-full border border-slate-700 bg-slate-900">
          <div id="hide-zone" class="absolute top-0 bottom-0 rounded-sm border-x border-emerald-300/80 bg-emerald-500/35" style="left: 38%; width: 24%;"></div>
          <div id="hide-cursor" class="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.95)]" style="left: 10%;"></div>
        </div>

        <!-- Panic Exposure Bar (shown when pulse is dangerously high) -->
        <div id="hide-panic-wrap" class="hidden mt-2">
          <div class="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-rose-300">
            <span>Heart racing too loud!</span>
            <span id="hide-panic-pct">0%</span>
          </div>
          <div class="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div id="hide-panic-bar" class="h-full bg-rose-500" style="width: 0%;"></div>
          </div>
        </div>

        <div class="mt-3 flex items-center gap-2">
          <button id="btn-hide-breathe" type="button" class="flex-1 rounded-xl bg-emerald-500 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-emerald-400 active:scale-[0.98] transition">
            Breathe (Space)
          </button>
          <button id="btn-hide-exit" type="button" class="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition">
            Exit (E)
          </button>
        </div>
      </div>

      <!-- Bottom-Left Stack: SMS, Inventory Chips & Quick Hints -->
      <div id="hud-messages" class="flex flex-col gap-1.5 absolute bottom-36 sm:bottom-3 left-3 max-w-[min(32rem,calc(100vw-200px))] pointer-events-none">
        <div id="hud-sms-toast" class="hidden w-[230px] sm:w-[330px] max-w-full rounded-2xl border border-amber-400/55 bg-slate-950/95 p-3 shadow-2xl">
          <div class="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
            <span id="sms-sender" class="font-bold text-amber-300">SMS</span>
            <span id="sms-time" class="text-slate-400">12:00 AM</span>
          </div>
          <p id="sms-text" class="mt-1 text-xs leading-snug text-slate-100"></p>
        </div>
        <div id="hud-inventory" class="hidden sm:flex flex-wrap gap-1.5"></div>
        <div id="keyboard-hint" class="hidden sm:block text-[11px] font-mono text-slate-300 bg-slate-950/90 px-2.5 py-1 rounded-lg border border-slate-800 w-fit">
          Click/Drag: Look · WASD: Move · E: Interact · F: Torch · B: Bike · V: Cam · H: Guide
        </div>
      </div>

      <!-- Bottom-Right Expandable Minimap Card -->
      <div id="minimap-card" class="absolute bottom-3 right-3 rounded-xl border border-slate-700 bg-slate-950/92 p-2 shadow-2xl pointer-events-auto">
        <div class="flex items-center justify-between gap-2 mb-1.5 px-1">
          <span class="text-[10px] font-mono uppercase tracking-wider text-slate-300">Campus Radar</span>
          <button id="btn-minimap-toggle" class="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-sky-300 hover:bg-slate-700">
            Expand
          </button>
        </div>
        <canvas id="minimap-canvas" width="148" height="148" class="block h-[148px] w-[148px] rounded-lg border border-slate-800 bg-[#070d1d]"></canvas>
      </div>

      <!-- Mobile Touch Controls -->
      <div id="mobile-controls" class="hidden fixed inset-0 pointer-events-none">
        <!-- Virtual Joystick -->
        <div id="touch-joystick-base" class="absolute bottom-5 left-5 h-28 w-28 rounded-full border-2 border-slate-600/80 bg-slate-950/75 pointer-events-auto touch-none flex items-center justify-center">
          <div id="touch-joystick-knob" class="h-11 w-11 rounded-full border border-sky-300 bg-sky-500/70"></div>
        </div>
        <!-- Mobile Action Buttons -->
        <div id="mob-actions" class="absolute bottom-3 right-3 grid grid-cols-2 gap-2 pointer-events-auto">
          <button id="mob-run" type="button" aria-pressed="false" class="col-span-2 rounded-xl border px-3 py-2.5 font-mono text-xs font-bold">Run</button>
          <button id="mob-interact" class="rounded-xl border border-sky-400/60 bg-slate-950/90 px-3 py-2.5 font-mono text-xs font-bold text-sky-200">Interact</button>
          <button id="mob-torch" class="rounded-xl border border-amber-400/60 bg-slate-950/90 px-3 py-2.5 font-mono text-xs font-bold text-amber-200">Torch</button>
          <button id="mob-jump" class="rounded-xl border border-slate-600 bg-slate-950/90 px-3 py-2.5 font-mono text-xs font-bold text-slate-200">Jump</button>
          <button id="mob-bike" class="rounded-xl border border-emerald-400/60 bg-slate-950/90 px-3 py-2.5 font-mono text-xs font-bold text-emerald-200">Bike</button>
        </div>
      </div>
    </div>

    <!-- Dynamic Fullscreen Overlay Root (Loading, Title, Pause, Ending, Meta Modals) -->
    <div id="screen-overlay" class="fixed inset-0 z-30 hidden pointer-events-auto"></div>
  `;

  // Cached element refs
  const darknessEl = uiLayer.querySelector('#darkness-vignette');
  const horrorEl = uiLayer.querySelector('#horror-vignette');
  const voiceLayer = uiLayer.querySelector('#voice-glitch-layer');
  const sideObjectivesEl = uiLayer.querySelector('#hud-side-objectives');
  const answerCallBtn = uiLayer.querySelector('#btn-answer-call');
  const voiceSubEl = uiLayer.querySelector('#voice-subtitle-text');
  const caughtFlash = uiLayer.querySelector('#caught-flash');
  const caughtTitleEl = uiLayer.querySelector('#caught-title');
  const caughtDescEl = uiLayer.querySelector('#caught-desc');
  const toastEl = uiLayer.querySelector('#achievement-toast');
  const toastIcon = uiLayer.querySelector('#toast-icon');
  const toastTitle = uiLayer.querySelector('#toast-title');
  const toastDesc = uiLayer.querySelector('#toast-desc');

  const gameplayHud = uiLayer.querySelector('#gameplay-hud');
  const clockEl = uiLayer.querySelector('#hud-clock');
  const dawnEl = uiLayer.querySelector('#hud-dawn');
  const batteryEl = uiLayer.querySelector('#hud-battery');
  const batterySegments = [...uiLayer.querySelectorAll('#hud-battery-bar > span')];
  const batteryTextEl = uiLayer.querySelector('#hud-battery-text');
  const batteryTorchEl = uiLayer.querySelector('#hud-battery-torch');
  const batteryNoteEl = uiLayer.querySelector('#hud-battery-note');
  const batteryGlowEl = uiLayer.querySelector('#battery-glow');
  const staminaEl = uiLayer.querySelector('#hud-stamina');
  const staminaFillEl = uiLayer.querySelector('#hud-stamina-fill');
  const staminaTextEl = uiLayer.querySelector('#hud-stamina-text');
  const objectiveStepEl = uiLayer.querySelector('#hud-objective-step');
  const objectivePipsEl = uiLayer.querySelector('#hud-objective-pips');
  const objectivePips = [...objectivePipsEl.children];
  const objectiveTextEl = uiLayer.querySelector('#hud-objective-text');
  const btnObjectiveToggle = uiLayer.querySelector('#btn-objective-toggle');
  const btnToggleMode = uiLayer.querySelector('#btn-toggle-mode');
  const btnCycleCam = uiLayer.querySelector('#btn-cycle-camera');
  const btnGuide = uiLayer.querySelector('#btn-guide');
  const btnPause = uiLayer.querySelector('#btn-pause');
  const bannerEl = uiLayer.querySelector('#hud-banner');
  const itemCalloutEl = uiLayer.querySelector('#hud-item-callout');
  const detectionWrap = uiLayer.querySelector('#hud-detection-wrap');
  const detectionBar = uiLayer.querySelector('#hud-detection-bar');
  const fpsCrosshair = uiLayer.querySelector('#fps-crosshair');
  const interactPromptEl = uiLayer.querySelector('#hud-interact-prompt');
  const worldPromptEl = uiLayer.querySelector('#hud-world-prompt');
  const worldPromptPillEl = uiLayer.querySelector('#world-prompt-pill');
  const worldPromptKeyEl = uiLayer.querySelector('#world-prompt-key');
  const worldPromptLabelEl = uiLayer.querySelector('#world-prompt-label');
  const worldPromptCaretEl = uiLayer.querySelector('#world-prompt-caret');
  const hideFrameEl = uiLayer.querySelector('#hide-frame-overlay');
  const hidePanelEl = uiLayer.querySelector('#hud-hide-panel');
  const hideHeartWrapEl = uiLayer.querySelector('#hide-heart-wrap');
  const hideHeartSvgEl = uiLayer.querySelector('#hide-heart-svg');
  const hideBpmValueEl = uiLayer.querySelector('#hide-bpm-value');
  const hideThreatLabelEl = uiLayer.querySelector('#hide-threat-label');
  const hideFeedbackEl = uiLayer.querySelector('#hide-feedback-text');
  const hideTorchHintEl = uiLayer.querySelector('#hide-torch-hint');
  const hideZoneEl = uiLayer.querySelector('#hide-zone');
  const hideCursorEl = uiLayer.querySelector('#hide-cursor');
  const hidePanicWrapEl = uiLayer.querySelector('#hide-panic-wrap');
  const hidePanicBarEl = uiLayer.querySelector('#hide-panic-bar');
  const hidePanicPctEl = uiLayer.querySelector('#hide-panic-pct');
  const btnHideBreathe = uiLayer.querySelector('#btn-hide-breathe');
  const btnHideExit = uiLayer.querySelector('#btn-hide-exit');
  const inventoryEl = uiLayer.querySelector('#hud-inventory');
  const smsToastEl = uiLayer.querySelector('#hud-sms-toast');
  const smsSenderEl = uiLayer.querySelector('#sms-sender');
  const smsTimeEl = uiLayer.querySelector('#sms-time');
  const smsTextEl = uiLayer.querySelector('#sms-text');
  const minimapCanvas = uiLayer.querySelector('#minimap-canvas');
  const btnMinimapToggle = uiLayer.querySelector('#btn-minimap-toggle');
  const mobileControlsEl = uiLayer.querySelector('#mobile-controls');
  const keyboardHintEl = uiLayer.querySelector('#keyboard-hint');
  const screenOverlay = uiLayer.querySelector('#screen-overlay');

  let minimapExpanded = false;
  let objectiveCollapsed = false;
  let objectiveTimeout = 0;
  let lastObjective = '';
  let lastCalloutNonce = 0;
  let calloutTimeout = 0;
  let lastSmsNonce = 0;
  let smsTimeout = 0;
  let voiceTimeout = 0;
  let bannerTimeout = 0;
  let lastVoiceShown = null;
  let lastInventorySig = '';
  let lastSideSig = null;
  let lastBannerText = null;
  let lastWorldPromptSig = '';
  const projectVec = new Vector3();
  let toastActive = false;
  let loadingProgress = 0;
  let loadingLabel = 'Building 300m night campus...';

  const isTouchPreferred =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 860);
  let forceMobileControls = isTouchPreferred;

  // Bind static HUD button handlers
  btnToggleMode?.addEventListener('click', () => {
    callbacks.onToggleMode().catch((err) => {
      gameState.bannerMessage = err.message;
      notifyState();
    });
  });

  btnCycleCam?.addEventListener('click', () => {
    callbacks.onCycleCamera();
  });

  btnGuide?.addEventListener('click', () => {
    if (document.pointerLockElement) document.exitPointerLock();
    gameState.activeModal = gameState.activeModal === 'guide' ? null : 'guide';
    notifyState();
  });

  function setObjectiveCollapsed(collapsed) {
    window.clearTimeout(objectiveTimeout);
    objectiveCollapsed = collapsed;
    if (objectiveTextEl) objectiveTextEl.classList.toggle('hidden', objectiveCollapsed);
    if (btnObjectiveToggle) btnObjectiveToggle.textContent = objectiveCollapsed ? 'Show' : 'Hide';
  }
  btnObjectiveToggle?.addEventListener('click', () => {
    setObjectiveCollapsed(!objectiveCollapsed);
    notifyState();
  });

  answerCallBtn.addEventListener('click', () => callbacks.onAnswerCall());

  // On a phone the floating label is itself a button (see .touch-ui in index.css)
  worldPromptEl.addEventListener('click', () => {
    if (worldPromptEl.dataset.key === 'B') callbacks.onMobileBike();
    else callbacks.onMobileInteract();
  });

  btnPause?.addEventListener('click', () => {
    gameState.paused = true;
    if (document.pointerLockElement) document.exitPointerLock();
    notifyState();
  });

  // On a phone the small radar has no button of its own, so tapping it anywhere opens it.
  const minimapCard = uiLayer.querySelector('#minimap-card');
  minimapCard.addEventListener('click', (e) => {
    if (!forceMobileControls && e.target !== btnMinimapToggle) return;
    minimapExpanded = !minimapExpanded;
    minimapCard.classList.toggle('expanded', minimapExpanded);
    // Only the size on screen changes here; renderMinimap matches the pixels to it.
    for (const name of ['h-[148px]', 'w-[148px]']) minimapCanvas.classList.toggle(name, !minimapExpanded);
    for (const name of ['h-[256px]', 'w-[256px]']) minimapCanvas.classList.toggle(name, minimapExpanded);
    btnMinimapToggle.textContent = minimapExpanded ? 'Collapse' : 'Expand';
  });

  // Mobile touch buttons & hiding heartbeat actions
  const mobRunBtn = uiLayer.querySelector('#mob-run');
  /** Run is switched on and off, so the other thumb stays free to look around. */
  function syncRunButton() {
    const on = callbacks.isMobileRunOn();
    mobRunBtn.textContent = on ? 'Run: ON' : 'Run';
    mobRunBtn.setAttribute('aria-pressed', String(on));
    for (const name of ['border-rose-300', 'bg-rose-500', 'text-white']) mobRunBtn.classList.toggle(name, on);
    for (const name of ['border-rose-400/60', 'bg-slate-950/90', 'text-rose-200']) mobRunBtn.classList.toggle(name, !on);
  }
  mobRunBtn.addEventListener('click', () => {
    callbacks.onMobileRun(!callbacks.isMobileRunOn());
    syncRunButton();
  });
  uiLayer.querySelector('#mob-interact')?.addEventListener('click', () => callbacks.onMobileInteract());
  uiLayer.querySelector('#mob-torch')?.addEventListener('click', () => callbacks.onMobileTorch());
  uiLayer.querySelector('#mob-jump')?.addEventListener('click', () => callbacks.onMobileJump());
  uiLayer.querySelector('#mob-bike')?.addEventListener('click', () => callbacks.onMobileBike());
  btnHideBreathe?.addEventListener('click', () => callbacks.onBreathPulse?.());
  btnHideExit?.addEventListener('click', () => callbacks.onExitHide?.());

  // Virtual Joystick pointer handling
  const joyBase = uiLayer.querySelector('#touch-joystick-base');
  const joyKnob = uiLayer.querySelector('#touch-joystick-knob');
  let joyPointerId = null;

  function updateJoystick(clientX, clientY) {
    if (!joyBase || !joyKnob) return;
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    callbacks.onMobileMove(dx / maxR, dy / maxR);
  }

  joyBase?.addEventListener('pointerdown', (e) => {
    joyPointerId = e.pointerId;
    joyBase.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  });
  joyBase?.addEventListener('pointermove', (e) => {
    if (joyPointerId !== e.pointerId) return;
    updateJoystick(e.clientX, e.clientY);
  });
  const endJoystick = (e) => {
    if (joyPointerId !== e.pointerId) return;
    joyPointerId = null;
    if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
    callbacks.onMobileMove(0, 0);
  };
  joyBase?.addEventListener('pointerup', endJoystick);
  joyBase?.addEventListener('pointercancel', endJoystick);

  function showNextToast() {
    if (toastActive || gameState.achievementToastQueue.length === 0) return;
    const achId = gameState.achievementToastQueue.shift();
    const meta = ACHIEVEMENTS_META.find((a) => a.id === achId);
    if (!meta) {
      showNextToast();
      return;
    }
    toastActive = true;
    toastIcon.textContent = meta.icon;
    toastTitle.textContent = meta.title;
    toastDesc.textContent = meta.description;
    toastEl.classList.remove('hidden');

    window.setTimeout(() => {
      toastEl.classList.add('hidden');
      toastActive = false;
      showNextToast();
    }, 2400);
  }

  // Track overlay signature so inputs/sliders aren't clobbered during HUD-only updates
  let lastOverlayKey = '';

  function setLoadingProgress(pct, label) {
    loadingProgress = Math.max(0, Math.min(100, pct));
    if (label) loadingLabel = label;
    if (gameState.screen === 'loading') {
      const bar = screenOverlay.querySelector('#loading-bar-fill');
      const pctText = screenOverlay.querySelector('#loading-pct-text');
      const stageText = screenOverlay.querySelector('#loading-stage-text');
      if (bar) bar.style.width = `${loadingProgress}%`;
      if (pctText) pctText.textContent = `${Math.round(loadingProgress)}%`;
      if (stageText) stageText.textContent = loadingLabel;
    }
  }

  function renderLoadingScreen() {
    screenOverlay.className =
      'fixed inset-0 z-30 flex items-center justify-center bg-[#050918] p-6 pointer-events-auto';
    screenOverlay.innerHTML = `
      <div class="w-full max-w-md text-center">
        <div class="text-xs font-mono uppercase tracking-[0.28em] text-sky-400">S1G Studios presents</div>
        <h1 class="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-100">
          Campus Escape UPM
        </h1>
        <p class="mt-1 font-mono text-sm text-amber-300">After Dark</p>
        <div class="mt-8 h-2.5 w-full overflow-hidden rounded-full border border-slate-800 bg-slate-900">
          <div id="loading-bar-fill" class="h-full bg-sky-400 transition-all duration-150" style="width:${loadingProgress}%"></div>
        </div>
        <div class="mt-2.5 flex items-center justify-between font-mono text-xs text-slate-400">
          <span id="loading-stage-text">${escapeHtml(loadingLabel)}</span>
          <span id="loading-pct-text">${Math.round(loadingProgress)}%</span>
        </div>
      </div>
    `;
  }

  function renderTitleScreen() {
    screenOverlay.className =
      'fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/55 overflow-y-auto pointer-events-auto';

    const userBadge = gameState.user
      ? `<span class="rounded-full border border-emerald-500/40 bg-emerald-950/80 px-3 py-1 font-mono text-xs text-emerald-300">Signed in: ${escapeHtml(gameState.user.username)}</span>`
      : `<span class="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 font-mono text-xs text-slate-400">Guest Session</span>`;

    const save = gameState.savedGame;
    const muted = Boolean(gameState.settings.musicMuted);
    const musicBtnClass = muted
      ? 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200'
      : 'border-amber-400/50 bg-amber-950/50 text-amber-200 hover:border-amber-300';

    screenOverlay.innerHTML = `
      <div class="w-full max-w-xl rounded-3xl border border-slate-700/90 bg-slate-950/92 p-7 sm:p-9 shadow-2xl my-auto">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <span class="font-mono text-xs uppercase tracking-[0.24em] text-sky-400">S1G Studios</span>
          <div class="flex items-center gap-2">
            <button id="title-music-toggle" type="button" class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold transition ${musicBtnClass}" aria-pressed="${muted ? 'true' : 'false'}" title="Toggle horror background music">
              <span id="title-music-icon" aria-hidden="true">${muted ? '🔇' : '🔊'}</span>
              <span id="title-music-label">${muted ? 'Music: OFF' : 'Music: ON'}</span>
            </button>
            ${userBadge}
          </div>
        </div>

        <h1 class="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-100">
          Campus Escape UPM
        </h1>
        <p class="mt-1 font-mono text-sm font-semibold text-amber-300">After Dark · An Interactive Story Adventure</p>
        <p class="mt-3 text-sm leading-relaxed text-slate-300">
          You wake up at midnight inside the Faculty of Computer Science with 10% phone battery. Escape the campus before 6:00 AM while avoiding security guards.
        </p>

        <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5 text-xs">
          <div>
            <div class="font-mono text-[10px] uppercase tracking-wider text-sky-400 mb-1">How to Escape (Story)</div>
            <ol class="space-y-1 text-slate-300 list-decimal list-inside">
              <li>Read Whiteboard &amp; unlock Lab PC</li>
              <li>Fix red Fuse Box outside Lab</li>
              <li>Grab Floppy Disk at Cafeteria</li>
              <li>Unlock Server Room for Keycard</li>
              <li>Escape South Main Gate (before 6 AM)</li>
            </ol>
          </div>
          <div>
            <div class="font-mono text-[10px] uppercase tracking-wider text-amber-300 mb-1">Quick Controls</div>
            <div class="space-y-1 font-mono text-[11px] text-slate-300">
              <div><span class="text-white">Click / Drag:</span> Look Around</div>
              <div><span class="text-white">WASD / Arrows:</span> Move · <span class="text-white">Shift:</span> Run</div>
              <div><span class="text-white">E:</span> Interact · <span class="text-white">F:</span> Phone Torch</div>
              <div><span class="text-white">B:</span> Ride Bike · <span class="text-white">R:</span> Ring Bell</div>
              <div><span class="text-white">V:</span> Camera · <span class="text-white">H:</span> Full Guide</div>
            </div>
          </div>
        </div>

        ${
          save
            ? `<button id="title-continue" class="mt-6 w-full rounded-2xl bg-emerald-400 px-5 py-3.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 transition">
                Continue Your Escape (${formatClock(save.state.minutesElapsed)} · ${save.state.collectibles.length}/5 items)
              </button>`
            : ''
        }
        <div class="${save ? 'mt-3' : 'mt-6'} grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button id="title-story" class="rounded-2xl px-5 py-3.5 text-sm font-bold transition ${
            save
              ? 'border border-sky-400/60 bg-slate-900 text-sky-200 hover:bg-slate-800'
              : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
          }">
            ${save ? 'Start a New Story' : 'Play Story Mode'}
          </button>
          <button id="title-freeroam" class="rounded-2xl border border-amber-400/50 bg-slate-900 px-5 py-3.5 text-sm font-bold text-amber-200 hover:bg-slate-800 transition">
            Explore Free Roam
          </button>
        </div>
        <p id="title-message" role="status" class="mt-2 text-center text-xs text-amber-200">${
          gameState.user ? '' : 'Log in to save your progress and appear on the leaderboard.'
        }</p>

        <div class="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2">
          <button data-meta="endings" class="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-sky-400">
            Endings (${gameState.unlockedEndings.length}/4)
          </button>
          <button data-meta="achievements" class="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-sky-400">
            Badges (${gameState.unlockedAchievements.length}/5)
          </button>
          <button data-meta="leaderboard" class="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-sky-400">
            Leaderboard
          </button>
          <button data-meta="login" class="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-sky-400">
            ${gameState.user ? 'Account' : 'Login'}
          </button>
          <button data-meta="credits" class="col-span-2 sm:col-span-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-sky-400">
            Credits
          </button>
        </div>
      </div>
    `;

    screenOverlay.querySelector('#title-music-toggle')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const nowMuted = audio.toggleMusicMute();
      btn.setAttribute('aria-pressed', nowMuted ? 'true' : 'false');
      btn.className = `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold transition ${
        nowMuted
          ? 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200'
          : 'border-amber-400/50 bg-amber-950/50 text-amber-200 hover:border-amber-300'
      }`;
      const iconEl = btn.querySelector('#title-music-icon');
      const labelEl = btn.querySelector('#title-music-label');
      if (iconEl) iconEl.textContent = nowMuted ? '🔇' : '🔊';
      if (labelEl) labelEl.textContent = nowMuted ? 'Music: OFF' : 'Music: ON';
    });

    const titleMessage = screenOverlay.querySelector('#title-message');
    screenOverlay.querySelector('#title-continue')?.addEventListener('click', async () => {
      audio.playTorchClick();
      try {
        await callbacks.onContinueGame();
      } catch (err) {
        titleMessage.textContent = err.message;
      }
    });

    // A new story erases the saved one, so ask for a second click first.
    let canStart = !save;
    screenOverlay.querySelector('#title-story')?.addEventListener('click', (e) => {
      audio.playTorchClick();
      if (!canStart) {
        canStart = true;
        e.currentTarget.textContent = 'Erase Save & Start Over?';
        titleMessage.textContent = 'This deletes your saved game. Click again to confirm.';
        return;
      }
      callbacks.onStartGame('story').catch((err) => {
        titleMessage.textContent = err.message;
      });
    });
    screenOverlay.querySelector('#title-freeroam')?.addEventListener('click', () => {
      audio.playTorchClick();
      callbacks.onStartGame('freeroam');
    });
    screenOverlay.querySelectorAll('[data-meta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        gameState.activeModal = btn.getAttribute('data-meta');
        notifyState();
      });
    });
  }

  function renderPauseMenu() {
    screenOverlay.className =
      'fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/80 overflow-y-auto pointer-events-auto';
    screenOverlay.innerHTML = `
      <div class="my-auto w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div class="border-b border-slate-800 pb-3 mb-4">
          <div class="text-xs font-mono uppercase tracking-widest text-sky-400">Game Paused</div>
          <h2 class="text-2xl font-display font-bold text-slate-100">Campus Pause Menu</h2>
        </div>

        <div class="space-y-4 mb-5">
          <label class="block">
            <div class="flex justify-between text-xs font-medium text-slate-300 mb-1">
              <span>Master Volume</span>
              <span id="pause-vol-val" class="font-mono text-sky-300">${Math.round(gameState.settings.volume * 100)}%</span>
            </div>
            <input id="pause-vol" type="range" min="0" max="1" step="0.05" value="${gameState.settings.volume}" class="w-full accent-sky-400" />
          </label>

          <label class="block">
            <div class="flex justify-between text-xs font-medium text-slate-300 mb-1">
              <span>Camera Sensitivity</span>
              <span id="pause-sens-val" class="font-mono text-sky-300">${gameState.settings.sensitivity.toFixed(1)}x</span>
            </div>
            <input id="pause-sens" type="range" min="0.4" max="2.0" step="0.1" value="${gameState.settings.sensitivity}" class="w-full accent-sky-400" />
          </label>

          <label class="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-200 cursor-pointer">
            <span>On-Screen Touch Controls</span>
            <input id="pause-touch" type="checkbox" ${forceMobileControls ? 'checked' : ''} class="h-4 w-4 accent-sky-400" />
          </label>
        </div>

        <div class="grid grid-cols-1 gap-2.5">
          <button id="pause-resume" class="rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400">Resume</button>
          <button id="pause-restart" class="rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700">Restart Run</button>
          <button id="pause-quit" class="rounded-xl border border-rose-500/40 bg-rose-950/50 py-2.5 text-sm font-semibold text-rose-200 hover:bg-rose-900/60">${gameState.runId ? 'Save & Quit to Title' : 'Quit to Title'}</button>
        </div>
      </div>
    `;

    const volSlider = screenOverlay.querySelector('#pause-vol');
    const volVal = screenOverlay.querySelector('#pause-vol-val');
    volSlider?.addEventListener('input', (e) => {
      gameState.settings.volume = Number(e.target.value);
      if (volVal) volVal.textContent = `${Math.round(gameState.settings.volume * 100)}%`;
      audio.syncMusicLevel();
    });

    const sensSlider = screenOverlay.querySelector('#pause-sens');
    const sensVal = screenOverlay.querySelector('#pause-sens-val');
    sensSlider?.addEventListener('input', (e) => {
      gameState.settings.sensitivity = Number(e.target.value);
      if (sensVal) sensVal.textContent = `${gameState.settings.sensitivity.toFixed(1)}x`;
    });

    screenOverlay.querySelector('#pause-touch')?.addEventListener('change', (e) => {
      forceMobileControls = Boolean(e.target.checked);
      if (!forceMobileControls) callbacks.onMobileRun(false);
      notifyState();
    });

    screenOverlay.querySelector('#pause-resume')?.addEventListener('click', () => {
      gameState.paused = false;
      notifyState();
    });
    screenOverlay.querySelector('#pause-restart')?.addEventListener('click', (e) => {
      const button = e.currentTarget;
      callbacks.onStartGame(gameState.mode).catch((err) => {
        button.textContent = err.message;
      });
    });
    screenOverlay.querySelector('#pause-quit')?.addEventListener('click', () => {
      callbacks.onQuitToTitle();
    });
  }

  /** Picks the version of the ending text that matches how the night ended. */
  function getEndingVariantKey(endingId) {
    const { choices, endingVariant, exit } = gameState;
    if (endingId === 'the_lost_batch') return `the_lost_batch_${endingVariant === 'purge' ? 'purge' : 'submit'}`;
    if (endingId === 'who_was_that' && choices.daniel_terminal === 'promise') return 'who_was_that_promise';
    if (endingId === 'morning_light' && exit === 'back_fence') {
      return isAinaWaiting(choices, gameState.minutesElapsed) ? 'morning_light_aina' : 'morning_light_fence';
    }
    return endingId;
  }

  function renderAftermath() {
    if (gameState.mode !== 'story') return '';
    const rows = getAftermath(gameState)
      .map(
        ({ name, text }) =>
          `<div class="sm:flex sm:gap-3"><dt class="w-20 shrink-0 font-semibold text-slate-100">${escapeHtml(name)}</dt><dd class="text-slate-300">${escapeHtml(text)}</dd></div>`
      )
      .join('');
    return `
      <section class="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-4">
        <h3 class="font-display text-base font-bold text-slate-100">What your choices led to</h3>
        <dl class="mt-2 space-y-2 text-sm leading-relaxed">${rows}</dl>
      </section>`;
  }

  function renderEndingScreen() {
    const meta = ENDINGS_META[gameState.activeEnding] || ENDINGS_META.locked_in;
    const variantKey = getEndingVariantKey(meta.id);
    const enriched = ENRICHED_ENDING_VARIANTS[variantKey];
    const displayDesc = enriched?.description || meta.description;
    const displayEpilogue = enriched?.epilogue || meta.epilogue;
    const displaySubtitle =
      meta.id === 'the_lost_batch' && gameState.endingVariant
        ? gameState.endingVariant === 'purge'
          ? 'Secret Ending · 1998 Loop Erased'
          : 'Secret Ending · Submission Completed'
        : meta.subtitle;

    const toneColors = {
      happy: 'border-amber-400/60 text-amber-300 bg-amber-950/30',
      bad: 'border-rose-500/60 text-rose-300 bg-rose-950/30',
      cliffhanger: 'border-cyan-400/60 text-cyan-300 bg-cyan-950/30',
      secret: 'border-emerald-400/60 text-emerald-300 bg-emerald-950/30',
    };
    const badgeClass = toneColors[meta.tone] || toneColors.bad;

    const cliffhangerPhoneHtml =
      meta.id === 'who_was_that'
        ? `
          <div class="mx-auto mt-5 w-full max-w-xs rounded-2xl border-2 border-slate-700 bg-slate-950 p-3 shadow-xl">
            <div class="flex items-center justify-between text-[10px] font-mono text-rose-400 mb-2">
              <span>UNKNOWN NUMBER</span>
              <span>BATTERY: 1%</span>
            </div>
            <div class="rounded-lg border border-slate-800 bg-[#040914] p-3 text-center">
              <svg viewBox="0 0 200 95" class="w-full h-24 rounded bg-[#071022]">
                <rect x="20" y="55" width="160" height="24" fill="#1e293b"/>
                <rect x="75" y="34" width="38" height="22" fill="#0f172a"/>
                <rect x="78" y="37" width="32" height="15" fill="#0284c7" opacity="0.7"/>
                <rect x="52" y="45" width="18" height="16" fill="#0284c7"/>
                <circle cx="61" cy="40" r="6" fill="#e0ac69"/>
                <text x="10" y="16" fill="#f87171" font-size="9" font-family="monospace">CAM-04 LAB · 11:58 PM</text>
              </svg>
              <p class="mt-2 font-mono text-xs font-bold text-rose-300">"${escapeHtml(enriched.phoneQuote)}"</p>
            </div>
          </div>
        `
        : '';

    screenOverlay.className =
      'fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/90 overflow-y-auto pointer-events-auto';
    screenOverlay.innerHTML = `
      <div class="w-full max-w-2xl rounded-3xl border border-slate-700 bg-slate-900 p-6 sm:p-8 shadow-2xl my-auto">
        <div class="inline-block rounded-full border px-3.5 py-1 font-mono text-xs font-semibold ${badgeClass}">
          ${escapeHtml(displaySubtitle)}
        </div>
        <h2 class="mt-3 font-display text-3xl sm:text-4xl font-bold text-slate-100">${escapeHtml(meta.title)}</h2>
        <p class="mt-3 text-sm leading-relaxed text-slate-200">${escapeHtml(displayDesc)}</p>
        <p class="mt-2 text-sm leading-relaxed text-slate-400">${escapeHtml(displayEpilogue)}</p>

        ${cliffhangerPhoneHtml}

        ${renderAftermath()}

        <div class="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
            <div class="text-[11px] font-mono text-slate-400">Final Time</div>
            <div class="mt-0.5 font-mono text-base font-bold text-slate-100">${formatClock(gameState.minutesElapsed)}</div>
          </div>
          <div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
            <div class="text-[11px] font-mono text-slate-400">Battery Left</div>
            <div class="mt-0.5 font-mono text-base font-bold text-amber-300">${Math.max(0, gameState.battery).toFixed(1)}%</div>
          </div>
          <div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
            <div class="text-[11px] font-mono text-slate-400">1998 Items</div>
            <div class="mt-0.5 font-mono text-base font-bold text-sky-300">${gameState.collectibles.length}/5</div>
          </div>
          <div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
            <div class="text-[11px] font-mono text-slate-400">Story Clues</div>
            <div class="mt-0.5 font-mono text-base font-bold text-emerald-300">${gameState.discoveredClues.length}/${TOTAL_STORY_CLUES}</div>
          </div>
        </div>

        ${renderEndingResult(meta)}

        <div class="mt-6 flex flex-wrap gap-3">
          <button id="ending-replay" class="flex-1 rounded-xl bg-sky-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-sky-400">
            Play Again
          </button>
          <button id="ending-title" class="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-100 hover:bg-slate-700">
            Title Screen
          </button>
        </div>
      </div>
    `;

    screenOverlay.querySelector('#ending-replay')?.addEventListener('click', (e) => {
      const button = e.currentTarget;
      callbacks.onStartGame(gameState.mode).catch((err) => {
        button.textContent = err.message;
      });
    });
    screenOverlay.querySelector('#ending-title')?.addEventListener('click', () => {
      callbacks.onQuitToTitle();
    });

    screenOverlay.querySelector('#ending-retry')?.addEventListener('click', submitEnding);
  }

  function bindAccountForm() {
    const el = (id) => screenOverlay.querySelector(`#${id}`);
    const errBox = el('auth-error');
    const showError = (text) => {
      errBox.textContent = text ?? '';
      errBox.classList.toggle('hidden', !text);
    };

    const logoutBtn = el('auth-logout');
    logoutBtn?.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      try {
        await signOut();
        gameState.activeModal = null;
        notifyState();
      } catch (err) {
        logoutBtn.disabled = false;
        logoutBtn.textContent = err.message;
      }
    });

    const form = el('auth-form');
    if (!form) return;

    let registering = false;
    const setRegistering = (value) => {
      registering = value;
      const active = 'flex-1 rounded-lg bg-sky-500 py-2 text-xs font-bold text-slate-950';
      const idle = 'flex-1 rounded-lg bg-slate-800 py-2 text-xs font-semibold text-slate-300';
      el('tab-login').className = value ? idle : active;
      el('tab-register').className = value ? active : idle;
      for (const id of ['auth-user-wrap', 'auth-password-hint']) {
        el(id).classList.toggle('hidden', !value);
        el(id).classList.toggle('block', value);
      }
      el('auth-password').autocomplete = value ? 'new-password' : 'current-password';
      el('auth-submit').textContent = value ? 'Create Account' : 'Log In';
      showError(null);
    };
    el('tab-login').addEventListener('click', () => setRegistering(false));
    el('tab-register').addEventListener('click', () => setRegistering(true));

    /** Quick check in the browser. The server repeats every check. */
    function findProblem({ username, email, password }) {
      if (registering && !USERNAME_PATTERN.test(username)) return ACCOUNT_MESSAGES.username;
      if (!EMAIL_PATTERN.test(email)) return ACCOUNT_MESSAGES.email;
      if (registering) return checkNewPassword(password);
      return password ? null : 'Please enter your password.';
    }

    const submit = el('auth-submit');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const details = {
        username: el('auth-username').value.trim(),
        email: el('auth-email').value.trim(),
        password: el('auth-password').value,
      };
      const problem = findProblem(details);
      showError(problem);
      if (problem) return;

      submit.disabled = true;
      try {
        await (registering ? signUp(details) : signIn(details));
        if (gameState.activeModal === 'login') gameState.activeModal = null;
        notifyState();
      } catch (err) {
        showError(err.message);
        submit.disabled = false;
      }
    });
  }

  async function fillLeaderboard(tbody) {
    const message = (text) =>
      `<tr><td colspan="5" class="py-6 text-center text-xs text-slate-400">${escapeHtml(text)}</td></tr>`;
    try {
      const entries = await fetchLeaderboard();
      tbody.innerHTML = entries.length
        ? entries
            .map((row, idx) => {
              const isMe = row.playerName === gameState.user?.username;
              return `
                <tr class="border-b border-slate-800/80 text-xs ${isMe ? 'bg-sky-950/60' : ''}">
                  <td class="py-2.5 px-2 font-mono text-amber-300">#${idx + 1}</td>
                  <td class="py-2.5 px-2 font-semibold text-slate-100">${escapeHtml(row.playerName)}${isMe ? ' (you)' : ''}</td>
                  <td class="py-2.5 px-2 text-sky-300">${escapeHtml(row.endingTitle)}</td>
                  <td class="py-2.5 px-2 font-mono text-slate-200">${formatClock(row.escapeMinutes)}</td>
                  <td class="py-2.5 px-2 font-mono text-slate-400">${row.batteryLeft.toFixed(1)}% · ${row.collectiblesCount}/5</td>
                </tr>`;
            })
            .join('')
        : message('Nobody has escaped yet. Be the first!');
    } catch (err) {
      tbody.innerHTML = message(err.message);
    }
  }

  /** Tells the player whether this ending was recorded in their account. */
  function renderEndingResult(meta) {
    const box = (tone, text, extra = '') =>
      `<div role="status" class="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${tone}"><span>${escapeHtml(text)}</span>${extra}</div>`;
    const neutral = 'border-slate-700 bg-slate-950 text-slate-300';
    const result = gameState.endingResult;

    if (result?.status === 'saving') return box(neutral, 'Saving your result...');
    if (result?.status === 'saved') {
      return box(
        'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
        meta.id === 'locked_in'
          ? 'Ending saved to your account. Only escapes appear on the leaderboard.'
          : `Saved to your account as ${gameState.user?.username}. Your best escape appears on the leaderboard.`
      );
    }
    if (result?.status === 'error') {
      return box(
        'border-rose-500/40 bg-rose-950/60 text-rose-200',
        `Your result was not saved. ${result.message}`,
        '<button id="ending-retry" class="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-400">Try Again</button>'
      );
    }
    if (gameState.mode === 'freeroam') {
      return box(neutral, 'Free Roam endings are not recorded. Play Story Mode to unlock them.');
    }
    return box(neutral, 'This run was not saved. Log in before you play to keep your endings and join the leaderboard.');
  }

  function renderMetaModal(modalName) {
    screenOverlay.className =
      'fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/85 overflow-y-auto pointer-events-auto';

    if (modalName === 'endings') {
      const cards = Object.values(ENDINGS_META)
        .map((e) => {
          const unlocked = gameState.unlockedEndings.includes(e.id);
          return `
            <div class="rounded-2xl border p-4 ${
              unlocked ? 'border-sky-500/50 bg-slate-950' : 'border-slate-800 bg-slate-950/60 opacity-75'
            }">
              <div class="flex items-center justify-between gap-2">
                <h3 class="font-display text-lg font-bold ${unlocked ? 'text-slate-100' : 'text-slate-500'}">
                  ${unlocked ? escapeHtml(e.title) : '??? (Locked Ending)'}
                </h3>
                <span class="rounded-full px-2.5 py-0.5 font-mono text-[10px] ${
                  unlocked ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-400'
                }">
                  ${unlocked ? 'UNLOCKED' : 'LOCKED'}
                </span>
              </div>
              <p class="mt-1 font-mono text-xs text-sky-400">${escapeHtml(e.subtitle)}</p>
              <p class="mt-2 text-xs text-slate-300">
                ${unlocked ? escapeHtml(e.description) : 'Discover this outcome during your night escape at UPM.'}
              </p>
            </div>
          `;
        })
        .join('');

      screenOverlay.innerHTML = `
        <div class="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl my-auto">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h2 class="font-display text-2xl font-bold text-slate-100">Endings Gallery (${gameState.unlockedEndings.length}/4)</h2>
            <button id="meta-close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Close</button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${cards}</div>
        </div>
      `;
    } else if (modalName === 'achievements') {
      const rows = ACHIEVEMENTS_META.map((a) => {
        const unlocked = gameState.unlockedAchievements.includes(a.id);
        return `
          <div class="flex items-center gap-3.5 rounded-xl border p-3.5 ${
            unlocked ? 'border-amber-400/50 bg-slate-950' : 'border-slate-800 bg-slate-950/60 opacity-70'
          }">
            <div class="text-2xl">${a.icon}</div>
            <div class="flex-1">
              <div class="flex items-center justify-between">
                <h3 class="font-display text-sm font-bold text-slate-100">${escapeHtml(a.title)}</h3>
                <span class="font-mono text-[10px] ${unlocked ? 'text-amber-300' : 'text-slate-500'}">${unlocked ? 'EARNED' : 'LOCKED'}</span>
              </div>
              <p class="text-xs text-slate-400 mt-0.5">${escapeHtml(a.description)}</p>
            </div>
          </div>
        `;
      }).join('');

      screenOverlay.innerHTML = `
        <div class="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl my-auto">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h2 class="font-display text-2xl font-bold text-slate-100">Achievements (${gameState.unlockedAchievements.length}/5)</h2>
            <button id="meta-close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Close</button>
          </div>
          <div class="space-y-2.5">${rows}</div>
        </div>
      `;
    } else if (modalName === 'leaderboard') {
      screenOverlay.innerHTML = `
        <div class="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl my-auto">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h2 class="font-display text-2xl font-bold text-slate-100">Campus Escape Leaderboard</h2>
            <button id="meta-close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Close</button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left">
              <thead>
                <tr class="border-b border-slate-700 font-mono text-[11px] uppercase text-slate-400">
                  <th class="py-2 px-2">Rank</th>
                  <th class="py-2 px-2">Student</th>
                  <th class="py-2 px-2">Ending</th>
                  <th class="py-2 px-2">Time</th>
                  <th class="py-2 px-2">Stats</th>
                </tr>
              </thead>
              <tbody id="leaderboard-rows"><tr><td colspan="5" class="py-6 text-center text-xs text-slate-400">Loading...</td></tr></tbody>
            </table>
          </div>
        </div>
      `;
      fillLeaderboard(screenOverlay.querySelector('#leaderboard-rows'));
    } else if (modalName === 'login') {
      screenOverlay.innerHTML = `
        <div class="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl my-auto">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h2 class="font-display text-2xl font-bold text-slate-100">${gameState.user ? 'Student Account' : 'Student Login'}</h2>
            <button id="meta-close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Close</button>
          </div>
          ${
            gameState.user
              ? `
                <div class="rounded-xl border border-slate-800 bg-slate-950 p-4 mb-4">
                  <div class="font-mono text-xs text-slate-400">Logged in as</div>
                  <div class="text-lg font-bold text-slate-100 mt-0.5">${escapeHtml(gameState.user.username)}</div>
                  <div class="text-xs text-sky-400">${escapeHtml(gameState.user.email)}</div>
                </div>
                ${
                  // Only a shortcut. The server still checks the role on every admin request.
                  gameState.user.role === 'admin'
                    ? `<a href="/admin.html" class="mb-3 block w-full rounded-xl border border-sky-400/50 bg-sky-950/60 py-2.5 text-center text-sm font-semibold text-sky-200 hover:bg-sky-900/70">Open Admin Panel</a>`
                    : ''
                }
                <button id="auth-logout" class="w-full rounded-xl border border-rose-500/40 bg-rose-950/60 py-2.5 text-sm font-semibold text-rose-200 hover:bg-rose-900/70">Log Out</button>
              `
              : `
                <div class="flex gap-2 mb-4">
                  <button id="tab-login" class="flex-1 rounded-lg bg-sky-500 py-2 text-xs font-bold text-slate-950">Login</button>
                  <button id="tab-register" class="flex-1 rounded-lg bg-slate-800 py-2 text-xs font-semibold text-slate-300">Register</button>
                </div>
                <form id="auth-form" class="space-y-3" novalidate>
                  <label id="auth-user-wrap" class="hidden text-xs font-medium text-slate-300">Username (shown on the leaderboard)
                    <input id="auth-username" type="text" autocomplete="username" maxlength="20" class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none" />
                  </label>
                  <label class="block text-xs font-medium text-slate-300">Email
                    <input id="auth-email" type="email" autocomplete="email" class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none" />
                  </label>
                  <label class="block text-xs font-medium text-slate-300">Password
                    <input id="auth-password" type="password" autocomplete="current-password" class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none" />
                    <span id="auth-password-hint" class="hidden mt-1 text-slate-400">At least 8 characters, with a letter and a number.</span>
                  </label>
                  <div id="auth-error" role="alert" class="hidden rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-300"></div>
                  <button id="auth-submit" type="submit" class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50">Log In</button>
                </form>
              `
          }
        </div>
      `;

      bindAccountForm();
    } else if (modalName === 'guide') {
      screenOverlay.innerHTML = `
        <div class="w-full max-w-2xl rounded-2xl border border-sky-500/40 bg-slate-900 p-6 shadow-2xl my-auto">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <div>
              <p class="text-xs font-mono uppercase tracking-widest text-sky-400">Campus Survival Handbook</p>
              <h2 class="font-display text-2xl font-bold text-slate-100">Instructions &amp; Map Guide</h2>
            </div>
            <button id="meta-close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Close (H / Esc)</button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div class="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2">
              <h3 class="font-mono text-xs font-bold uppercase tracking-wider text-sky-400">Story Mode Walkthrough</h3>
              <ol class="space-y-1.5 text-slate-300 list-decimal list-inside leading-relaxed">
                <li><strong>Unlock Computer Lab:</strong> Walk to the Whiteboard (<span class="text-amber-300">E</span>), then enter the code on the Instructor PC (<span class="text-amber-300">E</span>) to open the East door.</li>
                <li><strong>Restore Power:</strong> Exit East and match the 4 colored wires on the red Fuse Box (<span class="text-amber-300">E</span>).</li>
                <li><strong>Avoid the Server Trap:</strong> After the PA voice calls you, visit the <strong>Cafeteria (Southeast)</strong> to grab the <em>Old Floppy Disk</em> before entering the Server Room!</li>
                <li><strong>Get Keycard:</strong> Unlock the Server Room Binary Keypad (<span class="text-amber-300">E</span>) and collect the <em>Main Gate Keycard</em> inside.</li>
                <li><strong>Escape:</strong> Reach the <strong>Main Gate (South)</strong> before 6:00 AM, or find all <strong>5 golden 1998 items</strong> to unlock the Clock Tower Secret Chamber!</li>
              </ol>
            </div>

            <div class="space-y-4">
              <div class="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-1.5">
                <h3 class="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">Player Controls</h3>
                <div class="font-mono text-[11px] text-slate-300 space-y-1">
                  <div><span class="text-white">Click 3D Screen / Drag Mouse:</span> Look Around</div>
                  <div><span class="text-white">WASD / Arrow Keys:</span> Walk · <span class="text-white">Shift:</span> Sprint</div>
                  <div><span class="text-white">Space:</span> Jump · <span class="text-white">E:</span> Interact / Pick Up</div>
                  <div><span class="text-white">F:</span> Toggle Torchlight (saves battery when off)</div>
                  <div><span class="text-white">B:</span> Mount/Dismount Yellow Bike · <span class="text-white">R:</span> Bell</div>
                  <div><span class="text-white">V:</span> Camera (Chase / 1st-Person / Overhead)</div>
                  <div><span class="text-white">On a phone:</span> Joystick to walk · Tap <span class="text-white">Run</span> to switch running on or off</div>
                  <div><span class="text-white">T:</span> Answer your phone · <span class="text-white">1-3:</span> Choose a reply</div>
                </div>
              </div>

              <div class="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-1.5">
                <h3 class="font-mono text-xs font-bold uppercase tracking-wider text-emerald-300">People You Meet</h3>
                <p class="text-slate-300 leading-relaxed">
                  What you say to <strong>Aina</strong>, <strong>Pak Mat</strong> and the voice on the <strong>1998 terminal</strong> changes who helps you, who hunts you and how the night ends. You only get one answer each.
                </p>
              </div>

              <div class="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-1.5">
                <h3 class="font-mono text-xs font-bold uppercase tracking-wider text-rose-400">Threats &amp; Survival</h3>
                <p class="text-slate-300 leading-relaxed">
                  <strong>Chasing Guards:</strong> Guards chase you if they see you or hear sprinting/bike bells nearby. Watch your <strong>Stamina</strong>!<br/>
                  <strong>Hiding &amp; Heartbeat:</strong> Duck into booths or lockers (<span class="text-amber-300">E</span>). Press <span class="text-emerald-300">Space</span> inside the green rhythm bar to steady your breathing and keep your heart rate low.<br/>
                  <strong>1998 Phantom:</strong> Appears after the PA voice. Shine your <strong>Phone Torchlight (F)</strong> directly at it to slow it down. Grab the green <strong>Power Bank (+4%)</strong> near Lecture Hall!
                </p>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (modalName === 'credits') {
      screenOverlay.innerHTML = `
        <div class="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl my-auto">
          <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h2 class="font-display text-2xl font-bold text-slate-100">Credits · S1G Studios</h2>
            <button id="meta-close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Close</button>
          </div>
          <div class="space-y-3 text-sm text-slate-300">
            <p><strong class="text-slate-100">Campus Escape UPM: After Dark</strong> — Built by <span class="text-sky-400 font-semibold">S1G Studios</span> as an open-world 3D Three.js campus adventure.</p>
            <div class="rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-300 space-y-1.5">
              <div><span class="text-amber-300">WASD / Arrows</span> — Move · <span class="text-amber-300">Shift</span> — Run · <span class="text-amber-300">Space</span> — Jump</div>
              <div><span class="text-amber-300">Mouse Drag / Click</span> — Look Around</div>
              <div><span class="text-amber-300">E</span> — Interact / Collect / Open Doors</div>
              <div><span class="text-amber-300">F</span> — Toggle Phone Torchlight</div>
              <div><span class="text-amber-300">B</span> — Ride / Dismount Bicycle · <span class="text-amber-300">R</span> — Ring Bell</div>
              <div><span class="text-amber-300">V</span> — Switch Camera (Chase / First-person / Overhead)</div>
            </div>
            <p class="text-xs text-slate-400">All 3D campus geometry, textures, lighting, and Web Audio sound effects are generated procedurally in code.</p>
          </div>
        </div>
      `;
    }

    screenOverlay.querySelector('#meta-close')?.addEventListener('click', () => {
      gameState.activeModal = null;
      notifyState();
    });
  }

  function syncUI() {
    // 1. Achievement toasts
    if (gameState.achievementToastQueue.length > 0) {
      showNextToast();
    }

    // 2. Gameplay HUD visibility & live values
    const isPlaying = gameState.screen === 'playing';
    gameplayHud.classList.toggle('hidden', !isPlaying);

    if (isPlaying) {
      // The compact phone layout is the .touch-ui part of src/index.css
      const touch = forceMobileControls;
      uiLayer.classList.toggle('touch-ui', touch);

      // Clock, and how long is left until 6:00 AM (red from 5:00 AM)
      const redClock = gameState.minutesElapsed >= 300;
      clockEl.textContent = formatClock(gameState.minutesElapsed);
      clockEl.classList.toggle('text-rose-300', redClock);
      clockEl.classList.toggle('text-slate-50', !redClock);
      dawnEl.textContent = formatTimeToDawn(gameState.minutesElapsed);
      dawnEl.classList.toggle('text-rose-300', redClock);
      dawnEl.classList.toggle('text-slate-300', !redClock);

      // Battery: 10 segments of 1.5% each. Amber once it drops to the battery-saver
      // line, red with a glowing screen edge when it is nearly dead.
      const pct = Math.max(0, gameState.battery);
      const critical = pct <= BATTERY_CRITICAL;
      const low = pct <= GAME_LIMITS.batterySaverPercent;
      const batteryColor = critical ? '#fb7185' : low ? '#fbbf24' : '#f1f5f9';
      const filled = Math.min(BATTERY_SEGMENTS, Math.ceil(pct / (GAME_LIMITS.maxBattery / BATTERY_SEGMENTS)));
      batterySegments.forEach((seg, i) => {
        seg.style.backgroundColor = i < filled ? batteryColor : '';
      });
      batteryEl.style.color = batteryColor;
      batteryTextEl.textContent = `${Math.ceil(pct)}%`;
      batteryTextEl.classList.toggle('animate-battery-glow', critical && pct > 0);
      batteryTorchEl.textContent = gameState.torchOn && pct > 0 ? 'Torch on' : 'Torch off';
      batteryNoteEl.textContent = pct <= 0 ? 'Battery dead' : critical ? 'Low battery' : low ? 'Running low' : '';
      batteryNoteEl.style.color = batteryColor;
      batteryGlowEl.classList.toggle('hidden', !critical || pct <= 0); // at 0% the darkness takes over

      // Stamina: a bar that empties while running, amber when low, red when exhausted
      const stam = Math.max(0, Math.min(100, Math.round(gameState.stamina)));
      staminaFillEl.style.width = `${stam}%`;
      staminaEl.style.color = gameState.exhausted ? '#fb7185' : stam < 30 ? '#fbbf24' : '#34d399';
      staminaTextEl.textContent = gameState.exhausted
        ? 'Exhausted'
        : gameState.isRunning
        ? 'Sprinting'
        : stam < 100
        ? 'Recovering'
        : 'Rested';

      btnGuide.textContent = touch ? '?' : '? Guide (H)';
      btnPause.textContent = touch ? 'Pause' : 'Pause (Esc)';
      answerCallBtn.textContent = touch ? '📞 Aina is calling. Tap to answer' : '📞 Aina is calling. Answer (T)';

      // Objective: the step goes in the card's header and progress marks, the task below it
      let step = 0;
      let task;
      if (gameState.mode === 'freeroam') {
        task = 'All doors and gates are open! Ride bikes (B), inspect landmarks, or find all 5 golden 1998 items.';
      } else if (!gameState.labDoorUnlocked) {
        step = 1;
        task = 'Read the Whiteboard (E) inside the Lab, then unlock the Instructor PC (E) to open the Lab door.';
      } else if (!gameState.powerRestored) {
        step = 2;
        task = 'Walk East out the Lab door and match the 4 wires on the red Fuse Box (E) to restore power.';
      } else if (!gameState.collectibles.includes('col_floppy_disk') && !gameState.hasKeycard) {
        step = 3;
        task = 'Enter the Cafeteria (South Door, E) to collect the Old Floppy Disk inside before the Server Room.';
      } else if (!gameState.serverDoorUnlocked) {
        step = 4;
        task = 'Return to the FCS Server Room and solve the 8-bit Binary Keypad (E).';
      } else if (!gameState.hasKeycard) {
        step = 4;
        task = 'Step into the Server Room and pick up the glowing Main Gate Keycard (E).';
      } else {
        step = 5;
        task = 'Escape via the Main Gate (South, E) before 6:00 AM!';
      }
      objectiveStepEl.textContent = step ? `Step ${step} of 5` : 'Free roam';
      objectivePipsEl.classList.toggle('hidden', !step);
      objectivePips.forEach((pip, i) => {
        // done: bright, current: lighter, still to come: grey
        pip.style.backgroundColor = i < step - 1 ? '#38bdf8' : i === step - 1 ? '#7dd3fc' : '';
      });
      objectiveTextEl.textContent = touch ? withoutKeys(task) : task;
      if (objectiveTextEl.textContent !== lastObjective) {
        lastObjective = objectiveTextEl.textContent;
        setObjectiveCollapsed(false);
        if (touch) {
          objectiveTimeout = window.setTimeout(() => {
            setObjectiveCollapsed(true);
            notifyState();
          }, OBJECTIVE_SECONDS * 1000);
        }
      }

      const sideText = getSideObjectives(gameState);
      // The 1998 items count lives here now. Daniel's promise already counts them.
      if (gameState.choices?.daniel_terminal !== 'promise') {
        sideText.push(`Optional: ${gameState.collectibles.length} of 5 golden 1998 items found`);
      }
      sideObjectivesEl.classList.toggle('hidden', sideText.length === 0 || objectiveTextEl.classList.contains('hidden'));
      const sideSig = sideText.join('\n');
      if (sideSig !== lastSideSig) {
        lastSideSig = sideSig;
        sideObjectivesEl.innerHTML = sideText.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
      }
      answerCallBtn.classList.toggle('hidden', Boolean(gameState.activeModal) || !isSceneAvailable('aina_call', gameState));

      btnToggleMode.textContent = gameState.mode === 'story' ? 'Story Mode' : 'Free Roam';
      const camLabel =
        gameState.cameraMode === 'first'
          ? '1st Person'
          : gameState.cameraMode === 'overhead'
          ? 'Overhead'
          : 'Chase';
      btnCycleCam.textContent = touch ? camLabel : `Cam: ${camLabel}`;

      // Banner
      if (gameState.bannerMessage) {
        // Show each message for a few seconds, then clear it out of the way.
        bannerEl.textContent = touch ? withoutKeys(gameState.bannerMessage) : gameState.bannerMessage;
        bannerEl.classList.remove('hidden');
        gameState.bannerMessage = null;
        window.clearTimeout(bannerTimeout);
        bannerTimeout = window.setTimeout(() => bannerEl.classList.add('hidden'), 7000);
      }

      // Item Found / Puzzle Completion Pop Callout
      if (gameState.itemCallout && gameState.itemCallout.nonce !== lastCalloutNonce) {
        lastCalloutNonce = gameState.itemCallout.nonce;
        itemCalloutEl.textContent = gameState.itemCallout.text;
        itemCalloutEl.classList.remove('hidden', 'animate-pop-callout');
        void itemCalloutEl.offsetWidth;
        itemCalloutEl.classList.add('animate-pop-callout');
        window.clearTimeout(calloutTimeout);
        calloutTimeout = window.setTimeout(() => {
          itemCalloutEl.classList.add('hidden');
        }, 2000);
      }

      // Incoming SMS Notification Toast
      if (smsToastEl && gameState.smsToast && gameState.smsToast.nonce !== lastSmsNonce) {
        lastSmsNonce = gameState.smsToast.nonce;
        if (smsSenderEl) smsSenderEl.textContent = gameState.smsToast.sender;
        if (smsTimeEl) smsTimeEl.textContent = gameState.smsToast.time;
        if (smsTextEl) smsTextEl.textContent = gameState.smsToast.text;
        smsToastEl.classList.remove('hidden');
        window.clearTimeout(smsTimeout);
        smsTimeout = window.setTimeout(() => {
          smsToastEl.classList.add('hidden');
        }, 4000);
      }

      // Voice Glitch Subtitle
      if (gameState.voiceSubtitle && gameState.voiceSubtitle !== lastVoiceShown) {
        lastVoiceShown = gameState.voiceSubtitle;
        voiceSubEl.textContent = `"${gameState.voiceSubtitle}"`;
        voiceLayer.classList.remove('hidden');
        window.clearTimeout(voiceTimeout);
        voiceTimeout = window.setTimeout(() => {
          voiceLayer.classList.add('hidden');
          gameState.voiceSubtitle = null;
        }, 3400);
      }

      // Darkness vignette when battery == 0 or torch off
      const darkOut = gameState.battery <= 0 || !gameState.torchOn;
      darknessEl.classList.toggle('hidden', !darkOut);

      // Horror crimson vignette
      if (horrorEl) {
        horrorEl.style.opacity = String(Math.min(0.95, gameState.horrorIntensity));
      }

      // Guard exposure bar
      const exp = gameState.caughtExposure;
      detectionWrap.classList.toggle('hidden', exp <= 0.05);
      detectionBar.style.width = `${Math.min(100, (exp / 2.5) * 100)}%`;

      // Caught screen
      if (gameState.isCaughtScreen) {
        if (caughtTitleEl) {
          caughtTitleEl.textContent =
            gameState.caughtBy === '1998 Phantom' ? 'THE PHANTOM GOT YOU!' : 'CAUGHT!';
        }
        if (caughtDescEl) {
          caughtDescEl.textContent =
            gameState.caughtBy === '1998 Phantom'
              ? 'The 1998 Phantom caught you in the dark (-0.5% battery). Shine your torch at it to slow it down!'
              : `${gameState.caughtBy} caught you! Avoid guard torchlight and sprint noise.`;
        }
      }
      caughtFlash.classList.toggle('hidden', !gameState.isCaughtScreen);
      caughtFlash.classList.toggle('flex', gameState.isCaughtScreen);

      // Crosshair & Interact prompt
      fpsCrosshair.classList.toggle(
        'hidden',
        gameState.cameraMode !== 'first' || gameState.paused || Boolean(gameState.activeModal)
      );
      if (!gameState.interactPrompt || gameState.isHiding || gameState.paused || gameState.activeModal || gameState.isCaughtScreen) {
        interactPromptEl.classList.add('hidden');
        worldPromptEl?.classList.add('hidden');
      }

      const showHidePanel =
        gameState.isHiding && !gameState.paused && !gameState.activeModal && !gameState.isCaughtScreen;
      hideFrameEl?.classList.toggle('hidden', !showHidePanel);
      hidePanelEl?.classList.toggle('hidden', !showHidePanel);
      if (showHidePanel) {
        updateHideMiniGame();
      }

      // Inventory chips (diff-guarded to avoid DOM churn on every HUD tick)
      const chips = [...gameState.inventory];
      if (gameState.onBicycle) chips.push('Bicycle (R Bell · B Dismount)');
      const invSig = chips.join('|');
      if (invSig !== lastInventorySig) {
        lastInventorySig = invSig;
        inventoryEl.innerHTML = chips
          .map(
            (item) =>
              `<span class="rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-1 font-mono text-[11px] text-slate-200">${escapeHtml(item)}</span>`
          )
          .join('');
      }

      // Mobile controls visibility
      syncRunButton();
      keyboardHintEl.classList.toggle('sm:block', !forceMobileControls);
      mobileControlsEl.classList.toggle(
        'hidden',
        !forceMobileControls || gameState.isHiding || gameState.paused || Boolean(gameState.activeModal)
      );
    } else {
      darknessEl.classList.add('hidden');
      worldPromptEl?.classList.add('hidden');
      interactPromptEl.classList.add('hidden');
      hideFrameEl?.classList.add('hidden');
      hidePanelEl?.classList.add('hidden');
      caughtFlash.classList.add('hidden');
      caughtFlash.classList.remove('flex');
      voiceLayer.classList.add('hidden');
      if (smsToastEl) smsToastEl.classList.add('hidden');
      bannerEl.classList.add('hidden');
      window.clearTimeout(smsTimeout);
      window.clearTimeout(bannerTimeout);
      lastSmsNonce = 0;
      lastBannerText = null;
      lastVoiceShown = null;
    }

    // 3. Overlay Screens (Loading, Title, Pause, Ending, Meta Modals)
    const metaModal =
      gameState.activeModal === 'endings' ||
      gameState.activeModal === 'achievements' ||
      gameState.activeModal === 'leaderboard' ||
      gameState.activeModal === 'login' ||
      gameState.activeModal === 'credits' ||
      gameState.activeModal === 'guide'
        ? gameState.activeModal
        : null;

    let overlayKey = 'none';
    if (gameState.screen === 'loading') overlayKey = 'loading';
    else if (metaModal) overlayKey = `meta:${metaModal}:${gameState.user?.username || 'guest'}:${gameState.unlockedEndings.length}:${gameState.unlockedAchievements.length}`;
    else if (gameState.screen === 'title') overlayKey = `title:${gameState.savedGame?.updatedAt || ''}:${gameState.user?.username || 'guest'}:${gameState.unlockedEndings.length}:${gameState.unlockedAchievements.length}`;
    else if (gameState.screen === 'playing' && gameState.paused) overlayKey = 'pause';
    else if (gameState.screen === 'ending') overlayKey = `ending:${gameState.activeEnding}:${gameState.endingVariant || ''}:${gameState.endingResult?.status || ''}`;

    // Drive procedural horror music intensity smoothly per screen state
    if (gameState.screen === 'loading') audio.setMusicMode('off');
    else if (gameState.screen === 'title') audio.setMusicMode('title');
    else if (gameState.screen === 'playing') audio.setMusicMode(gameState.paused ? 'paused' : 'playing');
    else if (gameState.screen === 'ending') audio.setMusicMode('ending');

    if (overlayKey === lastOverlayKey) return;
    lastOverlayKey = overlayKey;

    if (overlayKey === 'none') {
      screenOverlay.classList.add('hidden');
      screenOverlay.innerHTML = '';
    } else if (overlayKey === 'loading') {
      renderLoadingScreen();
    } else if (metaModal) {
      renderMetaModal(metaModal);
    } else if (gameState.screen === 'title') {
      renderTitleScreen();
    } else if (overlayKey === 'pause') {
      renderPauseMenu();
    } else if (gameState.screen === 'ending') {
      renderEndingScreen();
    }
  }

  /**
   * Renders the top-down radar minimap showing campus buildings, collectibles,
   * player heading arrow, and nearby guard blips.
   */
  function renderMinimap(playerPos, playerYaw, guards) {
    if (gameState.screen !== 'playing' || !minimapCanvas) return;
    const ctx = minimapCanvas.getContext('2d');
    if (!ctx) return;

    // Draw at the screen's real resolution, so the map stays sharp on high-density screens.
    // w and h are the size on screen, which index.css changes on phones.
    const w = minimapCanvas.clientWidth;
    const h = minimapCanvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixelW = Math.round(w * dpr);
    const pixelH = Math.round(h * dpr);
    if (minimapCanvas.width !== pixelW || minimapCanvas.height !== pixelH) {
      minimapCanvas.width = pixelW;
      minimapCanvas.height = pixelH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scale = w / 300; // 300m campus mapped to canvas size
    const toX = (wx) => (wx + 150) * scale;
    const toY = (wz) => (wz + 150) * scale;

    ctx.fillStyle = '#070d1d';
    ctx.fillRect(0, 0, w, h);

    // Roads
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(toX(-5), toY(-138), 10 * scale, 276 * scale);
    ctx.fillRect(toX(-134), toY(-5), 268 * scale, 10 * scale);
    ctx.fillRect(toX(-95), toY(-79), 190 * scale, 8 * scale);
    ctx.fillRect(toX(-95), toY(71), 190 * scale, 8 * scale);

    // Buildings
    for (const b of worldData.buildingsMeta) {
      ctx.fillStyle = b.color || '#334155';
      ctx.globalAlpha = 0.72;
      ctx.fillRect(
        toX(b.x - b.w / 2),
        toY(b.z - b.d / 2),
        Math.max(3, b.w * scale),
        Math.max(3, b.d * scale)
      );
      ctx.globalAlpha = 1;
    }

    // Building names: short ones on the small map, full ones when it is expanded.
    // Drawn after every building, with a dark outline, so no rectangle covers a name.
    const labelled = minimapExpanded || !forceMobileControls; // the small phone radar is too small
    if (labelled) {
      ctx.font = `700 ${minimapExpanded ? 11 : 10}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#070d1d';
      ctx.fillStyle = '#f1f5f9';
      for (const b of worldData.buildingsMeta) {
        const label = minimapExpanded ? b.name : MINIMAP_SHORT_NAMES[b.name] ?? b.name;
        // Big areas such as the Sports Field get their name inside, the rest above.
        const inside = b.d * scale > 20;
        ctx.textBaseline = inside ? 'middle' : 'alphabetic';
        const y = inside ? toY(b.z) : toY(b.z - b.d / 2) - 3;
        ctx.strokeText(label, toX(b.x), y);
        ctx.fillText(label, toX(b.x), y);
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    // Collectibles
    for (const c of COLLECTIBLE_DEFS) {
      const found = gameState.collectibles.includes(c.id);
      const cx = toX(c.position[0]);
      const cy = toY(c.position[2]);
      ctx.fillStyle = found ? '#10b981' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx, cy, minimapExpanded ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nearby guards (within 55m)
    for (const g of guards) {
      const dist = Math.hypot(g.group.position.x - playerPos.x, g.group.position.z - playerPos.z);
      const wantsToTalk = g.name === 'Pak Mat' && isSceneAvailable('pak_mat', gameState);
      if (dist <= 55 || wantsToTalk) {
        const gx = toX(g.group.position.x);
        const gy = toY(g.group.position.z);
        ctx.fillStyle = wantsToTalk ? '#ffffff' : '#ef4444';
        ctx.beginPath();
        ctx.arc(gx, gy, minimapExpanded ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player directional arrow (playerGroup.rotation.y = 0 faces +Z, PI faces -Z)
    const px = toX(playerPos.x);
    const py = toY(playerPos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI - playerYaw);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function updateHideMiniGame() {
    if (!hidePanelEl || gameState.screen !== 'playing' || !gameState.isHiding || gameState.paused || gameState.activeModal || gameState.isCaughtScreen) {
      return;
    }

    const bpm = Math.round(gameState.hideBpm);
    const highAlert = bpm >= 140;
    const warning = bpm >= 115 && bpm < 140;
    const pulseScale = 1 + gameState.hideBeatPulse * (highAlert ? 0.28 : 0.18);

    if (horrorEl) {
      horrorEl.style.opacity = String(Math.min(0.95, gameState.horrorIntensity));
    }

    if (hideBpmValueEl) {
      hideBpmValueEl.textContent = String(bpm);
      hideBpmValueEl.className = highAlert
        ? 'font-mono text-xl font-bold leading-none text-rose-400'
        : warning
        ? 'font-mono text-xl font-bold leading-none text-amber-300'
        : 'font-mono text-xl font-bold leading-none text-emerald-300';
    }

    if (hideHeartWrapEl) {
      hideHeartWrapEl.style.transform = `scale(${pulseScale.toFixed(3)})`;
      hideHeartWrapEl.className = highAlert
        ? 'flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/70 bg-rose-950/70 transition-transform duration-75'
        : warning
        ? 'flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/60 bg-amber-950/60 transition-transform duration-75'
        : 'flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-950/50 transition-transform duration-75';
    }

    if (hideHeartSvgEl) {
      hideHeartSvgEl.setAttribute(
        'class',
        highAlert
          ? 'h-5 w-5 text-rose-400'
          : warning
          ? 'h-5 w-5 text-amber-300'
          : 'h-5 w-5 text-emerald-400'
      );
    }

    if (hidePanelEl) {
      hidePanelEl.className = highAlert
        ? 'absolute bottom-8 left-1/2 -translate-x-1/2 z-30 w-[320px] sm:w-[376px] max-w-[calc(100vw-24px)] rounded-2xl border border-rose-500/70 bg-slate-950/92 p-3.5 shadow-2xl pointer-events-auto'
        : warning
        ? 'absolute bottom-8 left-1/2 -translate-x-1/2 z-30 w-[320px] sm:w-[376px] max-w-[calc(100vw-24px)] rounded-2xl border border-amber-400/60 bg-slate-950/92 p-3.5 shadow-2xl pointer-events-auto'
        : 'absolute bottom-8 left-1/2 -translate-x-1/2 z-30 w-[320px] sm:w-[376px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-700/90 bg-slate-950/92 p-3.5 shadow-2xl pointer-events-auto';
    }

    if (hideThreatLabelEl) {
      const dist = gameState.nearestThreatDist ?? 999;
      if (dist < 8) {
        hideThreatLabelEl.textContent = 'Very close';
        hideThreatLabelEl.className = 'mt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-400';
      } else if (dist < 15) {
        hideThreatLabelEl.textContent = 'Nearby';
        hideThreatLabelEl.className = 'mt-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300';
      } else if (dist < 22) {
        hideThreatLabelEl.textContent = 'Moving past';
        hideThreatLabelEl.className = 'mt-0.5 font-mono text-[10px] uppercase tracking-wider text-sky-300';
      } else {
        hideThreatLabelEl.textContent = 'All quiet';
        hideThreatLabelEl.className = 'mt-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400';
      }
    }

    if (hideFeedbackEl) {
      hideFeedbackEl.textContent = gameState.hideFeedback || 'Space in the green zone';
      hideFeedbackEl.className =
        gameState.hideFeedbackTone === 'miss'
          ? 'font-mono text-[11px] font-bold text-rose-400'
          : 'font-mono text-[11px] font-semibold text-emerald-300';
    }

    if (hideTorchHintEl) {
      hideTorchHintEl.classList.toggle('hidden', !(gameState.torchOn && gameState.battery > 0));
    }

    const zStart = Math.max(0, Math.min(1, gameState.hideZoneStart));
    const zEnd = Math.max(zStart, Math.min(1, gameState.hideZoneEnd));
    const cursor = Math.max(0, Math.min(1, gameState.hideCursor));
    const inZone = cursor >= zStart - 0.03 && cursor <= zEnd + 0.03;

    if (hideZoneEl) {
      hideZoneEl.style.left = `${(zStart * 100).toFixed(2)}%`;
      hideZoneEl.style.width = `${((zEnd - zStart) * 100).toFixed(2)}%`;
      hideZoneEl.className = inZone
        ? 'absolute top-0 bottom-0 rounded-sm border-x border-emerald-200 bg-emerald-400/55 shadow-[0_0_12px_rgba(52,211,153,0.7)]'
        : 'absolute top-0 bottom-0 rounded-sm border-x border-emerald-300/75 bg-emerald-500/30';
    }

    if (hideCursorEl) {
      hideCursorEl.style.left = `${(cursor * 100).toFixed(2)}%`;
      hideCursorEl.className = inZone
        ? 'absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-full bg-emerald-100 shadow-[0_0_12px_rgba(167,243,208,1)]'
        : 'absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]';
    }

    if (hidePanicWrapEl && hidePanicBarEl && hidePanicPctEl) {
      const showPanic = bpm >= 135 || gameState.hidePanic > 0.02;
      hidePanicWrapEl.classList.toggle('hidden', !showPanic);
      const pct = Math.round(Math.max(0, Math.min(1, gameState.hidePanic)) * 100);
      hidePanicBarEl.style.width = `${pct}%`;
      hidePanicPctEl.textContent = `${pct}%`;
    }
  }

  function updateWorldPrompt(target, camera, elapsed = 0) {
    if (
      !worldPromptEl ||
      !target ||
      !camera ||
      gameState.screen !== 'playing' ||
      gameState.isHiding ||
      gameState.paused ||
      Boolean(gameState.activeModal) ||
      gameState.isCaughtScreen
    ) {
      worldPromptEl?.classList.add('hidden');
      if (
        !target ||
        gameState.screen !== 'playing' ||
        gameState.isHiding ||
        gameState.paused ||
        Boolean(gameState.activeModal) ||
        gameState.isCaughtScreen
      ) {
        interactPromptEl.classList.add('hidden');
      }
      return;
    }

    projectVec.copy(target.position).project(camera);
    const inFront = projectVec.z >= -1 && projectVec.z <= 1;

    if (!inFront) {
      // Fallback bottom-center prompt when standing beside an object behind camera
      worldPromptEl.classList.add('hidden');
      if (gameState.interactPrompt) {
        interactPromptEl.textContent = gameState.interactPrompt;
        interactPromptEl.classList.remove('hidden');
      }
      return;
    }

    interactPromptEl.classList.add('hidden');
    worldPromptEl.classList.remove('hidden');

    const w = window.innerWidth;
    const h = window.innerHeight;
    const rawX = (projectVec.x * 0.5 + 0.5) * w;
    const rawY = (-projectVec.y * 0.5 + 0.5) * h;
    const bob = Math.sin(elapsed * 4.5) * 3;
    const half = Math.max(76, worldPromptEl.offsetWidth / 2 + 8); // keeps long labels on the screen
    const px = Math.max(half, Math.min(w - half, rawX));
    const py = Math.max(forceMobileControls ? 128 : 88, Math.min(h - 92, rawY + bob));

    worldPromptEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`;

    const sig = `${target.key}|${target.type}|${target.label}|${forceMobileControls}`;
    if (sig !== lastWorldPromptSig) {
      lastWorldPromptSig = sig;
      if (worldPromptKeyEl) worldPromptKeyEl.textContent = forceMobileControls ? 'Tap' : target.key;
      worldPromptEl.dataset.key = target.key;
      if (worldPromptLabelEl) worldPromptLabelEl.textContent = target.label;

      const isAmber =
        target.type === 'collectible' ||
        target.type === 'keycard' ||
        target.type === 'notice' ||
        target.type === 'clock_secret';
      const isEmerald =
        target.type === 'bike' ||
        target.type === 'charger' ||
        target.type === 'power_bank';
      const isTeal = target.type === 'npc';
      const isRose = target.type === 'server_keypad' || target.type === 'fuse_box';

      const borderClass = isTeal
        ? 'border-teal-400/80'
        : isEmerald
        ? 'border-emerald-400/80'
        : isAmber
        ? 'border-amber-400/80'
        : isRose
        ? 'border-rose-400/80'
        : 'border-sky-400/80';
      const keyClass = isTeal
        ? 'border-teal-200/80 bg-teal-400'
        : isEmerald
        ? 'border-emerald-200/80 bg-emerald-400'
        : isAmber
        ? 'border-amber-200/80 bg-amber-400'
        : isRose
        ? 'border-rose-200/80 bg-rose-400'
        : 'border-sky-200/80 bg-sky-400';

      if (worldPromptPillEl) {
        worldPromptPillEl.className = `flex items-center gap-2 rounded-xl border ${borderClass} bg-slate-950/92 px-2.5 py-1.5 shadow-[0_6px_22px_rgba(2,6,23,0.85)] backdrop-blur-sm`;
      }
      if (worldPromptKeyEl) {
        worldPromptKeyEl.className = `flex h-6 min-w-6 items-center justify-center rounded-md border ${keyClass} px-1.5 font-mono text-xs font-extrabold leading-none text-slate-950 shadow-sm`;
      }
      if (worldPromptCaretEl) {
        worldPromptCaretEl.className = `mx-auto -mt-1 h-2 w-2 rotate-45 border-r border-b ${borderClass} bg-slate-950/92`;
      }
    }
  }

  return {
    syncUI,
    setLoadingProgress,
    renderMinimap,
    updateHideMiniGame,
    updateWorldPrompt,
  };
}
