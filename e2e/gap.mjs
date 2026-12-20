// Reproduce a cold compositor stall without changing the game clock or state.
// Keys are delivered between paints; an uninterrupted run is the control.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const base = process.env.GAME_URL || 'http://127.0.0.1:4173/'
const dir = process.env.GAP_DIR || '.work/gap'
await mkdir(dir,{recursive:true})
const runs=[]
for (const channel of ['chrome','msedge']) {
  const browser=await chromium.launch({channel})
  try {
    const page=await browser.newPage({viewport:{width:1280,height:720}})
    const t=Date.UTC(2026,0,1)
    await page.clock.install({time:t})
    await page.addInitScript(()=>{
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=cb=>raf(function frame(time) {
        if(window.holdFrame) raf(frame)
        else cb(time)
      })
    })
    await page.goto(base)
    await page.waitForFunction(()=>!document.querySelector('#hud').hidden && document.querySelector('#hud').style.opacity==='')
    await page.clock.pauseAt(t+120000)
    await page.clock.runFor(16)
    const keys=page.keyboard, wait=ms=>page.clock.runFor(ms)
    const sample=()=>page.evaluate(()=>['player-hp','boss-hp','time','combo','warning'].map(id=>document.getElementById(id).textContent))
    const hold=held=>page.evaluate(held=>{ window.holdFrame=held },held)
    for (const action of ['approach','chord','kick','pause']) for(const gap of [false,true]) {
      await hold(gap)
      await keys.press(runs.some(r=>r.channel===channel)?'r':'Enter')
      await keys.down('ArrowRight')
      await wait(action==='chord'||action==='kick'?544:320)
      await keys.up('ArrowRight')
      if(action==='approach')await keys.press('j')
      if(action==='chord'||action==='kick') {
        await keys.press('k')
        await wait(action==='chord'?48:112)
        await keys.press('j')
      }
      if(action==='pause') {
        await keys.press('p')
        await wait(1200)
        assert(await page.isVisible('#paused'))
        await keys.press('Enter')
        await keys.press('j')
      }
      await wait(144)
      await hold(false)
      await wait(256)
      const first=await sample()
      if (action==='approach'&&gap)await page.screenshot({path:`${dir}/${channel}-gap.jpg`,quality:92})
      await wait(1552)
      const later=await sample()
      const result={channel,action,gap,first,later}
      runs.push(result)
      console.log(JSON.stringify(result))
      await keys.press('p')
    }
  } finally {await browser.close()}
}
await writeFile(`${dir}/samples.json`,JSON.stringify({base,runs},null,2)+'\n')
for(let i=0;i<runs.length;i+=2) {
  const {first,later,action}=runs[i]
  if(action==='approach'||action==='pause')assert.equal(first[1],'1188 / 1200')
  if(action==='chord')assert.equal(first[0],'95 / 100')
  if(action==='kick')assert.equal(first[0],'100 / 100')
  assert.deepEqual(runs[i+1].first,first)
  assert.deepEqual(runs[i+1].later,later)
}
