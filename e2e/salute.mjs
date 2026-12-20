// Dev build: rear Burst at both outward-facing edges of the arena.
import assert from 'node:assert/strict'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const stage=process.argv[2]
assert(['before','after'].includes(stage))
const dir=`verification/motion/corners/${stage}`
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const time=Date.UTC(2026,0,1)
  await page.clock.install({time})
  await page.goto('http://127.0.0.1:43816/')
  await page.waitForFunction(()=>window.duel)
  await page.clock.pauseAt(time+120000)
  const client=await page.context().newCDPSession(page)
  const {result}=await client.send('Runtime.evaluate',{expression:'window.Phaser.Game.prototype'})
  const {objects}=await client.send('Runtime.queryObjects',{prototypeObjectId:result.objectId})
  function measure(){
    const scene=this[0].scene.scenes[0], d=window.duel
    const {image}=scene.actors[0], key=image.texture.key
    const {source}=scene.cache.json.get(key).frames[Number(image.frame.name)]
    // Phaser getBounds uses unsigned display width even for mirrored sprites.
    const tip=image.x+(image.frame.width-image.displayOriginX)*image.scaleX
    return {tick:d.tick, mode:d.mode, p:d.player.hp, b:d.boss.hp, x:d.player.x, f:Math.floor(scene.finish),
      key,source, bottom:image.getBounds().bottom, margin:Math.min(tip,1280-tip)}
  }
  const sample=async()=>{
    const r=await client.send('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:measure.toString(),returnByValue:true})
    assert(!r.exceptionDetails,r.exceptionDetails?.exception?.description)
    return r.result.value
  }
  await page.keyboard.press('Enter')
  for(const face of [1,-1]){
    const side=face>0?'right':'left'
    await page.evaluate(face=>{
      const {player:p,boss:b}=window.duel
      p.x=640+440*face;b.x=p.x-260*face;p.face=b.face=face;p.y=b.y=466;b.hp=12
    },face)
    await page.keyboard.down('j'); await page.keyboard.press('k'); await page.keyboard.up('j')
    const rows=[]
    for(let i=0;i<200;i++) {
      await page.clock.runFor(16)
      const r=await sample()
      if(r.f<32 || rows.at(-1)?.f===r.f)continue
      assert.equal(r.f,32+rows.length)
      assert.deepEqual([r.tick,r.mode,r.p,r.b,r.x,r.key],[15,'victory',95,0,640+440*face,'guan-win'])
      rows.push(r)
      if(r.f===50 || r.f===140)await page.screenshot({path:`${dir}/${side}-${r.f}.jpg`,type:'jpeg',quality:94})
      if(r.f===140)break
    }
    assert.equal(rows.length,109)
    const min=Math.min(...rows.map(r=>r.margin))
    console.log(side,rows.length,'minimum margin',min,'vertical range',Math.min(...rows.map(r=>r.bottom)),Math.max(...rows.map(r=>r.bottom)))
    if(stage==='before') assert(min < -15)
    else {
      assert(min>=5)
      const old=JSON.parse(await readFile(`verification/motion/corners/before/${side}.json`))
      const state=({margin,...rest})=>rest
      assert.deepEqual(rows.map(state),old.map(state))
      const shifts=rows.map((r,i)=>r.margin-old[i].margin)
      assert(Math.max(...shifts)-Math.min(...shifts)<1)
    }
    await writeFile(`${dir}/${side}.json`,JSON.stringify(rows)+'\n')
    await page.keyboard.press('Enter')
    const r=await sample()
    assert.deepEqual([r.mode,r.tick,r.f,r.p,r.b],['fight',0,0,100,1200])
  }
}finally{await browser.close()}
