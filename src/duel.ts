export const BOSS_HP = 1000
export const bossMoves = {
  swing: { duration: 68, contact: 38, reach: 250, damage: 12 },
  rush: { duration: 73, contact: 28, reach: 320, damage: 15 },
  grab: { duration: 78, contact: 25, reach: 120, damage: 18 },
  spin: { duration: 128, contact: 53, reach: 210, damage: 16 },
  guard: { duration: 48, contact: 0, reach: 0, damage: 0 },
}
type BossMove = keyof typeof bossMoves

export type Fighter = {
  x: number
  y: number
  z: number
  face: 1 | -1
  action: 'idle' | 'walk' | 'strike' | 'hit' | 'rush' | 'dash' | 'shoulder' | 'jump' | 'kick' | 'burst' | 'down' | 'guard' | 'swing' | 'spin' | 'grab' | 'held' | 'thrown'
  age: number
  hp: number
  protection: number
}

// Contact ticks are ceil(atlas event frame * 60 / playback fps).
export const playerMoves = {
  strike:   { contact: 20, duration: 38, reach: 242, damage: 10 },
  shoulder: { contact: 15, duration: 35, reach: 120, damage: 12 },
  kick:     { contact: 27, duration: 54, reach: 150, damage: 10 },
  burst:    { contact: 39, duration: 60, reach: 240, damage: 14 },
}

function fighter(x: number, face: Fighter['face']): Fighter {
  return { x, y: 510, z: 0, face, action: 'idle', age: 0, hp: 100, protection: 0 }
}

function enter(f: Fighter, action: Fighter['action']) {
  if (f.action !== action) {
    f.action = action
    f.age = 0
  }
}

function advance(f: Fighter) {
  f.age++
  if (f.protection > 0) f.protection--
  if (f.action === 'down' && f.age >= 60) {
    enter(f, 'idle')
    f.protection = 24
  }
}

function inReach(from: Fighter, to: Fighter, reach: number, radial = false) {
  const forward = (to.x - from.x) * from.face
  return (radial || forward >= 0) && Math.abs(forward) <= reach && Math.abs(to.y - from.y) <= 32
}

function move(f: Fighter, other: Fighter, dx: number, dy: number) {
  const x = Math.max(120, Math.min(1160, f.x + dx))
  const y = Math.max(420, Math.min(595, f.y + dy))
  // Keep bodies apart in the same lane but let a sidestep clear the opponent.
  if (Math.abs(x - other.x) >= 100 || Math.abs(f.y - other.y) > 32) f.x = x
  if (Math.abs(f.x - other.x) >= 100 || Math.abs(y - other.y) > 32) f.y = y
}

/** One step is one 60 Hz tick. Action ages are zero-based, including contact. */
export class Duel {
  readonly player: Fighter
  readonly boss: Fighter
  tick = 0
  combo = 0
  bestCombo = 0
  result: '' | 'Victory' | 'Defeat' | 'Draw' = ''
  blocked = false
  // Presentation-only poses: both combatants can enter hit stun on this tick.
  trade?: { player: Fighter; boss: Fighter }
  private lastHit = -100
  private jHeld = false
  private kHeld = false
  private lastHorizontal = 0
  private tap = 0
  private tapTick = 0
  private buffered: false | 'strike' | 'burst' = false
  private rushConnected = false
  private lastMove?: BossMove
  private repeats = 0
  private choices = 0
  private waking = false
  private committed = false

  get phase(): 1 | 2 | 3 {
    return this.boss.hp > BOSS_HP * 0.6 ? 1 : this.boss.hp > BOSS_HP * 0.3 ? 2 : 3
  }
  private jumpDX = 0
  private jumpDY = 0

  constructor(reverse = false) {
    this.player = reverse ? fighter(816, -1) : fighter(464, 1)
    this.boss = reverse ? fighter(464, 1) : fighter(816, -1)
    this.boss.hp = BOSS_HP
  }

  clearInput() {
    this.jHeld = this.kHeld = this.buffered = false
    this.lastHorizontal = this.tap = this.tapTick = 0
  }

  step(keys: Set<string>) {
    if (this.result) return
    this.tick++
    this.blocked = false
    if (this.tick - this.lastHit > 50) this.combo = 0
    advance(this.player)
    advance(this.boss)
    this.control(keys)
    this.opponent()
    this.resolve()
    const shown = this.boss.action as BossMove
    if (this.boss.age === 0 && bossMoves[shown]) {
      this.repeats = shown === this.lastMove ? this.repeats + 1 : 1
      this.lastMove = shown
    }
  }

