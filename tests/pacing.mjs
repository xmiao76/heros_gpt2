// Manual check: node tests/pacing.mjs. These are scripted victories, not human play times.
import { Duel } from '../src/duel.ts'
import { Controls, Records } from '../src/controls.ts'

// Given a plain duel snapshot, return the KeyboardEvent codes to hold until
// the next decision. Diff successive lists for keyup/keydown in a browser too.
export function policy({ player: p, boss: b, combo }, style = 'pressure') {
  // Confirm each follow-up on contact. Release J during the next wind-up.
  if (p.action === 'cut') return p.connected && combo > 0 && combo < 4 ? ['KeyJ'] : []
  if (p.action !== 'idle' && p.action !== 'walk') return []

  const dx = b.x - p.x, dy = b.y - p.y
  const gap = Math.abs(dx), depth = Math.abs(dy)
  const lastActive = { swing: 42, grab: 34, spin: 53, rush: 77 }
  if (b.age <= lastActive[b.action]) {
    // Leave the attack lane through the nearer safe side, allowing for walls.
    const clearance = b.action === 'spin' ? 72 : 50
    if (depth >= clearance) return []
    const up = b.y - 430 >= clearance, down = 653 - b.y >= clearance
    return [up && (!down || dy > 0) ? 'KeyW' : 'KeyS']
  }

  // Re-enter the lane, turn after a pass and fight at polearm distance.
  const toward = dx < 0 ? 'KeyA' : 'KeyD'
  if (style === 'counter' && (b.action === 'idle' || b.action === 'walk')) return []
  if (depth > 24) return [dy < 0 ? 'KeyW' : 'KeyS']
  if (gap > 310 || dx * p.face < 0) return [toward]
  if (b.action === 'down' || b.immunity > 0 || (b.action === 'guard' && b.age < 50)) return []
  return ['KeyJ']
}

function run(duel, controls, records, decisionTicks, style) {
  controls.down('Enter', duel, records)
  controls.up('Enter')
  const { player: p, boss: b } = duel
  const phases = []
  const playerActions = { idle: 1 }, bossActions = { idle: 1 }
  let held = [], hitsDealt = 0, hitsTaken = 0, fourHitChains = 0, blocks = 0
  while (duel.mode === 'fight') {
    // Harness watchdog only; no time limit or target time in the policy.
    if (duel.tick >= 60 * 600) throw new Error(`No result after 10 minutes at cadence ${decisionTicks}`)
    if (duel.tick % decisionTicks === 0) {
      const keys = policy(duel, style)
      for (const key of held) if (!keys.includes(key)) controls.up(key)
      for (const key of keys) if (!held.includes(key)) controls.down(key, duel, records)
      held = keys
    }
    const phase = duel.phase, playerHp = p.hp, bossHp = b.hp
    duel.step(controls.read(duel.tick))
    records.update(duel)
    if (p.age === 0) playerActions[p.action] = (playerActions[p.action] ?? 0) + 1
    if (b.age === 0) bossActions[b.action] = (bossActions[b.action] ?? 0) + 1
    if (p.hp < playerHp) hitsTaken++
    if (b.hp < bossHp) {
      hitsDealt++
      if (duel.combo === 4) fourHitChains++
    }
    if (duel.cues.includes('block')) blocks++
    if (duel.phase !== phase) phases.push({ phase: duel.phase, tick: duel.tick, bossHp: b.hp })
  }
  for (const key of held) controls.up(key)
  return {
    decisionTicks, style, outcome: duel.mode, ticks: duel.tick, seconds: +(duel.tick / 60).toFixed(2),
    playerHp: p.hp, bossHp: b.hp, bestCombo: duel.bestCombo, fourHitChains,
    hitsDealt, hitsTaken, blocks, phases, playerActions, bossActions,
  }
}

if (import.meta.main) {
  const duel = new Duel(), controls = new Controls(), records = new Records()
  const runs = ['pressure', 'counter'].flatMap(style => [6, 9, 12].map(ticks => run(duel, controls, records, ticks, style)))
  console.log(JSON.stringify({
    method: 'Scripted keyboard, 60 Hz: sidestep warnings, return, chain confirmed J hits. Not human play.',
    runs, fastestTicks: records.fastest, longestCombo: records.longest,
  }, null, 2))
  if (runs.some(run => run.outcome !== 'victory')) process.exitCode = 1
}
