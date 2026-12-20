import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const dir='verification/g3'
await mkdir(dir,{recursive:true})
const before=process.argv.includes('--before')
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(`http://127.0.0.1:${before?43817:43816}`)
  const until=fn=>page.waitForFunction(fn,undefined,{timeout:7000})
  await until(()=>window.duel)
  await page.keyboard.press('Enter')
  await until(()=>duel.tick>=121)
  await page.screenshot({path:`${dir}/${before?'before':'swing'}.png`})
  if(!before){
    // PNG encoding can itself take longer than a warning. React to a fresh
    // threat, not to the completion of the screenshot.
    await page.keyboard.press('p');await page.keyboard.press('r')
    await until(()=>duel.boss.action==='swing')
    assert.equal(await page.textContent('#warning'),'Broad Swing')
    await page.keyboard.down('s')
    await until(()=>duel.player.y>540)
    await page.keyboard.up('s')
    await until(()=>duel.boss.age>=50)
    assert.equal(await page.evaluate(()=>duel.player.hp),100)
    await page.evaluate(()=>{
      duel.restart();duel.boss.hp=720;duel.boss.x=565;duel.boss.enter('grab')
      window.grappleTrace=[]
      function sample(){
        const {tick,phase,player:p,boss:b}=duel
        grappleTrace.push([tick,phase,b.action,b.age,p.action,p.age,p.hp,Math.round(p.x),Math.round(p.z)])
        if(tick<112)requestAnimationFrame(sample)
      }
      sample()
    })
    await until(()=>duel.player.action==='thrown')
    await page.screenshot({path:`${dir}/flight.png`})
    await until(()=>duel.tick>115)
    const trace=await page.evaluate(()=>window.grappleTrace)
    await writeFile(`${dir}/throw.csv`,['tick,phase,boss,age,player,age,hp,x,z',...trace.map(row=>row.join(','))].join('\n')+'\n')
    assert.equal(trace.at(-1)[6],84)
    assert(trace.every(r=>r[0]<76?r[6]===100:r[6]===84))
    await page.evaluate(()=>{duel.restart();duel.boss.hp=360;duel.boss.x=675})
    await until(()=>duel.boss.action==='spin')
    assert.equal(await page.textContent('#warning'),'Spinning Breakaway')
    await page.keyboard.down('s')
    await page.screenshot({path:`${dir}/spin.png`})
    await until(()=>duel.player.y>=550);await page.keyboard.up('s')
    await until(()=>duel.boss.age>55);assert.equal(await page.evaluate(()=>duel.player.hp),100)
  }
  assert.deepEqual(errors,[])
  console.log('Verified '+(before?'prior fight':'swing escape, throw and spin escape'))
}finally{await browser.close()}
