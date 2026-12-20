// With Vite dev running: node e2e/reactions.mjs before|after
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const stage = process.argv[2]
assert(['before','after'].includes(stage), 'Specify before or after')
const dir = `verification/motion/${stage}`
const url = process.env.MOTION_URL || 'http://127.0.0.1:43816/'
const viewport = { width:1280, height:720 }
// J after rendered tick j; damage = [tick, Guan loss, Lü loss]. Finish ticks are separate from frozen fight time.
const cases = [
  { id:'guan-hit', move:'swing', gap:250, end:64, shot:48, damage:[38,10,0] },
  { id:'lu-guard', move:'guard', gap:300, j:0, end:76, shot:21 },
  { id:'block', move:'guard', gap:300, j:28, end:52, shot:49 },
  { id:'punish', move:'guard', gap:300, j:29, end:52, shot:50, damage:[50,0,12] },
  { id:'guan-win', move:'swing', gap:300, j:0, boss:12, result:'victory', damage:[21,0,12] },
  { id:'lu-win', move:'swing', gap:250, player:10, result:'defeat', damage:[38,10,0] },
  { id:'throw-loss', move:'grab', gap:125, player:16, boss:720, result:'defeat', damage:[76,16,0] },
  { id:'draw', move:'swing', gap:250, j:17, player:10, boss:12, result:'draw', damage:[38,10,12] },
]

// Read the rendered actors, not a second calculation of which pose should play.
function observe() {
  const scene = this[0].scene.scenes[0]
  const { tick, mode, combo, cues, player, boss } = window.duel
  function actor({ action, age, hp, max, z }, i, id) {
    if (document.getElementById(id+'-hp').textContent !== `${hp} / ${max}`) throw Error('HUD mismatch')
    const { image } = scene.actors[i]
    const key = image.texture.key, frame = Number(image.frame.name)
    const { at, source } = scene.cache.json.get(key).frames[frame]
    return { action, age, hp, z, key, frame, at, source }
  }
  return { tick, finish:Math.floor(scene.finish), mode, combo, cues,
    player:actor(player,0,'player'), boss:actor(boss,1,'boss') }
}

await mkdir(dir,{ recursive:true })
const browser = await chromium.launch({ channel:'chrome' })
const trace = [], errors = []
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor:1 })
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
  const origin = Date.UTC(2026,0,1)
  await page.clock.install({ time:origin })
  await page.goto(url)
  await page.waitForFunction(() => window.duel)
  await page.clock.pauseAt(origin+120000)
  await page.clock.runFor(16)
  const cdp = await page.context().newCDPSession(page)
  const { result } = await cdp.send('Runtime.evaluate',{ expression:'window.Phaser.Game.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects',{ prototypeObjectId:result.objectId })
  const sample = async () => {
    const r = await cdp.send('Runtime.callFunctionOn',{
      objectId:objects.objectId, functionDeclaration:observe.toString(), returnByValue:true,
    })
    assert(!r.exceptionDetails,r.exceptionDetails?.exception?.description)
    return r.result.value
  }
  await page.keyboard.press('Enter')
  for (const c of cases) {
    const { id, result:outcome, damage } = c
    await page.evaluate(({ move, gap, player, boss }) => {
      const { player:p, boss:b } = window.duel
      p.x = 640-gap/2
      b.x = 640+gap/2
      if (player) p.hp = player
      if (boss) b.hp = boss
      b.enter(move)
    }, c)
    const rows = [], changes = []
    for (let raf = 0; raf < 300; raf++) {
      await page.clock.runFor(16)
      const row = await sample(), prev = rows.at(-1)
      const { tick:t, finish:f, player:p, boss:b, mode } = row
      if (t === prev?.tick && f === prev.finish) continue
      assert.equal(t+f,rows.length,`${id}: skipped tick`)
      assert.equal(mode,outcome && t >= damage[0] ? outcome : 'fight')
      if (outcome && mode !== 'fight') assert.equal(t,damage[0])
      if (prev && (p.hp !== prev.player.hp || b.hp !== prev.boss.hp)) changes.push([t,prev.player.hp-p.hp,prev.boss.hp-b.hp])
      rows.push(row)
      trace.push(JSON.stringify({ id, ...row }))
      if (stage === 'after') {
        const where = `${id} t${t} f${f}: ${p.key}, ${b.key}`
        if (id === 'guan-hit') assert.equal(p.key === 'guan-hit', t >= 38 && t < 62, where)
        if (c.move === 'guard') assert.equal(b.key === 'lu-guard', t < (damage ? 50 : 76), where)
        assert.equal(p.key === 'guan-win', f >= 32 && p.hp > 0, where)
        assert.equal(b.key === 'lu-win', f >= 32 && b.hp > 0, where)
        if (f && !p.hp) assert.equal(p.key,'guan-down',where)
        if (f && !b.hp) assert.equal(b.key,'lu-down',where)
      }
      if (outcome ? f === 120 : t === c.shot) {
        c.file = `${id}-t${t}${f ? '-f'+f : ''}.jpg`
        await page.screenshot({ path:join(dir,c.file), type:'jpeg', quality:93 })
        console.log(c.file, p.key,p.source,b.key,b.source)
      }
      if (t === c.j && !f) await page.keyboard.press('j')
      if (outcome ? f === 140 : t === c.end) break
    }
    assert.equal(rows.length,(outcome ? damage[0]+140 : c.end)+1)
    assert.deepEqual(changes,damage ? [damage] : [])
    if (c.move === 'guard') {
      const contact = rows[c.j+21]
      assert.deepEqual(contact.cues,damage ? ['hit'] : ['block'])
      assert.equal(contact.combo,damage ? 1 : 0)
    }
    if (id === 'guan-hit') assert.deepEqual([38,61,62].map(t=>rows[t].player.action),['hit','hit','idle'])
    if (id === 'throw-loss') assert.deepEqual([34,52,76].map(t=>rows[t].player.action),['held','thrown','down'])
    if (outcome) {
      assert.equal((await page.locator('#outcome').innerText()).toLowerCase(),outcome)
      await page.keyboard.press('Enter')
    } else {
      await page.keyboard.press('p')
      await page.keyboard.press('r')
    }
    const reset = await sample()
    assert.deepEqual([reset.mode,reset.tick,reset.finish,reset.combo,reset.player.hp,reset.boss.hp,
      reset.player.action,reset.boss.action],['fight',0,0,0,100,1200,'idle','idle'])
  }
  assert.deepEqual(errors,[])
  if (stage === 'after') {
    const before = (await readFile('verification/motion/before/trace.jsonl','utf8')).trim().split('\n')
    // Everything except atlas selection must agree at every tick, including the frozen result.
    const combat = line => JSON.parse(line, (k,v) => ['key','frame','at','source'].includes(k) ? undefined : v)
    assert.equal(trace.length,before.length)
    trace.forEach((line,i) => assert.deepEqual(combat(line),combat(before[i]),`Combat changed at trace line ${i+1}`))
  }
  await writeFile(join(dir,'trace.jsonl'),trace.join('\n')+'\n')
  await writeFile(join(dir,'index.json'),JSON.stringify({ stage,url,chrome:browser.version(),viewport,hz:60,
    method:'Staged gap, boss move and HP at tick 0. J after tick j. Damage: tick, Guan loss, Lü loss. Live Phaser atlas key, frame, start tick (at) and source. Finish is elapsed result animation ticks.', cases },null,2)+'\n')
  console.log(`${cases.length} cases, ${trace.length} ticks in ${dir}`)
} finally { await browser.close() }
