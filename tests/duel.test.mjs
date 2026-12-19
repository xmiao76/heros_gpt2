import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Clock, Duel, neutral } from '../src/duel.ts'

function start(gap = 320) {
  const d = new Duel()
  d.restart()
  d.boss.x = d.player.x + gap
  return d
}
const step = (d, changes = {}) => d.step({ ...neutral, ...changes })
const run = (d, n) => { for(let i = 0; i < n; i++) d.step() }
const strike = { strike: true }
const burst = { strike: true, jump: true, dash: 1 }

// Test the same input timeline at rates that do and do not divide 60.
export function simulate(hz) {
  const d = new Duel(), clock = new Clock(), rows = []
  d.restart()
  for (let i = 0; i < 4 * hz; i++) clock.advance(1000 / hz, () => {
    const t = d.tick
    step(d, { x:t < 18 ? 1 : 0, strike: [18,43,79,115].includes(t) })
    const {player:p, boss:b} = d
    rows.push([d.tick, p.x, p.action, p.age, p.hp, b.action, b.age, b.hp, d.combo])
  })
  return rows
}
test('60 Hz tick states are identical across 24, 30, 60, 75, 120, 144 Hz', () => {
  const reference = simulate(60)
  assert.equal(reference.length,240)
  for (const hz of [24,30,75,120,144]) assert.deepEqual(simulate(hz), reference)
  assert.deepEqual(reference.filter((s,i)=>i && reference[i-1][7]!==s[7]).map(s=>[s[0], s[3], s[5], s[8]]),
    [[36,17,'hit',1],[72,17,'hit',2],[108,17,'hit',3],[144,17,'down',4]])
})
test('chains only on confirmation, up to four, even if J continues', () => {
  const d = start()
  for(let i=0;i<144;i++) step(d, strike)
  assert.deepEqual([d.bestCombo,d.combo,d.boss.hp,d.boss.action], [4,4,1152,'down'])
  d.step()
  assert.equal(d.player.action,'idle')
  assert.equal(d.combo,0)
  for(const cause of ['guard','miss','interrupt']) {
    const d = start()
    step(d, strike); run(d,20); step(d,strike); run(d,15)
    assert.equal(d.combo,1)
    if(cause==='guard') d.boss.enter('guard')
    if(cause==='miss') d.boss.y+=46
    if(cause==='interrupt') {
      d.boss.x=d.player.x+150
      d.boss.enter('rush');d.boss.age=38
    }
    run(d,17)
    assert.equal(d.combo,0,cause)
    if(cause==='guard') assert.deepEqual(d.cues,['block'])
    step(d,strike);run(d,20)
    assert.equal(d.boss.hp,1188,cause)
    assert.notEqual(d.player.action,'cut',cause)
  }
})
test('wrong side, just outside blade, depth and jump height are independent',()=>{
  for(const [gap,depth,height,hit] of [[-1,0,0,false],[361,45,80,true],[362,0,0,false],[270,46,46,false],[270,0,81,false]]) {
    const d=start(gap)
    d.boss.y+=depth;d.boss.z=height
    step(d,strike);run(d,16);assert.equal(d.boss.hp,1200)
    d.step();assert.equal(d.boss.hp,hit?1188:1200)
  }
  const left=start(-220);step(left,{...strike,x:-1});run(left,17);assert.equal(left.boss.hp,1188)
})
test('Dragon Burst wins simultaneous inputs; cost once only on hit and never lethal',()=>{
  for (const [gap,guard,hp,cost] of [[220,false,100,5],[-220,false,1,0],[200,false,4,3],[200,true,50,0],[290,false,30,0]]) {
    const d=start(gap)
    if(guard)d.boss.enter('guard')
    d.player.hp=hp
    step(d,burst);assert.equal(d.player.action,'burst')
    run(d,gap < 0 ? 13 : 19);assert.equal(d.player.hp,hp);assert.equal(d.boss.hp,1200)
    d.step();assert.equal(d.player.hp,hp-cost)
    run(d,30);assert.equal(d.player.hp,hp-cost)
    assert.equal(d.boss.hp,!guard&&gap<=285?1170:1200)
  }
})
test('dash and shoulder commitment, single contact, jump momentum and one kick',()=>{
  for (const dir of [1,-1]) {
    const d=start(dir*300)
    step(d,{dash:dir});run(d,4);assert.equal(d.player.x,435+dir*50)
    step(d,strike);assert.equal(d.player.action,'shoulder')
    run(d,13);assert.equal(d.boss.hp,1181)
    run(d,20);assert.equal(d.boss.hp,1181)
  }
  for(const x of [0,1]) {
    const d=start(160);step(d,{jump:true,x});run(d,9);step(d,strike)
    assert.equal(d.player.action,'kick');run(d,5);assert.equal(d.boss.hp,1200)
    d.step();assert.equal(d.boss.hp,1184)
    run(d,30);assert.equal(d.player.z,0);assert.equal(d.player.action,'idle')
    assert.equal(d.player.x>435,!!x);assert.equal(d.boss.hp,1184)
  }
})
test('rush misses the apex, different lane, protected burst and knocked-down target',()=>{
  for(const why of ['apex','depth','burst','down','normal']) {
    const d=start(160)
    if(why==='apex'){step(d,{jump:true});run(d,21)}
    if(why==='depth') d.player.y+=46
    if(why==='down') d.player.enter('down')
    d.boss.enter('rush');d.boss.age=38
    step(d,why==='burst'?burst:{})
    assert.equal(d.player.hp,why==='normal'?88:100,why)
    if(why==='normal') {
      assert.equal(d.boss.connected,true)
      d.player.enter('idle');d.boss.x=d.player.x+150;d.step();assert.equal(d.player.hp,88)
    }
  }
})
test('both wake with temporary, not permanent protection',()=>{
  for(const target of ['boss','player']) {
    const d=start(150), f=d[target]
    f.enter('down');f.age=63
    const threaten=()=>{
      if(target==='boss'){d.player.enter('cut');d.player.age=16}
      else {d.boss.enter('rush');d.boss.age=38;d.boss.x=d.player.x+150}
    }
    threaten();d.step();assert.equal(f.hp,f.max)
    assert.equal(f.action,'idle');assert.equal(f.protected,true)
    d.boss.enter('idle');d.player.enter('idle');run(d,22)
    assert.equal(f.protected,false)
    threaten();d.step();assert.equal(f.hp,f.max-12)
  }
})
test('same-tick contacts resolve as one transaction, freeze and retry completely',()=>{
  for(const [p,b,result] of [[12,12,'draw'],[13,12,'victory'],[12,13,'defeat']]) {
    const d=start(150)
    d.player.hp=p;d.player.enter('cut');d.player.age=16
    d.boss.hp=b;d.boss.enter('rush');d.boss.age=38
    d.step();assert.equal(d.mode,result)
    assert.deepEqual([d.player.hp,d.boss.hp],[p-12,b-12])
    const end=structuredClone(d);run(d,500);assert.deepEqual(structuredClone(d),end)
    d.restart();assert.deepEqual(d,start(410))
  }
})
test('opening and pause never run the duel',()=>{
  const d=new Duel();step(d,strike);assert.equal(d.tick,0)
  d.restart();step(d,strike);d.mode='paused';run(d,20)
  assert.equal(d.tick,1);assert.equal(d.player.age,0)
})
