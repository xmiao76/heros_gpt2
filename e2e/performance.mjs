// G4, dev server only. node e2e/performance.mjs [--smoke]
// PERFORMANCE_URL, PERFORMANCE_DIR (fresh directory inside .work/performance),
// PERFORMANCE_FPS (30 or 60), FFMPEG_PATH, PYTHON, TIMECODE_FONT are optional.
// The real keyboard delivery ticks, not the requested decision ticks, are replayed.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve, sep, basename } from 'node:path'
import { chromium } from 'playwright'
import { policy } from '../tests/pacing.mjs'
import { Controls, Records } from '../src/controls.ts'
import { Duel } from '../src/duel.ts'

const env = process.env, smoke = process.argv.includes('--smoke')
const url = env.PERFORMANCE_URL || 'http://127.0.0.1:43816'
const viewport = { width: 1280, height: 720 }, fps = Number(env.PERFORMANCE_FPS || 30)
const style = 'counter', cadence = 6, name = smoke ? 'smoke' : 'duel'
const root = resolve('.work/performance')
const dir = resolve(env.PERFORMANCE_DIR || join(root, `${name}-${Date.now()}`))
assert(dir.startsWith(root + sep), `Use a new PERFORMANCE_DIR below ${root}`)
assert([30, 60].includes(fps))
assert(process.argv.slice(2).every(a => a === '--smoke'), 'Only --smoke is supported')
const file = path => join(dir, path)
const json = (path, data) => writeFile(file(path), JSON.stringify(data, null, 2) + '\n')
const round = n => +n.toFixed(3)
const ffmpeg = env.FFMPEG_PATH || execFileSync(env.PYTHON || 'python',
  ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim()
const font = (env.TIMECODE_FONT || `${env.WINDIR || 'C:/Windows'}/Fonts/consola.ttf`)
  .replaceAll('\\', '/').replace(':', '\\:')
const ff = (...args) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args],
  { cwd: dir, maxBuffer: 64 * 1024 * 1024 })

// Runs before any game module. Leave the normal speaker connection and browser
// autoplay policy intact. Tee only the master output, including its mute gain.
function instrument() {
  let bus, meter, recorder, samples, stopped, recorderStart, stopAt, raf
  const frames = [], keys = [], chunks = [], audioStates = []
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...args) {
    const result = connect.call(this, to, ...args)
    if (to === this.context.destination) {
      AudioNode.prototype.connect = connect
      bus = this
      const ctx = bus.context, tap = ctx.createMediaStreamDestination()
      meter = ctx.createAnalyser()
      samples = new Float32Array(meter.fftSize = 1024)
      bus.connect(tap)
      bus.connect(meter)
      const state = () => audioStates.push({ ms: performance.now(), state: ctx.state, seconds: ctx.currentTime })
      state()
      ctx.addEventListener('statechange', state)
      recorder = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 })
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve
        recorder.onerror = e => reject(e.error)
      })
    }
    return result
  }
  for (const type of ['keydown', 'keyup']) {
    addEventListener(type, e => {
      const { tick, mode } = window.duel
      keys.push({ ms: performance.now(), tick, mode, type, code: e.code, trusted: e.isTrusted, repeat: e.repeat })
      if (type === 'keydown' && e.code === 'Enter' && mode === 'opening') {
        recorderStart = performance.now()
        recorder.start(1000)
      }
    }, true)
  }
  const el = id => document.getElementById(id)
  const fighter = f => [f.action, f.age, f.hp, f.x, f.y, f.z, f.face, f.connected, f.immunity, f.strideTick, f.settling]
  function observe() {
    raf = requestAnimationFrame(observe)
    const d = window.duel
    if (!d || !meter) return
    const ms = performance.now(), ctx = bus.context
    meter.getFloatTimeDomainData(samples)
    let sum = 0, peak = 0
    for (const v of samples) { sum += v * v; peak = Math.max(peak, Math.abs(v)) }
    frames.push({ ms, tick: d.tick, mode: d.mode, phase: d.phase, combo: d.combo, best: d.bestCombo,
      player: fighter(d.player), boss: fighter(d.boss), cues: d.cues.join('|'),
      clock: el('time').textContent, warning: el('warning').textContent, hudPhase: el('phase').textContent,
      opening: !el('opening').hidden, result: el('result').hidden ? '' : el('outcome').textContent,
      muted: !el('mute').hidden, audio: ctx.state, seconds: ctx.currentTime, gain: bus.gain.value,
      rms: Math.sqrt(sum / samples.length), peak })
  }
  window.capture = {
    begin() {
      if (!recorder) throw new Error('No Web Audio master connection')
      // The game's listener advances to the key edge. Sample the tick after
      // that listener, not the previous render's tick in capture phase.
      for (const type of ['keydown', 'keyup']) {
        addEventListener(type, () => { keys.at(-1).tick = window.duel.tick })
      }
      // Start after Phaser has registered its own callback so the observation
      // follows the game's render instead of lagging by one animation frame.
      observe()
    },
    async finish() {
      cancelAnimationFrame(raf)
      if (frames.at(-1).tick !== window.duel.tick) {
        observe()
        cancelAnimationFrame(raf)
      }
      stopAt = performance.now()
      recorder.stop()
      const final = structuredClone(window.duel)
      await stopped
      const reader = new FileReader()
      const audio = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }))
      })
      const info = { recorderStart, stopAt, audioStates, rate: bus.context.sampleRate,
        fftSize: samples.length, mime: recorder.mimeType, timeOrigin: performance.timeOrigin }
      return { audio, log: JSON.stringify({ info, keys, frames, final }) }
    },
  }
}

