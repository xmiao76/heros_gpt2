import type { DuelEvent, Exchange } from './exchange';

type Phase = Exchange['phase'];
type Source = OscillatorNode | AudioBufferSourceNode;
type Bus = { input: GainNode; voices: Set<Source>; retired: boolean };
type Gait = { x: number; y: number; distance: number; walking: boolean; alternate: boolean };

// Twelve subdivisions per phrase. Phase I leaves the clearing nearly empty;
// II adds a plucked answer, III changes the accent to 3+3+2+2+2.
const SCORES = {
  1: { step: .275, roots: [50, 50, 45, 48], notes: [[0, 12], [5, 19], [9, 14]], drums: [0, 8], accent: 0 },
  2: { step: .23, roots: [50, 48, 46, 45], notes: [[0, 12], [3, 17], [5, 19], [7, 15], [10, 14]], drums: [0, 4, 7, 10], accent: 1 },
  3: { step: .172, roots: [50, 49, 46, 45], notes: [[0, 12], [2, 24], [3, 19], [6, 13], [8, 17], [10, 15], [11, 19]], drums: [0, 3, 6, 8, 10], accent: 2 },
} as const;

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const lookAhead = .095;

/** Presentation only: consumes simulation events, never mutates combat state. */
export class DuelAudio {
  private context?: AudioContext;
  private mix?: DynamicsCompressorNode;
  private dust?: AudioBuffer;
  private resumePending = false;
  private score?: Bus;
  private effects?: Bus;
  private phase: Phase = 1;
  private nextBeat = 0;
  private beat = 0;
  private mode: Exchange['mode'] = 'ready';
  private log?: DuelEvent[];
  private lastEvent?: DuelEvent;
  private ticks = 0;
  private feet: Partial<Record<'guan' | 'lu', Gait>> = {};
  private seed = 0x5d62b3;

  /** Called in the renderer's accepted keyboard gesture, never from a render or a timer. */
  unlock(): void {
    if (globalThis.navigator?.userActivation?.isActive === false || this.resumePending) return;
    try {
      if (!this.context || this.context.state === 'closed') {
        const Audio = globalThis.AudioContext ?? (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Audio) return;
        const context = new Audio({ latencyHint: 'interactive' });
        try {
          this.stop();
          const mix = context.createDynamicsCompressor();
          mix.threshold.value = -18; mix.knee.value = 13; mix.ratio.value = 3;
          mix.attack.value = .003; mix.release.value = .17;
          const volume = context.createGain();
          volume.gain.value = .76;
          mix.connect(volume).connect(context.destination);
          const dust = context.createBuffer(1, context.sampleRate, context.sampleRate);
          const samples = dust.getChannelData(0);
          this.seed = 0x5d62b3;
          for (let i = 0; i < samples.length; i++) samples[i] = 2 * this.random() - 1;
          this.context = context; this.mix = mix; this.dust = dust;
        } catch {
          void context.close().catch(() => {});
          return;
        }
      }
      if (this.context.state !== 'running') {
        this.resumePending = true;
        void this.context.resume().catch(() => { /* No audio permission is not a game error. */ })
          .finally(() => { this.resumePending = false; });
      }
    } catch { this.resumePending = false; }
  }

  sync(duel: Exchange): void {
    const restarted = this.log !== duel.events || duel.ticks < this.ticks;
    if (restarted) {
      this.stop(); this.lastEvent = undefined; this.seed = 0x5d62b3;
    }
    // Consume newer events even while silent. Unmute/resume must not play a queued fight.
    const latest = duel.events[duel.events.length - 1];
    let first = duel.events.length;
    if (latest !== this.lastEvent) {
      while (first > 0 && duel.events[first - 1] !== this.lastEvent && duel.events[first - 1].tick >= duel.ticks - 9) first--;
    }
    const knockout = !restarted && this.mode === 'fight' && (duel.mode === 'win' || duel.mode === 'loss' || duel.mode === 'draw');
    this.log = duel.events; this.lastEvent = latest; this.ticks = duel.ticks; this.mode = duel.mode;

    const context = this.context;
    if (!context || context.state !== 'running' || duel.muted || duel.mode === 'ready' || duel.mode === 'paused') {
      this.stop();
      return;
    }
    const now = context.currentTime;
    if (duel.mode !== 'fight') {
      // Retire the score and any old FX; only final contact rings over the result.
      if (knockout) {
        this.stop();
        for (let i = first; i < duel.events.length; i++) {
          const event = duel.events[i];
          if (event.tick === duel.ticks && (event.kind === 'throw-land' || (event.kind === 'hit' && event.move !== 'grab'))) {
            this.playEvent(this.effects ??= this.bus(), event, now);
          }
        }
      }
      return;
    }

    const effects = this.effects ??= this.bus();
    for (let i = first; i < duel.events.length; i++) this.playEvent(effects, duel.events[i], now + .004);
    this.footstep(effects, 'guan', duel.player, now);
    this.footstep(effects, 'lu', duel.boss, now);

    if (!this.score || duel.phase !== this.phase) {
      this.stopScore(.065);
      this.score = this.bus();
      this.phase = duel.phase;
      this.beat = 0;
      this.nextBeat = now + .025;
    }
    // Recover from a missed render without scheduling a pile of unheard beats in the past.
    if (this.nextBeat < now) this.nextBeat = now + .012;
    while (this.nextBeat < now + lookAhead) {
      this.playBeat(this.score, this.nextBeat, this.beat++);
      this.nextBeat += SCORES[this.phase].step;
    }
  }

