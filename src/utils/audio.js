import { gameState } from '../game/state.js';

/**
 * Procedural Web Audio API sound engine.
 * Respects gameState.settings.volume cleanly with zero external audio assets.
 */
class AudioController {
  constructor() {
    this.ctx = null;
    this.musicBus = null;
    this.musicEchoSend = null;
    this.musicStarted = false;
    this.musicMode = 'off'; // 'off' | 'title' | 'playing' | 'paused' | 'ending'
    this.pianoTimer = 0;
    this.unlockBound = false;
    this.lastPianoFreq = 0;
  }

  getContext(allowSilent = false) {
    const vol = gameState.settings.volume;
    if (!allowSilent && vol <= 0.01) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  scale(base) {
    return base * Math.max(0, Math.min(1, gameState.settings.volume));
  }

  ensureUnlockListener() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const onFirstGesture = () => {
      this.startHorrorMusicGraph();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => undefined);
      }
      this.syncMusicLevel();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', onFirstGesture);
        window.removeEventListener('keydown', onFirstGesture);
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  startHorrorMusicGraph() {
    if (this.musicStarted) return;
    const ctx = this.getContext(true);
    if (!ctx) return;
    this.musicStarted = true;

    // Master music bus (ramped smoothly for mute, screen ducking & master volume)
    const musicBus = ctx.createGain();
    musicBus.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicBus.connect(ctx.destination);
    this.musicBus = musicBus;

    // Soft cavernous low-pass filter for the entire drone bed
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.setValueAtTime(340, ctx.currentTime);
    bedFilter.Q.value = 1.4;
    bedFilter.connect(musicBus);

    // Subtle slow breathing LFO on the filter cutoff
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.085;
    lfoGain.gain.value = 115;
    lfo.connect(lfoGain);
    lfoGain.connect(bedFilter.frequency);
    lfo.start();

    // Detuned dark minor / tritone ambient drone chord (D1, A1, D2, Eb2 faint tension)
    const droneVoices = [
      { type: 'sawtooth', freq: 36.71, detune: -6, gain: 0.14 },  // D1
      { type: 'triangle', freq: 55.00, detune: 5, gain: 0.11 },   // A1
      { type: 'sine', freq: 73.42, detune: -3, gain: 0.09 },      // D2
      { type: 'sawtooth', freq: 77.78, detune: 9, gain: 0.028 },  // Eb2 (subtle Phrygian dread)
      { type: 'sine', freq: 110.00, detune: -7, gain: 0.045 },    // A2 shimmer
    ];
    droneVoices.forEach((v) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      osc.detune.value = v.detune;
      g.gain.value = v.gain;
      osc.connect(g);
      g.connect(bedFilter);
      osc.start();
    });

    // Subtle looping night air / distant corridor hum noise
    const bufLen = ctx.sampleRate * 4;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      data[i] = last * 2.8;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 260;
    windFilter.Q.value = 0.9;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.11;
    noiseSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(musicBus);
    noiseSrc.start();

    // Hall-like echo send (feedback delay + darkening filter) for sparse piano notes
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.56;
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 1150;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.46;
    const echoWet = ctx.createGain();
    echoWet.gain.value = 0.55;