async function record() {
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = [], chrome = browser.version()
  try {
    const context = await browser.newContext({ viewport, recordVideo: { dir, size: viewport, fps } })
    const page = await context.newPage(), video = page.video()
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
    await page.addInitScript(instrument)
    await page.goto(url)
    await page.waitForFunction(() => !!window.duel)
    await page.evaluate(() => window.capture.begin())
    assert(await page.isVisible('#opening'))
    await page.screenshot({ path: file('opening.png') })
    await page.waitForTimeout(1500)
    await page.keyboard.press('Enter')
    const key = code => code.replace(/^Key([A-Z])$/, (_, letter) => letter.toLowerCase())
    const start = Date.now()
    let held = [], next = 0, phase = 0
    while (true) {
      const handle = await page.waitForFunction(target => {
        const { tick, mode, phase, player, boss, combo } = window.duel
        return (mode !== 'fight' || tick >= target) && { tick, mode, phase, player: { ...player }, boss: { ...boss }, combo }
      }, next, { timeout: 6000 })
      const duel = await handle.jsonValue()
      await handle.dispose()
      if (duel.phase !== phase) {
        phase = duel.phase
        console.log(`Observed phase ${phase} at decision tick ${duel.tick}`)
      }
      if (duel.mode !== 'fight' || (smoke && duel.tick >= 300)) break
      assert(Date.now() - start < 600000, 'Capture watchdog: 10 minutes without a result')
      const wanted = policy(duel, style)
      for (const code of held) if (!wanted.includes(code)) await page.keyboard.up(key(code))
      for (const code of wanted) if (!held.includes(code)) await page.keyboard.down(key(code))
      held = wanted
      next = (Math.floor(duel.tick / cadence) + 1) * cadence
    }
    for (const code of held) await page.keyboard.up(key(code))
    if (!smoke) {
      await page.waitForTimeout(2000)
      await page.screenshot({ path: file('end.png') })
    }
    const { audio, log } = await page.evaluate(() => window.capture.finish())
    await context.close()
    const rawVideo = basename(await video.path())
    await writeFile(file('master.webm'), Buffer.from(audio, 'base64'))
    await writeFile(file('observed.json'), log + '\n')
    // Preserve source identity if downstream FFmpeg processing fails.
    await json('source.json', { rawVideo, errors, chrome, url, viewport, fps, smoke, style, cadence })
    return { ...JSON.parse(log), rawVideo, errors, chrome }
  } finally { await browser.close() }
}

