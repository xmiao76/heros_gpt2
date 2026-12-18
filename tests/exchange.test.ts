import assert from 'node:assert/strict'
import test from 'node:test'
import { Duel } from '../src/duel.ts'

function until(d: Duel, tick: number, ...codes: string[]) {
  const keys = new Set(codes)
  for (let i = d.tick; i < tick; i++) d.step(keys)
  assert.equal(d.tick, tick)
}

for (const reverse of [false, true]) {
  const face = reverse ? -1 : 1
  test(`approach, strike, sidestep and recover facing ${face}`, () => {
    const d = new Duel(reverse)
    const { player: p, boss: b } = d
    assert.equal(p.face, face)
    assert.equal(b.face, -face)
    until(d, 40, reverse ? 'ArrowLeft' : 'KeyD')
    assert.deepEqual([p.action, p.age, (b.x - p.x) * face], ['walk', 39, 232])
    until(d, 60, 'KeyJ')
    assert.deepEqual([p.action, p.age, b.hp], ['strike', 19, 1000])
    until(d, 61)
    assert.deepEqual([p.age, b.hp, b.action, b.age], [20, 990, 'hit', 0])
    until(d, 78)
    assert.deepEqual([p.action, p.age], ['strike', 37])
    until(d, 84)
    assert.deepEqual([p.action, b.action, b.age], ['idle', 'hit', 23])
    until(d, 85)
    assert.deepEqual([b.action, b.age], ['rush', 0])
    until(d, 125, reverse ? 'ArrowUp' : 'KeyS')
    assert.equal(Math.abs(p.y - b.y), 80)
    assert.equal((b.x - p.x) * face, 186)
    until(d, 157)
    assert.deepEqual([b.action, b.age], ['rush', 72])
    until(d, 158)
    assert.deepEqual([p.action, b.action, p.hp, b.hp], ['idle', 'idle', 100, 990])
  })
}

test('standing in lane takes one rush hit; holding J does not repeat', () => {
  const d = new Duel()
  until(d, 40, 'ArrowRight')
  until(d, 112, 'KeyJ')
  assert.equal(d.player.hp, 100)
  until(d, 113, 'KeyJ')
  assert.deepEqual([d.boss.age, d.player.action, d.player.hp], [28, 'hit', 85])
  until(d, 180, 'KeyJ')
  assert.deepEqual([d.player.hp, d.boss.hp, d.player.action], [85, 990, 'idle'])
})

test('out of reach, off lane and facing away all miss without triggering rush', () => {
  for (const miss of ['short', 'depth', 'away']) {
    const d = new Duel()
    if (miss !== 'short') until(d, 40, 'KeyD')
    if (miss === 'depth') until(d, 60, 'KeyW')
    if (miss === 'away') until(d, 41, 'KeyA')
    until(d, 150, 'KeyJ')
    assert.equal(d.boss.hp, 1000, miss)
    // The autonomous opponent now starts approaching at tick 90.
    assert.notEqual(d.boss.action, 'rush', miss)
  }
})
