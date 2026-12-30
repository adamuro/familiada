import type { CueName } from '../game/types.ts';

export type SoundName = CueName | 'tick' | 'timeup';

/** Własne nagrania: plik `sounds/correct.mp3` zastępuje syntezowany dźwięk `correct`. */
const files = import.meta.glob<string>('/sounds/*.{mp3,wav,ogg,m4a}', { eager: true, query: '?url', import: 'default' });

type Synth = (out: Out) => void;

/** Dźwięki syntezowane w Web Audio, bez plików i bez internetu. */
export class Sounds {
  private readonly ctx = new AudioContext();
  private readonly master = this.ctx.createGain();
  private readonly custom = new Map<string, AudioBuffer>();
  private playing: AudioBufferSourceNode | null = null;

  constructor() {
    const limiter = this.ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(this.ctx.destination);
    for (const [path, url] of Object.entries(files)) {
      const name = path.replace(/^.*\/|\.\w+$/g, '');
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((data) => this.ctx.decodeAudioData(data))
        .then((buffer) => this.custom.set(name, buffer))
        .catch(() => console.warn(`Nie udało się wczytać ${path}, zostaje dźwięk domyślny.`));
    }
  }

  get ready() {
    return this.ctx.state === 'running';
  }

  /** Przeglądarka pozwala na dźwięk dopiero po kliknięciu w okno. */
  async unlock() {
    await this.ctx.resume();
    return this.ready;
  }

  onStateChange(listener: () => void) {
    this.ctx.addEventListener('statechange', listener);
  }

  set volume(value: number) {
    this.master.gain.value = value;
  }

  play(name: SoundName) {
    // Bez tego zaległe dźwięki zagrałyby wszystkie naraz po odblokowaniu.
    if (!this.ready) return;
    if (name !== 'tick') {
      // Długie nagranie, np. dżingiel, milknie, gdy gra idzie dalej.
      this.playing?.stop();
      this.playing = null;
    }
    const buffer = this.custom.get(name);
    if (!buffer) {
      synths[name](new Out(this.ctx, this.master));
      return;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.start();
    if (name !== 'tick') this.playing = source;
  }

  /** Klekot przerzucanych krążków. */
  flip(count: number, duration: number) {
    if (this.ready && count > 6) clatter(new Out(this.ctx, this.master), count, duration / 1000);
  }

  close() {
    void this.ctx.close();
  }
}

interface Tone {
  at?: number;
  freq: number;
  length: number;
  gain: number;
  type?: OscillatorType;
  attack?: number;
  /** Dźwięk trzyma głośność i urywa się na końcu, zamiast od razu wybrzmiewać. */
  hold?: boolean;
  cutoff?: number;
  slideTo?: number;
}

class Out {
  readonly ctx: BaseAudioContext;
  private readonly target: AudioNode;
  private readonly start: number;

  constructor(ctx: BaseAudioContext, target: AudioNode) {
    this.ctx = ctx;
    this.target = target;
    this.start = ctx.currentTime + 0.01;
  }

  tone({ at = 0, freq, length, gain, type = 'sine', attack = 0.005, hold, cutoff, slideTo }: Tone) {
    const t = this.start + at;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + length);
    const amp = this.envelope(t, length, gain, attack, hold);
    this.route(osc, amp, cutoff ? { type: 'lowpass', frequency: cutoff, Q: 0.7 } : undefined);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  noise(at: number, length: number, gain: number, filter: BiquadFilterOptions) {
    const t = this.start + at;
    const source = this.ctx.createBufferSource();
    source.buffer = whiteNoise(this.ctx);
    this.route(source, this.envelope(t, length, gain, 0.001), filter);
    source.start(t, Math.random() * 1.5, length + 0.05);
  }

  private envelope(t: number, length: number, gain: number, attack: number, hold?: boolean) {
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(gain, t + attack);
    if (hold) amp.gain.setValueAtTime(gain, t + Math.max(attack, length - 0.06));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
    return amp;
  }

