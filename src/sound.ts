import type { Cue } from './duel.ts'

// Pitch sweeps and filtered noise are generated locally, never network streams.
const tones: Record<Cue, [number, number, number, number]> = {
  step: [110, 42, .11, .03], hit: [190, 36, .28, .22], block: [1380, 980, .36, .08],
  land: [94, 30, .21, .11], swing: [470, 125, .18, .03], jump: [75, 190, .16, .05],
  burst: [310, 40, .6, .14], rush: [78, 55, .45, .16],
}

export class Sound {
  private context?: AudioContext
  private bus?: GainNode
  private grit?: AudioBuffer
  private lastPhase = 1

  // Construction may synchronously open an audio device. Do this while the
  // game loads, but defer resume and playback until a keyboard gesture.
  prepare() {
    if (!window.AudioContext) return
    try {
      const ctx = this.context = new AudioContext()
      this.bus = ctx.createGain()
      this.bus.connect(ctx.destination)
      this.grit = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const samples = this.grit.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    } catch {
      this.context = undefined // A disabled audio device must not prevent play.
    }
  }

  enable() {
    if (this.context?.state === 'suspended') void this.context.resume().catch(() => {})
  }

  silence(off: boolean) {
    if (this.bus) this.bus.gain.value = off ? 0 : 1
  }

  // A plucked pentatonic figure, with closer beats and a second voice as the
  // battle develops. Advance on game beats only: no timers survive a pause.
  score(phase: number, tick: number) {
    const ctx = this.context, bus = this.bus
    const change = phase > this.lastPhase
    this.lastPhase = phase
    if (!ctx || !bus?.gain.value || ctx.state !== 'running') return
    const beat = [0, 32, 27, 22][phase]
    if (!change && tick % beat) return
    const i = Math.floor(tick / beat)
    const phrase = [0, 7, 12, 14, 15, 12, 7, 5, 0, 5, 7, 12, 19, 15, 14, 7]
    const base = 146.83 * 2 ** (phrase[i % phrase.length] / 12)
    const now = ctx.currentTime
    const note = (frequency: number, volume: number, length: number) => {
      const voice = ctx.createOscillator(), env = ctx.createGain()
      voice.type = 'triangle'
      voice.frequency.value = frequency
      env.gain.setValueAtTime(0, now)
      env.gain.linearRampToValueAtTime(volume, now + .018)
      env.gain.exponentialRampToValueAtTime(.0001, now + length)
      voice.connect(env).connect(bus)
      voice.start(now); voice.stop(now + length)
    }
    if (change) {
      note(220, .14, 1.8)
      note(329.63, .1, 1.6)
      note(phase === 2 ? 440 : 659.26, .11, 1.4)
    }
    note(base, .055, 1.3)
    note(base * 2.004, .025, .42)
    if (i % 4 === 0 || phase > 1 && i % 2 === 0) note(73.42, .09, .8)
    if (phase === 3) note(base / 2, .04, .7)
  }

  play(cue: Cue) {
    const ctx = this.context
    if (!ctx || ctx.state !== 'running' || !this.bus || !this.bus.gain.value) return
    const [from, to, duration, volume] = tones[cue]
    const now = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(.0001, now)
    gain.gain.linearRampToValueAtTime(volume, now + .006)
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration)
    gain.connect(this.bus)
    const body = ctx.createOscillator()
    body.frequency.setValueAtTime(from, now)
    body.frequency.exponentialRampToValueAtTime(to, now + duration)
    body.connect(gain)
    const impact = ctx.createBufferSource()
    impact.buffer = this.grit!
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = cue === 'block' ? 4200 : cue === 'step' ? 980 : 2200
    impact.connect(filter).connect(gain)
    for (const voice of [body, impact]) {
      voice.start(now)
      voice.stop(now + duration)
    }
  }
}
