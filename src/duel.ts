export type Fighter = {
  x: number
  y: number
  z: number
  face: 1 | -1
  action: 'idle' | 'walk' | 'strike' | 'hit' | 'rush' | 'dash' | 'shoulder' | 'jump' | 'kick' | 'burst' | 'down' | 'guard'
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
  private lastHit = -100
  private jHeld = false
  private kHeld = false
  private lastHorizontal = 0
  private tap = 0
  private tapTick = 0
  private buffered: false | 'strike' | 'burst' = false
  private rushConnected = false
  private jumpDX = 0
  private jumpDY = 0

  constructor(reverse = false) {
    this.player = reverse ? fighter(816, -1) : fighter(464, 1)
    this.boss = reverse ? fighter(464, 1) : fighter(816, -1)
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

  private opponent() {
    const { player: p, boss: b } = this
    if (b.action === 'rush' && b.age >= 73) enter(b, 'idle')
    if (b.action === 'idle' && p.x !== b.x) b.face = p.x < b.x ? -1 : 1
    if (b.action === 'idle' && b.age >= 300) enter(b, 'guard')
    if ((b.action === 'hit' && b.age >= 24) || (b.action === 'guard' && b.age >= 48)) {
      enter(b, 'rush')
      b.face = p.x < b.x ? -1 : 1
    }
    if (b.action !== 'rush' || b.age === 0) this.rushConnected = false
    if (b.action === 'rush' && b.age >= 18 && b.age <= 40) move(b, p, b.face * 2, 0)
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
    const hitPlayer = b.action === 'rush' && b.age >= 28 && b.age <= 47 && !this.rushConnected
      && inReach(b, p, reach) && p.z <= 40 && p.action !== 'down' && !p.protection
      && !(p.action === 'burst' && p.age <= playerMoves.burst.contact)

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
      enter(b, this.combo === 4 ? 'down' : 'hit')
      if (this.combo === 4) this.buffered = false
    }
    if (hitPlayer) {
      this.rushConnected = true
      this.combo = 0
      this.buffered = false
      p.hp = Math.max(0, p.hp - 15)
      enter(p, p.z > 0 ? 'down' : 'hit')
      p.z = 0
    }
    if (p.hp === 0 || b.hp === 0) {
      this.result = p.hp === b.hp ? 'Draw' : b.hp === 0 ? 'Victory' : 'Defeat'
      this.clearInput()
    }
  }
}
