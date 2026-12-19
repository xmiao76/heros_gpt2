import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, statSync} from 'node:fs'
import {clips, pose} from '../src/poses.ts'
import {Duel} from '../src/duel.ts'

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
  assert.deepEqual(pose(d.boss,false,d,80),['lu-swing',14])
})
