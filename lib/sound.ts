"use client";

/**
 * Every sound in the game is made here from scratch with the Web Audio API.
 * There are no recordings, so there is nothing to license.
 */
type Effect = "join" | "tick" | "tock" | "lock" | "correct" | "wrong" | "whoosh" | "board" | "climb" | "drumroll" | "fanfare" | "champion" | "shout" | "void" | "open" | "pop";
export type Loop = "lobby" | "question" | "final" | null;

const note = (n: number) => 440 * 2 ** ((n - 69) / 12);

class Sound {
  private ctx: AudioContext | null = null;
  private fx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private loop: Loop = null;
  private step = 0;
  private next = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private vol = { fx: 0.8, music: 0.45, muted: false };

  /** Browsers only allow sound after a tap or click. Call this from one. */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const out = this.ctx.createDynamicsCompressor();
      out.connect(this.ctx.destination);
      this.fx = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.fx.connect(out);
      this.music.connect(out);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.applyVolume();
    }
    void this.ctx.resume();
  }

  set(v: Partial<typeof this.vol>) {
    Object.assign(this.vol, v);
    this.applyVolume();
  }
  private applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.fx.gain.setTargetAtTime(this.vol.muted ? 0 : this.vol.fx, t, 0.02);
    this.music.gain.setTargetAtTime(this.vol.muted ? 0 : this.vol.music * 0.7, t, 0.05);
  }

  private tone(freq: number, at: number, length: number, o: { type?: OscillatorType; gain?: number; to?: number; bus?: GainNode; attack?: number } = {}) {
    const c = this.ctx!;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(freq, at);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(o.gain ?? 0.3, at + (o.attack ?? 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(g).connect(o.bus ?? this.fx);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  private hiss(at: number, length: number, o: { gain?: number; freq?: number; to?: number; q?: number; type?: BiquadFilterType; bus?: GainNode } = {}) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    src.buffer = this.noise;
    src.loop = true;
    f.type = o.type ?? "bandpass";
    f.frequency.setValueAtTime(o.freq ?? 4000, at);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, at + length);
    f.Q.value = o.q ?? 1;
    g.gain.setValueAtTime(o.gain ?? 0.2, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(f).connect(g).connect(o.bus ?? this.fx);
    src.start(at, Math.random() * 0.5);
    src.stop(at + length + 0.02);
  }

  /** A deep, bouncy bass drum in the style of amapiano. */
  private log(n: number, at: number, length: number, bus: GainNode, gain = 0.5) {
    this.tone(note(n) * 1.8, at, length, { to: note(n), gain, bus });
    this.tone(note(n) * 2, at, length * 0.5, { type: "triangle", gain: gain * 0.25, bus });
  }

  play(name: Effect) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const t = this.ctx.currentTime + 0.01;
    const run = (notes: number[], gap: number, length: number, type: OscillatorType = "triangle", gain = 0.28) =>
      notes.forEach((n, i) => this.tone(note(n), t + i * gap, length, { type, gain }));
    switch (name) {
      case "join": return run([72 + Math.floor(Math.random() * 5) * 2, 79], 0.07, 0.18);
      case "pop": return this.tone(500, t, 0.09, { to: 900, gain: 0.18 });
      case "open": return run([67, 74], 0.09, 0.22);
      case "tick": return this.tone(1100, t, 0.05, { type: "square", gain: 0.06 });
      case "tock": return this.tone(1500, t, 0.08, { type: "square", gain: 0.12 });
      case "lock": return this.tone(300, t, 0.1, { to: 600, gain: 0.25 });
      case "correct": return run([72, 76, 79, 84], 0.075, 0.35);
      case "wrong":
        this.tone(note(55), t, 0.28, { type: "sawtooth", gain: 0.12, to: note(52) });
        return this.tone(note(51), t + 0.2, 0.45, { type: "sawtooth", gain: 0.12, to: note(46) });
      case "whoosh": return this.hiss(t, 0.7, { freq: 300, to: 5000, gain: 0.35, q: 0.8 });
      case "board": return run([60, 64, 67, 72], 0.06, 0.3, "triangle", 0.2);
      case "climb": return this.tone(note(67), t, 0.35, { to: note(79), type: "triangle", gain: 0.2 });
      case "shout": return this.tone(700, t, 0.07, { to: 1000, gain: 0.1 });
      case "void":
        this.hiss(t, 0.15, { freq: 900, gain: 0.5, q: 0.5 });
        return this.hiss(t + 0.22, 0.2, { freq: 700, gain: 0.5, q: 0.5 });
      case "drumroll":
        for (let i = 0; i < 46; i++) this.hiss(t + i * 0.055, 0.07, { freq: 1800, gain: 0.05 + (i / 46) * 0.22, q: 0.6 });
        return this.hiss(t + 2.6, 0.9, { freq: 6000, gain: 0.4, type: "highpass" });
      case "fanfare":
        run([67, 72, 76, 79], 0.13, 0.4, "sawtooth", 0.1);
        return [72, 76, 79, 84].forEach((n) => this.tone(note(n), t + 0.55, 1.1, { type: "sawtooth", gain: 0.07 }));
      case "champion": {
        const tune = [[72, 0], [72, 0.15], [72, 0.3], [77, 0.45], [81, 0.75], [77, 1.05], [84, 1.25]] as const;
        for (const [n, at] of tune) {
          this.tone(note(n), t + at, 0.45, { type: "sawtooth", gain: 0.1 });
          this.tone(note(n - 12), t + at, 0.45, { type: "triangle", gain: 0.16 });
        }
        [65, 69, 72, 77].forEach((n) => this.tone(note(n), t + 1.25, 2.2, { type: "sawtooth", gain: 0.05 }));
        return this.hiss(t + 1.25, 1.8, { freq: 7000, gain: 0.35, type: "highpass" });
      }
    }
  }

  /** Background groove. Notes are scheduled slightly ahead so it never stutters. */
  setLoop(loop: Loop) {
    if (loop === this.loop) return;
    this.loop = loop;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (!loop || !this.ctx) return;
    this.step = 0;
    this.next = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== "running") return;
      while (this.next < this.ctx.currentTime + 0.25) {
        this.beat(this.loop!, this.step, this.next);
        this.next += 60 / ({ lobby: 112, question: 116, final: 122 }[this.loop!]) / 4;
        this.step++;
      }
    }, 60);
  }

  private beat(loop: Exclude<Loop, null>, s: number, t: number) {
    const b = this.music;
    const i = s % 16;
    const bar = Math.floor(s / 16) % 4;
    const root = [45, 45, 41, 43][bar];
    // Shaker, with a light accent on the off-beat.
    this.hiss(t, 0.05, { freq: 8000, gain: i % 4 === 2 ? 0.09 : 0.04, type: "highpass", bus: b });
    if (i % 4 === 0) this.tone(130, t, 0.18, { to: 45, gain: loop === "question" ? 0.35 : 0.5, bus: b });
    // The 3-2 bell pattern heard across West African music.
    if ([0, 3, 6, 10, 12].includes(i)) this.tone(loop === "final" ? 1318 : 988, t, 0.06, { type: "triangle", gain: 0.05, bus: b });
    const bass: Record<string, [number, number][]> = {
      lobby: [[3, 0], [6, 0], [7, 12], [11, 7], [14, 0]],
      question: [[0, 0], [6, 0], [11, 7]],
      final: [[0, 0], [3, 0], [6, 12], [8, 0], [11, 7], [14, 10]],
    };
    for (const [at, up] of bass[loop]) if (i === at) this.log(root + up - 12, t, 0.32, b, 0.5);
    if (loop !== "question" && i % 8 === 4) [root + 12, root + 15, root + 19].forEach((n) => this.tone(note(n), t, 0.35, { type: "triangle", gain: 0.05, bus: b }));
  }
}

export const sound = new Sound();
