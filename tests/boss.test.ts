import test from 'node:test'
import assert from 'node:assert/strict'
import { BOSS_HP, bossMoves, Duel } from '../src/duel.ts'

function run(d: Duel, count: number, ...codes: string[]) {
  const keys = new Set(codes)
  for (let i = 0; i < count; i++) d.step(keys)
}

function warning(action: keyof typeof bossMoves, reverse = false) {
  const d = new Duel(reverse)
  d.boss.hp = action === 'grab' ? 600 : action === 'spin' ? 300 : BOSS_HP
  d.boss.x = d.player.x + d.player.face * 110
  d.boss.action = action
  return d
}

test('exact phase boundaries update on the damage tick without interrupting play', () => {
  for (const [hp, before, after] of [[601, 1, 2], [301, 2, 3]]) {
    const d = new Duel()
    d.boss.hp = hp
    assert.equal(d.phase, before)
    d.boss.hp--
    assert.equal(d.phase, after)
    d.boss.hp = hp + 9
    d.boss.x = d.player.x + 200
    run(d, 20, 'KeyJ')
    assert.equal(d.phase, before)
    run(d, 1)
    assert.deepEqual([d.phase, d.boss.hp, d.player.age], [after, hp - 1, 20])
    run(d, 20)
    assert.equal(d.phase, after)
  }
})

test('each phase autonomously retains its earlier moves and never starts three of a kind', () => {
  for (const hp of [601, 600, 301, 300]) {
    const d = new Duel()
    d.boss.hp = hp
    const choices: string[] = []
    for (let n = 0; n < 3500; n++) {
      run(d, 1)
      d.player.hp = 100 // keep the stationary training target alive for many rotations
      if (d.boss.age === 0 && d.boss.action in bossMoves) choices.push(d.boss.action)
    }
    assert.ok(choices.length >= 16)
    assert.deepEqual([...new Set(choices)].sort(), [
      'guard', 'rush', 'swing', ...(hp <= 600 ? ['grab'] : []), ...(hp <= 300 ? ['spin'] : []),
    ].sort())
    for (let i = 2; i < choices.length; i++) {
      assert.ok(choices[i] !== choices[i - 1] || choices[i] !== choices[i - 2], choices.join(','))
    }
  }
})

test('boss walks around aligned depth blockers at both stage boundaries', () => {
  for (const x of [120, 1160]) for (const y of [420, 595]) {
    const d = new Duel()
    Object.assign(d.player, { x, y })
    Object.assign(d.boss, { x, y: 1015 - y, hp: 600 })
    run(d, 300)
    assert.equal(d.player.hp, 82)
    assert.ok(Math.abs(d.boss.x - d.player.x) >= 100)
  }
})

test('every attack allows a corner sidestep and locks its warning lane', () => {
  for (const action of ['grab', 'spin', 'swing', 'rush'] as const) {
    for (const reverse of [false, true]) for (const y of [420, 595]) {
      const d = warning(action, reverse)
      const p = d.player, b = d.boss
      p.x = reverse ? 1160 : 120
      b.x = p.x + p.face * 110
      p.y = b.y = y
      const face = b.face
      run(d, bossMoves[action].duration - 1, y === 420 ? 'KeyS' : 'KeyW')
      assert.ok(Math.abs(p.y - b.y) > 32)
      assert.deepEqual([p.hp, b.y, b.face], [100, y, face], action)
    }
  }
})

test('rush never turns to track a player crossing its line', () => {
  const d = warning('rush')
  run(d, 18, 'KeyS')
  run(d, 50, 'KeyD')
  assert.ok(d.player.x > d.boss.x)
  assert.deepEqual([d.boss.face, d.boss.y, d.player.hp], [-1, 510, 100])
})

test('swing and spin damage on their contact tick only, interruptible before it', () => {
  for (const attack of ['swing', 'spin'] as const) {
    const m = bossMoves[attack]
    const d = warning(attack)
    run(d, m.contact - 1)
    assert.equal(d.player.hp, 100)
    run(d, 1)
    assert.equal(d.player.hp, 100 - m.damage)
    run(d, m.duration - m.contact)
    assert.equal(d.player.hp, 100 - m.damage)
    const counter = warning(attack)
    run(counter, m.contact, 'KeyJ')
    assert.equal(counter.player.hp, 100)
    assert.equal(counter.boss.hp, d.boss.hp - 10)
  }
})

test('throw synchronizes capture, release and a single landing hit facing both ways', () => {
  for (const reverse of [false, true]) {
    const d = warning('grab', reverse)
    const p = d.player
    run(d, 24)
    assert.equal(p.action, 'idle')
    run(d, 1)
    assert.deepEqual([p.action, p.age, p.hp, p.z], ['held', 0, 100, 0])
    run(d, 15, 'KeyJ', 'KeyK')
    assert.deepEqual([p.action, p.age, p.hp, p.z], ['thrown', 0, 100, 20])
    run(d, 19)
    assert.equal(p.hp, 100)
    assert.ok(p.z > 0)
    run(d, 1)
    assert.deepEqual([p.action, p.hp, p.z, d.boss.age], ['down', 82, 0, 60])
    assert.equal((p.x - d.boss.x) * d.boss.face, 255)
    run(d, 45)
    assert.deepEqual([p.hp, p.action, p.protection], [82, 'idle', 24])
  }
})

test('missed, protected, airborne and interrupted grabs never reserve a delayed hit', () => {
  for (const mode of ['away', 'jump', 'wake', 'burst', 'interrupt']) {
    const d = warning('grab')
    if (mode === 'wake') d.player.protection = 26
    const keys = mode === 'jump' ? ['KeyK'] : mode === 'away' ? ['KeyA'] : mode === 'burst' ? ['KeyJ', 'KeyK'] : mode === 'interrupt' ? ['KeyJ'] : []
    run(d, 25, ...keys)
    assert.notEqual(d.player.action, 'held')
    run(d, 36, 'KeyW')
    assert.equal(d.player.hp, mode === 'burst' ? 95 : 100)
    assert.equal(d.player.action, 'walk')
  }
})

test('lethal throw freezes on landing, with no further attacks', () => {
  const d = warning('grab')
  d.player.hp = 18
  run(d, 59)
  assert.equal(d.result, '')
  run(d, 90, 'KeyJ')
  assert.deepEqual([d.tick, d.result, d.player.hp, d.player.z], [60, 'Defeat', 0, 0])
})
