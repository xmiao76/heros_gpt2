import type { Duel, Input } from './duel.ts'

const RECORDS_KEY = 'huarong-road:v1'

export class Records {
  fastest = 0
  longest = 0
  muted = false
  private storage?: Storage

  constructor(storage?: Storage) {
    let raw
    try {
      // Both obtaining localStorage and reading it can throw in restricted contexts.
      const local = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
      raw = local?.getItem(RECORDS_KEY)
      this.storage = local
    } catch { return }
    if (!raw) return
    try {
      const saved = JSON.parse(raw)
      if (Number.isSafeInteger(saved?.fastest) && saved.fastest > 0) this.fastest = saved.fastest
      if (Number.isSafeInteger(saved?.longest) && saved.longest > 0) this.longest = saved.longest
      this.muted = saved?.muted === true
    } catch { /* Replace corrupt data on the next change. */ }
  }

  private save() {
    const { fastest, longest, muted } = this
    try {
      this.storage?.setItem(RECORDS_KEY, JSON.stringify({ fastest, longest, muted }))
    } catch { /* The in-memory records are still usable. */ }
  }

  toggleMute() {
    this.muted = !this.muted
    this.save()
  }

  update(duel: Duel) {
    const faster = duel.mode === 'victory' && duel.tick > 0 && (!this.fastest || duel.tick < this.fastest)
    const longer = duel.bestCombo > this.longest
    if (!faster && !longer) return
    if (faster) this.fastest = duel.tick
    if (longer) this.longest = duel.bestCombo
    this.save()
  }
}

const CHORD_TICKS = 3
const DASH_TICKS = 14
const LEFT = ['KeyA', 'ArrowLeft']
const RIGHT = ['KeyD', 'ArrowRight']
const UP = ['KeyW', 'ArrowUp']
const DOWN = ['KeyS', 'ArrowDown']

type Press = { code: 'KeyJ' | 'KeyK'; tick: number; shoulder: boolean }

export class Controls {
  private held = new Set<string>()
  private pressed = new Set<string>() // Keep movement taps released between simulation ticks.
  private pending: Press[] = []
  private burst = false
  private dash: Input['dash'] = 0
  private lastTap?: { direction: -1 | 1; tick: number }

  private clear() {
    this.held.clear()
    this.pressed.clear()
    this.pending.length = 0
    this.burst = false
    this.dash = 0
    this.lastTap = undefined
  }

  blur(duel: Duel) {
    this.clear()
    if (duel.mode === 'fight') {
      duel.queued = false // A confirmed follow-up must not fire after resume.
      duel.mode = 'paused'
    }
  }

  down(code: string, duel: Duel, records: Records) {
    if (code === 'KeyM') return records.toggleMute()
    const pause = code === 'KeyP' || code === 'Escape'
    if (duel.mode === 'paused' && (pause || code === 'Enter')) {
      this.clear()
      duel.mode = 'fight'
      return
    }
    if (duel.mode !== 'fight') {
      if (code === 'Enter' || (duel.mode === 'paused' && code === 'KeyR')) {
        this.clear()
        duel.restart()
      }
      return
    }
    if (pause) return this.blur(duel)
    if (this.held.has(code)) return

    const { tick } = duel
    if (code === 'KeyJ' || code === 'KeyK') {
      this.held.add(code)
      if (this.burst) return
      // Chord on edges, not held state: keeping K down after takeoff must allow a kick.
      const prior = this.pending.at(-1)
      if (prior && prior.code !== code && tick - prior.tick <= CHORD_TICKS) {
        this.pending.length = 0
        this.burst = true
      } else if (prior?.tick !== tick) {
        this.pending.push({ code, tick, shoulder: code === 'KeyJ' && duel.player?.action === 'dash' })
      }
      return
    }

    const horizontal = LEFT.includes(code) ? LEFT : RIGHT.includes(code) ? RIGHT : undefined
    if (!horizontal && !UP.includes(code) && !DOWN.includes(code)) return
    if (horizontal && !horizontal.some(key => this.held.has(key))) {
      const direction = horizontal === LEFT ? -1 : 1
      if (this.lastTap?.direction === direction && tick - this.lastTap.tick <= DASH_TICKS) {
        this.dash = direction
        this.lastTap = undefined
      } else this.lastTap = { direction, tick }
    }
    this.held.add(code)
    this.pressed.add(code)
  }

  up(code: string) {
    this.held.delete(code)
  }

  read(tick: number): Input {
    const active = (codes: string[]) => Number(codes.some(code => this.held.has(code) || this.pressed.has(code)))
    // A solo press at t matures on read(t + 3), after matching any chord on that tick.
    const first = this.pending[0]
    const press = first && tick - first.tick >= CHORD_TICKS ? this.pending.shift() : undefined
    const input: Input = {
      x: active(RIGHT) - active(LEFT), y: active(DOWN) - active(UP),
      strike: press?.code === 'KeyJ', jump: press?.code === 'KeyK',
      burst: this.burst, dash: this.dash,
    }
    if (press?.shoulder) input.shoulder = true
    this.pressed.clear()
    this.burst = false
    this.dash = 0
    return input
  }
}
