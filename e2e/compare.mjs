// Render identical 60 Hz gameplay states with two different artwork revisions.
// Run --before against an unmodified dd02cd2 checkout on port 43817.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const before = process.argv.includes('--before')
const out = `verification/g4/${before ? 'before' : 'after'}`
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await mkdir(out, { recursive: true })
  await page.goto(`http://127.0.0.1:${before ? 43817 : 43816}`)
  await page.waitForFunction(() => window.duel)
  await page.screenshot({path: `${out}/opening.png`})
  await page.keyboard.press('Enter')
  // Keep Phaser rendering, while manually advancing the combat ticks below.
  await page.evaluate(() => {
    window.advanceDuel = duel.step.bind(duel)
    duel.step = () => {}
  })
  for (const [shot, end] of [['swing',158], ['throw',52], ['spin',54]]) {
    await page.evaluate(({ shot, end }) => {
      duel.restart()
      if (shot === 'throw') {
        duel.boss.hp = 720; duel.boss.x = 565; duel.boss.enter('grab')
      } else if (shot === 'spin') {
        duel.boss.hp = 360; duel.boss.x = 675
      }
      for (let i=0; i<end; i++) window.advanceDuel()
    }, {shot, end})
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const state = await page.evaluate(() => [duel.tick, duel.boss.action, duel.boss.age, duel.player.hp, duel.player.action])
    console.log(shot, state)
    assert.equal(state[0], end)
    assert.equal(state[1], shot)
    await page.screenshot({ path: `${out}/${shot}.png` })
  }
  assert.deepEqual(errors, [])
} finally { await browser.close() }
