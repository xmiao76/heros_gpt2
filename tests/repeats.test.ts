import test from 'node:test'
import assert from 'node:assert/strict'
import { Duel, bossMoves } from '../src/duel'
test('a canceled warning cannot reset consecutive move history',()=>{
 for(const reverse of [false,true]){
  const d=new Duel(reverse), moves:string[]=[]
  for(let t=1;t<=510;t++){
   d.step(new Set(t===419||t===457?['KeyJ']:[]))
   if(!d.boss.age && d.boss.action in bossMoves)moves.push(d.boss.action)
  }
  assert.deepEqual(moves.slice(0,4),['swing','guard','rush','rush'])
  assert.equal(moves.length,5)
  assert.notEqual(moves[4],'rush')
 }
})
