// Against the Vite dev server: node e2e/contacts.mjs
// CONTACT_CASES=throw,trade-rush selects a subset. CONTACT_OUT changes the evidence directory.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const dir = process.env.CONTACT_OUT || '.work/contact-check'
const url = process.env.CONTACT_URL || 'http://127.0.0.1:43816/'
const viewport = { width: 1280, height: 720 }
// gap = Lü Bu.x - Guan Yu.x. Press keys AFTER the given tick is rendered.
// Events: [tick, Guan HP lost, Lü HP lost, optional stage, optional earlier sample].
// Narrow the range by movement, not by staging an already active attack.
const cases = [
  { id: 'chain', gap: 350, keys: {0:'j', 26:'j', 62:'j', 98:'j'}, end: 149,
    events: [21,57,93,129].map((t,i) => [t,0,12,`cut-${i+1}`]) },
  { id: 'shoulder', gap: 260, keys: {0:'d', 1:'d', 3:'j'}, end: 41, events: [[14,0,19]] },
  { id: 'shoulder-late', gap: 330, keys: {0:'d', 1:'d', 3:'j'}, end: 41, events: [[23,0,19]] },
  { id: 'kick', gap: 160, keys: {0:'k', 10:'j'}, end: 51, events: [[20,0,16]] },
  { id: 'kick-apex', gap: 275, keys: {0:'k', 3:'d', 17:'j'}, end: 51, events: [[27,0,16]] },
  { id: 'kick-late', gap: 324, keys: {0:'k', 3:'d', 17:'j'}, end: 51, events: [[34,0,16]] },
  { id: 'kick-last', gap: 340, keys: {0:'k', 3:'d', 17:'j'}, end: 51, events: [[37,0,16]] },
  { id: 'close-cut', gap: 200, keys: {0:'j'}, end: 41, events: [[21,0,12]] },
  { id: 'burst-front', gap: 260, keys: {0:'j+k'}, end: 46, events: [[21,5,30]] },
  { id: 'burst-rear', gap: -260, keys: {0:'j+k'}, end: 46, events: [[15,5,30]] },
  { id: 'swing', move: 'swing', gap: 250, end: 84, events: [[38,10,0]] },
  { id: 'rush', move: 'rush', gap: 260, end: 118, events: [[39,12,0]] },
  { id: 'rush-middle', move: 'rush', gap: 400, end: 118, events: [[57,12,0]] },
  { id: 'rush-late', move: 'rush', gap: 655, end: 118, events: [[77,12,0]] },
  { id: 'spin-front', move: 'spin', gap: 250, end: 126, events: [[40,15,0]] },
  { id: 'spin-rear', move: 'spin', gap: -250, end: 126, events: [[51,15,0]] },
  { id: 'throw', move: 'grab', gap: 125, end: 126,
    events: [[34,0,0,'catch'], [52,0,0,'release',43], [76,16,0,'landing',61]] },
  { id: 'air-spin', move: 'spin', gap: 250, keys: {13:'k'}, end: 64, events: [[40,15,0], [57,0,0,'descent',48]] },
  { id: 'air-swing', move: 'swing', gap: 250, keys: {22:'k'}, end: 64, events: [[38,10,0], [53,0,0,'descent',45]] },
  { id: 'trade-swing', move: 'swing', gap: 250, keys: {17:'j'}, end: 60, events: [[38,10,12]] },
  { id: 'trade-rush', move: 'rush', gap: 260, keys: {18:'j'}, end: 60, events: [[39,12,12]] },
]
const selection = process.env.CONTACT_CASES?.split(',') ?? cases.map(c => c.id)
for (const id of selection) assert(cases.some(c => c.id === id), `Unknown contact case: ${id}`)

// This function runs read-only on the array returned by Chrome's heap query.
// Record the actual image selected by Clearing.display, including on trade ticks
// when the action has already changed. Do not reimplement pose selection here.
function observe() {
  const scene = this[0].scene.scenes[0]
  const { tick, mode, phase, combo, cues, player, boss } = window.duel
  function fighter(f, i, id) {
    const { action, age, hp, x, y, z, face, connected } = f
    const hud = document.getElementById(id + '-hp').textContent
    if (hud !== `${hp} / ${f.max}`) throw new Error(`tick ${tick}: ${id} HUD ${hud} vs ${hp}`)
    const { image } = scene.actors[i]
    const key = image.texture.key, frame = Number(image.frame.name)
    const { at, source } = scene.cache.json.get(key).frames[frame]
    const draw = { key, frame, at, source, x:image.x, y:image.y, depth:image.depth,
      scaleX:image.scaleX, scaleY:image.scaleY, angle:image.angle }
    return { action, age, hp, x, y, z, face, connected, draw }
  }
  return { tick, mode, phase, combo, cues, player:fighter(player,0,'player'), boss:fighter(boss,1,'boss') }
}