  private control(keys: Set<string>) {
    const { player: p, boss: b } = this
    const j = keys.has('KeyJ'), k = keys.has('KeyK')
    const pressJ = j && !this.jHeld, pressK = k && !this.kHeld
    this.jHeld = j
    this.kHeld = k
    const dx = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
    const dy = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'))
    const tap = dx !== 0 && dx !== this.lastHorizontal
    this.lastHorizontal = dx

    const duration = p.action === 'dash' ? 18 : p.action === 'hit' ? 24 : p.action === 'jump' ? 54
      : p.action in playerMoves ? playerMoves[p.action as keyof typeof playerMoves].duration : Infinity
    if (p.age >= duration) enter(p, 'idle')

    // A jump already in progress turns J into a kick even if K is still down.
    // A fresh chord on the ground beats dash, strike and buffered follow-ups.
    const free = p.action === 'idle' || p.action === 'walk'
    const chord = j && k && (pressJ || pressK)
    const justAttacked = (p.action === 'strike' || p.action === 'shoulder') && p.age <= 3
    if ((free && this.buffered === 'burst') || (chord && (free || p.action === 'dash' || justAttacked))) {
      enter(p, 'burst')
      this.buffered = false
      this.combo = 0
    } else if (p.action === 'jump' && pressJ && p.age <= playerMoves.kick.contact) {
      // Preserve the jump arc. After the boot's contact pose it is too late.
      p.action = 'kick'
    } else if (p.action === 'dash' && pressJ) {
      enter(p, 'shoulder')
    } else if (p.action === 'strike' && p.age >= 20 && (chord || pressJ) && this.combo > 0 && this.combo < 4) {
      if (chord || !this.buffered) this.buffered = chord ? 'burst' : 'strike'
    } else if (free) {
      if (dx) p.face = dx > 0 ? 1 : -1
      const dash = tap && this.tap === dx && this.tick - this.tapTick <= 14
      if (tap) {
        this.tap = dash ? 0 : dx
        this.tapTick = this.tick
      }
      if (pressK) {
        enter(p, 'jump')
        this.jumpDX = dx * 4
        this.jumpDY = dy * 2
        this.combo = 0
      } else if (dash) {
        enter(p, pressJ ? 'shoulder' : 'dash')
        this.combo = 0
      } else if (pressJ || this.buffered) {
        enter(p, 'strike')
      } else {
        const { x, y } = p
        move(p, b, dx * 3, dy * 2)
        enter(p, p.x !== x || p.y !== y ? 'walk' : 'idle')
      }
      this.buffered = false
    }

    if (p.action === 'dash') move(p, b, p.face * 8, 0)
    if (p.action === 'shoulder' && p.age < 15) move(p, b, p.face * 7, 0)
    if (p.action === 'jump' || p.action === 'kick') {
      p.z = Math.max(0, Math.round(75 * (1 - ((p.age - 26) / 13) ** 2)))
      if (p.age < 39) move(p, b, this.jumpDX, this.jumpDY)
    }
  }

  private beginMove(preferred: BossMove) {
    const { player: p, boss: b } = this
    const next = this.lastMove === preferred && this.repeats >= 2
      ? preferred === 'rush' ? 'swing' : 'rush' : preferred
    // Only count the warning if it survives this tick's contact resolution.
    this.committed = this.waking
    this.waking = false
    enter(b, next)
    b.face = p.x < b.x ? -1 : 1
  }

  private canGrab() {
    const p = this.player
    return p.z === 0 && !p.protection && p.action !== 'down' && p.action !== 'held'
      && p.action !== 'thrown' && !(p.action === 'burst' && p.age <= playerMoves.burst.contact)
  }

