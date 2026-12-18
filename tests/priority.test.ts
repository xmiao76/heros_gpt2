import test from 'node:test'
import assert from 'node:assert/strict'
import { Duel } from '../src/duel'

test('J+K queues Burst instead of a chain strike; pause clears it', () => {
  for (const clear of [false,true]) {
    const d = new Duel()
    for(let n=1;n<=99;n++) {
      d.step(new Set(n<=40?['KeyD']:n===41?['KeyJ']:n===62?['KeyJ','KeyK']:[]))
      if(clear && n===62) d.clearInput()
    }
    assert.equal(d.player.action,clear?'idle':'burst')
    assert.equal(d.boss.hp,990)
  }
})
