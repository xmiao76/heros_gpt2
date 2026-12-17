import {writeFileSync, mkdirSync} from 'node:fs';
import {Exchange} from '../src/exchange.ts';

// A repeatable, stock-health input driver, not human play or a gameplay API.
const summaries = [];
for (const strategy of [0,1,2]) {
  const g = new Exchange();
  const held = new Set();
  const key = (code) => { g.key(code,true); g.key(code,false); };
  const set = (keys) => {
    for (const code of held) if (!keys.includes(code)) { g.key(code,false); held.delete(code); }
    for (const code of keys) if (!held.has(code)) { g.key(code,true); held.add(code); }
  };
  key('Enter');
  const phases = [], bosses = new Set();
  let lastPhase = 1, minHp = 100;
  for (let i=0;i<24000 && g.mode==='fight';i++) {
    const p = g.player, b = g.boss;
    const dx=b.x-p.x, dy=b.y-p.y;
    const look=dx>0?'KeyD':'KeyA';
    const away=dy>=0?'KeyW':'KeyS';
    const inward=dy>=0?'KeyS':'KeyW';
    const threat=g.warning && g.warning!=='Lü Bu is recovering' && b.actionName!=='guard' && !g.warning.startsWith('Guard');
    let next=[];
    const blocked=b.guarding || b.down || b.protection;
    if (threat) {
      next=[p.y<461?'KeyS':p.y>583?'KeyW':away];
      if (Math.abs(dy)<24 && p.pose==='action' && strategy===2) next=[];
    } else if (!p.stun && !p.down && !p.actionName) {
      if (Math.abs(dx)>(strategy===0?145:155) || p.facing!==Math.sign(dx)) next.push(look);
      if (Math.abs(dy)>14) next.push(inward);
      if (!next.length && !blocked && i%(strategy+2)===0) key('KeyJ');
    }
    if (p.actionName==='strike' && !threat && !blocked && g.combo>0 && i%7===0) key('KeyJ');
    set(next);
    g.tick();
    minHp=Math.min(minHp,p.hp);
    if (g.phase!==lastPhase) { lastPhase=g.phase; phases.push({phase:lastPhase,tick:g.ticks}); }
    for (const e of g.events.slice(-4)) if (e.actor==='lu' && e.kind==='windup') bosses.add(e.move);
  }
  summaries.push({strategy, result:g.mode, ticks:g.ticks, seconds:g.ticks/60, health:[g.player.hp,g.boss.hp], minHp, phases, bosses:[...bosses], bestCombo:g.bestCombo});
}
console.log(JSON.stringify(summaries,null,2));
mkdirSync('artifacts/g3',{recursive:true});
writeFileSync('artifacts/g3/pacing.json', JSON.stringify({method:'Scripted real controller calls, stock HP, automated; no human timing claimed.',summaries},null,2));
