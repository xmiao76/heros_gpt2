import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, statSync} from 'node:fs'
import {clips, pose} from '../src/poses.ts'
import {Duel, neutral} from '../src/duel.ts'

const timelines = new Map(clips.map(key=>[key, JSON.parse(readFileSync(`public/art/${key}.json`))]))
test('each playable clip has a complete local timeline, archived video and inspection sheet',()=>{
  for(const [key,clip] of timelines) {
    for(const file of [`public/art/${key}.webp`,`production-archive/clips/${key}.mp4`,`production-archive/sheets/${key}.jpg`]) {
      assert(statSync(file).size>1000, file)
    }
    let tick=0
    for(const f of clip.frames) {
      assert.equal(f.at,tick,key)
      assert(Number.isInteger(f.hold) && f.hold>0, key)
      assert(Number.isInteger(f.source) && f.source>=0 && f.source<96, key)
      assert(f.w>0 && f.h>0 && f.x>0 && f.y>0 && Number.isFinite(f.px+f.py),key)
      tick+=f.hold
    }
    assert.equal(clip.duration,tick,key)
    for(const [name,event] of Object.entries(clip.events)) {
      assert(event>=0 && (event<tick || name==='land' && event===tick),key)
    }
  }
})

test('Guard uses the brace up to the first punishable tick, then lowers it',()=>{
  const clip=timelines.get('lu-guard')
  assert.equal(clip.duration,76)
  assert.equal(clip.events.exposed,50)
  for(const age of [49,50]) {
    const d=new Duel(); d.restart()
    const b=d.boss
    b.enter('guard'); b.x=d.player.x+200; b.age=age-1
    d.player.enter('cut'); d.player.age=16
    assert.deepEqual(pose(b,false,d,0),['lu-guard',age-1])
    d.step()
    assert.deepEqual(d.cues,[age<clip.events.exposed ? 'block':'hit'])
    assert.deepEqual(pose(b,false,d,0), age===49 ? ['lu-guard',49] : ['lu-hit',0])
  }
})

test('Broad Swing plays the full standing recoil, not the knockdown track',()=>{
  const d=new Duel(); d.restart(); d.boss.x=d.player.x+250; d.boss.enter('swing')
  for(let i=0;i<38;i++)d.step()
  for(let age=0;age<timelines.get('guan-hit').duration;age++) {
    assert.equal(d.player.hp,90)
    assert.deepEqual(pose(d.player,true,d,0),['guan-hit',age]); d.step()
  }
  assert.equal(d.tick,62)
  assert.equal(d.player.action,'idle')
})

test('only a surviving fighter salutes, after follow-through and through the final hold',()=>{
  for (const [hp,bossHp] of [[10,12],[100,12],[10,1200]]) {
    const d=new Duel();d.restart();d.player.hp=hp;d.boss.hp=bossHp
    d.boss.x=d.player.x+250;d.boss.enter('swing');d.boss.age=37;d.player.enter('cut');d.player.age=16
    d.step()
    for (const [f,name] of [[d.player,'guan'],[d.boss,'lu']]) {
      assert.notEqual(pose(f,f===d.player,d,31)[0],`${name}-win`)
      for (const finish of [32,140]) {
        const [key,tick]=pose(f,f===d.player,d,finish)
        assert.equal(key,`${name}-${f.hp?'win':'down'}`)
        assert.equal(tick,f.hp ? finish-32 : 24)
        assert(tick<timelines.get(key).duration)
      }
    }
  }
})

test('rotation markers agree with mirrored, one-sided damage arcs and a single contact',()=>{
  for(const action of ['burst','spin']) for(const face of [-1,1]) for(const rear of [true,false]) {
    const key=action==='burst'?'guan-burst':'lu-spin'
    const e=timelines.get(key).events
    const start=rear?e.contactRear:e.contactFront, end=rear?e.rearEnd:e.frontEnd
    for(let age=1;age<=end+1;age++) {
      const d=new Duel();d.restart()
      const [actor,victim]=action==='burst'?[d.player,d.boss]:[d.boss,d.player]
      actor.face=face;actor.enter(action);actor.age=age-1;actor.x=640
      victim.x=640+face*(rear?-285:285)
      d.step()
      const hit=age>=start && age<=end
      assert.equal(victim.hp<victim.max,hit,`${key} ${face} rear=${rear} age=${age}`)
      if(!hit)continue
      const hp=victim.hp
      victim.enter('idle');victim.x=640+face*(rear?285:-285)
      for(let i=0;i<20;i++)d.step()
      assert.equal(victim.hp,hp)
    }
  }
})

test('jump interrupts retain height until landing and freeze combat on lethal contact',()=>{
  for(const [move,start,tick,damage,fall] of [['spin',17,40,15,20],['swing',26,38,10,15]]) {
    for(const lethal of [false,true]) {
      const d=new Duel();d.restart()
      const p=d.player, b=d.boss
      b.hp=360;b.x=p.x+250;b.enter(move)
      if(lethal)p.hp=damage
      while(d.tick<tick-1)d.step({...neutral,jump:d.tick+1===start})
      const z=p.z,hp=p.hp
      assert(z>65);d.step()
      assert(Math.abs(p.z-z)<5);assert.equal(p.hp,hp-damage)
      assert.equal(d.mode,lethal?'defeat':'fight')
      if(lethal) {
        const end=structuredClone(d)
        for(let i=0;i<80;i++)d.step()
        assert.deepEqual(structuredClone(d),end)
        assert.deepEqual(pose(p,true,d,24),['guan-down',24])
        d.restart();assert.equal(d.player.z,0);assert.equal(d.player.fallFrom,0)
      } else {
        for(let i=1;i<=fall;i++) {
          const prev=p.z;d.step();assert.equal(p.hp,hp-damage)
          assert(prev>p.z && prev-p.z<11);assert.equal(p.z>0,i<fall)
        }
        for(let i=fall;i<64;i++)d.step()
        assert.equal(p.action,'idle');assert.equal(p.protected,move==='spin')
      }
    }
  }
})

test('jump kick reaches the leading helmet edge but not beyond, in both directions',()=>{
  for(const dir of [-1,1]) for(const gap of [186,187]) {
    const d=new Duel();d.restart();const p=d.player,b=d.boss
    p.face=dir;b.x=p.x+dir*gap;b.face=-dir
    d.step({...neutral,jump:true})
    for(let t=0;t<17;t++)d.step()
    d.step({...neutral,strike:true})
    for(let i=1;i<=22;i++) {
      d.step();assert.equal(b.hp,gap===186 && i>=6 ? 1184 : 1200)
    }
  }
})

test('throw poses follow the grip, release and landing markers, including at KO',()=>{
  const d=new Duel();d.restart();d.boss.x=d.player.x+128;d.boss.enter('grab');d.player.hp=16
  const clip=timelines.get('lu-grab')
  for(const [event,name] of [['grab','held'],['release','thrown'],['landing','down']]) {
    while(d.mode==='fight' && d.tick<clip.events[event])d.step()
    assert.equal(d.player.action,name)
    assert.deepEqual(pose(d.boss,false,d,0),['lu-grab',clip.events[event]])
    assert.equal(d.player.hp,event==='landing'?0:16)
  }
  assert.deepEqual(pose(d.player,true,d,0),['guan-down',20])
  assert.deepEqual(pose(d.player,true,d,48),['guan-down',24])
  assert.deepEqual(pose(d.boss,false,d,80),['lu-win',48])
})
