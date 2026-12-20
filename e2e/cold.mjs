// Immediate wall-clock input on a new browser process. No virtual time,
// compositor interception, state writes or screenshots before the strike.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const base = process.env.GAME_URL || 'http://127.0.0.1:4173/'
const dir = process.env.GAP_DIR || '.work/gap'
await mkdir(dir, {recursive:true})
const runs=[]
for(const channel of ['chrome','msedge']) for(let i=0;i<2;i++) {
  const browser=await chromium.launch({channel})
  try {
    const page=await browser.newPage({viewport:{width:1280,height:720}})
    await page.addInitScript(()=>{
      const edges=[]
      window.startup={edges, firstRenderMs:null}
      let start
      for(const type of ['keydown','keyup'])addEventListener(type,e=>{
        if(!edges.length) {
          start=performance.now()
          requestAnimationFrame(()=>{window.startup.firstRenderMs=Math.round(performance.now()-start)})
        }
        edges.push([type,e.code,Math.round(performance.now()-start)])
      })
    })
    await page.goto(base)
    await page.waitForFunction(()=>!document.querySelector('#hud').hidden && document.querySelector('#hud').style.opacity==='')
    await page.keyboard.press('Enter')
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(315)
    await page.keyboard.up('ArrowRight')
    await page.keyboard.press('j')
    await page.waitForTimeout(2300)
    const result={channel, version:browser.version(),...await page.evaluate(()=>window.startup),
      hp:await page.textContent('#player-hp'),boss:await page.textContent('#boss-hp')}
    console.log(result)
    runs.push(result)
  } finally {await browser.close()}
}
await writeFile(`${dir}/cold.json`,JSON.stringify({base,runs},null,2)+'\n')
for(const r of runs)assert.deepEqual([r.hp,r.boss],['88 / 100','1188 / 1200'])
