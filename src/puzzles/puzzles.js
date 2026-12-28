import {
  addItemToInventory,
  endNight,
  gameState,
  notifyState,
  queueSms,
  recordClue,
} from '../game/state.js';
import {
  CLOCK_TERMINAL_CHOICE,
  NPC_DIALOGUES,
  PROLOGUE_SLIDES,
  RELIC_LORE,
  WORLD_NOTICES,
} from '../game/story.js';
import { submitPuzzle } from '../services/session.js';
import { audio } from '../utils/audio.js';
import { escapeHtml } from '../utils/html.js';

const WIRE_DEFS = [
  { id: 'LIVE-A', label: 'LIVE-A (Main Bus)', color: '#ef4444' },
  { id: 'AUX-B', label: 'AUX-B (Streetlamps)', color: '#f59e0b' },
  { id: 'HALL-C', label: 'HALL-C (Corridor)', color: '#38bdf8' },
  { id: 'EXIT-D', label: 'EXIT-D (Gate Grid)', color: '#10b981' },
];

const wireById = (id) => WIRE_DEFS.find((w) => w.id === id);

/**
 * Renders and manages interactive puzzle modals. The codes and the wiring come from
 * gameState.puzzles, which is different in every game:
 * - Whiteboard clue viewer ('whiteboard')
 * - Lab PC password terminal ('pc')
 * - Corridor Fuse Box wire-matching ('fuse')
 * - Server Room 8-bit binary keypad ('keypad')
 */
