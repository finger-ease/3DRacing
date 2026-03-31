/**
 * Web Audio API による効果音（外部ファイル不要）
 */

import { MAX_SPEED_KMH } from "./car.js";

const WALL_COOLDOWN_MS = 350;
const MAX_SPEED_MS = MAX_SPEED_KMH / 3.6;

export function createGameAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let lastWallMs = 0;

  function ensureContext() {
    if (ctx) return ctx;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    return ctx;
  }

  function startEngineNodes() {
    const c = ensureContext();
    if (engineOsc) return;

    engineFilter = c.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 900;
    engineFilter.Q.value = 0.7;

    engineGain = c.createGain();
    engineGain.gain.value = 0;

    engineOsc = c.createOscillator();
    engineOsc.type = "sawtooth";
    engineOsc.frequency.value = 72;

    engineOsc2 = c.createOscillator();
    engineOsc2.type = "triangle";
    engineOsc2.frequency.value = 144;

    const g1 = c.createGain();
    g1.gain.value = 0.12;
    const g2 = c.createGain();
    g2.gain.value = 0.06;

    engineOsc.connect(g1);
    engineOsc2.connect(g2);
    g1.connect(engineFilter);
    g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    engineOsc.start();
    engineOsc2.start();
  }

  async function resume() {
    const c = ensureContext();
    startEngineNodes();
    if (c.state === "suspended") {
      await c.resume();
    }
  }

  /**
   * 変速の一瞬（アップは低音＋ノイズ、ダウンは高めのブリップ）
   * @param {number} direction 1=アップシフト -1=ダウンシフト
   */
  function playShiftPulse(direction) {
    const c = ensureContext();
    startEngineNodes();
    const t = c.currentTime;
    const up = direction > 0;

    const bufferSize = Math.floor(c.sampleRate * 0.052);
    const noiseBuf = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const a = Math.min(1, i / (bufferSize * 0.12));
      const b = Math.min(1, (bufferSize - i) / (bufferSize * 0.35));
      const env = a * b;
      data[i] = (Math.random() * 2 - 1) * env * 0.55;
    }
    const nSrc = c.createBufferSource();
    nSrc.buffer = noiseBuf;
    const nBp = c.createBiquadFilter();
    nBp.type = up ? "lowpass" : "bandpass";
    nBp.frequency.value = up ? 240 : 580;
    nBp.Q.value = 1.05;
    const nG = c.createGain();
    nG.gain.value = 0;
    nSrc.connect(nBp);
    nBp.connect(nG);
    nG.connect(master);
    nG.gain.setValueAtTime(0, t);
    nG.gain.linearRampToValueAtTime(up ? 0.14 : 0.16, t + 0.006);
    nG.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    nSrc.start(t);
    nSrc.stop(t + 0.06);

    const osc = c.createOscillator();
    osc.type = "square";
    const oG = c.createGain();
    oG.gain.value = 0;
    osc.connect(oG);
    oG.connect(master);
    if (up) {
      osc.frequency.setValueAtTime(155, t);
      osc.frequency.exponentialRampToValueAtTime(68, t + 0.048);
    } else {
      osc.frequency.setValueAtTime(175, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.042);
    }
    oG.gain.setValueAtTime(0, t);
    oG.gain.linearRampToValueAtTime(0.065, t + 0.004);
    oG.gain.exponentialRampToValueAtTime(0.001, t + 0.052);
    osc.start(t);
    osc.stop(t + 0.058);
  }

  function updateEngine({
    speedAbs,
    throttle,
    mode,
    gear,
    rpmNorm,
    shiftPulse,
  }) {
    if (!ctx || !engineOsc || !engineGain) return;
    const t = ctx.currentTime;
    if (mode === "off") {
      engineGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    if (shiftPulse && mode === "racing") {
      playShiftPulse(shiftPulse);
    }
    const norm =
      rpmNorm != null
        ? Math.min(1, Math.max(0, rpmNorm))
        : Math.min(1, speedAbs / MAX_SPEED_MS);
    const base = 68 + norm * 168 + (throttle ? 20 : 0);
    engineOsc.frequency.setTargetAtTime(base, t, 0.035);
    engineOsc2.frequency.setTargetAtTime(base * 2.01, t, 0.035);
    engineFilter.frequency.setTargetAtTime(480 + norm * 760, t, 0.055);

    let vol = 0;
    if (mode === "idle") {
      vol = 0.04 + (throttle ? 0.03 : 0);
      engineOsc.frequency.setTargetAtTime(62 + (throttle ? 8 : 0), t, 0.06);
      engineOsc2.frequency.setTargetAtTime(124, t, 0.06);
    } else if (mode === "racing") {
      vol = 0.06 + norm * 0.22 + (throttle ? 0.055 : 0);
    }
    engineGain.gain.setTargetAtTime(vol, t, 0.05);
  }

  function beep(freq, duration, type = "sine", vol = 0.2) {
    const c = ensureContext();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = 0;
    osc.connect(g);
    g.connect(master);
    const now = c.currentTime;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  function playCountdownTick() {
    if (!ctx) return;
    beep(880, 0.12, "square", 0.18);
  }

  function playGo() {
    if (!ctx) return;
    const c = ensureContext();
    const now = c.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.value = f;
      g.gain.value = 0;
      osc.connect(g);
      g.connect(master);
      const t0 = now + i * 0.05;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.15, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
      osc.start(t0);
      osc.stop(t0 + 0.4);
    });
  }

  function playLap() {
    const c = ensureContext();
    const t0 = c.currentTime;
    function tone(freq, duration, offset, vol) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      g.gain.value = 0;
      osc.connect(g);
      g.connect(master);
      const t = t0 + offset;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    }
    tone(660, 0.08, 0, 0.22);
    tone(880, 0.1, 0.08, 0.18);
  }

  function playFinish() {
    if (!ctx) return;
    const c = ensureContext();
    const now = c.currentTime;
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      g.gain.value = 0;
      osc.connect(g);
      g.connect(master);
      const t0 = now + i * 0.12;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.2, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.start(t0);
      osc.stop(t0 + 0.5);
    });
  }

  function playWallRub() {
    const nowMs = performance.now();
    if (nowMs - lastWallMs < WALL_COOLDOWN_MS) return;
    lastWallMs = nowMs;
    const c = ensureContext();
    startEngineNodes();
    const bufferSize = c.sampleRate * 0.12;
    const noiseBuf = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 420;
    bp.Q.value = 1.2;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    const t = c.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.start(t);
    src.stop(t + 0.15);
  }

  function bindUserGesture() {
    const once = () => {
      resume();
      window.removeEventListener("keydown", once);
      window.removeEventListener("pointerdown", once);
    };
    window.addEventListener("keydown", once, { passive: true });
    window.addEventListener("pointerdown", once, { passive: true });
  }

  return {
    resume,
    updateEngine,
    playCountdownTick,
    playGo,
    playLap,
    playFinish,
    playWallRub,
    bindUserGesture,
  };
}
