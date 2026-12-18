import {chromium} from 'playwright'
import assert from 'node:assert/strict'
for(const channel of ['msedge','chrome']) {
  for(let i=0;i<3;i++) {
    const b = await chromium.launch({channel})
    try {
      const p = await b.newPage({viewport:{width:1280,height:720}})
      await p.goto('http://127.0.0.1:43816')
      await p.waitForFunction(()=>window.duel)
      await p.evaluate(()=>{
        window.deltas=[]
        window.addEventListener('keydown',e=>{if(e.code==='Enter') window.start=performance.now()})
        let last=performance.now()
        function sample(){
          const t=performance.now()
          deltas.push([duel.tick,duel.player.action,duel.boss.action,Math.round(t-last),Math.round(t-window.start)])
          last=t
          requestAnimationFrame(sample)
        }
        sample()
      })
      await p.keyboard.press('Enter')
      await p.keyboard.down('ArrowRight')
      await p.waitForFunction(()=>duel.player.x>=506)
      await p.keyboard.up('ArrowRight')
      await p.keyboard.press('j')
      await p.waitForFunction(()=>duel.boss.action==='rush'&&duel.boss.age>=110,null,{timeout:6500})
      const stats=await p.evaluate(()=>({
        opening:deltas.filter(r=>r[0]>0&&r[0]<=20).map(r=>[r[0],r[4]]),
        launch:deltas.find(r=>r[0]>0),
        slowest:Math.max(...deltas.map(r=>r[3])),
        impact:deltas.find(r=>r[2]==='hit'), hp:duel.player.hp
      }))
      console.log(JSON.stringify({channel,...stats}))
      assert(stats.launch[0] <= 5 && stats.launch[4] <= 90 && stats.impact[3] < 90 && stats.hp===88)
      await p.close()
    } finally {await b.close()}
  }
}
