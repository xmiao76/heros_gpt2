import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const dir = process.env.CAPTURE_DIR || '.work/pilot'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const viewport = { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, recordVideo: { dir: '.work', size: viewport } })
  const video = page.video()
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (!r.ok() && r.status() !== 304) errors.push(`${r.status()} ${r.url()}`) })
  await page.goto('http://127.0.0.1:43816')
  const until = predicate => page.waitForFunction(predicate, undefined, { timeout: 6000 })
  await until(() => window.duel)
  await page.screenshot({ path: `${dir}/opening.png` })
  await page.evaluate(() => {
    window.trace = []
    const start = performance.now()
    const sample = () => {
      const { player, boss, tick } = duel
      const state = f => [f.action, f.age, Math.round(f.x), Math.round(f.y), f.face, f.hp]
      window.trace.push([Math.round(performance.now()-start), tick, ...state(player), ...state(boss)])
      requestAnimationFrame(sample)
    }
    sample()
  })
  const walk = async (code, end) => {
    await page.keyboard.down(code)
    await until(end)
    await page.keyboard.up(code)
  }
  await page.keyboard.press('Enter')
  await walk('d', () => duel.player.x >= 510)
  await page.keyboard.press('j')
  await until(() => duel.boss.action === 'hit')
  await until(() => duel.boss.action === 'rush')
  await walk('s', () => duel.player.y >= 584)
  await until(() => duel.boss.action === 'rush' && duel.boss.age >= 78)
  await walk('w', () => duel.player.y <= 470)
  await until(() => duel.boss.action === 'idle')
  await walk('ArrowLeft', () => duel.player.face === -1 && duel.player.age >= 7)
  await page.keyboard.press('j')
  await until(() => duel.boss.action === 'hit')
  await until(() => duel.boss.action === 'rush')
  await walk('ArrowDown', () => duel.player.y >= 588)
  await until(() => duel.boss.action === 'idle' && duel.boss.age > 24)
  const { trace, duel } = await page.evaluate(() => ({ trace: window.trace, duel: window.duel }))
  await writeFile(`${dir}/trace.csv`, ['ms,tick,p,age,x,y,face,hp,b,age,x,y,face,hp', ...trace.map(t => t.join(','))].join('\n')+'\n')
  console.log(duel, errors)
  await page.close()
  await video.saveAs(`${dir}/exchange.webm`)
  assert.equal(duel.player.hp, duel.player.max)
  assert.equal(duel.boss.hp, duel.boss.max-24)
  assert.deepEqual(errors, [])
  for (const face of [1,-1]) {
    assert(trace.some(t => t[2] === 'cut' && t[6] === face && t[8] === 'hit'))
    assert(trace.some(t => t[8] === 'rush' && t[12] === face && t[9] > 110))
  }
} finally { await browser.close() }
