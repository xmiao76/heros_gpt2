// G4: controlled fixtures in the running game. Only seed the starting action
// and spacing, then gate the real Duel.step for exact screenshots at 60 Hz.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const dir = 'evidence/g4/contacts'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const url = new URL('?trace', process.env.GAME_URL || 'http://localhost:5173/')
const errors = []
page.on('pageerror', err => errors.push(err.message))
page.setDefaultTimeout(10000)
const cases = [
  // action, gap before movement, hit tick, last tick, damage, label
  ['strike', 232, 20, 38, 10], ['shoulder', 215, 15, 35, 12],
  ['kick', 150, 27, 54, 10], ['burst', 240, 39, 60, 14],
  ['swing', 250, 38, 68, 12], ['spin', 210, 53, 128, 16],
  ['grab', 116, 60, 78, 18],
  ['rush', 272, 28, 73, 15, 'rush-near'], ['rush', 320, 30, 73, 15, 'rush-mid'],
  ['rush', 352, 33, 73, 15, 'rush-far'], ['rush', 366, 40, 73, 15, 'rush-lunge'],
  ['rush', 360, 47, 73, 15, 'rush-late'], ['burst', 240, 39, 60, 14, 'burst-rear'],
  ['spin', 210, 53, 128, 16, 'spin-rear'], ['strike', 222, 20, 152, 10, 'chain'],
  ['idle', 352, 186, 187, 12, 'trade'], ['rush', 220, 2, 2, 1, 'draw'],
]
const report = { browser: browser.version(), url: url.href, errors, fixtures: [] }
try {
  await page.goto(url.href)
  await page.waitForFunction(() => window.mode === 'start')
  await page.keyboard.press('Enter')
  for (const [action, gap, contact, duration, damage, label = action] of cases) {
    const playerAttack = ['strike', 'shoulder', 'kick', 'burst'].includes(action)
    const markers = label === 'chain' ? [20, 58, 96, 134] : action === 'grab' ? [25, 40, 60] : [contact]
    const ticks = new Set(markers.flatMap(n => [n - 1, n, n + 1]))
    const fixture = { label, action, gap, contact, damage, markers, screenshots: {}, trace: [] }
    report.fixtures.push(fixture)
    await page.evaluate(({ action, gap, playerAttack, label }) => {
      const d = window.duel
      Object.assign(d, new d.constructor())
      d.player.x = 640 - gap / 2
      d.boss.x = 640 + gap / 2
      if (action === 'spin') d.boss.hp = 300
      if (action === 'grab') d.boss.hp = 600
      if (label === 'burst-rear') d.player.face = -1
      if (label === 'spin-rear') d.boss.face = 1
      if (label === 'rush-late') d.player.y = 544
      d[playerAttack ? 'player' : 'boss'].action = action
      if (label === 'draw') {
        Object.assign(d.player, { action: 'strike', age: 18, hp: 1 })
        Object.assign(d.boss, { action: 'rush', age: 26, hp: 1 })
      }
      window.samples = []
      window.limit = 0
      function sample() {
        window.samples.push(structuredClone({ tick: d.tick, player: d.player, boss: d.boss, trade: d.trade, result: d.result }))
      }
      sample()
      // The normal Phaser scene still drives rendering, HUD and timing.
      d.step = keys => {
        if (d.tick < window.limit) {
          // Cross the lane boundary on the final active tick of the lunge.
          const input = label === 'rush-late' && d.tick === 46 ? new Set(['KeyW'])
            : label === 'trade' && d.tick === 165 ? new Set(['KeyJ'])
            : label === 'chain' && [21,59,97].includes(d.tick) ? new Set(['KeyJ']) : keys
          if (label === 'draw' && d.tick === 1) {
            // End mode stops simulation. Control only the presentation clock
            // to inspect the contact before the knockout animation progresses.
            const now = performance.now()
            window.endingMs = 0
            performance.now = () => now + window.endingMs
          }
          Object.getPrototypeOf(d).step.call(d, input)
          sample()
        }
      }
    }, { action, gap, playerAttack, label })
    for (const t of new Set([...ticks, duration])) {
      if (label === 'draw' && t === contact + 1) {
        await page.evaluate(() => {
          window.endingMs = 17
          return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        })
        fixture.presentation = { screenshot: t, simulationTick: contact, endingMs: 17 }
      } else {
        await page.evaluate(t => { window.limit = t }, t)
        await page.waitForFunction(t => window.duel.tick === t, t)
      }
      if (ticks.has(t)) {
        const name = `${label}-${String(t).padStart(3, '0')}.jpg`
        fixture.screenshots[t] = name
        await page.screenshot({ path: `${dir}/${name}`, quality: 95 })
      }
    }
    const trace = fixture.trace = await page.evaluate(() => window.samples)
    const events = []
    for (let t = 1; t <= duration; t++) {
      assert.equal(trace[t].tick, t)
      const delta = ['player','boss'].map(key => trace[t-1][key].hp - trace[t][key].hp)
      if (delta.some(Boolean)) events.push([t, ...delta])
    }
    const expected = label === 'draw' ? [[contact, 1, 1]]
      : label === 'trade' ? [[contact, 12, 10]]
      : label === 'chain' ? markers.map(t => [t, 0, damage])
      : [[contact, playerAttack ? action === 'burst' ? 5 : 0 : damage, playerAttack ? damage : 0]]
    assert.deepEqual(events, expected, label)
    if (label === 'chain') assert.equal(trace[134].boss.action, 'down')
    if (label === 'trade' || label === 'draw') {
      assert.deepEqual(trace.filter(s => s.trade).map(s => s.tick), [contact])
      const { trade, player, boss, result } = trace[contact]
      assert.deepEqual([trade.player.action, trade.player.age], ['strike', 20])
      assert.deepEqual([trade.boss.action, trade.boss.age], label === 'trade' ? ['swing', 38] : ['rush', 28])
      assert.deepEqual([player.action, boss.action], ['hit', 'hit'])
      assert.equal(result, label === 'draw' ? 'Draw' : '')
    }
    if (action === 'grab') {
      assert.deepEqual(markers.map(t => trace[t].player.action), ['held', 'thrown', 'down'])
      assert.equal(trace[60].player.z, 0)
    }
    console.log(label, events)
  }
  assert.deepEqual(errors, [])
  report.completed = true
} finally {
  await writeFile(`${dir}/trace.json`, JSON.stringify(report, null, 2))
  await browser.close()
}
