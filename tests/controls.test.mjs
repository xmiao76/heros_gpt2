import test from 'node:test'
import assert from 'node:assert/strict'
import { Controls, Records } from '../src/controls.ts'
import { Duel, neutral } from '../src/duel.ts'

function setup(mode = 'fight') {
  const duel = new Duel()
  duel.mode = mode
  const controls = new Controls()
  const records = new Records()
  const down = code => controls.down(code, duel, records)
  const up = code => controls.up(code)
  const tap = code => { down(code); up(code) }
  function read(expected = {}, count = 1) {
    for (let i = 0; i < count; i++) {
      const input = controls.read(duel.tick)
      assert.deepEqual(input, { ...neutral, ...expected }, `input at tick ${duel.tick}`)
      duel.step(input)
    }
  }
  return { duel, controls, records, down, up, tap, read }
}

test('J + K takes precedence in both orders, even for taps up to three ticks apart', () => {
  for (const [first, second] of [['KeyJ', 'KeyK'], ['KeyK', 'KeyJ']]) {
    for (const delay of [0, 1, 2, 3]) {
      for (const hold of [false, true]) {
        const { duel, tap, down, read } = setup()
        if (hold) down(first)
        else tap(first)
        read({}, delay)
        down(second)
        read({ burst: true })
        assert.equal(duel.player.action, 'burst')
        read({}, 6)
      }
    }
  }
})

test('K held after takeoff does not consume the next J as a chord', () => {
  const { duel, down, tap, read } = setup()
  down('KeyK')
  read({}, 3)
  read({ jump: true })
  assert.equal(duel.player.action, 'jump')
  tap('KeyJ')
  read({}, 3)
  read({ strike: true })
  assert.equal(duel.player.action, 'kick')
  read({}, 10)
})

test('quick J releases preserve distinct edges; holding does not repeat', () => {
  const { tap, down, read } = setup()
  tap('KeyJ')
  read()
  down('KeyJ')
  read({}, 2)
  read({ strike: true }, 2)
  read({}, 20)
})

test('J on the last dash tick becomes a shoulder rush unless K completes a chord', () => {
  for (const chord of [false, true]) {
    const { duel, tap, read } = setup()
    tap('KeyD'); read({ x: 1 })
    tap('KeyD'); read({ x: 1, dash: 1 })
    read({}, 20)
    assert.equal(duel.player.action, 'dash')
    tap('KeyJ')
    read({}, 3)
    assert.equal(duel.player.action, 'idle')
    if (chord) tap('KeyK')
    read(chord ? { burst: true } : { strike: true, shoulder: true })
    assert.equal(duel.player.action, chord ? 'burst' : 'shoulder')
    read({}, 4)
  }
})

test('movement aliases share an axis, opposites cancel and short taps last one tick', () => {
  const { down, up, tap, read } = setup()
  down('ArrowLeft'); down('KeyA'); down('KeyW')
  read({ x: -1, y: -1 }, 2)
  up('ArrowLeft'); down('ArrowRight'); down('ArrowDown')
  read()
  up('KeyA'); up('KeyW')
  read({ x: 1, y: 1 })
  up('ArrowRight'); up('ArrowDown')
  tap('ArrowUp'); tap('KeyS')
  read()
  tap('ArrowUp')
  read({ y: -1 })
  read()
})

test('dash needs a second same-direction tap, including alternate bindings, through tick 14', () => {
  for (const [first, second, x] of [['KeyD', 'ArrowRight', 1], ['ArrowLeft', 'KeyA', -1]]) {
    for (const interval of [0, 1, 14, 15]) {
      const { tap, read } = setup()
      tap(first)
      if (interval) { read({ x }); read({}, interval - 1) }
      tap(second)
      read({ x, dash: interval <= 14 ? x : 0 })
      read()
    }
  }
  const { tap, read } = setup()
  tap('KeyA'); read({ x: -1 })
  tap('KeyD'); read({ x: 1 })
  tap('KeyA'); read({ x: -1 })
})

test('pause and blur discard held keys, chords, pending dashes and tap history until explicit resume', () => {
  for (const pause of ['KeyP', 'Escape', 'blur']) {
    for (const resume of ['KeyP', 'Escape', 'Enter']) {
      const { duel, controls, down, tap, read } = setup()
      read({}, 5)
      tap('KeyD'); down('KeyD'); tap('KeyA'); down('KeyW'); down('KeyK'); tap('KeyJ')
      if (pause === 'blur') controls.blur(duel)
      else tap(pause)
      assert.equal(duel.mode, 'paused')
      tap('KeyK'); down('KeyS')
      assert.equal(duel.mode, 'paused')
      tap(resume)
      assert.equal(duel.mode, 'fight')
      assert.equal(duel.tick, 5)
      read()
      tap('ArrowLeft')
      read({ x: -1 })
      read({}, 5)
    }
  }
})

