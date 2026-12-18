import assert from 'node:assert/strict'
import test from 'node:test'
import { Clock } from '../src/clock.ts'
import { Duel } from '../src/duel.ts'

function pair(gap = 200) {
  const d = new Duel()
  d.boss.x = d.player.x + gap
  return d
}
function run(d: Duel, ticks: number, ...codes: string[]) {
  const keys = new Set(codes)
  for (let i = 0; i < ticks; i++) d.step(keys)
}

test('four confirmed strikes buffer, knock down, wake up and protect; held J never auto-chains', () => {
  const d = pair()
  run(d, 1, 'KeyJ')
  for (let i = 1; i <= 4; i++) {
    run(d, 19)
    assert.equal(d.boss.hp, 1010 - 10 * i)
    run(d, 1)
    assert.deepEqual([d.player.age, d.combo, d.boss.hp], [20, i, 1000 - 10 * i])
    if (i === 4) break
    run(d, 1, 'KeyJ')
    run(d, 17)
  }
  assert.equal(d.boss.action, 'down')
  run(d, 59)
  assert.deepEqual([d.bestCombo, d.combo, d.boss.action], [4, 0, 'down'])
  run(d, 21, 'KeyJ')
  assert.deepEqual([d.boss.action, d.boss.hp, d.boss.protection], ['idle', 960, 4])
  run(d, 30, 'KeyJ')
  assert.deepEqual([d.player.action, d.boss.protection], ['idle', 0])
})

for (const interruption of ['miss', 'block', 'hit']) {
  test(`${interruption} terminates the confirmed chain`, () => {
    const d = pair()
    run(d, 1, 'KeyJ')
    run(d, 37)
    assert.equal(d.combo, 1)
    run(d, 20, 'KeyJ')
    if (interruption === 'miss') d.boss.y += 33
    if (interruption === 'block') Object.assign(d.boss, { action: 'guard', age: 0 })
    if (interruption === 'hit') {
      Object.assign(d.boss, { action: 'rush', age: 27 })
      d.player.age = 18
    }
    run(d, 1)
    assert.deepEqual([d.combo, d.bestCombo, d.boss.hp, d.blocked], [0, 1, 990, interruption === 'block'])
  })
}

test('double tap dash in either direction; J converts to shoulder, frame 6 hits once', () => {
  for (const reverse of [false, true]) {
    const d = new Duel(reverse)
    const key = reverse ? 'ArrowLeft' : 'KeyD'
    run(d, 1, key)
    run(d, 2)
    run(d, 16, key)
    assert.equal(d.player.action, 'dash')
    run(d, 15, 'KeyJ')
    assert.deepEqual([d.player.action, d.player.age, d.boss.hp], ['shoulder', 14, 1000])
    run(d, 1)
    assert.equal(d.boss.hp, 988)
    run(d, 20)
    assert.equal(d.boss.hp, 988)
  }
})

test('K then J while K held performs stationary or moving kick at frame 8, then lands', () => {
  for (const moving of [false, true]) {
    const d = pair(moving ? 240 : 140)
    run(d, 1, 'KeyK', moving ? 'KeyD' : 'KeyK')
    run(d, 26, 'KeyK', 'KeyJ')
    assert.deepEqual([d.player.action, d.player.z, d.boss.hp], ['kick', 75, 1000])
    run(d, 1)
    assert.deepEqual([d.player.age, d.boss.hp], [27, 990])
    run(d, 27)
    assert.deepEqual([d.player.action, d.player.z, d.boss.hp], ['idle', 0, 990])
  }
})

test('late jump input cannot rewind the arc or teleport after landing', () => {
  for (const age of [28, 38, 45, 53]) {
    const d = pair(140)
    run(d, age, 'KeyK')
    const z = d.player.z
    run(d, 1, 'KeyJ')
    assert.ok(d.player.z <= z)
    assert.deepEqual([d.player.action, d.player.age, d.boss.hp], ['jump', age, 1000])
  }
})