  private opponent() {
    const { player: p, boss: b } = this
    const active = bossMoves[b.action as BossMove]
    if (active && b.age >= active.duration) enter(b, 'idle')
    if (b.action !== 'rush' || b.age === 0) this.rushConnected = false
    if (b.action === 'rush' && b.age >= 18 && b.age <= 40) move(b, p, b.face * 2, 0)
    if (b.action === 'grab') this.throwMotion()
    if (b.action === 'hit' && b.age >= 24) {
      // Counter the opening strike with a committed straight lunge. A quick
      // follow-up interrupts this warning before the blade reaches Guan Yu.
      this.beginMove('rush')
      return
    }
    if (b.action !== 'idle' && b.action !== 'walk') return
    if (b.action === 'idle' && b.protection === 24) this.waking = true
    if (p.x !== b.x) b.face = p.x < b.x ? -1 : 1
    const delay = this.waking ? 24 : this.phase === 3 ? 14 : 34
    if (b.action === 'idle' && (this.tick < 90 || b.age < delay)) return
    const gap = Math.abs(p.x - b.x)
    const depth = p.y - b.y
    const close = this.phase > 1 && this.choices % 4 === 0 && this.canGrab()
    const desired = close ? 116 : 236
    if (gap > desired || Math.abs(depth) > 12) {
      enter(b, 'walk')
      // Step around, rather than pushing into, an opponent directly above us.
      const side = p.x < 640 ? 1 : -1
      const dx = gap < 100 ? side * 2 : gap > desired ? b.face * 2 : 0
      move(b, p, dx, Math.abs(depth) > 12 ? Math.sign(depth) * 1.5 : 0)
      return
    }
    const turn = this.choices++
    const pressure = this.waking || p.action === 'strike' || gap <= 155
    // Alternate close-range invitations in phase three. Reserve turns four
    // through seven for the full earlier repertoire, even under pressure.
    if (this.phase === 3 && turn % 8 < 4 && pressure && gap <= 210 && this.lastMove !== 'spin') this.beginMove('spin')
    else if (close) this.beginMove('grab')
    else this.beginMove((['swing', 'guard', 'rush', 'swing'] as const)[turn % 4])
  }

  private throwMotion() {
    const { player: p, boss: b } = this
    if (b.age === 25 && this.canGrab() && inReach(b, p, bossMoves.grab.reach)) {
      enter(p, 'held')
      this.buffered = false
      this.combo = 0
      p.face = b.face === 1 ? -1 : 1
      p.y = b.y
    }
    if (p.action === 'held') {
      p.x = Math.max(120, Math.min(1160, b.x + b.face * 105))
      p.z = Math.round(20 * p.age / 15)
      if (b.age === 40) enter(p, 'thrown')
    }
    if (p.action === 'thrown') {
      const t = p.age / 20
      p.x = Math.max(120, Math.min(1160, b.x + b.face * (105 + 150 * t)))
      p.z = Math.round((1 - t) * (20 + 260 * t))
      if (b.age === 60) {
        p.hp = Math.max(0, p.hp - bossMoves.grab.damage)
        enter(p, 'down')
        p.age = 15
      }
    }
  }

  private resolve() {
    const { player: p, boss: b } = this
    // Snapshot both windows before either reaction can cancel the other attack.
    const attack = playerMoves[p.action as keyof typeof playerMoves]
    const contact = attack && p.age === attack.contact
    const touches = contact && inReach(p, b, attack.reach, p.action === 'burst') && b.z <= 40
      && b.action !== 'down' && !b.protection
    this.blocked = !!touches && b.action === 'guard'
    const hitBoss = touches && !this.blocked
    const reach = b.age < 30 ? 251 : b.age < 33 ? 295 : 320
    const move = bossMoves[b.action as BossMove]
    const active = b.action === 'rush' ? b.age >= 28 && b.age <= 47 && !this.rushConnected
      : (b.action === 'swing' || b.action === 'spin') && b.age === move.contact
    const hitPlayer = active && inReach(b, p, b.action === 'rush' ? reach : move.reach, b.action === 'spin')
      && p.z <= 40 && p.action !== 'down' && !p.protection
      && !(p.action === 'burst' && p.age <= playerMoves.burst.contact)

    this.trade = hitBoss && hitPlayer ? { player: { ...p }, boss: { ...b } } : undefined
    if (contact && !hitBoss) {
      this.combo = 0
      this.buffered = false
    }
    if (hitBoss) {
      this.combo = p.action === 'strike' ? this.combo + 1 : 0
      this.bestCombo = Math.max(this.bestCombo, this.combo)
      this.lastHit = this.tick
      b.hp = Math.max(0, b.hp - attack.damage)
      if (p.action === 'burst') p.hp = Math.max(1, p.hp - 5)
      // A wake-up retaliation absorbs ordinary pokes during its warning.
      // Recovery is always interruptible, as are ordinary counter-rushes.
      const armored = this.committed && move && b.age < move.contact
      if (!armored || this.combo === 4 || !b.hp) enter(b, this.combo === 4 ? 'down' : 'hit')
      if (this.combo === 4) this.buffered = false
    }
    if (hitPlayer) {
      this.rushConnected = true
      this.combo = 0
      this.buffered = false
      p.hp = Math.max(0, p.hp - move.damage)
      enter(p, p.z > 0 ? 'down' : 'hit')
      p.z = 0
    }
    if (p.hp === 0 || b.hp === 0) {
      this.result = p.hp === b.hp ? 'Draw' : b.hp === 0 ? 'Victory' : 'Defeat'
      this.clearInput()
    }
  }
}
