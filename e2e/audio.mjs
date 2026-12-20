// node e2e/audio.mjs — one Chrome tab, dev server required. No recording or synthetic audio.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = 'http://127.0.0.1:43816/'
const viewport = { width: 1280, height: 720 }
const errors = [], starts = [], gates = []
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport })
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
  await page.addInitScript(() => {
    // Tee the game's actual destination gain and each incoming envelope. The
    // original connections, synths, game clock and autoplay policy stay intact.
    const log = window.audio = { voices: [], frames: [], states: [], keys: [] }
    const now = () => Math.round(performance.now())
    const samples = new Float32Array(1024)
    function meter(node) {
      const analyser = node.context.createAnalyser()
      analyser.fftSize = samples.length
      connect.call(node, analyser)
      return () => {
        analyser.getFloatTimeDomainData(samples)
        let power = 0
        for (const v of samples) power += v * v
        return +Math.sqrt(power / samples.length).toFixed(7)
      }
    }
    const connect = AudioNode.prototype.connect, outputs = new WeakMap(), pending = new Map()
    let master
    AudioNode.prototype.connect = function (to, ...args) {
      const result = connect.call(this, to, ...args)
      if (to === this.context.destination) {
        master = meter(log.bus = this)
        const ctx = log.ctx = this.context
        const state = () => log.states.push({ ms: now(), state: ctx.state, tick: window.duel?.tick ?? 0 })
        ctx.addEventListener('statechange', state)
        state()
      }
      outputs.set(this, to)
      return result
    }
    // The attack sweep is scheduled at currentTime; reading .value alone may
    // still return the oscillator default until the next audio render quantum.
    const initial = new WeakMap(), set = AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime = function (value, time) {
      initial.set(this, value)
      return set.call(this, value, time)
    }
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      const env = outputs.get(this)
      if (env && outputs.get(env) === log.bus) {
        const { tick, phase, cues, boss } = duel
        const hz = +(initial.get(this.frequency) ?? this.frequency.value).toFixed(2)
        const voice = { ms: now(), tick, phase, hp: boss.hp, type: this.type, hz, cues: cues.join('|'), maxRms: 0, masterRms: 0 }
        log.voices.push(voice)
        pending.set(voice, meter(env))
      }
      return start.apply(this, args)
    }
    addEventListener('keydown', e => log.keys.push({ code: e.code, ms: now(), tick: duel.tick, trusted: e.isTrusted }), true)
    log.observe = function frame() {
      const { tick, player, boss, mode, phase } = duel
      const ms = now(), rms = master()
      log.frames.push({ ms, tick, mode, phase, action: player.action, x: +player.x.toFixed(1), hp: boss.hp,
        state: log.ctx.state, gain: log.bus.gain.value, rms })
      for (const [v, measure] of pending) {
        v.maxRms = Math.max(v.maxRms, measure())
        v.masterRms = Math.max(v.masterRms, rms)
        if (ms - v.ms > 200) pending.delete(v)
      }
      requestAnimationFrame(frame)
    }
  })
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 7500 })
  const press = key => page.keyboard.press(key)
  await page.goto(url)
  await until(() => !!window.duel)
  await page.evaluate(() => audio.observe())
  const opening = await page.evaluate(() => audio.frames[0])
  assert.equal(opening.mode, 'opening')
  assert.equal(opening.rms, 0)

  // First try a cold start with unmodified device timing. Then hold a real
  // suspended context through the first hit of a keyboard restart. Only the
  // game's own resume requests can restore playback when we release the gate.
  for (const delayed of [false, true]) {
    if (delayed) {
      await press('p')
      await page.evaluate(async () => {
        const ctx = audio.ctx
        await ctx.suspend()
        const gate = new Promise(resolve => { audio.release = resolve })
        ctx.resume = () => gate.then(() => AudioContext.prototype.resume.call(ctx))
      })
    }
    const index = await page.evaluate(() => audio.frames.length)
    await press(delayed ? 'r' : 'Enter')
    await page.keyboard.down('ArrowRight')
    await until(() => duel.player.x >= 508)
    await page.keyboard.up('ArrowRight')
    await press('j')
    await until(() => audio.frames.at(-1).hp === 1188)
    const run = await page.evaluate(i => {
      const frames = audio.frames.slice(i).filter(f => f.mode === 'fight')
      const [start, right, j] = audio.keys.slice(-3)
      const walk = frames.find(f => f.action === 'walk'), cut = frames.find(f => f.action === 'cut'), hit = frames.find(f => f.hp === 1188)
      return { start, walk, cut, hit, moveMs: walk.ms - right.ms, cutMs: cut.ms - j.ms, impactMs: hit.ms - start.ms }
    }, index)
    assert(run.walk.x > 435 && run.cut.tick < run.hit.tick && run.hit.tick - run.cut.tick <= 18)
    if (delayed) {
      assert([run.walk, run.cut, run.hit].every(f => f.state === 'suspended'))
      run.releaseMs = await page.evaluate(() => { delete audio.ctx.resume; audio.release(); return Math.round(performance.now()) })
    }
    await until(ms => audio.frames.some(f => f.ms >= ms && f.state === 'running' && f.rms > .001), run.releaseMs ?? run.start.ms)
    run.firstSignal = await page.evaluate(ms => audio.frames.find(f => f.ms >= ms && f.state === 'running' && f.rms > .001), run.releaseMs ?? run.start.ms)
    starts.push({ delayed, ...run, firstSignalMs: run.firstSignal.ms - run.start.ms })
  }

  // A clean, running-audio round: keyboard approach and cut, counter rush,
  // guard contact and jump landing. Stage only combat positions/ages/HP.
  await press('p'); await press('r')
  const from = await page.evaluate(() => audio.voices.length)
  await page.keyboard.down('ArrowRight'); await until(() => duel.player.x >= 508)
  await page.keyboard.up('ArrowRight'); await press('j')
  await until(() => duel.boss.action === 'rush' && duel.boss.age >= 26)
  await page.evaluate(() => {
    const { player: p, boss: b } = duel
    b.x = p.x + 175; b.y = p.y; b.enter('guard')
    p.enter('cut'); p.age = 16
  })
  await until(() => duel.player.connected && duel.player.age >= 17 && duel.boss.action === 'guard')
  assert.equal(await page.evaluate(() => duel.boss.hp), 1188)
  await until(() => duel.player.action === 'idle')
  await press('k'); await until(() => duel.player.z > 50); await until(() => duel.player.z === 0)
  await press('j+k'); await until(() => duel.player.action === 'burst' && duel.player.age > 6)
  for (const hp of [720, 360]) {
    await page.evaluate(hp => {
      const { player: p, boss: b } = duel
      b.x = p.x + 175; b.y = p.y; b.hp = hp + 12; b.enter('idle')
      p.enter('cut'); p.age = 16
    }, hp)
    await until(hp => duel.boss.hp === hp && duel.tick >= duel.transitions.at(-1) + 56, hp)
  }
  const { transitions, voices } = await page.evaluate(from => ({ transitions: duel.transitions, voices: audio.voices.slice(from) }), from)
  assert.equal(transitions.length, 2)
  const sounding = v => v.maxRms > .0001 && v.masterRms > .001
  for (const [cue, hz] of Object.entries({ step: 110, hit: 190, block: 1380, land: 94, swing: 470, jump: 75, rush: 78, burst: 310 })) {
    assert(voices.some(v => v.type === 'sine' && v.hz === hz && v.cues.split('|').includes(cue) && sounding(v)), `No ${cue} output`)
  }
  const music = voices.filter(v => v.type === 'triangle')
  const phases = [1, 2, 3].map(phase => {
    const tick = transitions[phase - 2] ?? 0, period = [0, 32, 27, 22][phase]
    const notes = music.filter(v => v.phase === phase)
    const beats = [...new Set(notes.filter(v => v.tick !== tick && sounding(v)).map(v => v.tick))]
    assert(beats.length >= 2 && beats.every((t, i) => t % period === 0 && (!i || t - beats[i - 1] === period)), `Phase ${phase} beats`)
    const chord = notes.filter(v => v.tick === tick)
    if (phase > 1) {
      for (const hz of [220, 329.63, phase === 2 ? 440 : 659.26]) {
        const matches = chord.filter(v => v.hz === hz)
        assert(matches.some(v => v.hp === (phase === 2 ? 720 : 360) && sounding(v)), `Transition ${phase} at ${hz} Hz: ${JSON.stringify(notes)}`)
      }
    }
    return { phase, tick, beats, chordHz: chord.map(v => v.hz) }
  })

  for (const kind of ['mute', 'pause', 'blur']) {
    if (kind === 'blur') await page.evaluate(() => { dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus')) })
    else await press(kind === 'mute' ? 'm' : 'p')
    const muted = kind === 'mute'
    assert(await page.isVisible(muted ? '#mute' : '#paused'))
    const off = await page.evaluate(() => ({ ms: performance.now(), tick: duel.tick, count: audio.voices.length }))
    await until(ms => audio.frames.at(-1).ms - ms > 560, off.ms)
    // Flush the analyser's rolling sample window, then check sustained silence.
    const quiet = await page.evaluate(ms => audio.frames.filter(f => f.ms > ms + 100), off.ms)
    assert(quiet.length >= 5 && quiet.every(f => f.gain === 0 && f.state === 'running' && f.rms < .000001))
    assert.equal(await page.evaluate(() => audio.voices.length), off.count)
    assert(muted ? quiet.at(-1).tick >= off.tick + 22 : quiet.every(f => f.tick === off.tick && f.mode === 'paused'))
    await press(muted ? 'm' : 'Enter')
    await until(n => audio.voices.slice(n).some(v => v.type === 'triangle' && v.maxRms > .0001) && audio.frames.at(-1).rms > .001, off.count)
    const back = await page.evaluate(() => audio.frames.at(-1))
    assert(back.gain === 1 && back.mode === 'fight' && back.tick > off.tick)
    assert(!await page.isVisible(muted ? '#mute' : '#paused'))
    gates.push({ kind, off, quietFrames: quiet.length, lastQuiet: quiet.at(-1), maxQuietRms: Math.max(...quiet.map(f => f.rms)), back })
  }
  const { states, keys, rate } = await page.evaluate(() => ({ states: audio.states, keys: audio.keys, rate: audio.ctx.sampleRate }))
  assert(keys.every(k => k.trusted))
  assert.deepEqual(errors, [])
  const report = { url, chrome: browser.version(), viewport, rate, opening, states, starts, phases, gates, keys, voices, errors,
    method: 'Page ms, game ticks; maxRms per connected envelope and masterRms post-gain over first ~200 ms (rAF samples). First opening native, second restart held suspended until hit. Staged guard and threshold cuts, synthetic blur/focus. No listening or device-output check.' }
  const out = process.env.AUDIO_DIR || '.work/audio'
  await mkdir(out, { recursive: true })
  await writeFile(`${out}/audio.json`, JSON.stringify(report, null, 2) + '\n')
  console.log('Verified eight effects, three score periods, both transitions, mute/pause/blur and return.', { starts, phases, gates, errors })
} finally { await browser.close() }