    delay.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delay);
    echoFilter.connect(echoWet);
    echoWet.connect(musicBus);
    this.musicEchoSend = delay;

    this.scheduleNextPianoNote(1.4);
  }

  scheduleNextPianoNote(delaySec) {
    if (typeof window === 'undefined') return;
    window.clearTimeout(this.pianoTimer);
    this.pianoTimer = window.setTimeout(() => {
      if (this.musicMode !== 'off' && !gameState.settings.musicMuted && gameState.settings.volume > 0.01) {
        this.playEeriePianoNote();
      }
      const nextGapMs = 4200 + Math.random() * 4800; // Sparse 4.2s - 9.0s pauses
      this.scheduleNextPianoNote(nextGapMs / 1000);
    }, Math.max(400, delaySec * 1000));
  }

  playEeriePianoNote() {
    if (!this.ctx || !this.musicBus || this.ctx.state !== 'running') return;
    // Haunting D minor / Phrygian high & mid register notes
    const scale = [
      293.66, // D4
      311.13, // Eb4
      349.23, // F4
      440.00, // A4
      466.16, // Bb4
      587.33, // D5
      622.25, // Eb5
      698.46, // F5
      220.00, // A3
    ];
    let freq = scale[Math.floor(Math.random() * scale.length)];
    if (freq === this.lastPianoFreq) {
      freq = scale[(scale.indexOf(freq) + 2) % scale.length];
    }
    this.lastPianoFreq = freq;

    const now = this.ctx.currentTime;
    const dur = 3.2;

    // Dampened felt-piano harmonic blend (fundamental triangle + soft slightly detuned overtone)
    const body = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const noteFilter = this.ctx.createBiquadFilter();
    const noteGain = this.ctx.createGain();

    body.type = 'triangle';
    body.frequency.setValueAtTime(freq, now);
    body.detune.setValueAtTime((Math.random() - 0.5) * 8, now); // aged slightly out-of-tune piano

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);
    overtone.detune.setValueAtTime((Math.random() - 0.5) * 14, now);

    const overGain = this.ctx.createGain();
    overGain.gain.setValueAtTime(0.24, now);
    overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    noteFilter.type = 'lowpass';
    noteFilter.frequency.setValueAtTime(1600, now);
    noteFilter.frequency.exponentialRampToValueAtTime(420, now + dur);

    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(0.115, now + 0.025);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    body.connect(noteFilter);
    overtone.connect(overGain);
    overGain.connect(noteFilter);
    noteFilter.connect(noteGain);
    noteGain.connect(this.musicBus);
    if (this.musicEchoSend) noteGain.connect(this.musicEchoSend);

    body.start(now);
    overtone.start(now);
    body.stop(now + dur + 0.1);
    overtone.stop(now + dur + 0.1);

    // Occasional distant dissonant companion note (minor second / fifth whisper)
    if (Math.random() > 0.62) {
      const ghost = this.ctx.createOscillator();
      const gGain = this.ctx.createGain();
      ghost.type = 'sine';
      ghost.frequency.setValueAtTime(freq * (Math.random() > 0.5 ? 1.0595 : 1.498), now + 0.85);
      gGain.gain.setValueAtTime(0.0001, now + 0.85);
      gGain.gain.linearRampToValueAtTime(0.048, now + 0.92);
      gGain.gain.exponentialRampToValueAtTime(0.0008, now + 3.4);
      ghost.connect(gGain);
      gGain.connect(this.musicBus);
      if (this.musicEchoSend) gGain.connect(this.musicEchoSend);
      ghost.start(now + 0.85);
      ghost.stop(now + 3.5);
    }
  }

  setMusicMode(mode) {
    this.musicMode = mode;
    if (mode !== 'off') {
      this.ensureUnlockListener();
      if (!this.musicStarted && !gameState.settings.musicMuted) {
        this.startHorrorMusicGraph();
      }
    }
    this.syncMusicLevel();
  }

  syncMusicLevel() {
    if (!this.ctx || !this.musicBus) return;
    let modeGain = 0;
    if (this.musicMode === 'title') modeGain = 0.24;
    else if (this.musicMode === 'playing') modeGain = 0.095; // soft ambient bed in-game
    else if (this.musicMode === 'paused') modeGain = 0.065;
    else if (this.musicMode === 'ending') modeGain = 0.16;

    const target = gameState.settings.musicMuted
      ? 0.0001
      : Math.max(0.0001, modeGain * Math.max(0, Math.min(1, gameState.settings.volume)));
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(target, now, 0.32);
  }

  toggleMusicMute() {
    gameState.settings.musicMuted = !gameState.settings.musicMuted;
    try {
      window.localStorage.setItem('upm_music_muted', gameState.settings.musicMuted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (!gameState.settings.musicMuted) {
      this.ensureUnlockListener();
      this.startHorrorMusicGraph();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => undefined);
      }
    }
    this.syncMusicLevel();
    return gameState.settings.musicMuted;
  }

  playSmsChime() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [987.77, 1318.51].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);
      gain.gain.setValueAtTime(this.scale(0.06), now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.25);
    });
  }

  playBellToll() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [146.83, 293.66, 440.0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const base = i === 0 ? 0.14 : 0.06 / i;
      gain.gain.setValueAtTime(this.scale(base), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 3.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 3.3);
    });
  }

  playDoorToggle(opening = true) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Latch click
    const latch = ctx.createOscillator();
    const lGain = ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(opening ? 480 : 320, now);
    latch.frequency.exponentialRampToValueAtTime(opening ? 260 : 120, now + 0.045);
    lGain.gain.setValueAtTime(this.scale(0.04), now);
    lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    latch.connect(lGain);
    lGain.connect(ctx.destination);
    latch.start(now);
    latch.stop(now + 0.06);

    // Subtle wooden hinge creak / soft shut thud
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = opening ? 'sawtooth' : 'triangle';
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = opening ? 420 : 180;
    filter.Q.value = opening ? 4.0 : 1.5;
    if (opening) {
      body.frequency.setValueAtTime(190, now + 0.04);
      body.frequency.linearRampToValueAtTime(285, now + 0.24);
      bGain.gain.setValueAtTime(0.001, now + 0.04);
      bGain.gain.linearRampToValueAtTime(this.scale(0.035), now + 0.09);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    } else {
      body.frequency.setValueAtTime(125, now + 0.05);
      body.frequency.exponentialRampToValueAtTime(48, now + 0.16);
      bGain.gain.setValueAtTime(this.scale(0.07), now + 0.05);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    }
    body.connect(filter);
    filter.connect(bGain);
    bGain.connect(ctx.destination);
    body.start(now + 0.04);
    body.stop(now + 0.3);
  }

  playGuardFootstep(distanceFactor) {
    if (distanceFactor <= 0.02) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    gain.gain.setValueAtTime(this.scale(distanceFactor * 0.28), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playPlayerStep(running) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(running ? 92 : 74, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.07);
    gain.gain.setValueAtTime(this.scale(running ? 0.045 : 0.028), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playBicycleBell() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [1560, 2120].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(this.scale(0.09), now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.26);
    });
  }

  playTorchClick() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.03);
    gain.gain.setValueAtTime(this.scale(0.05), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playPickup() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      gain.gain.setValueAtTime(this.scale(0.07), now + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.17);
    });
  }

  playStaticVoice() {
    const ctx = this.getContext();
    if (!ctx) return;
    const duration = 0.65;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.72));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;

    const gain = ctx.createGain();
    gain.gain.value = this.scale(0.11);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  playCaughtAlert() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [320, 210].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(this.scale(0.12), now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.24);
    });
  }

  playSuccess() {
    this.playPickup();
  }

  playFail() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(105, now + 0.18);
    gain.gain.setValueAtTime(this.scale(0.06), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playHeartbeat(intensity = 0.5) {
    const ctx = this.getContext();
    if (!ctx || intensity <= 0.05) return;
    const now = ctx.currentTime;
    [0, 0.17].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 58 : 48, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.13);
      const amp = this.scale((i === 0 ? 0.18 : 0.12) * Math.min(1, intensity));
      gain.gain.setValueAtTime(Math.max(0.002, amp), now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    });
  }

  playBreathExhale() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = 0.42;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.sin(t * Math.PI) * (1 - t * 0.45);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(640, now);
    filter.frequency.exponentialRampToValueAtTime(290, now + duration);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.value = this.scale(0.075);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playBreathGasp() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = 0.24;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(t, 0.35) * Math.sin(t * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1180, now + duration);
    filter.Q.value = 2.6;

    const gain = ctx.createGain();
    gain.gain.value = this.scale(0.11);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playGuardAlertSting() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.linearRampToValueAtTime(620, now + 0.14);
    gain.gain.setValueAtTime(this.scale(0.09), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playCreepyWhisper() {
    const ctx = this.getContext();
    if (!ctx) return;
    const duration = 0.9;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, ctx.currentTime);
    filter.frequency.linearRampToValueAtTime(1450, ctx.currentTime + duration);
    filter.Q.value = 5.5;

    const gain = ctx.createGain();
    gain.gain.value = this.scale(0.08);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  playJumpscare() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [138, 147, 293, 415].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.72, now + 0.55);
      gain.gain.setValueAtTime(this.scale(0.085), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.62);
    });
    this.playStaticVoice();
  }
}

export const audio = new AudioController();