// Compare the actual opening HUD to the recorded frames, rather than assuming
// Playwright's first frame coincides with navigation or page creation. The first
// frame without the title is the Enter anchor (accuracy limited by capture fps).
function overlayErrors(reference, ...args) {
  const strip = ['-vf', 'crop=1280:200:0:520,scale=128:20,format=gray', '-f', 'rawvideo', '-']
  const title = ff('-i', reference, ...strip)
  const data = ff(...args, ...strip)
  const scores = []
  for (let i = 0; i < data.length; i += title.length) {
    let difference = 0
    for (let j = 0; j < title.length; j++) difference += Math.abs(data[i + j] - title[j])
    scores.push(difference / title.length)
  }
  return scores
}

function alignVideo({ rawVideo, keys, frames }) {
  const enter = keys[0].ms
  const scores = overlayErrors('opening.png', '-i', rawVideo, '-t', String(enter / 1000 + 2))
  const min = Math.min(...scores), first = scores.findIndex(s => s < min + 4)
  const fight = scores.findIndex((s, i) => i > first && s >= min + 4)
  const enterMs = 1000 * (fight - first) / fps
  const openingDeltaMs = enterMs - (enter - frames[0].ms)
  assert(min < 8 && enterMs >= 1200 && Math.abs(openingDeltaMs) < 750, 'Opening/Enter not identifiable in recorded video')
  return { first, fight, enterMs, openingDeltaMs: round(openingDeltaMs), titleError: round(min),
    afterEnterError: round(scores[fight]) }
}

// Measure the actual decoded signal. Match the analyser's rolling RMS window to
// the Opus samples, so device startup time/codec delay do not become A/V skew.
// Test the same alignment again after muxing, including late sections of the duel.
function signal(path, { info, frames, keys }, enterMs) {
  const pcm = ff('-i', path, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-')
  const n = pcm.length / 4, power = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) power[i + 1] = power[i] + pcm.readFloatLE(i * 4) ** 2
  const width = Math.round(8000 * info.fftSize / info.rate)
  const samples = frames.filter(f => f.ms >= keys[0].ms && f.audio === 'running')
    .map(f => ({ ms: f.ms - keys[0].ms, rms: f.rms, audioMs: f.seconds * 1000 }))
  assert(samples.length, 'No running audio context during the duel')
  const windows = []
  for (let start = 0; start < samples.at(-1).ms; start += 15000) {
    const rows = samples.filter(s => s.ms >= start && s.ms < start + 15000)
    const energy = rows.reduce((total, r) => total + r.rms ** 2, 0)
    if (energy < 0.0001 || rows.at(-1).ms - start < 1500) continue
    // Chrome may spend over a second opening the audio device following the
    // first gesture. Bound the search by real context-clock lag, not a fixed
    // assumption that samples began flowing exactly at Enter.
    const lag = rows.map(r => r.ms - r.audioMs).sort((a, b) => a - b)
    const center = enterMs ? 0 : Math.round(lag[Math.floor(lag.length / 2)])
    let best = { correlation: -1 }
    for (let offset = center - 250; offset <= center + 250; offset += 2) {
      let dot = 0, sum = 0
      for (const r of rows) {
        const end = Math.round((enterMs + r.ms - offset) * 8)
        if (end < width || end > n) continue
        const value = Math.sqrt((power[end] - power[end - width]) / width)
        dot += value * r.rms
        sum += value * value
      }
      const correlation = dot / Math.sqrt(energy * sum)
      if (correlation > best.correlation) best = { startMs: start, offsetMs: offset, correlation }
    }
    windows.push({ ...best, correlation: round(best.correlation) })
  }
  assert(windows.length && power[n] > 0, `No measurable game audio in ${path}`)
  const offsets = windows.map(w => w.offsetMs).sort((a, b) => a - b)
  return { decodedMs: n / 8, rms: Math.sqrt(power[n] / n), medianOffsetMs: offsets[Math.floor(offsets.length / 2)], windows }
}