test('J + K takes priority, protects through burst contact and charges once only on hit', () => {
  for (const scenario of ['hit', 'low', 'miss', 'guard', 'counter']) {
    const d = pair(scenario === 'miss' ? 250 : 220)
    if (scenario === 'low') d.player.hp = 3
    if (scenario === 'guard') d.boss.action = 'guard'
    if (scenario === 'counter') Object.assign(d.boss, { action: 'rush', age: 27 })
    run(d, 39, 'KeyJ', 'KeyK')
    assert.deepEqual([d.player.action, d.player.age, d.boss.hp, d.player.hp], ['burst', 38, 1000, scenario === 'low' ? 3 : 100])
    run(d, 1)
    assert.equal(d.blocked, scenario === 'guard')
    const hit = scenario !== 'miss' && scenario !== 'guard'
    const expected = [hit ? 986 : 1000, scenario === 'low' ? 1 : hit ? 95 : 100]
    assert.deepEqual([d.boss.hp, d.player.hp], expected)
    run(d, 20)
    assert.deepEqual([d.boss.hp, d.player.hp], expected)
  }
})

test('height and lane are independent, and player wake-up protection expires', () => {
  for (const [depth, height, damage] of [[0, 41, 0], [33, 33, 0], [32, 40, 15]]) {
    const d = pair()
    d.player.y += depth
    d.player.z = height
    Object.assign(d.boss, { action: 'rush', age: 27 })
    run(d, 1)
    assert.equal(d.player.hp, 100 - damage)
    if (damage) {
      assert.equal(d.player.action, 'down')
      run(d, 60)
      assert.equal(d.player.protection, 24)
      Object.assign(d.boss, { action: 'rush', age: 5 })
      run(d, 23)
      assert.equal(d.player.hp, 85)
      run(d, 1)
      assert.equal(d.player.hp, 70)
    }
  }
})

test('same-tick exchanges apply both hits and all terminal results freeze', () => {
  for (const outcome of ['Draw', 'Victory', 'Defeat']) {
    const d = pair()
    Object.assign(d.player, { action: 'strike', age: 19, hp: outcome === 'Victory' ? 100 : 1 })
    Object.assign(d.boss, { action: 'rush', age: 27, hp: outcome === 'Defeat' ? 100 : 1 })
    run(d, 1)
    assert.deepEqual([d.result, d.player.hp, d.boss.hp], [outcome, outcome === 'Victory' ? 85 : 0, outcome === 'Defeat' ? 90 : 0])
    const snapshot = JSON.stringify(d)
    run(d, 100, 'KeyJ', 'KeyK')
    assert.equal(JSON.stringify(d), snapshot)
  }
})

test('clearing input forgets double taps and queued attacks', () => {
  const d = pair()
  run(d, 1, 'KeyD')
  run(d, 1)
  d.clearInput()
  run(d, 1, 'KeyD')
  assert.equal(d.player.action, 'walk')
  run(d, 1, 'KeyJ')
  run(d, 20)
  run(d, 1, 'KeyJ')
  d.clearInput()
  run(d, 17)
  assert.equal(d.player.action, 'idle')
})

test('30 / 60 / 144 Hz render clocks yield identical 180-tick exchange traces', () => {
  function trace(hz: number) {
    const d = new Duel(), clock = new Clock()
    const frames: string[] = []
    for (let i = 0; i < 3 * hz; i++) {
      clock.advance(1000 / hz, () => {
        run(d, 1, d.tick < 40 ? 'KeyD' : d.tick === 40 ? 'KeyJ' : '')
        frames.push(JSON.stringify(d))
      })
    }
    assert.deepEqual([d.tick, d.player.hp, d.boss.hp], [180, 85, 990])
    return frames
  }
  const baseline = trace(60)
  assert.deepEqual(trace(30), baseline)
  assert.deepEqual(trace(144), baseline)
})
