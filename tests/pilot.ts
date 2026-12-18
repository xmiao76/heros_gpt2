import type { Duel } from '../src/duel.ts'

// A read-only keyboard policy shared by the pacing tests and browser driver.
// Profiles vary preferred range, sidestep distance and follow-up timing.
export function pilot({ player: p, boss: b, combo }: Pick<Duel, 'player' | 'boss' | 'combo'>, profile = 0): string[] {
  if (p.action === 'strike') {
    return combo > 0 && combo < 4 && p.age >= 24 + profile * 2 ? ['KeyJ'] : []
  }
  if (p.action !== 'walk' && p.action !== 'idle') return []
  const dx = b.x - p.x, dy = b.y - p.y
  const horizontal = dx > 0 ? 'KeyD' : 'KeyA'
  const keys: string[] = []
  if (Math.abs(dx) > 230 - profile * 12 || dx * p.face <= 0) keys.push(horizontal)
  const unsafeUntil: Record<string, number> = { swing: 38, rush: 47, grab: 25, spin: 53 }
  if (b.age < unsafeUntil[b.action]) {
    if (Math.abs(dy) < 46 + profile * 8) keys.push(b.y < 508 ? 'KeyS' : 'KeyW')
    return keys
  }
  if (Math.abs(dy) > 10) keys.push(dy > 0 ? 'KeyS' : 'KeyW')
  if (keys.length || b.action === 'down' || b.protection || b.action === 'guard') return keys
  return ['KeyJ']
}
