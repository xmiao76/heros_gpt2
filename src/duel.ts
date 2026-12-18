export type Face = 1 | -1
export type Action = 'idle' | 'walk' | 'cut' | 'hit' | 'rush'
export type Input = { x: number; y: number; strike: boolean }
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
export const facing = (dx: number): Face => dx < 0 ? -1 : 1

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

  constructor(x: number, face: Face, hp: number) {
    this.x = x
    this.face = face
    this.hp = this.max = hp
  }

  enter(action: Action) {
    this.action = action
    this.age = 0
    this.connected = false
  }

  move(dx: number, dy: number) {
    this.x = clamp(this.x + dx, 200, 1080)
    this.y = clamp(this.y + dy, 398, 653)
  }
}

export class Duel {
  player = new Fighter(435, 1, 100)
  boss = new Fighter(845, -1, 1200)
  mode: 'opening' | 'fight' = 'opening'
  tick = 0
  combo = 0
  phase = 1

  step(input: Input) {
    if (this.mode !== 'fight') return
    this.tick++
    const { player: p, boss: b } = this
    p.age++
    b.age++
    if (p.action === 'cut' && p.age >= 36) p.enter('idle')
    if (p.action === 'idle' || p.action === 'walk') {
      if (input.x) p.face = facing(input.x)
      if (input.strike) p.enter('cut')
      else if (input.x || input.y) {
        if (p.action !== 'walk') p.enter('walk')
        const speed = 4.4 / Math.hypot(input.x, input.y)
        p.move(input.x * speed, input.y * speed * 0.78)
      } else if (p.action === 'walk') p.enter('idle')
    }
    if (b.action === 'hit' && b.age >= 38) b.enter('rush')
    if (b.action === 'rush') {
      if (b.age >= 35 && b.age < 89) {
        b.move(b.face * 12, 0)
        const gap = (p.x - b.x) * b.face
        if (!b.connected && gap >= 0 && gap <= 207 && Math.abs(p.y - b.y) < 46) {
          p.hp = Math.max(0, p.hp - 12)
          b.connected = true
        }
      }
      if (b.age >= 118) b.enter('idle')
    } else if (b.action === 'idle') {
      b.face = facing(p.x - b.x)
      if (b.age === 155) b.enter('rush')
    }
    const gap = (b.x - p.x) * p.face
    if (p.action === 'cut' && p.age === 17 && gap > 0 && gap <= 361 && Math.abs(b.y - p.y) < 46) {
      p.connected = true
      this.combo++
      b.hp = Math.max(0, b.hp - 12)
      b.enter('hit')
    }
  }
}

// Accumulate fractions of a tick, not rounded per-render delta times.
export class Clock {
  private remainder = 0
  advance(milliseconds: number, step: () => void) {
    this.remainder += milliseconds * 60
    while (this.remainder >= 1000 - 1e-7) {
      step()
      this.remainder -= 1000
    }
  }
}
