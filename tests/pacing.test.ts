import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Duel } from '../src/duel.ts'
import { pilot } from './pilot.ts'

function play(profile: number, sampleTicks: number) {
  const duel = new Duel()
  const actions: Record<string, number> = {}
  const phases = [{ phase: 1, tick: 0 }]
  const changes: [number, string[]][] = []
  const damage: [number, number, number, string][] = []
  let keys = new Set<string>()
  while (!duel.result && duel.tick < 60 * 240) {
    const { player: p, boss: b, tick } = duel
    if (tick % sampleTicks === 0) {
      const codes = pilot(duel, profile)
      if (keys.size !== codes.length || codes.some(k => !keys.has(k))) {
        keys = new Set(codes)
        changes.push([tick + 1, codes])
      }
    }
    const before = [p.hp, b.hp]
    duel.step(keys)
    if (b.age === 0) actions[b.action] = (actions[b.action] ?? 0) + 1
    if (duel.phase !== phases.at(-1)!.phase) phases.push({ phase: duel.phase, tick: duel.tick })
    if (p.hp !== before[0] || b.hp !== before[1]) damage.push([duel.tick, p.hp, b.hp, b.action])
  }
  return {
    profile, sampleTicks, result: duel.result, ticks: duel.tick, seconds: duel.tick / 60,
    playerHP: duel.player.hp, bossHP: duel.boss.hp, bestCombo: duel.bestCombo,
    phases, actions, changes, damage,
  }
}

test('scripted input only: three full victories at varied decision cadences', () => {
  const runs = [1, 4, 7].map((ticks, profile) => play(profile, ticks))
  console.table(runs.map(({ profile, sampleTicks, result, seconds, playerHP, bossHP, bestCombo }) =>
    ({ profile, sampleTicks, result, seconds, playerHP, bossHP, bestCombo })))
  if (process.env.PACING_REPORT === '1') {
    mkdirSync('evidence/g3', { recursive: true })
    writeFileSync('evidence/g3/pacing.json', JSON.stringify({
      method: 'Scripted, not human. Fresh Duel at 60 Hz, keyboard codes only. Vary preferred spacing, sidestep distance, follow-up timing and sampling interval. No state edits.',
      changes: '[first tick with input, held key codes]', damage: '[tick, player HP, boss HP, boss action after impact]', runs,
    }, null, 2))
  }
  for (const run of runs) {
    assert.equal(run.result, 'Victory')
    assert.deepEqual(run.phases.map(p => p.phase), [1, 2, 3])
    assert.ok(run.seconds >= 90 && run.seconds <= 150, `scripted pacing regression: ${run.seconds}s`)
  }
})
