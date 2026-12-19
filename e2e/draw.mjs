import { Duel } from '../src/duel.ts'
import { Controls, Records } from '../src/controls.ts'
import { policy } from '../tests/pacing.mjs'

// Apply each held-key set BEFORE advancing from that tick. Enter has already
// started the fight at tick 0; the final empty set releases J at the result.
export function inputPlan(outcome) {
  const duel = new Duel(), controls = new Controls(), records = new Records()
  controls.down('Enter', duel, records)
  controls.up('Enter')
  const plan = []
  let held = []
  function hold(keys) {
    if (keys.length === held.length && keys.every(key => held.includes(key))) return
    for (const key of held) if (!keys.includes(key)) controls.up(key)
    for (const key of keys) if (!held.includes(key)) controls.down(key, duel, records)
    plan.push([duel.tick, keys])
    held = keys
  }

  const { player, boss } = duel
  while (duel.mode === 'fight' && duel.tick < 9000) {
    if (outcome === 'defeat') hold([])
    else if (outcome === 'victory' || boss.hp > 12) {
      if (duel.tick % 6 === 0) hold(policy(duel))
    } else {
      // Stop one cut short. Take two throws and the intervening hits, then
      // trade with Broad Swing at age 38: J delay 3 + entry 1 + windup 17.
      hold(player.hp <= 10 && boss.action === 'swing' && boss.age >= 17 ? ['KeyJ'] : [])
    }
    duel.step(controls.read(duel.tick))
  }
  if (duel.mode !== outcome || (outcome === 'draw' && duel.trade?.tick !== duel.tick)) {
    throw new Error(`Expected ${outcome}; got ${duel.mode} at tick ${duel.tick}`)
  }
  hold([])
  if (plan.at(-1)?.[0] !== duel.tick) plan.push([duel.tick, []])
  return plan
}
