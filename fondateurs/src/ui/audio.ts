// Feedbacks sonores synthétisés (Web Audio) — pas d'assets, offline par nature.
// ka-ching (Contrat), tampon (URSSAF), explosion (Faillite), suspense (Mystère)…

let ctx: AudioContext | null = null;

function ac(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** À appeler sur le premier geste utilisateur (politique autoplay). */
export function unlockAudio(): void {
  ac();
}

function tone(
  freq: number,
  dur: number,
  opts: { type?: OscillatorType; gain?: number; at?: number; slideTo?: number } = {},
): void {
  const a = ac();
  const t0 = a.currentTime + (opts.at ?? 0);
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(opts.gain ?? 0.15, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur: number, opts: { gain?: number; at?: number; lowpass?: number } = {}): void {
  const a = ac();
  const t0 = a.currentTime + (opts.at ?? 0);
  const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = opts.lowpass ?? 1000;
  const g = a.createGain();
  g.gain.setValueAtTime(opts.gain ?? 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  tap(): void {
    tone(420, 0.05, { type: 'triangle', gain: 0.08 });
  },
  kaChing(): void {
    tone(880, 0.09, { type: 'triangle', gain: 0.18 });
    tone(1318, 0.22, { type: 'triangle', gain: 0.18, at: 0.07 });
    tone(2637, 0.3, { type: 'sine', gain: 0.06, at: 0.1 });
  },
  bigGain(): void {
    tone(880, 0.09, { type: 'triangle', gain: 0.18 });
    tone(1318, 0.12, { type: 'triangle', gain: 0.18, at: 0.07 });
    tone(1760, 0.3, { type: 'triangle', gain: 0.16, at: 0.15 });
    tone(3520, 0.35, { type: 'sine', gain: 0.05, at: 0.18 });
  },
  stamp(): void {
    noise(0.12, { gain: 0.35, lowpass: 400 });
    tone(90, 0.25, { type: 'sine', gain: 0.3 });
  },
  explosion(): void {
    noise(0.7, { gain: 0.5, lowpass: 900 });
    tone(180, 0.7, { type: 'sawtooth', gain: 0.25, slideTo: 35 });
  },
  mystery(): void {
    tone(300, 0.35, { type: 'sine', gain: 0.12, slideTo: 900 });
  },
  countdownBeep(): void {
    tone(660, 0.12, { type: 'square', gain: 0.08 });
  },
  go(): void {
    tone(990, 0.35, { type: 'square', gain: 0.1 });
  },
  stopSecure(): void {
    tone(523, 0.1, { type: 'triangle', gain: 0.12 });
    tone(659, 0.1, { type: 'triangle', gain: 0.12, at: 0.09 });
    tone(784, 0.25, { type: 'triangle', gain: 0.12, at: 0.18 });
  },
  revive(): void {
    tone(392, 0.12, { type: 'triangle', gain: 0.14 });
    tone(523, 0.12, { type: 'triangle', gain: 0.14, at: 0.1 });
    tone(659, 0.12, { type: 'triangle', gain: 0.14, at: 0.2 });
    tone(784, 0.3, { type: 'triangle', gain: 0.14, at: 0.3 });
  },
};