test('focus loss also cancels an already queued follow-up on a confirmed hit', () => {
  const { duel, controls, tap, read } = setup()
  duel.player.x = 520
  tap('KeyJ'); read({}, 3); read({ strike: true }); read({}, 17)
  assert.equal(duel.combo, 1)
  tap('KeyJ'); read({}, 3); read({ strike: true })
  assert.equal(duel.queued, true)
  controls.blur(duel)
  tap('Enter')
  read({}, 18)
  assert.equal(duel.player.action, 'idle')
  assert.equal(duel.queued, false)
})

test('Enter starts and retries every result cleanly; R only restarts while paused', () => {
  const { duel, down, tap, read } = setup('opening')
  for (const mode of ['opening', 'victory', 'defeat', 'draw']) {
    if (duel.mode === 'fight') {
      down('KeyD'); tap('KeyJ')
      duel.mode = mode
    }
    tap('KeyR'); tap('Escape'); down('KeyW'); tap('KeyK')
    assert.equal(duel.mode, mode)
    tap('Enter')
    assert.equal(duel.mode, 'fight')
    assert.equal(duel.tick, 0)
    read()
    tap('ArrowRight'); read({ x: 1 })
    read({}, 5)
    tap('Enter'); tap('KeyR')
    assert.equal(duel.tick, 7)
  }
  down('KeyA'); tap('KeyJ'); tap('KeyP'); tap('KeyR')
  assert.equal(duel.mode, 'fight')
  assert.equal(duel.tick, 0)
  read({}, 5)
})

test('M toggles sound in every mode without changing the duel', () => {
  for (const mode of ['opening', 'fight', 'paused', 'victory', 'defeat', 'draw']) {
    const { duel, records, tap } = setup(mode)
    tap('KeyM'); assert.equal(records.muted, true)
    tap('KeyM'); assert.equal(records.muted, false)
    assert.equal(duel.mode, mode)
  }
})

function memory(initial = null) {
  const data = new Map()
  return {
    writes: 0,
    getItem(key) { return data.get(key) ?? initial },
    setItem(key, value) { this.writes++; data.set(key, value) },
  }
}

test('records persist live combos, mute and only the fastest winning time, writing only improvements', () => {
  const store = memory()
  const records = new Records(store)
  const update = (mode, tick, bestCombo) => records.update({ mode, tick, bestCombo })
  update('fight', 60, 2)
  assert.equal(new Records(store).longest, 2)
  update('fight', 61, 2)
  update('defeat', 90, 2)
  update('draw', 120, 1)
  assert.equal(store.writes, 1)
  assert.equal(records.fastest, 0)
  update('victory', 400, 3)
  update('victory', 400, 3)
  update('victory', 450, 1)
  update('victory', 390, 1)
  update('defeat', 200, 4)
  records.toggleMute()
  assert.equal(store.writes, 5)
  const restored = new Records(store)
  assert.equal(restored.fastest, 390)
  assert.equal(restored.longest, 4)
  assert.equal(restored.muted, true)
})

test('invalid saves are replaced and valid fields survive malformed neighbors', () => {
  for (const raw of ['{', 'null', '[]', '{"fastest":-2,"longest":2.5,"muted":"false"}',
    '{"fastest":"90","longest":1e300,"muted":1}']) {
    const store = memory(raw)
    const records = new Records(store)
    assert.equal(records.fastest, 0)
    assert.equal(records.longest, 0)
    assert.equal(records.muted, false)
    records.toggleMute()
    assert.equal(new Records(store).muted, true)
  }
  const partial = new Records(memory('{"fastest":100,"longest":false,"muted":true}'))
  assert.equal(partial.fastest, 100)
  assert.equal(partial.longest, 0)
  assert.equal(partial.muted, true)
})

test('records work in memory without storage or when access, reading or writing throws', t => {
  const denied = () => { throw new Error('Storage denied') }
  const unavailable = new Records()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else delete globalThis.window
  })
  globalThis.window = { get localStorage() { return denied() } }
  const blocked = new Records()
  const unreadable = new Records({ getItem: denied })
  const full = new Records({ getItem: () => '{"longest":3}', setItem: denied })
  assert.equal(full.longest, 3)
  for (const records of [unavailable, blocked, unreadable, full]) {
    records.toggleMute()
    records.update({ mode: 'victory', tick: 250, bestCombo: 4 })
    assert.equal(records.fastest, 250)
    assert.equal(records.longest, 4)
    assert.equal(records.muted, true)
  }
})