  private route(source: AudioNode, amp: GainNode, filter?: BiquadFilterOptions) {
    if (filter) source.connect(new BiquadFilterNode(this.ctx, filter)).connect(amp);
    else source.connect(amp);
    amp.connect(this.target);
  }
}

let noiseBuffer: AudioBuffer | undefined;
function whiteNoise(ctx: BaseAudioContext) {
  if (noiseBuffer?.sampleRate !== ctx.sampleRate) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

function bell(out: Out, freq: number, at = 0, gain = 0.4) {
  [1, 2, 3.01, 4.2].forEach((partial, i) =>
    out.tone({ at, freq: freq * partial, length: 1.5 / (i + 1), gain: gain / (i * 1.6 + 1), attack: 0.002 }),
  );
}

function brass(out: Out, notes: number[], at: number, length: number, gain = 0.13) {
  for (const note of notes) {
    out.tone({ at, freq: midi(note), length, gain, type: 'sawtooth', attack: 0.025, hold: true, cutoff: 2400 });
    out.tone({ at, freq: midi(note) * 1.004, length, gain: gain * 0.7, type: 'sawtooth', attack: 0.03, hold: true, cutoff: 1800 });
  }
}

const cymbal = (out: Out, at: number, gain = 0.16) => out.noise(at, 1.4, gain, { type: 'highpass', frequency: 6000 });

function clatter(out: Out, count: number, duration: number) {
  const clicks = Math.min(70, 8 + Math.round(count / 14));
  for (let i = 0; i < clicks; i++) {
    out.noise(Math.random() * duration, 0.014, 0.14 + Math.random() * 0.12, {
      type: 'bandpass',
      frequency: 2200 + Math.random() * 2600,
      Q: 2.5,
    });
  }
}

const synths: Record<SoundName, Synth> = {
  correct: (out) => bell(out, 1318.5, 0, 1.3),

  reveal: (out) => bell(out, 784, 0, 0.4),

  wrong: (out) => {
    for (const freq of [98, 103.5, 196]) {
      out.tone({ freq, length: 0.9, gain: 0.24, type: 'sawtooth', hold: true, cutoff: 1500 });
    }
  },

  duplicate: (out) => {
    for (const at of [0, 0.2]) out.tone({ at, freq: 311, length: 0.15, gain: 0.3, type: 'square', hold: true, cutoff: 1800 });
  },

  tick: (out) => out.tone({ freq: 1150, length: 0.07, gain: 0.9, attack: 0.001 }),

  timeup: (out) => {
    for (const at of [0, 0.26, 0.52]) {
      for (const freq of [440, 554]) out.tone({ at, freq, length: at > 0.5 ? 0.7 : 0.18, gain: 0.2, type: 'square', hold: true, cutoff: 2600 });
    }
  },

  round: (out) => {
    brass(out, [55, 67], 0, 0.14);
    brass(out, [60, 72], 0.16, 0.14);
    brass(out, [64, 67, 76], 0.32, 0.6);
    cymbal(out, 0.32, 0.1);
  },

  award: (out) => {
    [72, 76, 79, 84, 79, 84, 88, 91].forEach((note, i) => bell(out, midi(note), i * 0.09, 0.2));
    brass(out, [60, 64, 67], 0.74, 0.7, 0.09);
  },

  win: (out) => {
    const melody: [at: number, notes: number[], length: number][] = [
      [0, [60, 64, 67], 0.13],
      [0.16, [60, 64, 67], 0.13],
      [0.32, [60, 64, 67], 0.13],
      [0.48, [64, 67, 72], 0.42],
      [0.96, [62, 67, 71], 0.28],
      [1.28, [64, 69, 72], 0.28],
      [1.6, [67, 72, 76, 79], 1.6],
    ];
    for (const [at, notes, length] of melody) brass(out, notes, at, length, 0.1);
    cymbal(out, 0.48);
    cymbal(out, 1.6, 0.22);
    [84, 88, 91, 96, 100].forEach((note, i) => bell(out, midi(note), 1.7 + i * 0.1, 0.14));
  },

  lose: (out) => {
    [63, 62, 61].forEach((note, i) => brass(out, [note, note - 12], i * 0.38, 0.32, 0.13));
    out.tone({ at: 1.14, freq: midi(60), slideTo: midi(55), length: 1.2, gain: 0.18, type: 'sawtooth', hold: true, cutoff: 1500 });
  },

  applause: (out) => {
    // Tłum to setki pojedynczych klaśnięć, najgęściej na początku.
    for (let i = 0; i < 700; i++) {
      const at = 4 * Math.random() ** 1.5;
      out.noise(at, 0.035, 0.6 * (1 - at / 5), { type: 'bandpass', frequency: 900 + Math.random() * 1500, Q: 1.1 });
    }
  },

  intro: (out) => {
    // Krótki własny dżingiel; oryginalny można podłożyć jako sounds/intro.mp3.
    const beat = 60 / 138;
    const chords = [[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74], [60, 64, 67], [57, 60, 64], [62, 65, 69], [67, 71, 74]];
    chords.forEach((chord, bar) => {
      const at = bar * 2 * beat;
      out.tone({ at, freq: midi(chord[0]! - 24), length: beat * 0.8, gain: 0.3, type: 'triangle' });
      out.tone({ at: at + beat, freq: midi(chord[2]! - 24), length: beat * 0.8, gain: 0.26, type: 'triangle' });
      for (const off of [0.5, 1.5]) brass(out, chord, at + off * beat, beat * 0.3, 0.05);
      for (const off of [0, 0.5, 1, 1.5]) out.noise(at + off * beat, 0.05, off % 1 ? 0.09 : 0.05, { type: 'highpass', frequency: 7000 });
    });
    const melody: [beat: number, note: number, length: number][] = [
      [0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 0.75], [2, 81, 0.5], [2.5, 79, 0.5], [3, 76, 0.75],
      [4, 77, 0.5], [4.5, 81, 0.5], [5, 84, 0.75], [6, 83, 0.5], [6.5, 81, 0.5], [7, 79, 0.75],
      [8, 76, 0.5], [8.5, 79, 0.5], [9, 84, 0.75], [10, 88, 0.5], [10.5, 86, 0.5], [11, 84, 0.75],
      [12, 81, 0.5], [12.5, 84, 0.5], [13, 86, 0.75], [14, 83, 0.5], [14.5, 86, 0.5], [15, 91, 0.75],
    ];
    for (const [at, note, length] of melody) brass(out, [note - 12], at * beat, length * beat, 0.17);
    brass(out, [60, 64, 67, 72, 84], 16 * beat, 1.1, 0.1);
    cymbal(out, 16 * beat, 0.22);
  },
};