function mux({ rawVideo, info, keys }, video, source) {
  const delay = Math.round(video.enterMs + source.medianOffsetMs)
  const duration = video.enterMs + info.stopAt - keys[0].ms
  const tc = `drawtext=fontfile='${font}':text='%{pts\\:hms}':fontsize=15:fontcolor=white:box=1:boxcolor=black@0.6:x=8:y=h-th-6`
  // One uninterrupted span, no retiming, replacement frames, or sound synthesis.
  const output = `${name}.mp4`
  ff('-i', rawVideo, '-i', 'master.webm', '-map', '0:v:0', '-map', '1:a:0',
    '-vf', `trim=start_frame=${video.first},setpts=PTS-STARTPTS,${tc}`,
    '-af', `asetpts=N/SR/TB,adelay=${delay}:all=1`, '-t', String(duration / 1000),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output)
  return { output, audioDelayMs: delay, requestedDurationMs: round(duration) }
}

// Independent deterministic replay of trusted input arrivals. Never inject a
// state or step the browser duel. Check every observed frame, not just the KO.
function replay({ frames, keys }) {
  const d = new Duel(), c = new Controls(), records = new Records(), cues = {}
  const state = f => [f.action, f.age, f.hp, f.x, f.y, f.z, f.face, f.connected, f.immunity, f.strideTick, f.settling]
  let k = 0, skipped = 0, maxGap = 0
  for (const f of frames) {
    if (f.mode === 'opening') continue
    maxGap = Math.max(maxGap, f.tick - d.tick)
    skipped += Math.max(0, f.tick - d.tick - 1)
    while (d.tick < f.tick || d.mode === 'opening') {
      while (keys[k]?.tick === d.tick) {
        const e = keys[k++]
        if (e.type === 'keydown') c.down(e.code, d, records)
        else c.up(e.code)
      }
      assert.equal(d.mode, 'fight')
      if (d.tick === f.tick) break
      d.step(c.read(d.tick))
      records.update(d)
      for (const cue of d.cues) cues[cue] = (cues[cue] || 0) + 1
    }
    assert.deepEqual([d.mode, d.phase, d.combo, d.bestCombo, state(d.player), state(d.boss), d.cues.join('|')],
      [f.mode, f.phase, f.combo, f.best, f.player, f.boss, f.cues], `Input replay diverged at tick ${f.tick}`)
  }
  return { ticks: d.tick, skippedByRaf: skipped, maxTickGap: maxGap, modelCueCounts: cues }
}

