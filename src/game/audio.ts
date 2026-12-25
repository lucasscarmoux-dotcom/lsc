// Tiny synthesised sound effects, so the slice needs no audio files.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

export function initAudio() {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startWind();
  } catch {
    ctx = null;
  }
}

export function setMuted(m: boolean) {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.05);
}
export const isMuted = () => muted;

function noiseBuffer(seconds: number) {
  const c = ctx!;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function startWind() {
  if (!ctx || !master) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(4);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 320;
  const g = ctx.createGain();
  g.gain.value = 0.11;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.08;
  const lg = ctx.createGain();
  lg.gain.value = 160;
  lfo.connect(lg).connect(f.frequency);
  src.connect(f).connect(g).connect(master);
  src.start();
  lfo.start();
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, freq: number, q = 1) {
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur);
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  shot() {
    noise(0.09, 0.35, 1800, 0.7);
    tone("square", 320, 90, 0.07, 0.12);
  },
  allyShot() {
    noise(0.07, 0.12, 1400, 0.7);
  },
  bolt() {
    tone("sawtooth", 900, 180, 0.22, 0.1);
  },
  hit() {
    tone("triangle", 1400, 900, 0.05, 0.14);
  },
  hurt() {
    noise(0.2, 0.4, 300, 0.6);
    tone("sine", 160, 60, 0.25, 0.3);
  },
  kill() {
    noise(0.5, 0.5, 500, 0.5);
    tone("sawtooth", 500, 40, 0.5, 0.2);
  },
  scan() {
    tone("sine", 220, 1500, 0.7, 0.22);
    tone("sine", 330, 2200, 0.9, 0.1, 0.05);
  },
  record() {
    tone("sine", 660, 660, 0.12, 0.2);
    tone("sine", 990, 990, 0.2, 0.2, 0.1);
  },
  alert() {
    tone("square", 520, 520, 0.12, 0.14);
    tone("square", 780, 780, 0.18, 0.14, 0.13);
  },
  ui() {
    tone("sine", 520, 620, 0.06, 0.12);
  },
};
