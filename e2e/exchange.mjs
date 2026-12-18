// G1: continuous, real-time browser capture. No clock overrides or state mutation.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { chromium } from 'playwright'

const bundled = join(process.env.LOCALAPPDATA ?? '', 'DeepSeekSuperagent/game-tools/.venv/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe')
const ffmpeg = process.env.FFMPEG ?? (existsSync(bundled) ? bundled : 'ffmpeg')
const size = { width: 1280, height: 720 }

function check(trace, direction) {
  const first = trace[0], last = trace.at(-1)
  assert.equal(first.player.face, direction)
  assert.equal(first.boss.face, -direction)
  for (const [i, frame] of trace.entries()) {
    assert.equal(frame.tick, first.tick + i, 'missing tick')
    assert.equal(frame.player.hp, first.player.hp, 'sidestep failed')
  }
  const strike = trace.find(t => t.player.action === 'strike')
  const hits = trace.filter((t, i) => i && t.boss.hp < trace[i - 1].boss.hp)
  assert.equal(hits.length, 1)
  const [hit] = hits
  assert.equal(hit.player.action, 'strike')
  assert.equal(hit.boss.action, 'hit')
  assert.ok((strike.player.x - first.player.x) * direction > 0, 'missing approach')
  const rush = trace.find(t => t.boss.action === 'rush')
  assert.ok(strike.tick < hit.tick && hit.tick < rush.tick)
  assert.equal(rush.player.action, 'idle')
  const active = trace.filter(t => t.boss.action === 'rush' && t.boss.age >= 28 && t.boss.age <= 47)
  assert.equal(active.length, 20)
  assert.ok(active.every(t => t.player.y - t.boss.y > 32), 'failed to clear rush lane')
  assert.ok((rush.boss.x - last.boss.x) * direction > 0, 'boss did not advance')
  assert.equal(last.boss.action, 'idle')
  assert.equal(last.player.action, 'idle')
  return { strike: strike.tick, hit: hit.tick, rush: rush.tick, end: last.tick }
}

async function capture(browser, reverse) {
  const side = reverse ? 'reverse' : 'forward'
  const url = `http://localhost:5173/?trace${reverse ? '&reverse' : ''}`
  const dir = join(process.env.EXCHANGE_DIR || 'evidence/g3/exchange', side)
  await mkdir(dir, { recursive: true })
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, recordVideo: { dir, size } })
  const page = await ctx.newPage()
  const video = page.video()
  const errors = []
  page.on('pageerror', e => errors.push(e.stack || e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`${msg.location().url} ${msg.text()}`) })
  page.on('requestfailed', req => errors.push(`${req.url()}: ${req.failure()?.errorText}`))
  page.on('response', res => { if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`) })
  page.setDefaultTimeout(8000)
  const key = page.keyboard
  const approach = reverse ? 'ArrowLeft' : 'ArrowRight'
  const until = tick => page.waitForFunction(n => window.duel.tick >= n, tick)
  const movie = join(dir, 'exchange.webm')
  let trace
  try {
    await page.goto(url)
    await page.waitForFunction(() => window.duel?.player && Array.isArray(window.trace))
    await page.waitForTimeout(600) // hold the opening in the recording
    await page.screenshot({ path: join(dir, 'opening.png') })
    await key.press('Enter')
    await key.down(approach)
    await page.waitForFunction(() => window.duel.player.action === 'walk' && window.duel.player.age >= 42)
    await key.up(approach)
    await key.press('KeyJ', { delay: 65 })
    await page.waitForFunction(() => window.duel.boss.action === 'rush')
    await key.down('ArrowDown')
    await until(await page.evaluate(() => window.duel.tick + 40))
    await key.up('ArrowDown')
    await until(await page.evaluate(() => window.duel.tick + 65))
  } finally {
    trace = await page.evaluate(() => window.trace ?? []).catch(() => [])
    await ctx.close()
    await video.saveAs(movie)
    // Only discard Playwright's temporary duplicate inside this recording directory.
    const temp = resolve(await video.path())
    if (dirname(temp) === resolve(dir) && /[\\/][a-f0-9]{32}\.webm$/i.test(temp)) await video.delete()
    await writeFile(join(dir, 'trace.json'), JSON.stringify(trace, null, 2))
    await writeFile(join(dir, 'errors.json'), JSON.stringify(errors, null, 2))
    if (errors.length) console.error(errors)
  }
  // Use actual video PTS in milliseconds, sampling every third recorded frame.
  const frames = await mkdtemp(join(dir, 'frames-'))
  execFileSync(ffmpeg, ['-loglevel', 'error', '-i', movie, '-vf', 'select=not(mod(n\\,3))',
    '-fps_mode', 'passthrough', '-enc_time_base', '1/1000', '-frame_pts', '1', '-q:v', '2',
    join(frames, '%06dms.jpg')], { stdio: 'inherit' })
  const result = { url, frames, errors, ticks: check(trace, reverse ? -1 : 1) }
  await writeFile(join(dir, 'summary.json'), JSON.stringify(result, null, 2))
  console.log(result)
  assert.deepEqual(errors, [])
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const reverse of [false, true]) await capture(browser, reverse)
} finally {
  await browser.close()
}
