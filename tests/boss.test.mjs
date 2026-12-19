import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Duel, neutral } from '../src/duel.ts'
import { Controls, Records } from '../src/controls.ts'

test('same-tick interruption does not reset the visible move streak',()=>{
  const d=new Duel(), controls=new Controls(), records=new Records()
  const keys=[['Enter',0,1],['KeyA',448,449],['KeyJ',450,451],['KeyD',613,641],['KeyJ',649,650]]
  const visible=[]
  for(let t=0;t<760;t++) {
    for(const [key,press,release] of keys) {
      if(t===press)controls.down(key,d,records)
      if(t===release)controls.up(key)
    }
    d.step(controls.read(t))
    if(d.tick===670)assert.equal(d.boss.action,'hit')
    if(!d.boss.age && ['swing','rush','guard','spin','grab'].includes(d.boss.action)) visible.push([d.tick,d.boss.action])
  }
  assert.deepEqual(visible,[[120,'swing'],[236,'guard'],[344,'rush'],[509,'rush'],[708,'guard']])
  assert.deepEqual(d.history,visible.map(row=>row[1]))
})

const fresh = (hp=1200) => {
  const d = new Duel()
  d.restart(); d.boss.hp=hp
  return d
}
const advance = (d,n,input={}) => {for(let i=0;i<n;i++)d.step({...neutral,...input})}
function warning(move, gap=125) {
  const d=fresh(360)
  d.boss.enter(move)
  d.boss.x=d.player.x+gap
  return d
}

test('phase thresholds fire once, including the contact tick, with no stoppage',()=>{
  const d=fresh(721)
  d.step();assert.equal(d.phase,1)
  for(const [limit,phase] of [[720,2],[360,3]]) {
    d.boss.hp=limit+1;d.step();assert.equal(d.phase,phase-1)
    d.boss.hp=limit+12;d.boss.x=d.player.x+240
    d.player.enter('cut');d.player.age=16
    d.step();assert.equal(d.boss.hp,limit);assert.equal(d.phase,phase)
    assert.equal(d.transitions.at(-1),d.tick)
    advance(d,10);assert.equal(d.transitions.length,phase-1)
    assert.equal(d.player.age,27);assert.equal(d.mode,'fight')
  }
  d.restart();assert.deepEqual(d.transitions,[]);assert.deepEqual(d.history,[])
})

test('natural fights retain moves, introduce grab and spin, close faster, never triple',()=>{
  const opened=[]
  for(const [hp,moves] of [[1200,['swing','guard','rush']],[720,['swing','guard','rush','grab']],[360,['swing','guard','rush','grab','spin']]]) {
    const d=fresh(hp),starts=[]
    let approach=false
    for(let t=0;t<4000 && d.mode==='fight';t++) {
      d.step()
      const b=d.boss
      if(b.action==='walk')approach=true
      if(b.age===0 && moves.includes(b.action)) {
        if(!starts.length)opened.push(d.tick)
        starts.push(b.action)
        assert(Math.abs(b.y-d.player.y)<18)
      }
    }
    assert(approach);assert.equal(d.mode,'defeat')
    assert.deepEqual(starts,d.history)
    assert.deepEqual(new Set(starts),new Set(moves))
    assert(starts.every((m,i)=>m!==starts[i-1]||m!==starts[i-2]))
    const frozen=structuredClone(d);advance(d,100);assert.deepEqual(structuredClone(d),frozen)
  }
  assert(opened[2]<opened[1])
  const d=fresh()
  for(let i=0;i<4;i++) {d.boss.enter('hit');d.boss.age=37;d.step()}
  assert.deepEqual(d.history,['rush','rush','guard','rush'])
})

test('corner warnings permit a 12-tick reaction before escaping even from the inside offset',()=>{
  for(const move of ['swing','rush','grab','spin'])for(const x of [200,1080])for(const y of [430,653]) {
    const d=warning(move), p=d.player,b=d.boss
    p.x=x;p.y=y
    const dir=y===430?1:-1
    b.face=x===200?-1:1;b.x=x-b.face*120;b.y=y+dir*17
    advance(d,12);advance(d,30,{y:dir});advance(d,36)
    assert.equal(p.hp,100,`${move} at ${x},${y}`)
    assert.equal(p.z,0);assert.notEqual(b.action,'throw')
    assert.equal(b.connected,false)
  }
})

