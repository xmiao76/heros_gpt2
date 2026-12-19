export type Face = 1 | -1
type Move = 'rush' | 'guard' | 'swing' | 'grab' | 'spin'
const patterns: Move[][] = [
  ['swing', 'guard', 'rush'],
  ['swing', 'guard', 'rush', 'grab'],
  ['spin', 'swing', 'guard', 'rush', 'grab'],
]
const duration: Partial<Record<Action, number>> = { swing:84, guard:76, grab:90, throw:92, rush:118, spin:126 }
export type Action = Move | 'idle' | 'walk' | 'cut' | 'hit' | 'dash' | 'shoulder' | 'jump' | 'kick' | 'burst' | 'down' | 'throw' | 'held' | 'thrown'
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
  fallFrom = 0
  landed = false
  settleKick = 0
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
    this.landed = false
    this.fallFrom = action === 'down' || action === 'hit' ? this.z : 0
    this.settleKick = 0
    if (action !== 'idle' && action !== 'cut') this.settling = 0
  }

  move(dx: number, dy: number) {
    this.x = clamp(this.x + dx, 200, 1080)
    this.y = clamp(this.y + dy, 430, 653)
  }

  advance() {
    this.age++
    if (this.immunity > 0) this.immunity--
    if (this.z > 0 && (this.action === 'down' || this.action === 'hit')) {
      // Preserve takeoff height on interruption. Accelerate into the ground
      // on the fall clip's impact frame, or onto the feet for a light hit.
      const landing = this.action === 'down' ? 20 : 15
      this.z = this.fallFrom * Math.max(0, 1 - (this.age / landing) ** 2)
    }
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
  rear?: [number, number]; knockdown?: boolean; depth?: number
}
const attacks: Partial<Record<Action, Attack>> = {
  cut:      { start: 17, end: 17, reach: 361, height: 80, damage: 12 },
  shoulder: { start: 7, end: 16, reach: 147, height: 55, damage: 19, knockdown: true },
  // 166–172 px to the toe plus the leading edge of the target's helmet.
  kick:     { start: 6, end: 16, reach: 186, height: 105, damage: 16 },
  burst:    { start: 20, end: 22, reach: 285, height: 82, damage: 30, rear: [14, 16], knockdown: true },
  rush:     { start: 39, end: 77, reach: 207, height: 54, damage: 12, knockdown: true },
  swing:    { start: 38, end: 42, reach: 300, height: 78, damage: 10 },
  spin:     { start: 40, end: 42, reach: 285, height: 100, damage: 15, depth: 68, rear: [51, 53], knockdown: true },
}

// Sample both fronts before applying either reaction. Ground-lane separation
// is never cancelled by projected screen height, even during a jump.
function contact(a: Fighter, target: Fighter) {
  const w = attacks[a.action]
  if (!w || a.connected || target.protected) return
  const gap = (target.x - a.x) * a.face
  if (Math.abs(gap) > w.reach) return
  // A spinning weapon sweeps opposite sides at different animation times.
  if (gap < 0) {
    if (!w.rear || a.age < w.rear[0] || a.age > w.rear[1]) return
  } else if (a.age < w.start || a.age > w.end) return
  if (Math.abs(a.y - target.y) >= (w.depth ?? 46) || Math.abs(a.z - target.z) > w.height) return
  return w
}

