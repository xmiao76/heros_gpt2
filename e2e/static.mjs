// Run against npm run preview, never the Vite dev server. The browser sees
// only keyboard input and elapsed time. Inspect the visible HUD, not game state.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { identify, verifyHost } from './manifest.mjs'
import { inputPlan } from './draw.mjs'

const base = process.env.GAME_URL || 'http://127.0.0.1:4173/'
const out = process.env.EVIDENCE_DIR || '.work/static'
const candidate = await identify()
await mkdir(out, {recursive:true})
const checked = await verifyHost(base, candidate)
await writeFile(`${out}/files.sha256`, candidate.manifest)
const report = {
  base, build:candidate.build, manifestSha256:candidate.digest, bytes:candidate.bytes, checked,
  method:'Installed browsers. Real keyboard, no state writes or dev hooks. Playwright virtual clock jumps between inputs and visual checkpoints. Tick numbers are input schedule times, not measurements of wall time.',
  cases:[],
}
const plans = Object.fromEntries(['defeat','victory','draw'].map(result => [result,inputPlan(result)]))

async function play(browser,channel,width) {
  const viewport = { width, height:width*9/16 }
  const id = `${channel}-${width}`
  const errors = [], samples = [], loaded = new Set()
  const run = { channel, version:browser.version(), viewport, samples, errors, passed:false }
  report.cases.push(run)
  const page = await browser.newPage({viewport})
  const keys = page.keyboard
  const press = key => keys.press(key)
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', r => errors.push(`${r.url()}: ${r.failure()?.errorText}`))
  page.on('response', r => {
    const url = new URL(r.url())
    if(url.origin !== new URL(base).origin || !r.ok()) errors.push(`${r.status()} ${r.url()}`)
    // Phaser makes same-origin blob URLs when decoding its WebP responses.
    if (url.protocol !== 'blob:') loaded.add(url.pathname.slice(1) || 'index.html')
  })
  const sample = async (name, tick, capture = false) => {
    const info = await page.evaluate(() => {
      const text = id => document.getElementById(id).textContent.trim()
      const visible = id => !!document.getElementById(id).getClientRects().length
      return { p:parseInt(text('player-hp')), b:parseInt(text('boss-hp')), combo:+text('combo').split('·')[1],
        phase:text('phase').split('Phase ')[1], time:text('time'), warning:text('warning'),
        muted:visible('mute'), mode:visible('result')?text('outcome').toLowerCase():visible('paused')?'pause':visible('opening')?'opening':'fight' }
    })
    const row = {name,tick,...info}
    if (capture) {
      row.shot = `${id}-${name}.jpg`
      await page.screenshot({ path:`${out}/${row.shot}`,type:'jpeg',quality:91 })
    }
    samples.push(row)
    return info
  }
  const epoch=Date.UTC(2026,0,1)
  await page.clock.install({time:epoch})
  await page.goto(base)
  await page.waitForFunction(()=>!document.querySelector('#hud').hidden && document.querySelector('#hud').style.opacity==='')
  await page.clock.pauseAt(epoch+120000)
  await page.clock.runFor(16)
  assert(await page.evaluate(()=>!('duel' in window)))
  assert.deepEqual(await page.locator('canvas').boundingBox(),{x:0,y:0,...viewport})
  const opening=await sample('opening',0,true)
  assert.deepEqual(opening,{p:100,b:1200,combo:0,phase:'I',time:'00:00',warning:'',muted:false,mode:'opening'})
  const reset = {...opening,mode:'fight'}
  await press('Enter')
  await keys.down('ArrowRight')
  await page.clock.runFor(320)
  await keys.up('ArrowRight'); await press('j')
  await page.clock.runFor(368)
  const strike=await sample('exchange',null,true)
  assert.deepEqual([strike.p,strike.b,strike.combo],[100,1188,1])
  await page.clock.runFor(1104)
  assert.equal((await sample('rush',null,true)).warning,'Rolling Rush')
  await page.clock.runFor(560)
  assert.equal((await sample('counter',null,true)).p,88)
  await press('m'); await keys.down('d')
  await page.evaluate(()=>{dispatchEvent(new Event('blur'));dispatchEvent(new Event('focus'))})
  const pause=await sample('blur',null,true)
  assert.equal(pause.mode,'pause');assert(pause.muted)
  await page.clock.fastForward(2000)
  assert.deepEqual(await sample('still-paused',null),pause)
  await keys.up('d');await press('Enter');await press('Escape')
  assert(await page.isVisible('#paused'))
  await press('m');await press('r')
  assert.deepEqual(await sample('restart',0),reset)

  // Play full rounds from full health. The same fixed 60 Hz simulation runs
  // between rendered samples even though the browser clock is accelerated.
  for (const [outcome, plan] of Object.entries(plans)) {
    const end=plan.at(-1)[0]
    const milestones=outcome==='defeat' ? [157,158] : [44,45,153,2276,2277,3992,3993]
    if(outcome==='draw')milestones.push(6165,6183,6206,6207,6806,6807,7048)
    const inputs=new Map(plan)
    let last=0, held=[]
    for(const tick of [...new Set([...inputs.keys(),...milestones])].sort((a,b)=>a-b)) {
      const ms=Math.ceil(tick*1000/60)
      if(ms>last)await page.clock.fastForward(ms-last)
      last=ms
      if(milestones.includes(tick)) {
        const state=await sample(`${outcome}-${tick}`,tick, outcome==='victory' ? [153,2277,3993].includes(tick) : [6183,6207].includes(tick))
        assert.equal(state.mode,'fight',`${id} ${outcome} ${tick}`)
        if(tick===157||tick===158)assert.equal(state.p,tick===157?100:90)
        if(tick===44||tick===45)assert.equal(state.b,tick===44?1200:1188)
        if(tick===153)assert.equal(state.combo,4)
        if(tick===2276||tick===2277)assert.deepEqual([state.b,state.phase],tick===2276?[732,'I']:[720,'II'])
        if(tick===3992||tick===3993)assert.deepEqual([state.b,state.phase],tick===3992?[372,'II']:[360,'III'])
        if(tick>=6165 && tick<=6207){assert.equal(state.p,tick===6207?69:85);assert.equal(state.warning,'Throw')}
        if(tick===6806||tick===6807)assert.equal(state.p,tick===6806?32:16)
        if(tick===7048)assert.deepEqual([state.p,state.b],[1,12])
      }
      const next=inputs.get(tick)
      if(next) {
        for(const code of held) if(!next.includes(code))await keys.up(code)
        for(const code of next) if(!held.includes(code))await keys.down(code)
        held=next
      }
    }
    const result=await sample(outcome,end)
    assert.equal(result.mode,outcome)
    assert.deepEqual([result.p,result.b],outcome==='victory'?[100,0]:outcome==='draw'?[0,0]:[0,1200])
    await page.clock.fastForward(1600)
    assert.deepEqual(await sample(`${outcome}-settled`,end,true),result)
    assert.equal(await page.textContent('#elapsed'),{victory:'01:39.25',defeat:'00:33.25',draw:'01:57.48'}[outcome])
    assert.equal(await page.textContent('#best-combo'),outcome==='defeat'?'0 hits':'4 hits')
    await press('Enter'); await page.clock.runFor(32)
    assert.deepEqual(await sample(`retry-${outcome}`,1),reset)
    // Bring the round clock back to zero for the next replay.
    await press('p');await press('r')
  }
  await press('p')
  assert.equal(await page.textContent('#pause-fastest'),'01:39.25')
  assert.equal(await page.textContent('#pause-longest'),'4 hits')
  run.loaded=[...loaded].sort()
  assert.deepEqual(run.loaded,checked)
  assert.deepEqual(errors,[])
  run.passed=true
  await page.close()
  console.log(id,browser.version(),samples.length,'checkpoints: passed')
}

try {
  for(const channel of ['chrome','msedge']) {
    const browser=await chromium.launch({channel})
    try { for (const width of [1280,1920])await play(browser,channel,width) }
    finally {await browser.close()}
  }
  assert.equal((await identify()).digest,candidate.digest)
  console.log('Verified',checked.length,'files,',candidate.build)
} finally {
  await writeFile(`${out}/matrix.json`,JSON.stringify(report,null,2)+'\n')
}
