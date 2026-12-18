export type Face = 1 | -1
export type Action = 'idle' | 'walk' | 'cut' | 'hit' | 'rush' | 'guard' | 'dash' | 'shoulder' | 'jump' | 'kick' | 'burst' | 'down'
export type Mode = 'opening' | 'fight' | 'paused' | 'victory' | 'defeat' | 'draw'
export interface Input {
  x: number; y: number; strike: boolean; jump: boolean; burst: boolean; dash: Face | 0; shoulder?: boolean
}
export const neutral: Readonly<Input> = { x: 0, y: 0, strike: false, jump: false, burst: false, dash: 0 }
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
export const facing = (dx: number): Face => dx < 0 ? -1 : 1
export type Cue = 'step' | 'hit' | 'block' | 'land' | 'swing' | 'jump' | 'burst' | 'rush'

// Interpolate root travel measured at the supporting boot in lu-rush.
const stride = [0,0,1,2,4,6,15,21,15,15,18,25,25,24,42,48,47,40,23,32,40,26,18,26,29,22,16,17,14,11,8]
const rushTravel = stride.flatMap((distance, i) => {
  const ticks = i <= 5 ? 5 : i <= 7 ? 4 : 3
  return Array<number>(ticks).fill(distance / ticks)
})

export class Fighter {
  x: number
  y = 466
  z = 0
  face: Face
  action: Action = 'idle'
  age = 0
  hp: number
  max: number
  connected = false
  strideTick = 0
  settling = 0
  immunity = 0
  air = 0
  vx = 0
  vy = 0

  constructor(x: number, face: Face, hp: number) {
    this.x = x
    this.face = face
    this.hp = this.max = hp
  }

  enter(action: Action) {
    this.action = action
    this.age = 0
    this.connected = false
    if (action !== 'idle' && action !== 'cut') this.settling = 0
  }

  move(dx: number, dy: number) {
    this.x = clamp(this.x + dx, 200, 1080)
    this.y = clamp(this.y + dy, 430, 653)
  }

  advance() {
    this.age++
    if (this.immunity > 0) this.immunity--
    if (this.action === 'down' && this.age >= 64) {
      this.enter('idle')
      this.immunity = 22
    }
  }

  get protected() {
    return this.immunity > 0 || this.action === 'down' || (this.action === 'burst' && this.age < 24)
  }
}

interface Attack {
  start: number; end: number; reach: number; height: number; damage: number
  allSides?: boolean; knockdown?: boolean
}
const attacks: Partial<Record<Action, Attack>> = {
  cut:      { start: 17, end: 17, reach: 361, height: 80, damage: 12 },
  shoulder: { start: 7, end: 16, reach: 147, height: 55, damage: 19, knockdown: true },
  kick:     { start: 6, end: 16, reach: 170, height: 105, damage: 16 },
  burst:    { start: 14, end: 22, reach: 285, height: 82, damage: 30, allSides: true, knockdown: true },
  rush:     { start: 39, end: 77, reach: 207, height: 54, damage: 12, knockdown: true },
}

// Sample both fronts before applying either reaction. Ground-lane separation
// is never cancelled by projected screen height, even during a jump.
function contact(a: Fighter, target: Fighter) {
  const w = attacks[a.action]
  if (!w || a.age < w.start || a.age > w.end || a.connected || target.protected) return
  const gap = (target.x - a.x) * a.face
  if ((!w.allSides && gap < 0) || Math.abs(gap) > w.reach) return
  if (Math.abs(a.y - target.y) >= 46 || Math.abs(a.z - target.z) > w.height) return
  return w
}

export class Duel {
  player = new Fighter(435, 1, 100)
  boss = new Fighter(845, -1, 1200)
  mode: Mode = 'opening'
  tick = 0
  combo = 0
  bestCombo = 0
  phase = 1
  queued = false
  cues: Cue[] = []

  restart() {
    Object.assign(this, new Duel())
    this.mode = 'fight'
  }

  private breakChain() {
    this.combo = 0
    this.queued = false
  }

