export type Fighter = {
  x: number
  y: number
  face: 1 | -1
  action: 'idle' | 'walk' | 'strike' | 'hit' | 'rush'
  age: number
  hp: number
}

function fighter(x: number, face: Fighter['face']): Fighter {
  return { x, y: 510, face, action: 'idle', age: 0, hp: 100 }
}

function enter(f: Fighter, action: Fighter['action']) {
  if (f.action !== action) {
    f.action = action
    f.age = 0
  }
}

function inReach(from: Fighter, to: Fighter, reach: number) {
  const forward = (to.x - from.x) * from.face
  return forward >= 0 && forward <= reach && Math.abs(to.y - from.y) <= 32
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
  private jHeld = false
  private rushConnected = false

  constructor(reverse = false) {
    this.player = reverse ? fighter(816, -1) : fighter(464, 1)
    this.boss = reverse ? fighter(464, 1) : fighter(816, -1)
  }

  step(keys: Set<string>) {
    const { player: p, boss: b } = this
    if (!p.hp || !b.hp) return
    this.tick++
    p.age++
    b.age++
    const j = keys.has('KeyJ')
    const pressed = j && !this.jHeld
    this.jHeld = j

    if ((p.action === 'strike' && p.age >= 38) || (p.action === 'hit' && p.age >= 24)) {
      enter(p, 'idle')
    }
    if (p.action === 'idle' || p.action === 'walk') {
      const dx = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
      const dy = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'))
      if (dx) p.face = dx > 0 ? 1 : -1
      if (pressed) {
        enter(p, 'strike')
      } else {
        const { x, y } = p
        move(p, b, dx * 3, dy * 2)
        enter(p, p.x !== x || p.y !== y ? 'walk' : 'idle')
      }
    }

    if (b.action === 'rush' && b.age >= 73) enter(b, 'idle')
    if (b.action === 'idle' && p.x !== b.x) b.face = p.x < b.x ? -1 : 1
    if (b.action === 'hit' && b.age >= 24) {
      enter(b, 'rush')
      b.face = p.x < b.x ? -1 : 1
      this.rushConnected = false
    }
    if (b.action === 'rush' && b.age >= 18 && b.age <= 40) move(b, p, b.face * 2, 0)

    // At 24 fps strike frame 8 begins on age 20. Rush frames 11–13
    // extend the spear in stages, so near targets meet its point first.
    if (p.action === 'strike' && p.age === 20 && inReach(p, b, 242)) {
      b.hp = Math.max(0, b.hp - 10)
      enter(b, 'hit')
    }
    const reach = b.age < 30 ? 251 : b.age < 33 ? 295 : 320
    if (b.action === 'rush' && b.age >= 28 && b.age <= 47 && !this.rushConnected && inReach(b, p, reach)) {
      this.rushConnected = true
      p.hp = Math.max(0, p.hp - 15)
      enter(p, 'hit')
    }
  }
}