test('committed rush does not turn or retarget when the player passes behind',()=>{
  const d=warning('rush',75), b=d.boss
  b.x=750;d.player.x=675
  advance(d,32,{x:1,y:1});assert(d.player.x>b.x)
  for(let i=0;i<75;i++) {
    const prev=b.x;d.step();assert.equal(b.face,-1);assert.equal(b.y,466);assert(b.x<=prev)
  }
  assert.equal(d.player.hp,100)
})

test('guard ends at 50; early interrupted warnings have no delayed hit',()=>{
  for(const age of [49,50]) {
    const d=warning('guard');d.boss.age=age-1;d.player.enter('cut');d.player.age=16;d.step()
    assert.equal(d.boss.hp,age===49?360:348);assert.equal(d.combo,age===49?0:1)
  }
  for(const move of ['swing','rush','grab','spin']) {
    const d=warning(move)
    d.step({...neutral,strike:true});advance(d,17)
    assert.equal(d.boss.action,'hit');assert.equal(d.boss.hp,348)
    advance(d,36);assert.equal(d.player.hp,100);assert.equal(d.boss.action,'hit')
  }
})

test('both active arcs deal one hit, spin covers the rear and leaves long recovery',()=>{
  for(const [move,age,damage] of [['swing',38,10],['spin',40,15],['spin',51,15]]) {
    const d=warning(move,age===51?-170:200)
    advance(d,age-1);assert.equal(d.player.hp,100)
    d.step();assert.equal(d.player.hp,100-damage)
    d.player.enter('idle');advance(d,18);assert.equal(d.player.hp,100-damage)
  }
  const d=warning('spin',220)
  advance(d,23,{y:1});advance(d,31);advance(d,23,{y:-1})
  d.step({...neutral,strike:true});advance(d,17)
  assert.equal(d.player.hp,100);assert.equal(d.boss.hp,348)
})

test('grab rejects aerial, protected, wrong lane, behind, over-range, and missed players',()=>{
  for(const skip of ['jump','burst','immunity','behind','lane','gap','down']) {
    const d=warning('grab',skip==='gap'?145:skip==='behind'?-10:120)
    advance(d,25)
    if(skip==='lane')d.player.y+=46
    if(skip==='immunity')d.player.immunity=15
    if(skip==='down')d.player.enter('down')
    d.step({...neutral,jump:skip==='jump',burst:skip==='burst'})
    advance(d,8)
    assert.notEqual(d.player.action,'held',skip);assert.notEqual(d.boss.action,'throw',skip)
  }
  const d=warning('grab',145)
  advance(d,34);const x=d.player.x;d.step({...neutral,x:1});assert(d.player.x>x)
  d.step({...neutral,strike:true});advance(d,17);assert.equal(d.boss.hp,348)
})

test('throw locks controls and releases at 18; damage once upon landing at 42, near either boundary',()=>{
  for(const [x,face,hp] of [[600,-1,100],[200,1,100],[1080,-1,16]]) {
    const d=warning('grab'),b=d.boss,p=d.player
    b.x=x;b.face=face;p.x=x+face*144;p.hp=hp
    advance(d,33);assert.equal(p.action,'idle');d.step()
    assert.equal(b.action,'throw');assert.equal(p.action,'held');assert.equal(p.hp,hp)
    for(let age=1;age<=41;age++) {
      d.step({...neutral,burst:true,x:1,jump:true})
      assert.equal(p.action,age<18?'held':'thrown');assert(p.z>0);assert.equal(p.hp,hp)
      assert(p.x>=200 && p.x<=1080)
    }
    d.step();assert.equal(p.z,0);assert.equal(p.hp,hp-16);assert.equal(p.action,'down')
    assert.equal(Math.abs(p.x-b.x),230)
    const landed=d.tick;advance(d,50);assert.equal(p.hp,hp-16)
    if(hp===16){assert.equal(d.mode,'defeat');assert.equal(d.tick,landed)}
  }
})