export function createPuzzleUI(container) {
  const modalRoot = document.createElement('div');
  modalRoot.id = 'puzzle-modal-root';
  modalRoot.className = 'fixed inset-0 z-40 hidden items-center justify-center p-4 bg-slate-950/80';
  container.appendChild(modalRoot);

  // Local transient state per puzzle
  let pcInput = '';
  let pcFeedback = null;
  let pcBusy = false;

  let selectedWire = null;
  let fusePairs = {}; // { wireId: socketId }
  let fuseFeedback = null;
  let fuseBusy = false;

  let keypadBits = '';
  let keypadFeedback = null;
  let keypadBusy = false;

  let prologueIndex = 0;
  let activeNpcTopicId = null;
  let lastRenderedKey = '';

  function showCompletionToast(text) {
    gameState.itemCallout = {
      text,
      nonce: Date.now() + Math.random(),
    };
  }

  function finishPrologue() {
    closeModal();
    audio.playSmsChime();
    queueSms(
      'sms_intro',
      'Unknown (1998)',
      '12:00 AM — You have until dawn. Check Aina’s yellow note on Desk 4 and the Whiteboard.'
    );
  }

  function closeModal() {
    gameState.activeModal = null;
    gameState.activeLoreId = null;
    gameState.activeNoticeId = null;
    gameState.activeNpcId = null;
    activeNpcTopicId = null;
    notifyState();
  }

  function openModal(modalName, payload = null) {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    if (modalName === 'pc') {
      pcInput = '';
      pcFeedback = null;
      pcBusy = false;
    } else if (modalName === 'fuse') {
      selectedWire = null;
      fusePairs = {};
      fuseFeedback = null;
      fuseBusy = false;
    } else if (modalName === 'keypad') {
      keypadBits = '';
      keypadFeedback = null;
      keypadBusy = false;
    } else if (modalName === 'prologue') {
      prologueIndex = 0;
    } else if (modalName === 'lore') {
      gameState.activeLoreId = payload;
    } else if (modalName === 'notice') {
      gameState.activeNoticeId = payload;
      if (payload) recordClue(`notice_${payload}`);
    } else if (modalName === 'npc') {
      gameState.activeNpcId = payload;
      activeNpcTopicId = null;
    }
    gameState.activeModal = modalName;
    notifyState();
  }

  function renderWhiteboard() {
    const { labCode, lockNumber } = gameState.puzzles;
    modalRoot.innerHTML = `
      <div class="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <p class="text-xs font-mono uppercase tracking-widest text-sky-400">FSKTM Computer Lab</p>
            <h2 class="text-xl font-display font-bold text-slate-100">Whiteboard Notes</h2>
          </div>
          <button data-action="close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
            Close (E / Esc)
          </button>
        </div>

        <div class="rounded-xl border-4 border-slate-700 bg-slate-100 p-5 text-slate-900">
          <div class="font-mono text-sm font-bold tracking-wide text-slate-700 mb-4">
            FSKTM COMPUTER LAB OVERRIDE
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div class="rounded-lg bg-amber-200 p-4 border border-amber-400">
              <div class="text-xs font-semibold uppercase tracking-wider text-amber-900">1. Lab Code</div>
              <div class="mt-1 font-mono text-3xl font-bold text-slate-900">${escapeHtml(labCode)}</div>
            </div>
            <div class="rounded-lg bg-rose-200 p-4 border border-rose-400">
              <div class="text-xs font-semibold uppercase tracking-wider text-rose-900">2. Lock Number</div>
              <div class="mt-1 font-mono text-3xl font-bold text-rose-950">${escapeHtml(lockNumber)}</div>
            </div>
          </div>
          <div class="rounded-md bg-slate-200 px-3 py-2 text-center font-mono text-sm font-bold text-slate-800">
            Format: [CODE][NUMBER] — Use on the Instructor PC Terminal
          </div>
        </div>
      </div>
    `;

    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
  }

  function renderLabPc() {
    modalRoot.innerHTML = `
      <div class="w-full max-w-md rounded-2xl border border-sky-500/40 bg-slate-900 p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <p class="text-xs font-mono uppercase tracking-widest text-sky-400">Lab Terminal · Door Lock</p>
            <h2 class="text-xl font-display font-bold text-slate-100">Instructor PC Override</h2>
          </div>
          <button data-action="close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
            Close
          </button>
        </div>

        <div class="rounded-xl border border-slate-700 bg-slate-950 p-4 font-mono text-xs text-sky-300 mb-4 space-y-1">
          <div>&gt; STATUS: MAGNETIC DOOR SEALED</div>
          <div>&gt; HINT: Check the lab whiteboard for [CODE][NUMBER].</div>
        </div>

        <form id="lab-pc-form" class="space-y-3">
          <label class="block">
            <span class="text-xs font-medium text-slate-300">Override Password</span>
            <input
              id="lab-pc-input"
              type="text"
              autocomplete="off"
              placeholder="Enter override password..."
              value="${escapeHtml(pcInput)}"
              class="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-base uppercase tracking-wider text-slate-100 focus:border-sky-400 focus:outline-none"
            />
          </label>

          ${
            pcFeedback
              ? `<div class="rounded-lg border px-3 py-2 text-xs font-medium ${
                  pcFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-950/60 text-rose-300'
                }">${escapeHtml(pcFeedback.text)}</div>`
              : ''
          }

          <div class="flex gap-2 pt-1">
            <button
              type="submit"
              ${pcBusy ? 'disabled' : ''}
              class="flex-1 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              ${pcBusy ? 'Verifying...' : 'Unlock Lab Door'}
            </button>
          </div>
        </form>
      </div>
    `;

    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
    const inputEl = modalRoot.querySelector('#lab-pc-input');
    inputEl?.focus();
    inputEl?.addEventListener('input', (e) => {
      pcInput = e.target.value;
    });

    modalRoot.querySelector('#lab-pc-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (pcBusy) return;
      pcBusy = true;
      render(true);
      const res = await submitPuzzle('lab_pc', pcInput);
      pcBusy = false;
      if (res.correct) {
        audio.playSuccess();
        gameState.labDoorUnlocked = true;
        gameState.checkpoint = [-30, 0, -42];
        addItemToInventory('Lab Override Log');
        gameState.bannerMessage =
          'Lab door unlocked! Step outside and fix the Fuse Box to restore campus lights.';
        showCompletionToast('Lab Door Unlocked!');
        closeModal();
        audio.playSmsChime();
        queueSms(
          'sms_lab_unlocked',
          'Aina',
          'Did the Block B magnetic door just unlock?! Get outside and watch out for Pak Mat’s torch!'
        );
      } else {
        audio.playFail();
        pcFeedback = { ok: false, text: res.message };
        render(true);
      }
    });
  }

  function renderFuseBox() {
    const connectedCount = Object.keys(fusePairs).length;
    const { terminals } = gameState.puzzles;
    const wires = gameState.puzzles.wires.map(wireById);

    const leftButtons = wires.map((w, idx) => {
      const isSelected = selectedWire === w.id;
      const pairedSocket = fusePairs[w.id];
      return `
        <button
          data-wire="${w.id}"
          data-index="${idx}"
          class="w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-mono transition ${
            isSelected
              ? 'border-white bg-slate-800 text-white'
              : pairedSocket
              ? 'border-slate-600 bg-slate-800/80 text-slate-200'
              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
          }"
        >
          <span class="flex items-center gap-2">
            <span class="inline-block h-3 w-3 rounded-sm" style="background:${w.color}"></span>
            <span>${w.label}</span>
          </span>
          <span class="text-[11px] text-slate-400">${pairedSocket ? 'Linked' : 'Select'}</span>
        </button>
      `;
    }).join('');

    const rightButtons = terminals.map((sid, idx) => {
      const def = wireById(sid);
      const linkedWireId = Object.keys(fusePairs).find((k) => fusePairs[k] === sid);
      const linkedDef = wireById(linkedWireId);
      return `
        <button
          data-socket="${sid}"
          data-index="${idx}"
          class="w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-mono transition ${
            linkedDef
              ? 'border-slate-500 bg-slate-800 text-white'
              : selectedWire
              ? 'border-amber-400/60 bg-slate-950 text-slate-100 hover:bg-slate-900'
              : 'border-slate-700 bg-slate-950 text-slate-300'
          }"
        >
          <span class="flex items-center gap-2">
            <span class="inline-block h-3 w-3 rounded-sm" style="background:${def ? def.color : '#64748b'}"></span>
            <span>TERM ${sid}</span>
          </span>
          <span class="text-[11px] ${linkedDef ? 'text-emerald-300' : 'text-slate-500'}">
            ${linkedDef ? linkedDef.id : 'Socket'}
          </span>
        </button>
      `;
    }).join('');

    // Build SVG wire paths between left index and right index
    const wireLines = Object.entries(fusePairs)
      .map(([wireId, socketId]) => {
        const lIdx = wires.findIndex((w) => w.id === wireId);
        const rIdx = terminals.indexOf(socketId);
        const def = wires[lIdx];
        if (lIdx < 0 || rIdx < 0 || !def) return '';
        const y1 = 22 + lIdx * 52;
        const y2 = 22 + rIdx * 52;
        return `<path d="M 4 ${y1} C 45 ${y1}, 45 ${y2}, 86 ${y2}" stroke="${def.color}" stroke-width="4" fill="none" stroke-linecap="round" />`;
      })
      .join('');

    modalRoot.innerHTML = `
      <div class="w-full max-w-2xl rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <p class="text-xs font-mono uppercase tracking-widest text-amber-400">FCS Exterior Breaker</p>
            <h2 class="text-xl font-display font-bold text-slate-100">Campus Power Fuse Box</h2>
          </div>
          <button data-action="close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
            Close
          </button>
        </div>

        <p class="text-xs text-slate-300 mb-4">
          Click a colored wire on the left, then click its matching colored terminal on the right (${connectedCount}/4 connected).
        </p>

        <div class="grid grid-cols-[1fr_90px_1fr] items-start gap-2 rounded-xl border border-slate-800 bg-slate-950 p-4 mb-4">
          <div class="space-y-2.5">${leftButtons}</div>
          <svg viewBox="0 0 90 205" class="h-[205px] w-[90px] overflow-visible">${wireLines}</svg>
          <div class="space-y-2.5">${rightButtons}</div>
        </div>

        ${
          fuseFeedback
            ? `<div class="mb-3 rounded-lg border px-3 py-2 text-xs font-medium ${
                fuseFeedback.ok
                  ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-950/60 text-rose-300'
              }">${escapeHtml(fuseFeedback.text)}</div>`
            : ''
        }

        <div class="flex items-center justify-between gap-3">
          <button id="fuse-reset-btn" class="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700">
            Clear Wires
          </button>
          <button
            id="fuse-submit-btn"
            ${connectedCount < 4 || fuseBusy ? 'disabled' : ''}
            class="flex-1 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
          >
            ${fuseBusy ? 'Testing Grid...' : 'Engage Main Breakers'}
          </button>
        </div>
      </div>
    `;

    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
    modalRoot.querySelector('#fuse-reset-btn')?.addEventListener('click', () => {
      selectedWire = null;
      fusePairs = {};
      fuseFeedback = null;
      render(true);
    });

    modalRoot.querySelectorAll('[data-wire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wid = btn.getAttribute('data-wire');
        audio.playTorchClick();
        selectedWire = selectedWire === wid ? null : wid;
        fuseFeedback = null;
        render(true);
      });
    });

    modalRoot.querySelectorAll('[data-socket]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-socket');
        if (!selectedWire) return;
        audio.playTorchClick();
        // Remove any previous wire attached to this socket
        for (const key of Object.keys(fusePairs)) {
          if (fusePairs[key] === sid) delete fusePairs[key];
        }
        fusePairs[selectedWire] = sid;
        selectedWire = null;
        fuseFeedback = null;
        render(true);
      });
    });

    modalRoot.querySelector('#fuse-submit-btn')?.addEventListener('click', async () => {
      if (fuseBusy || Object.keys(fusePairs).length < 4) return;
      fuseBusy = true;
      render(true);
      const payload = Object.entries(fusePairs).map(([wire, socket]) => ({ wire, socket }));
      const res = await submitPuzzle('fuse_box', payload);
      fuseBusy = false;
      if (res.correct) {
        audio.playSuccess();
        gameState.powerRestored = true;
        gameState.checkpoint = [-28, 0, -37];
        if (!gameState.voiceEventTriggered && gameState.mode === 'story') {
          gameState.voiceEventTriggered = true;
          audio.playStaticVoice();
          gameState.voiceSubtitle = 'Come to the server room...';
        }
        gameState.bannerMessage =
          'Campus power restored! Grab the Old Floppy Disk at Cafeteria before entering the Server Room.';
        showCompletionToast('Campus Power Restored!');
        closeModal();
        audio.playSmsChime();
        queueSms(
          'sms_power_on',
          'Unknown (1998)',
          'The lights are back. Do NOT obey the PA voice yet—visit the Cafeteria crates for my disk first.'
        );
      } else {
        audio.playFail();
        fuseFeedback = { ok: false, text: res.message };
        render(true);
      }
    });
  }

  function renderServerKeypad() {
    const [rackA, rackB] = gameState.puzzles.racks;
    const bitSlots = Array.from({ length: 8 }, (_, idx) => {
      const ch = keypadBits[idx] ?? '_';
      const sep = idx === 3 ? 'mr-3' : '';
      return `<div class="h-11 w-9 ${sep} flex items-center justify-center rounded-lg border ${
        keypadBits[idx] !== undefined
          ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
          : 'border-slate-700 bg-slate-950 text-slate-600'
      } font-mono text-lg font-bold">${ch}</div>`;
    }).join('');

    modalRoot.innerHTML = `
      <div class="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <p class="text-xs font-mono uppercase tracking-widest text-rose-400">FCS Server Room</p>
            <h2 class="text-xl font-display font-bold text-slate-100">8-Bit Binary Keypad</h2>
          </div>
          <button data-action="close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
            Close
          </button>
        </div>

        <div class="grid grid-cols-2 gap-3 mb-4">
          <div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
            <div class="text-[11px] font-mono text-slate-400">RACK A (4-bit)</div>
            <div class="text-2xl font-mono font-bold text-cyan-300 mt-0.5">${Number(rackA)}</div>
          </div>
          <div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
            <div class="text-[11px] font-mono text-slate-400">RACK B (4-bit)</div>
            <div class="text-2xl font-mono font-bold text-amber-300 mt-0.5">${Number(rackB)}</div>
          </div>
        </div>

        <p class="text-xs text-slate-400 mb-3 text-center">
          Convert Rack A then Rack B into 4-bit binary (8 bits total).
        </p>

        <div class="flex justify-center gap-1.5 mb-4">${bitSlots}</div>

        ${
          keypadFeedback
            ? `<div class="mb-3 rounded-lg border px-3 py-2 text-xs font-medium ${
                keypadFeedback.ok
                  ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-950/60 text-rose-300'
              }">${escapeHtml(keypadFeedback.text)}</div>`
            : ''
        }

        <div class="grid grid-cols-2 gap-3 mb-3">
          <button data-bit="0" class="rounded-xl border border-slate-700 bg-slate-800 py-3.5 font-mono text-2xl font-bold text-slate-100 hover:bg-slate-700">0</button>
          <button data-bit="1" class="rounded-xl border border-slate-700 bg-slate-800 py-3.5 font-mono text-2xl font-bold text-cyan-300 hover:bg-slate-700">1</button>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <button id="kp-back" class="rounded-xl border border-slate-700 bg-slate-950 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800">Back</button>
          <button id="kp-clear" class="rounded-xl border border-slate-700 bg-slate-950 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800">Clear</button>
          <button
            id="kp-submit"
            ${keypadBits.length < 8 || keypadBusy ? 'disabled' : ''}
            class="rounded-xl bg-rose-500 py-2.5 text-xs font-bold text-white hover:bg-rose-400 disabled:opacity-40"
          >
            ${keypadBusy ? '...' : 'Unlock'}
          </button>
        </div>
      </div>
    `;

    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
    modalRoot.querySelectorAll('[data-bit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (keypadBits.length >= 8) return;
        audio.playTorchClick();
        keypadBits += btn.getAttribute('data-bit');
        keypadFeedback = null;
        render(true);
      });
    });
    modalRoot.querySelector('#kp-back')?.addEventListener('click', () => {
      keypadBits = keypadBits.slice(0, -1);
      keypadFeedback = null;
      render(true);
    });
    modalRoot.querySelector('#kp-clear')?.addEventListener('click', () => {
      keypadBits = '';
      keypadFeedback = null;
      render(true);
    });
    modalRoot.querySelector('#kp-submit')?.addEventListener('click', async () => {
      if (keypadBusy || keypadBits.length < 8) return;
      keypadBusy = true;
      render(true);
      const res = await submitPuzzle('server_keypad', keypadBits);
      keypadBusy = false;
      if (res.correct) {
        audio.playSuccess();
        gameState.serverDoorUnlocked = true;
        gameState.bannerMessage =
          'Server Room unlocked! Step inside to pick up the Main Gate Keycard.';
        showCompletionToast('Server Room Unsealed!');
        closeModal();
        audio.playSmsChime();
        queueSms(
          'sms_server_open',
          'Pak Mat (Security)',
          'Alert: Server Room B opened. Grab the Keycard and move fast toward the Main Gate!'
        );
      } else {
        audio.playFail();
        keypadFeedback = { ok: false, text: res.message };
        render(true);
      }
    });
  }

  function renderPrologue() {
    const slide = PROLOGUE_SLIDES[prologueIndex] || PROLOGUE_SLIDES[0];
    const isLast = prologueIndex >= PROLOGUE_SLIDES.length - 1;
    const dots = PROLOGUE_SLIDES.map(
      (_, i) =>
        `<span class="inline-block h-1.5 w-6 rounded-full ${
          i === prologueIndex ? 'bg-amber-400' : 'bg-slate-700'
        }"></span>`
    ).join('');

    modalRoot.innerHTML = `
      <div class="w-full max-w-xl rounded-3xl border border-slate-700 bg-slate-950 p-6 sm:p-8 shadow-2xl">
        <div class="flex items-center justify-between gap-2 mb-4">
          <span class="font-mono text-[11px] font-bold uppercase tracking-[0.2em]" style="color:${slide.accent}">
            ${escapeHtml(slide.stamp)}
          </span>
          <button id="prologue-skip" class="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 font-mono text-[11px] text-slate-300 hover:text-white">
            Skip Intro
          </button>
        </div>

        <h2 class="font-display text-2xl sm:text-3xl font-bold text-slate-100 leading-tight">
          ${escapeHtml(slide.title)}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-slate-300">
          ${escapeHtml(slide.body)}
        </p>

        <div class="mt-5 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-3 font-mono text-xs italic text-amber-200 leading-relaxed">
          ${escapeHtml(slide.quote)}
        </div>

        <div class="mt-6 flex items-center justify-between gap-4">
          <div class="flex items-center gap-1.5">${dots}</div>
          <button id="prologue-next" class="rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400">
            ${isLast ? 'Wake Up in Lab →' : 'Continue →'}
          </button>
        </div>
      </div>
    `;

    modalRoot.querySelector('#prologue-skip')?.addEventListener('click', finishPrologue);
    modalRoot.querySelector('#prologue-next')?.addEventListener('click', () => {
      audio.playTorchClick();
      if (isLast) {
        finishPrologue();
      } else {
        prologueIndex += 1;
        render(true);
      }
    });
  }

  function renderLoreModal() {
    const lore = RELIC_LORE[gameState.activeLoreId];
    if (!lore) {
      closeModal();
      return;
    }

    modalRoot.innerHTML = `
      <div class="w-full max-w-lg rounded-2xl border border-amber-500/50 bg-slate-950 p-6 shadow-2xl">
        <div class="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 mb-4">
          <div>
            <p class="font-mono text-[10px] font-bold uppercase tracking-widest" style="color:${lore.accent}">
              ${escapeHtml(lore.stamp)}
            </p>
            <h2 class="mt-0.5 font-display text-2xl font-bold text-slate-100">${escapeHtml(lore.title)}</h2>
            <p class="text-xs font-mono text-slate-400">${escapeHtml(lore.subtitle)}</p>
          </div>
          <span class="rounded-lg border border-amber-400/40 bg-amber-950/60 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
            ${gameState.collectibles.length}/5
          </span>
        </div>

        <div class="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm leading-relaxed text-slate-200">
          ${escapeHtml(lore.excerpt)}
        </div>

        <div class="mt-3 rounded-lg border border-sky-500/30 bg-sky-950/30 px-3.5 py-2.5 text-xs text-sky-200">
          <strong class="font-mono uppercase text-[10px] tracking-wider text-sky-400 block mb-0.5">Clue Note</strong>
          ${escapeHtml(lore.hint)}
        </div>

        <button data-action="close" class="mt-5 w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400">
          Pocket Relic &amp; Continue (E / Esc)
        </button>
      </div>
    `;
    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
  }

  function renderNoticeModal() {
    const notice = WORLD_NOTICES[gameState.activeNoticeId];
    if (!notice) {
      closeModal();
      return;
    }

    const paragraphs = notice.body
      .map((p) => `<p class="text-sm leading-relaxed text-slate-200">${escapeHtml(p)}</p>`)
      .join('');

    modalRoot.innerHTML = `
      <div class="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl">
        <div class="border-b border-slate-800 pb-3 mb-4">
          <p class="font-mono text-[10px] font-bold uppercase tracking-widest" style="color:${notice.accent}">
            ${escapeHtml(notice.stamp)}
          </p>
          <h2 class="mt-0.5 font-display text-2xl font-bold text-slate-100">${escapeHtml(notice.title)}</h2>
          <p class="text-xs font-mono text-slate-400">${escapeHtml(notice.subtitle)}</p>
        </div>

        <div class="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4">${paragraphs}</div>

        <button data-action="close" class="mt-5 w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700">
          Close Note (E / Esc)
        </button>
      </div>
    `;
    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
  }

  function renderNpcModal() {
    const npc = NPC_DIALOGUES[gameState.activeNpcId];
    if (!npc) {
      closeModal();
      return;
    }

    const activeTopic = npc.topics.find((t) => t.id === activeNpcTopicId) || null;
    const reply = activeTopic?.reply ?? npc.greeting;
    const speechText = typeof reply === 'function' ? reply(gameState.puzzles) : reply;

    const topicButtons = npc.topics
      .map((t) => {
        const isActive = t.id === activeNpcTopicId;
        const alreadyAsked = t.clueId && gameState.discoveredClues.includes(t.clueId);
        return `
          <button
            data-npc-topic="${escapeHtml(t.id)}"
            class="w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition ${
              isActive
                ? 'border-teal-400 bg-teal-950/70 text-teal-100'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500 hover:bg-slate-800'
            }"
          >
            <span>${escapeHtml(t.label)}</span>
            ${
              alreadyAsked
                ? '<span class="shrink-0 font-mono text-[10px] uppercase tracking-wider text-teal-400">Noted</span>'
                : '<span class="shrink-0 font-mono text-[10px] text-slate-500">Ask →</span>'
            }
          </button>
        `;
      })
      .join('');

    modalRoot.innerHTML = `
      <div class="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl">
        <div class="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 mb-4">
          <div>
            <p class="font-mono text-[10px] font-bold uppercase tracking-widest" style="color:${escapeHtml(npc.accent)}">
              ${escapeHtml(npc.role)}
            </p>
            <h2 class="mt-0.5 font-display text-2xl font-bold text-slate-100">${escapeHtml(npc.name)}</h2>
          </div>
          <button data-action="close" class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
            Close (E / Esc)
          </button>
        </div>

        <div class="rounded-xl border border-slate-800 bg-slate-900 p-4 mb-4">
          ${
            activeTopic
              ? `<div class="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">“${escapeHtml(activeTopic.label)}”</div>`
              : ''
          }
          <p class="text-sm leading-relaxed text-slate-100">${escapeHtml(speechText)}</p>
        </div>

        <div class="space-y-2 mb-4">
          <div class="font-mono text-[10px] uppercase tracking-widest text-slate-400 px-0.5">Ask About</div>
          ${topicButtons}
        </div>

        <button data-action="close" class="w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700">
          Say Goodbye (E / Esc)
        </button>
      </div>
    `;

    modalRoot.querySelectorAll('[data-action="close"]').forEach((btn) => {
      btn.addEventListener('click', closeModal);
    });
    modalRoot.querySelectorAll('[data-npc-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topicId = btn.getAttribute('data-npc-topic');
        const topic = npc.topics.find((t) => t.id === topicId);
        if (!topic) return;
        audio.playTorchClick();
        activeNpcTopicId = topic.id;
        if (topic.clueId) {
          recordClue(topic.clueId);
        }
        render(true);
      });
    });
  }

  function renderClockTerminalChoice() {
    const logHtml = CLOCK_TERMINAL_CHOICE.logLines
      .map((line) => `<div>${escapeHtml(line)}</div>`)
      .join('');

    modalRoot.innerHTML = `
      <div class="w-full max-w-xl rounded-2xl border border-amber-500/60 bg-slate-950 p-6 sm:p-7 shadow-2xl">
        <div class="border-b border-slate-800 pb-3 mb-4">
          <p class="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400">
            ${escapeHtml(CLOCK_TERMINAL_CHOICE.stamp)}
          </p>
          <h2 class="mt-0.5 font-display text-2xl font-bold text-slate-100">
            ${escapeHtml(CLOCK_TERMINAL_CHOICE.title)}
          </h2>
        </div>

        <div class="rounded-xl border border-emerald-500/30 bg-black/70 p-4 font-mono text-xs text-emerald-300 space-y-1.5 mb-5">
          ${logHtml}
        </div>

        <p class="text-xs text-slate-300 mb-4">
          With all five 1998 relics connected, the Clock Tower chamber awaits your decision.
        </p>

        <div class="grid grid-cols-1 gap-3">
          <button id="choice-submit-1998" class="rounded-xl border border-emerald-400/60 bg-emerald-950/60 p-4 text-left hover:bg-emerald-900/60 transition">
            <div class="font-display text-base font-bold text-emerald-200">${escapeHtml(CLOCK_TERMINAL_CHOICE.submitLabel)}</div>
            <div class="text-xs text-slate-300 mt-0.5">${escapeHtml(CLOCK_TERMINAL_CHOICE.submitDesc)}</div>
          </button>

          <button id="choice-purge-1998" class="rounded-xl border border-rose-500/60 bg-rose-950/50 p-4 text-left hover:bg-rose-900/50 transition">
            <div class="font-display text-base font-bold text-rose-200">${escapeHtml(CLOCK_TERMINAL_CHOICE.purgeLabel)}</div>
            <div class="text-xs text-slate-300 mt-0.5">${escapeHtml(CLOCK_TERMINAL_CHOICE.purgeDesc)}</div>
          </button>
        </div>

        <button data-action="close" class="mt-4 w-full rounded-lg border border-slate-800 bg-slate-900 py-2 text-xs text-slate-400 hover:text-slate-200">
          Step Back (Esc)
        </button>
      </div>
    `;

    modalRoot.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
    modalRoot.querySelector('#choice-submit-1998')?.addEventListener('click', () => {
      audio.playBellToll();
      gameState.endingVariant = 'submit';
      endNight('clock_tower');
    });
    modalRoot.querySelector('#choice-purge-1998')?.addEventListener('click', () => {
      audio.playStaticVoice();
      gameState.endingVariant = 'purge';
      endNight('clock_tower');
    });
  }

  function render(force = false) {
    const m = gameState.activeModal;
    const isHandledModal =
      m === 'whiteboard' ||
      m === 'pc' ||
      m === 'fuse' ||
      m === 'keypad' ||
      m === 'prologue' ||
      m === 'lore' ||
      m === 'notice' ||
      m === 'npc' ||
      m === 'clock_terminal';

    if (!isHandledModal || gameState.screen !== 'playing') {
      if (lastRenderedKey !== 'none') {
        lastRenderedKey = 'none';
        modalRoot.classList.add('hidden');
        modalRoot.classList.remove('flex');
        modalRoot.innerHTML = '';
      }
      return;
    }

    const modalKey = `${m}:${gameState.activeLoreId || ''}:${gameState.activeNoticeId || ''}:${gameState.activeNpcId || ''}:${activeNpcTopicId || ''}:${prologueIndex}`;
    if (!force && modalKey === lastRenderedKey) return;
    lastRenderedKey = modalKey;

    modalRoot.classList.remove('hidden');
    modalRoot.classList.add('flex');

    if (m === 'whiteboard') renderWhiteboard();
    else if (m === 'pc') renderLabPc();
    else if (m === 'fuse') renderFuseBox();
    else if (m === 'keypad') renderServerKeypad();
    else if (m === 'prologue') renderPrologue();
    else if (m === 'lore') renderLoreModal();
    else if (m === 'notice') renderNoticeModal();
    else if (m === 'npc') renderNpcModal();
    else if (m === 'clock_terminal') renderClockTerminalChoice();
  }

  // Instant keyboard shortcuts for passive viewers & prologue progression
  window.addEventListener('keydown', (e) => {
    if (gameState.screen !== 'playing' || gameState.paused || e.repeat) return;
    const m = gameState.activeModal;
    if (!m) return;

    if (m === 'whiteboard' || m === 'lore' || m === 'notice') {
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeModal();
      }
    } else if (m === 'npc') {
      if (e.code === 'KeyE') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeModal();
      }
    } else if (m === 'prologue') {
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopImmediatePropagation();
        audio.playTorchClick();
        if (prologueIndex >= PROLOGUE_SLIDES.length - 1) {
          finishPrologue();
        } else {
          prologueIndex += 1;
          render(true);
        }
      }
    } else if (m === 'keypad') {
      if (e.code === 'Digit0' || e.code === 'Numpad0') {
        if (keypadBits.length < 8) {
          audio.playTorchClick();
          keypadBits += '0';
          keypadFeedback = null;
          render(true);
        }
      } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
        if (keypadBits.length < 8) {
          audio.playTorchClick();
          keypadBits += '1';
          keypadFeedback = null;
          render(true);
        }
      } else if (e.code === 'Backspace') {
        e.preventDefault();
        keypadBits = keypadBits.slice(0, -1);
        keypadFeedback = null;
        render(true);
      } else if (e.code === 'Enter' && keypadBits.length === 8) {
        e.preventDefault();
        modalRoot.querySelector('#kp-submit')?.click();
      }
    }
  });

  return {
    openModal,
    closeModal,
    render,
  };
}