async function report(data) {
  const { rawVideo, info, frames, final, keys, errors, chrome } = data
  const video = alignVideo(data)
  const at = row => round(video.enterMs + row.ms - keys[0].ms)
  const csv = (name, rows) => writeFile(file(name), rows.map(row => row.map(value => {
    const s = String(value)
    return /[,"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }).join(',')).join('\n') + '\n')
  const actor = prefix => ['action', 'age', 'hp', 'x', 'y', 'z', 'face', 'connected', 'immunity', 'stride', 'settling'].map(k => `${prefix}_${k}`)
  await csv('frames.csv', [
    ['video_ms', 'frame_nearest', 'page_ms', 'tick', 'mode', 'phase', 'combo', 'best', ...actor('p'), ...actor('b'),
      'last_tick_cues', 'clock', 'warning', 'hud_phase', 'opening', 'result', 'muted', 'audio_state', 'audio_s', 'gain', 'rms', 'peak'],
    ...frames.map(f => [at(f), Math.round(at(f) * fps / 1000), round(f.ms), f.tick, f.mode, f.phase, f.combo, f.best,
      ...f.player, ...f.boss, f.cues, f.clock, f.warning, f.hudPhase, f.opening, f.result, f.muted, f.audio, f.seconds, f.gain, f.rms, f.peak]),
  ])
  await csv('keys.csv', [['video_ms', 'page_ms', 'tick_before', 'mode_before', 'type', 'code', 'trusted', 'repeat'],
    ...keys.map(k => [at(k), round(k.ms), k.tick, k.mode, k.type, k.code, k.trusted, k.repeat])])
  const source = signal('master.webm', data, 0)
  const movie = mux(data, video, source)
  const merged = signal(movie.output, data, video.enterMs)
  const phases = [0, ...final.transitions].map((tick, i) => {
    const rows = frames.filter(f => f.phase === i + 1 && f.mode === 'fight')
    return { phase: i + 1, tick, firstObservedTick: rows[0]?.tick, videoMs: rows.length ? at(rows[0]) : null,
      bossHp: rows[0]?.boss[2], observedFrames: rows.length, soundingFrames: rows.filter(r => r.rms > 0.001).length,
      peak: Math.max(0, ...rows.map(r => r.peak)) }
  })
  const result = frames.find(f => f.result)
  const summary = {
    scripted: true, smoke, style, cadence, url, chrome, viewport, fps, rawVideo, ...movie,
    timing: { method: 'Opening title disappearance = Enter; video_ms is estimated from performance.now(); frame_nearest is zero-based, not guaranteed visible.',
      ...video, observedFrames: frames.length, openingMs: at(frames[0]), lastMs: at(frames.at(-1)) },
    phases, outcome: final.mode, tick: final.tick, seconds: round(final.tick / 60), bestCombo: final.bestCombo,
    playerHp: final.player.hp, bossHp: final.boss.hp, resultMs: result && at(result),
    audio: { ...info, source, merged }, errors,
  }
  try {
    assert.deepEqual(errors, [])
    assert(keys[0].code === 'Enter' && keys.every(k => k.trusted && !k.repeat))
    assert(frames[0].opening && frames.every(f => !f.muted && f.mode !== 'paused'))
    summary.replay = replay(data)
    assert(phases.every(p => p.soundingFrames > 0))
    assert(merged.windows.every(w => w.correlation > 0.6 && Math.abs(w.offsetMs) <= 80), 'Check merged audio sync')
    if (smoke) assert(final.mode === 'fight' && final.tick >= 300)
    else {
      assert.equal(final.mode, 'victory')
      assert.equal(result?.result, 'Victory')
      assert.equal(phases.length, 3)
      assert.equal(final.boss.hp, 0)
      // Confirm the result was actually encoded and make any drift from the
      // opening-based timestamp visible instead of trusting the DOM alone.
      const from = Math.max(0, Math.floor(at(result) / 1000) - 1)
      const scores = overlayErrors('end.png', '-ss', String(from), '-i', movie.output)
      const first = scores.findIndex(s => s < 4)
      assert(first >= 0 && scores.at(-1) < 4, 'Result overlay missing from encoded movie')
      summary.encodedResultMs = round(1000 * (from + first / fps))
      summary.resultDeltaMs = round(summary.encodedResultMs - summary.resultMs)
      assert(Math.abs(summary.resultDeltaMs) < 150, 'Unexpected video timing drift at result')
    }
  } catch (e) {
    summary.validationError = e.message
    throw e
  } finally { await json('summary.json', summary) }
  console.log(JSON.stringify({ movie, phases, mode: final.mode, tick: final.tick, resultMs: summary.resultMs,
    replay: summary.replay, audioSync: merged.windows }, null, 2))
}

await mkdir(root, { recursive: true })
await mkdir(dir)
console.log(`${smoke ? 'Smoke only' : 'Scripted full duel'}: ${dir}`)
await report(await record())