// Each panel is an unscaled, fixed crop of a Chrome screenshot, never an atlas
// reconstruction. Only the caption bands are drawn in the separate blank page.
async function sheet({ title, tick, crop, frames }) {
  const { width:w, height:h } = crop
  const canvas = document.createElement('canvas')
  canvas.width = 2*w + 6
  canvas.height = 3*(h+92)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#111720'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  const fmt = n => n.toFixed(1)
  for (const [i, { row:r, png }] of frames.entries()) {
    const img = new Image()
    img.src = 'data:image/png;base64,' + png
    await img.decode()
    if (img.width !== w || img.height !== h) throw new Error('Unexpected browser crop scale')
    const x = i%2 * (w+6), y = Math.floor(i/2) * (h+92)
    const dt = r.tick-tick, gap = fmt(r.boss.x-r.player.x)
    ctx.drawImage(img,x,y+32)
    ctx.fillStyle = dt ? '#d9e3ee' : '#ffce73'
    ctx.font = 'bold 17px Consolas, monospace'
    ctx.fillText(`${title}   t${dt<0?'':'+'}${dt}   #${r.tick}  ${fmt(r.tick*1000/60)} ms   gap ${gap}   ${r.cues.join(' + ')}`,x+10,y+22)
    ctx.font = '15px Consolas, monospace'
    for (const [j,f] of [r.player,r.boss].entries()) {
      const label = j ? 'Lü' : 'GY'
      const hp = f.dhp ? `${f.hp-f.dhp}→${f.hp}` : `${f.hp}`
      const pose = `${f.draw.key}#${f.draw.frame}`
      ctx.fillStyle = j ? '#ffb59e' : '#9ee3cc'
      ctx.fillText(`${label} HP ${hp.padEnd(9)} ${(f.action+':'+f.age).padEnd(12)} ${pose.padEnd(20)} x ${fmt(f.x)} z ${fmt(f.z)}  Δxyz ${f.v.map(fmt).join('/')}`,x+10,y+h+54+j*22)
    }
  }
  return canvas.toDataURL('image/jpeg',0.92).split(',')[1]
}

