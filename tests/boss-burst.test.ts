import test from 'node:test';
import assert from 'node:assert/strict';
import { Exchange } from '../src/exchange.ts';

test('Grab cannot interrupt Dragon Burst during its protected window', () => {
  const g = new Exchange(); g.restart();
  g.boss.hp = g.boss.maxHp * .6; g.player.x = g.boss.x - 82;
  for (let i = 0; i < 202; i++) g.tick();
  g.key('KeyJ', true); g.key('KeyK', true); g.key('KeyJ', false); g.key('KeyK', false);
  for (let i = 0; i < 65; i++) g.tick();
  assert.equal(g.player.hp, 95);
  assert.equal(g.events.filter(e => e.kind === 'miss' && e.move === 'grab').length, 1);
  assert.equal(g.events.filter(e => ['grabbed','released','throw-land'].includes(e.kind)).length, 0);
  assert.equal(g.events.filter(e => e.kind === 'damage' && e.move === 'burst').length, 1);
});