// Measured from the restored lu-grab free hand in grip.py, throw ages 0–18.
// Each point is [forward from pivot, height above ground] in game pixels.
const grip = [[119,168],[119,167],[119,167],[119,167],[118,167],[116,168],[113,171],
  [109,176],[103,183],[96,191],[89,202],[79,212],[70,222],[56,233],[42,243],
  [30,253],[18,261],[6,269],[-3,275]]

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
  // A trade resolves both fighters to reactions immediately. Keep the two
  // striking poses for the first render following the contact tick.
  trade?: { tick: number; actors: Fighter[] }
  history: Move[] = []
  transitions: number[] = []
  private turn = 0
  private landingX = 0
  private releaseX = 0
  private releaseY = 0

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
        const lateKick = p.action === 'kick' && p.age <= 18
        p.enter('idle')
        if (lateKick) p.settleKick = 8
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

  private choose(counter: boolean) {
    const { player: p, boss: b, history } = this
    const distance = Math.abs(p.x - b.x)
    const moves = patterns[this.phase - 1]
    let move: Move
    if (counter) {
      move = this.phase === 3 && distance <= 260 && Math.abs(b.y - p.y) < 18 ? 'spin' : 'rush'
    } else {
      move = moves[this.turn++ % moves.length]
      if (move === 'grab' && (distance > 144 || p.protected || p.z || p.action === 'jump')) move = 'guard'
    }
    if (history.at(-1) === move && history.at(-2) === move) move = move === 'guard' ? 'swing' : 'guard'
    b.face = facing(p.x - b.x)
    b.enter(move)
  }

  private grapple() {
    const { player: p, boss: b } = this
    const gap = (p.x - b.x) * b.face
    if (gap < 0 || gap > 144 || Math.abs(p.y - b.y) >= 46 || p.z || p.protected ||
        p.action === 'jump' || p.action === 'kick') return
    this.breakChain()
    p.enter('held')
    b.enter('throw')
    this.releaseX = p.x
    this.releaseY = p.y
    // Throw over the shoulder unless it would put the landing outside the arena.
    const side = b.x - b.face * 230
    this.landingX = side < 200 || side > 1080 ? b.x + b.face * 230 : side
    this.cues.push('block')
  }

  private throwPlayer() {
    const { player: p, boss: b } = this
    if (b.age > 42) return
    if (b.age === 18) {
      p.enter('thrown')
      this.cues.push('swing')
    }
    const lift = Math.min(1, b.age / 18)
    const flight = Math.max(0, b.age - 18) / 24
    const [forward, up] = grip[Math.min(18, b.age)]
    // Align the upper breastplate of the held pose to the free hand.
    const collar = b.x + b.face * forward
    const hand = clamp(collar, 200, 1080)
    const catchUp = Math.min(1, (b.age + 1) / 4)
    // The opening fingers continue to travel for a few frames. The released
    // body must move clear of the hand, not coast at the speed of the arm.
    const travel = flight * (1.75 - .75 * flight)
    p.x = this.releaseX + (hand - this.releaseX) * catchUp + (this.landingX - hand) * travel
    p.y = this.releaseY + (b.y - this.releaseY) * lift
    p.z = Math.max(0, up - 157) * lift * (1 - flight) + 225 * flight * (1 - flight)
    if (b.age === 42) {
      p.enter('down')
      p.landed = true
      p.hp = Math.max(0, p.hp - 16)
      this.cues.push('land', 'hit')
    }
  }

  private counter() {
    const { player: p, boss: b } = this
    if (b.action === 'down') return
    if (b.action === 'hit') {
      if (b.age >= 38) this.choose(true)
      return
    }
    if (b.action === 'idle' || b.action === 'walk') {
      const dx = p.x - b.x, dy = p.y - b.y
      b.face = facing(dx)
      if (b.action === 'idle' && b.age < (this.phase === 3 ? 14 : this.tick < 56 ? 56 : 32)) return
      // Periodically close the extra step for a grab instead of staying at tip range.
      const moves = patterns[this.phase - 1]
      const range = moves[this.turn % moves.length] === 'grab' ? 130 : 250
      if (Math.abs(dx) <= range && Math.abs(dy) < 18) {
        this.choose(false)
      } else {
        if (b.action === 'idle') b.enter('walk')
        const speed = 2.2 + this.phase * .32
        b.move(b.face * clamp(Math.abs(dx) - range, 0, speed), clamp(dy, -2, 2))
        if (b.age % 24 === 0) this.cues.push('step')
      }
      return
    }
    if (b.action === 'rush') {
      b.move(b.face * (rushTravel[b.age] ?? 0), 0)
      if (b.age === 25) this.cues.push('rush')
    }
    if (b.action === 'grab' && b.age === 34) this.grapple()
    if (b.action === 'throw') this.throwPlayer()
    if (b.action === 'swing' && b.age === 31) this.cues.push('swing')
    if (b.action === 'spin' && b.age === 30) this.cues.push('burst')
    if (b.age >= (duration[b.action] ?? Infinity)) {
      b.enter('idle')
      b.face = facing(p.x - b.x)
    }
  }

  private resolve() {
    const { player: p, boss: b } = this
    const outgoing = contact(p, b)
    const incoming = contact(b, p)
    if (outgoing && incoming) {
      this.trade = { tick: this.tick, actors: [p, b].map(f => Object.assign(new Fighter(f.x, f.face, f.max), f)) }
    }
    if (outgoing) {
      p.connected = true
      if (b.action === 'guard' && b.age < 50) {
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
      p.air = 0
      this.cues.push('hit')
    }
    if (!p.hp || !b.hp) this.mode = p.hp ? 'victory' : b.hp ? 'defeat' : 'draw'
    else {
      const phase = b.hp * 10 <= b.max * 3 ? 3 : b.hp * 10 <= b.max * 6 ? 2 : 1
      while (this.phase < phase) {
        this.transitions.push(this.tick)
        this.phase++
      }
    }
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
    // A move cancelled on its selection tick never produced a warning. Only
    // committed starts may break a run of two identical moves.
    const { action, age } = this.boss
    if (age === 0 && (action === 'swing' || action === 'rush' || action === 'guard' || action === 'grab' || action === 'spin')) {
      this.history.push(action)
    }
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