let bytes = 0
async function save(name, data) {
  bytes += Buffer.byteLength(data)
  assert(bytes < 40_000_000, 'Contact evidence exceeds 40 MB')
  await writeFile(join(dir,name), data)
}
await mkdir(dir,{ recursive:true })
const errors = [], trace = [], runs = []
const browser = await chromium.launch({ channel:'chrome' })
try {
  const annotations = await browser.newPage()
  const page = await browser.newPage({ viewport, deviceScaleFactor:1 })
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
  const origin = Date.UTC(2026,0,1)
  await page.clock.install({ time:origin })
  await page.goto(url)
  await page.waitForFunction(() => window.duel)
  await page.clock.pauseAt(origin+120000)
  await page.clock.runFor(16) // synchronize rAF before starting the simulation
  const cdp = await page.context().newCDPSession(page)
  const { result } = await cdp.send('Runtime.evaluate',{ expression:'window.Phaser.Game.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects',{ prototypeObjectId:result.objectId })
  const sample = async () => {
    const r = await cdp.send('Runtime.callFunctionOn',{
      objectId:objects.objectId, functionDeclaration:observe.toString(), returnByValue:true,
    })
    assert(!r.exceptionDetails, r.exceptionDetails?.exception?.description)
    return r.result.value
  }
  for (const scenario of cases.filter(c => selection.includes(c.id))) {
    const { id, events, keys, end } = scenario
    if (runs.length) {
      await page.keyboard.press('p')
      await page.keyboard.press('r')
    } else await page.keyboard.press('Enter')
    await page.evaluate(({ gap, move }) => {
      const { player:p, boss:b } = window.duel
      p.x = 640-gap/2
      b.x = 640+gap/2
      if (move) b.enter(move)
      if (move === 'grab') b.hp = 720
      if (move === 'spin') b.hp = 360
      if (gap < 0 && move === 'spin') p.face = -1
      if (gap < 0 && !move) b.face = 1
    }, scenario)

    const rows = [], shots = [], changes = []
    let crop, frames = []
    for (let raf = 0; rows.length <= end; raf++) {
      // Playwright rAFs are 16 ms apart. The game's own Clock consumes those
      // fractions; a duplicated pose is normal but no 60 Hz tick may be skipped.
      assert(raf < end*2, `${id}: clock stalled`)
      await page.clock.runFor(16)
      const row = await sample()
      const t = row.tick, prior = rows.at(-1)
      assert.equal(row.mode,'fight',`${id}: unexpected mode`)
      if (prior?.tick === t) continue
      assert.equal(t,rows.length,`${id}: discontinuous tick trace`)
      for (const k of ['player','boss']) {
        const f = row[k], last = prior?.[k] ?? f
        f.v = [f.x-last.x, f.y-last.y, f.z-last.z]
        f.dhp = f.hp-last.hp
      }
      if (row.player.dhp || row.boss.dhp) changes.push([t, -row.player.dhp || 0, -row.boss.dhp || 0])
      rows.push(row)
      trace.push(JSON.stringify({ id, ...row }))
      for (const [tick,,,stage,earlier=tick-5] of events) {
        const offsets = [earlier, tick-2, tick-1, tick, tick+1, tick+2]
        if (!offsets.includes(t)) continue
        const title = stage ? `${id} / ${stage}` : id
        const name = `${id}-${stage ? stage+'-' : ''}t${tick}`
        if (t === earlier) {
          const center = (row.player.x+row.boss.x)/2
          crop = { x:Math.max(0,Math.min(480,Math.round(center-400))), y:90, width:800, height:440 }
        }
        const png = (await page.screenshot({ clip:crop })).toString('base64')
        frames.push({ row, png })
        if (t === tick) await save(name+'.jpg', await page.screenshot({ type:'jpeg', quality:93 }))
        if (t === tick+2) {
          const data = await annotations.evaluate(sheet,{ title,tick,crop,frames })
          await save(name+'-row.jpg', Buffer.from(data,'base64'))
          shots.push({ title, tick, raw:name+'.jpg', sheet:name+'-row.jpg', crop, ticks:offsets })
          frames = []
        }
      }
      if (keys?.[t]) await page.keyboard.press(keys[t])
    }
    const expected = events.filter(([,p,b]) => p || b).map(e => e.slice(0,3))
    if (JSON.stringify(expected) !== JSON.stringify(changes)) errors.push(`${id}: expected ${JSON.stringify(expected)}, saw ${JSON.stringify(changes)}`)
    if (id === 'throw' && (rows[34].player.action !== 'held' || rows[52].player.action !== 'thrown' ||
        rows[75].player.z <= 0 || rows[76].player.z !== 0 || rows[76].player.action !== 'down')) errors.push('throw: catch, release or landing mismatch')
    if (id.startsWith('air-')) {
      const hit = events[0][0], land = hit + (scenario.move === 'spin' ? 20 : 15)
      assert(rows[hit].player.z > 70)
      for (let t = hit; t <= land; t++) {
        const { player:p } = rows[t]
        assert.equal(p.z > 0, t < land)
        assert(Math.abs(p.v[2]) < 11, `${id}: vertical discontinuity at ${t}`)
        assert.equal(p.draw.y, p.y - p.z)
      }
    }
    runs.push({ ...scenario, changes, shots })
    console.log(id, changes)
  }
  await save('trace.jsonl',trace.join('\n')+'\n')
  await save('index.json',JSON.stringify({ url, chrome:browser.version(), viewport, hz:60,
    method:'Scripted initial positions, boss move at age 0 and phase HP. Keyboard at listed tick after render. Real Phaser canvas/HUD, Playwright virtual clock. Inspect pixels for contact; HP and tick checks do not establish visual alignment.',
    legend:'events and changes: [tick, Guan HP lost, Lü HP lost]. trace.jsonl: one row per 60 Hz tick, including staged tick 0. v / Δxyz = actual root movement in px per tick (x, lane, height); dhp = signed HP delta. draw = live atlas key, zero-based frame, frame start, source pose and display transform. HUD read back each tick. Raw JPEGs are full screenshots. Rows are fixed 1:1 crops; t+0 is event tick.',
    runs, errors },null,2)+'\n')
  console.log(`${runs.length} cases, ${trace.length} ticks, ${bytes} bytes in ${dir}`)
  assert.deepEqual(errors,[])
} finally { await browser.close() }
