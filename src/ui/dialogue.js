import { DIALOGUES, isOptionUnlocked, isSceneAvailable } from '../game/dialogues.js';
import { gameState, notifyState } from '../game/state.js';
import { submitChoice } from '../services/session.js';
import { audio } from '../utils/audio.js';
import { escapeHtml } from '../utils/html.js';

/**
 * The conversation panel. It sits at the bottom of the screen so the campus
 * stays visible, and options can be picked by click, tap or number key.
 */
export function createDialogueUI(container) {
  const root = document.createElement('div');
  root.id = 'dialogue-root';
  root.className = 'fixed inset-0 z-40 hidden items-end justify-center bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent p-3 sm:p-6';
  container.appendChild(root);

  let sceneId = null;
  let nodeId = 'start';
  let playerLine = null; // what the player just said
  let mustAnswer = false; // true when a guard has stopped the player
  let busy = false;
  let error = null;
  let shown = null; // avoids rebuilding the panel when nothing changed

  const isOpen = () => gameState.activeModal === 'dialogue' && gameState.screen === 'playing';
  const currentNode = () => DIALOGUES[sceneId].nodes[nodeId];

  function open(id, { caught = false } = {}) {
    if (!isSceneAvailable(id, gameState)) return;
    if (document.pointerLockElement) document.exitPointerLock();
    sceneId = id;
    nodeId = 'start';
    playerLine = null;
    mustAnswer = caught;
    busy = false;
    error = null;
    shown = null;
    gameState.activeModal = 'dialogue';
    notifyState();
  }

  function close() {
    if (busy || (mustAnswer && currentNode().options)) return;
    gameState.activeModal = null;
    notifyState();
  }

  async function pick(option) {
    if (busy || !isOptionUnlocked(option, gameState)) return;
    audio.playTorchClick();
    error = null;

    if (option.choice) {
      const { choices } = gameState; // a new run gets a new object
      busy = true;
      render();
      const result = await submitChoice(sceneId, option.choice);
      busy = false;
      if (result.error) {
        error = result.error;
        render();
        return;
      }
      choices[sceneId] = result.choiceId;
      nodeId = result.choiceId;
    } else {
      nodeId = option.next;
    }
    playerLine = option.text;
    if (DIALOGUES[sceneId].terminal) audio.playSmsChime();
    notifyState();
  }

  function renderOption(option, index) {
    const unlocked = isOptionUnlocked(option, gameState);
    return `
      <button data-option="${index}" ${unlocked && !busy ? '' : 'disabled'}
        class="flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
          unlocked
            ? 'border-slate-600 bg-slate-900 text-slate-100 hover:border-sky-400 hover:bg-slate-800 disabled:opacity-60'
            : 'border-dashed border-slate-700 bg-slate-950 text-slate-400'
        }">
        <span class="font-mono text-xs font-bold text-slate-400 pt-0.5">${index + 1}</span>
        <span>${unlocked ? escapeHtml(option.text) : `Locked: ${escapeHtml(option.lockedHint)}`}</span>
      </button>`;
  }

  function render() {
    const visible = isOpen();
    root.classList.toggle('hidden', !visible);
    root.classList.toggle('flex', visible);
    if (!visible) {
      root.innerHTML = '';
      shown = null;
      return;
    }

    const key = [sceneId, nodeId, busy, error].join('|');
    if (key === shown) return;
    shown = key;

    const scene = DIALOGUES[sceneId];
    const node = currentNode();
    const canLeave = !node.options || !mustAnswer;
    root.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="dialogue-speaker" tabindex="-1"
        class="max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950/95 p-4 sm:p-6 shadow-2xl focus:outline-none">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 id="dialogue-speaker" class="font-display text-xl font-bold" style="color:${scene.accent}">${escapeHtml(scene.speaker)}</h2>
            <p class="text-xs text-slate-400">${escapeHtml(scene.setting)}</p>
          </div>
          ${
            canLeave && node.options
              ? '<button data-leave class="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white">Leave (Esc)</button>'
              : ''
          }
        </div>

        ${playerLine ? `<p class="mt-3 text-sm text-slate-400">You: ${escapeHtml(playerLine)}</p>` : ''}
        <div aria-live="polite" class="mt-3 space-y-2 leading-relaxed ${
          scene.terminal ? 'font-mono text-sm text-emerald-300' : 'text-base text-slate-100'
        }">
          ${node.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
        </div>

        ${node.effect ? `<p class="mt-4 rounded-xl border border-amber-400/40 bg-amber-950/40 px-3.5 py-2.5 text-sm text-amber-100">${escapeHtml(node.effect)}</p>` : ''}
        ${error ? `<p role="alert" class="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-200">${escapeHtml(error)}</p>` : ''}

        <div class="mt-4 space-y-2">
          ${
            node.options
              ? node.options.map(renderOption).join('')
              : '<button data-leave class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400">Continue (Enter)</button>'
          }
        </div>
      </div>`;

    root.querySelectorAll('[data-option]').forEach((button) => {
      button.addEventListener('click', () => pick(node.options[Number(button.dataset.option)]));
    });
    root.querySelector('[data-leave]')?.addEventListener('click', close);
    root.querySelector('[role="dialog"]').focus();
  }

  window.addEventListener('keydown', (e) => {
    if (!isOpen() || e.repeat) return;
    const { options } = currentNode();
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (options && digit) {
      const option = options[Number(digit[1]) - 1];
      if (option) pick(option);
    } else if (!options && e.code === 'Enter') {
      e.preventDefault(); // the focused button must not also be clicked
      close();
    }
  });

  return { open, close, render };
}