  private stop(): void {
    this.stopScore();
    if (this.effects) this.retire(this.effects, .03);
    this.effects = undefined;
    this.feet = {};
  }

  private stopScore(fade = .035): void {
    if (this.score) this.retire(this.score, fade);
    this.score = undefined;
  }

  private bus(): Bus {
    const input = this.context!.createGain();
    input.connect(this.mix!);
    return { input, voices: new Set(), retired: false };
  }

  private retire(bus: Bus, fade: number): void {
    bus.retired = true;
    const now = this.context!.currentTime;
    bus.input.gain.setTargetAtTime(0, now, fade / 6);
    for (const voice of bus.voices) voice.stop(now + fade);
    if (!bus.voices.size) bus.input.disconnect();
  }

  private track(bus: Bus, voice: Source, gain: GainNode, filter?: BiquadFilterNode): void {
    bus.voices.add(voice);
    voice.onended = () => {
      voice.disconnect(); filter?.disconnect(); gain.disconnect();
      bus.voices.delete(voice);
      if (bus.retired && !bus.voices.size) bus.input.disconnect();
    };
  }

  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private envelope(bus: Bus, at: number, duration: number, peak: number, attack: number, hold = 0): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    if (hold) gain.gain.linearRampToValueAtTime(peak * .64, at + attack + hold);
    gain.gain.exponentialRampToValueAtTime(.00006, at + duration);
    gain.connect(bus.input);
    return gain;
  }

  private tone(bus: Bus, at: number, from: number, to: number, duration: number, peak: number,
    type: OscillatorType = 'sine', attack = .006, hold = 0): void {
    const voice = this.context!.createOscillator();
    const gain = this.envelope(bus, at, duration, peak, attack, hold);
    voice.type = type;
    voice.frequency.setValueAtTime(from, at);
    if (from !== to) voice.frequency.exponentialRampToValueAtTime(to, at + duration * .65);
    voice.connect(gain);
    this.track(bus, voice, gain);
    voice.start(at); voice.stop(at + duration + .006);
  }

  private noise(bus: Bus, at: number, from: number, to: number, duration: number, peak: number,
    q = .8, attack = .004, type: BiquadFilterType = 'bandpass'): void {
    const context = this.context!;
    const voice = context.createBufferSource();
    voice.buffer = this.dust!;
    const filter = context.createBiquadFilter();
    filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    if (from !== to) filter.frequency.exponentialRampToValueAtTime(to, at + duration * .93);
    const gain = this.envelope(bus, at, duration, peak, attack);
    voice.connect(filter).connect(gain);
    this.track(bus, voice, gain, filter);
    voice.start(at, this.random() * (1 - duration - .01)); voice.stop(at + duration + .006);
  }

  private handDrum(bus: Bus, at: number, note: number, strength: number): void {
    this.tone(bus, at, note * 1.6, note * .85, .285, strength);
    this.tone(bus, at, note * 2.64, note * 1.98, .145, strength * .29, 'triangle');
    this.noise(bus, at, 375, 152, .091, strength * .48, .5);
  }

  private string(bus: Bus, at: number, note: number, strength: number): void {
    const f = hz(note);
    this.tone(bus, at, f * 1.009, f, .58, strength, 'triangle');
    this.tone(bus, at + .006, f * 2.008, f * 2, .47, strength * .34);
    this.tone(bus, at + .013, f * 3.014, f * 3.001, .18, strength * .27);
    this.noise(bus, at, 1750, 655, .075, strength * .28, .8, .002);
  }

  private playBeat(bus: Bus, at: number, count: number): void {
    const score = SCORES[this.phase];
    const beat = count % 12;
    const bar = Math.floor(count / 12);
    const root = score.roots[bar % score.roots.length];
    if (!beat) {
      const span = score.step * 12 + .12;
      const f = hz(root - 12);
      this.tone(bus, at, f, f, span, .070 + score.accent * .014, 'triangle', .33, span - .94);
      this.tone(bus, at + .08, f * 1.495, f * 1.501, span - .1, .028, 'sine', .45, span - 1.1);
      this.tone(bus, at + .16, f * 2.013, f * 1.994, span - .2, .019 + score.accent * .011, 'sine', .54, span - 1.3);
      this.noise(bus, at + .035, 280, 168, .82, .032, .45, .23, 'lowpass');
    }
    if ((score.drums as readonly number[]).includes(beat)) {
      const strength = (beat === 0 ? .135 : beat === 6 || beat === 7 ? .095 : .069) + score.accent * .014;
      this.handDrum(bus, at, hz(root - (beat === 0 ? 14 : 10)), strength);
    }
    for (const [pulse, interval] of score.notes) {
      if (pulse === beat) this.string(bus, at + .012, root + interval - (bar % 2 && pulse === 9 ? 2 : 0), .092 + score.accent * .014);
    }
    if (score.accent && beat % 2 === 1) this.noise(bus, at, 2200, 680, .09, .035 + score.accent * .012, .65);
  }

  private footstep(bus: Bus, actor: 'guan' | 'lu', fighter: Exchange['player'], at: number): void {
    const { x, y, z, pose } = fighter;
    const walking = pose === 'walk' && z === 0;
    const gait = this.feet[actor] ??= { x, y, distance: 0, walking: false, alternate: false };
    const moved = Math.hypot(x - gait.x, (y - gait.y) * 1.22);
    gait.x = x; gait.y = y;
    if (!walking) { gait.distance = 0; gait.walking = false; return; }
    const heavy = actor === 'lu';
    const stride = heavy ? 36 : 58;
    gait.distance += gait.walking ? Math.min(stride, moved) : stride * .71;
    gait.walking = true;
    if (gait.distance < stride) return;
    gait.distance %= stride;
    gait.alternate = !gait.alternate;
    const f = (heavy ? 116 : 158) + (gait.alternate ? 0 : 15);
    this.tone(bus, at, f * 1.38, f * .72, .103, heavy ? .125 : .090);
    this.noise(bus, at, heavy ? 975 : 1280, 280, .136, heavy ? .3 : .23, .66);
    this.noise(bus, at + .034, 3050, 1570, .082, .075, 1.4);
  }

  private playEvent(bus: Bus, event: DuelEvent, at: number): void {
    const lu = event.actor === 'lu';
    const { move } = event;
    switch (event.kind) {
      case 'hit': {
        if (move === 'grab') break; // The throw-land event is the same physical contact.
        const heavy = lu || move === 'burst' || move === 'shoulder';
        this.tone(bus, at, heavy ? 116 : 164, heavy ? 56 : 81, .211, heavy ? .39 : .31, 'triangle', .003);
        this.noise(bus, at, heavy ? 1220 : 1760, 465, .164, heavy ? .49 : .41, .58, .002);
        if (move !== 'kick' && move !== 'shoulder') this.tone(bus, at + .004, 625, 589, .123, .084);
        break;
      }
      case 'blocked':
        this.noise(bus, at, 4730, 1640, .137, .41, 1.2, .002);
        this.tone(bus, at, 816, 770, .23, .22, 'triangle', .002);
        this.tone(bus, at + .002, 1330, 1260, .195, .15);
        this.tone(bus, at + .009, 1826, 1810, .12, .068);
        break;
      case 'throw-land':
        this.tone(bus, at, 105, 44, .38, .48, 'triangle', .004);
        this.noise(bus, at, 710, 266, .27, .59, .52, .005);
        this.noise(bus, at + .057, 1520, 484, .28, .26, .8, .026);
        break;
      case 'landing':
        this.tone(bus, at, 148, 72, .157, .223);
        this.noise(bus, at, 980, 380, .172, .37, .59);
        break;
      case 'jump':
      case 'dash':
        this.noise(bus, at, event.kind === 'dash' ? 430 : 880, 1430, .21, .235, .57, .025);
        this.tone(bus, at, 150, 89, .115, .115, 'sine', .004);
        break;
      case 'windup':
        if (move === 'guard') {
          this.noise(bus, at, 2600, 1130, .14, .17, 1.9);
          this.tone(bus, at, 515, 469, .148, .078, 'triangle');
        } else if (lu && move === 'grab') {
          this.noise(bus, at, 680, 310, .24, .22, .7, .025);
        } else if (lu || move === 'burst') {
          const sharp = move === 'spin' || move === 'burst';
          this.noise(bus, at, move === 'rush' ? 420 : 850, sharp ? 2520 : 1430, .33, .31, .82, .063);
          if (sharp) this.noise(bus, at + .114, 1630, 490, .26, .21, .8, .03);
        } else if (move !== 'kick') {
          this.noise(bus, at, 780, 1640, .23, .181, .72, .053);
        }
        break;
      case 'miss':
        if (move !== 'grab') this.noise(bus, at, 2520, 640, .19, .23, .79, .022);
        break;
      case 'grabbed':
        this.noise(bus, at, 1430, 510, .19, .35, .67);
        this.tone(bus, at, 186, 96, .16, .193, 'triangle');
        break;
      case 'released':
        this.noise(bus, at, 535, 2430, .29, .32, .6, .046);
        break;
      case 'phase-2':
      case 'phase-3': {
        const third = event.kind === 'phase-3';
        // An audible one-shot threshold cue separate from the persistent orchestration shift.
        this.handDrum(bus, at, third ? 92 : 109, .24);
        this.string(bus, at + .045, third ? 70 : 65, .174);
        this.string(bus, at + (third ? .167 : .25), third ? 61 : 62, .182);
        if (third) this.handDrum(bus, at + .25, 118, .157);
        break;
      }
    }
  }
}