  private control(input: Input) {
    const p = this.player
    if (p.settling > 0) {
      p.strideTick += clamp(p.settling - p.strideTick, -2, 2)
      if (p.strideTick === p.settling) p.settling = 0
    }
    if (p.action === 'hit' && p.age >= 24) p.enter('idle')
    if (p.action === 'cut') {
      if (input.strike && p.age >= 8 && this.combo < 4) this.queued = true
      if (p.age < 36) return
      if (this.queued && p.connected && this.combo > 0 && this.combo < 4) {
        this.queued = false
        p.enter('cut')
        return
      }
      this.breakChain()
      p.enter('idle')
    }
    if (p.action === 'jump' || p.action === 'kick') {
      p.air++
      if (input.strike && p.action === 'jump' && p.air < 39) p.enter('kick')
      p.move(p.vx, p.vy)
      p.z = 96 * p.air * (46 - p.air) / (23 * 23)
      if (p.air >= 46) {
        p.enter('idle')
        p.air = 0
        this.cues.push('land')
      }
      return
    }
    if ((p.action === 'shoulder' && p.age >= 33) || (p.action === 'burst' && p.age >= 45)
        || (p.action === 'dash' && p.age >= 21)) p.enter('idle')
    if (p.action === 'idle' || p.action === 'walk' || p.action === 'dash') {
      if (p.action === 'walk' && (input.strike || (!input.x && !input.y))) {
        p.settling = p.strideTick < 9 ? 1 : p.strideTick < 24 ? 16 : p.strideTick < 40 ? 32 : 45
      }
      const dashing = p.action === 'dash' || !!input.dash
      if (input.dash || (!dashing && input.x)) p.face = facing(input.dash || input.x)
      const norm = Math.max(1, Math.hypot(input.x, input.y))
      if (input.burst || (input.strike && input.jump)) {
        p.enter('burst')
        this.cues.push('burst')
      } else if (input.strike) p.enter(dashing || input.shoulder ? 'shoulder' : 'cut')
      else if (input.jump) {
        p.enter('jump')
        p.air = 0
        p.vx = 4.7 * input.x / norm
        p.vy = 3.6 * input.y / norm
        this.cues.push('jump')
      } else if (input.dash) p.enter('dash')
      else if (!dashing && (input.x || input.y)) {
        if (p.action !== 'walk') p.enter('walk')
        p.settling = 0
        p.strideTick = p.age < 46 ? p.age : 16 + (p.age - 46) % 30
        if (p.strideTick === 16 || p.strideTick === 32) this.cues.push('step')
        p.move(4.4 * input.x / norm, 3.43 * input.y / norm)
      } else if (p.action === 'walk') p.enter('idle')
    }
    if (p.action === 'dash') p.move(p.face * 10, 0)
    if (p.action === 'shoulder' && p.age < 17) p.move(p.face * 8, 0)
  }

  private counter() {
    const { player: p, boss: b } = this
    if (b.action === 'hit' && b.age >= 38) b.enter('rush')
    if (b.action === 'rush') {
      b.move(b.face * (rushTravel[b.age] ?? 0), 0)
      if (b.age === 25) this.cues.push('rush')
      if (b.age >= 118) {
        b.enter('idle')
        b.face = facing(p.x - b.x)
      }
    } else if (b.action === 'idle') {
      b.face = facing(p.x - b.x)
      if (b.age === 155) b.enter('rush')
    }
  }

  private resolve() {
    const { player: p, boss: b } = this
    const outgoing = contact(p, b)
    const incoming = contact(b, p)
    if (outgoing) {
      p.connected = true
      if (b.action === 'guard') {
        this.breakChain()
        this.cues.push('block')
      } else {
        if (p.action === 'burst') p.hp = Math.max(1, p.hp - 5)
        if (p.action === 'cut') {
          this.combo++
          this.bestCombo = Math.max(this.bestCombo, this.combo)
        }
        b.hp = Math.max(0, b.hp - outgoing.damage)
        b.enter(outgoing.knockdown || this.combo === 4 ? 'down' : 'hit')
        this.cues.push('hit')
      }
    } else if (p.action === 'cut' && p.age === attacks.cut!.end) this.breakChain()
    if (incoming) {
      if (!outgoing) b.connected = true
      p.hp = Math.max(0, p.hp - incoming.damage)
      this.breakChain()
      p.enter(incoming.knockdown ? 'down' : 'hit')
      p.z = p.air = 0
      this.cues.push('hit')
    }
    if (!p.hp || !b.hp) this.mode = p.hp ? 'victory' : b.hp ? 'defeat' : 'draw'
  }

  step(input: Input = neutral) {
    if (this.mode !== 'fight') return
    this.tick++
    this.cues.length = 0
    this.player.advance()
    this.boss.advance()
    this.control(input)
    this.counter()
    if (this.player.action === 'cut' && this.player.age === 13) this.cues.push('swing')
    this.resolve()
  }
}

// Accumulate fractions of a tick, not rounded per-render delta times.
export class Clock {
  private remainder = 0
  reset() { this.remainder = 0 }
  advance(milliseconds: number, step: () => void) {
    this.remainder += milliseconds * 60
    while (this.remainder >= 1000 - 1e-7) {
      step()
      this.remainder -= 1000
    }
  }
}
