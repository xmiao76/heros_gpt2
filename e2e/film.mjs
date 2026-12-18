// node --import tsx e2e/film.mjs — continuous real-time browser recording.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, writeFile, stat, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { pilot } from '../tests/pilot.ts'

const bundled = join(process.env.LOCALAPPDATA ?? '', 'DeepSeekSuperagent/game-tools/.venv/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe')
const ffmpeg = process.env.FFMPEG ?? (existsSync(bundled) ? bundled : 'ffmpeg')
const out = process.env.FILM_DIR || 'evidence/g4/film'
const temp = await mkdtemp(join(tmpdir(), 'huarong-'))
await mkdir(out, { recursive: true })
const movie = join(out, 'duel.mp4'), video = join(temp, 'screen.mp4'), audio = join(temp, 'audio.webm')
const fps = 30, errors = []
const url = (process.env.GAME_URL || 'http://localhost:5173/') + '?trace&pilot'
function extract(targets, sequence) {
  // Balance terms so FFmpeg's expression parser doesn't exceed its depth limit.
  function sum(a) {
    if (a.length === 1) return `eq(n\\,${a[0]})`
    const mid = Math.floor(a.length / 2)
    return `(${sum(a.slice(0, mid))}+${sum(a.slice(mid))})`
  }
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', movie, '-vf', 'select=' + sum([...targets]), '-fps_mode', 'passthrough', '-enc_time_base', '1/1000', '-frame_pts', '1', '-q:v', '2', join(sequence, '%06dms.jpg')], { stdio: 'inherit' })
}
if (process.argv.includes('--frames-only')) {
  const { readFile } = await import('node:fs/promises')
  const { index } = JSON.parse(await readFile(join(out, 'frames.json'), 'utf8'))
  extract(index.map(({ file }) => Math.round(parseInt(file) * fps / 1000)), join(out, 'frames'))
  assert.ok(index.every(({ file }) => existsSync(join(out, 'frames', file))))
  console.log(index.length, 'timestamped frames confirmed')
  process.exit(0)
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', e => errors.push(e.stack || e.message))
page.on('console', msg => { if (msg.type() === 'error') errors.push(`${msg.location().url}: ${msg.text()}`) })
page.on('requestfailed', req => errors.push(`${req.url()}: ${req.failure()?.errorText}`))
page.on('response', res => { if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`) })
const cdp = await page.context().newCDPSession(page)
const encoder = spawn(ffmpeg, ['-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
  '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '19', '-maxrate', '3800k', '-bufsize', '5000k', '-pix_fmt', 'yuv420p', video],
  { stdio: ['pipe', 'ignore', 'inherit'] })
const closed = once(encoder, 'close')
let startMs, n = 0, previous, frames = 0
// Chromium's screencast timestamps and performance.timeOrigin share Unix epoch.
// Hold the previous image for real elapsed time, never squeeze slow frames.
function advance(ms) {
  while (n < Math.round((ms - startMs) * fps / 1000)) {
    encoder.stdin.write(previous)
    n++
  }
}
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  const ms = metadata.timestamp * 1000
  if (startMs === undefined) startMs = ms
  advance(ms)
  previous = Buffer.from(data, 'base64')
  frames++
})

// Independent test after the uninterrupted recorded victory. Measure actual
// output from the game's WebAudio destination, not just the mute indicator.
async function checkMute() {
  await page.keyboard.press('Enter')
  await page.evaluate(async () => {
    const ctx = new AudioContext()
    await ctx.resume()
    const meter = ctx.createAnalyser()
    ctx.createMediaStreamSource(window.audioStream).connect(meter)
    window.peak = async () => {
      const buf = new Float32Array(meter.fftSize)
      let peak = 0
      for (let i = 0; i < 24; i++) {
        await new Promise(r => setTimeout(r, 35))
        meter.getFloatTimeDomainData(buf)
        for (const sample of buf) peak = Math.max(peak, Math.abs(sample))
      }
      return peak
    }
  })
  const before = await page.evaluate(() => window.peak())
  await page.keyboard.press('m')
  await page.waitForTimeout(250)
  const muted = await page.evaluate(() => window.peak())
  await page.keyboard.press('m')
  const after = await page.evaluate(() => window.peak())
  return { before, muted, after }
}

try {
  await page.goto(url)
  await page.waitForFunction(() => window.mode === 'start')
  await page.evaluate(`window.pilot = (${pilot.toString()}); void 0`)
  await page.evaluate(() => {
    const clock = () => performance.timeOrigin + performance.now()
    window.samples = []
    let lastTick = -1
    function sample() {
      if (lastTick !== window.duel.tick) {
        lastTick = window.duel.tick
        window.samples.push([lastTick, clock()])
      }
      if (window.mode !== 'end') requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    window.addEventListener('keydown', e => {
      if (e.code !== 'Enter') return
      const recorder = new MediaRecorder(window.audioStream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 })
      const chunks = []
      recorder.ondataavailable = e => chunks.push(e.data)
      window.finish = () => new Promise(resolve => {
        const end = clock()
        recorder.onstop = () => {
          const reader = new FileReader()
          reader.onload = () => resolve({ end, data: reader.result.split(',')[1] })
          reader.readAsDataURL(new Blob(chunks))
        }
        recorder.stop()
      })
      window.audioMs = clock()
      recorder.start(1000)
    }, { once: true })
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 })
  await page.waitForTimeout(800)
  assert.ok(previous, 'no opening frame received')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.duel.tick > 0 && window.audioMs, null, { timeout: 5000 })
  console.log('Recording started:', url)
  await page.waitForFunction(() => window.mode === 'end' || !window.audioMs, null, { timeout: 195000, polling: 500 })
  assert.ok(await page.evaluate(() => !!window.audioMs), 'page reloaded during capture')
  await page.waitForTimeout(1800)
  await cdp.send('Page.stopScreencast')
  const { end, data } = await page.evaluate(() => window.finish())
  advance(end)
  encoder.stdin.end()
  await writeFile(audio, Buffer.from(data, 'base64'))
  const { samples, audioMs, trace, result } = await page.evaluate(() => ({ samples: window.samples, audioMs: window.audioMs, trace: window.trace, result: window.duel.result }))
  await writeFile(join(out, 'ticks.json'), JSON.stringify(trace))
  const timeline = samples.map(([tick, ms]) => [tick, Math.round(ms - startMs)])
  await writeFile(join(out, 'timeline.json'), JSON.stringify(timeline))
  assert.equal((await closed)[0], 0)
  const offset = (audioMs - startMs) / 1000
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', video, '-itsoffset', String(offset), '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', movie], { stdio: 'inherit' })
  const peaks = await checkMute()
  const summary = { url, result, method: 'Uninterrupted 1280x720 browser play at wall speed, scripted pilot profile 0. CDP video + live WebAudio bus. Timeline [tick, ms] sampled via requestAnimationFrame; approximate, not exact displayed frame IDs.',
    fps, frames, encodedFrames: n, screenSeconds: n / fps, audioOffsetSeconds: offset, elapsedTicks: trace.length, seconds: trace.length / 60, bytes: (await stat(movie)).size, peaks, errors }
  await writeFile(join(out, 'film.json'), JSON.stringify(summary, null, 2))
  console.log(summary)
  assert.equal(result, 'Victory')
  assert.ok(peaks.before > .001 && peaks.muted < .00001 && peaks.after > .001)
  assert.deepEqual(errors, [])
  assert.ok(summary.bytes < 80000000)
  const targets = new Set([0, n - 1])
  const markers = []
  const firsts = new Set()
  for (const [tick, ms] of timeline) {
    if (!tick) continue
    const { boss } = trace[tick - 1]
    if (!['hit', 'down', 'guard', 'swing', 'rush', 'grab', 'spin'].includes(boss.action) || firsts.has(boss.action)) continue
    firsts.add(boss.action)
    markers.push({ action: boss.action, tick, ms })
    for (let f = -9; f <= (boss.action === 'spin' ? 66 : 39); f += 3) targets.add(Math.round(ms * fps / 1000) + f)
  }
  const sequence = join(out, 'frames')
  const index = [...targets].sort((a, b) => a - b).map(f => {
    const ms = Math.round(f * 1000 / fps)
    const tick = timeline.findLast(([, t]) => t <= ms)?.[0] ?? 0
    return { file: `${String(ms).padStart(6, '0')}ms.jpg`, tick, boss: trace[tick - 1]?.boss.action, player: trace[tick - 1]?.player.action }
  })
  await writeFile(join(out, 'frames.json'), JSON.stringify({ markers, index }, null, 2))
  await mkdir(sequence, { recursive: true })
  extract(targets, sequence)
} finally {
  if (!encoder.stdin.writableEnded) encoder.stdin.end()
  await browser.close()
  if (errors.length) console.error(errors)
}
