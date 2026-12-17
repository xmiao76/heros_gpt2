import test from 'node:test';
import assert from 'node:assert/strict';
import { Exchange } from '../src/exchange.ts';

function run(game: Exchange, ticks: number) { for (let i = 0; i < ticks; i++) game.tick(); }
function press(game: Exchange, code: string) { game.key(code, true); game.key(code, false); }

test('two-way exchange: one confirmed player hit and one dodged rush', () => {
  for (const facing of [1, -1] as const) {
    const game = new Exchange();
    press(game, 'Enter');
    if (facing === -1) {
      game.key('KeyS', true); run(game, 25); game.key('KeyS', false);
      game.key('KeyD', true); run(game, 91); game.key('KeyD', false);
      game.key('KeyW', true); run(game, 23); game.key('KeyW', false);
    }
    const advance = facing === 1 ? 'KeyD' : 'KeyA';
    game.key(advance, true); run(game, 17); game.key(advance, false);
    assert.equal(game.player.facing, facing);
    press(game, 'KeyJ'); run(game, 46);
    assert.equal(game.boss.hp, game.boss.maxHp - 10);
    while (!game.events.some(e => e.actor === 'lu' && e.kind === 'windup') && game.ticks < 700) game.tick();
    assert.equal(game.boss.facing, -facing);
    game.key('KeyW', true); run(game, 80); game.key('KeyW', false);
    assert.equal(game.player.hp, game.player.maxHp);
    assert.deepEqual(game.events.filter(e => e.kind === 'hit' || e.kind === 'miss').map(e => [e.actor, e.kind]), [['guan', 'hit'], ['lu', 'miss']]);
  }
});

test('focus loss pauses the exchange and clears movement until a fresh key press', () => {
  const game = new Exchange();
  press(game, 'Enter');
  game.key('KeyD', true); run(game, 5);
  const { x } = game.player;
  const { ticks } = game;
  game.blur(); run(game, 15);
  assert.equal(game.mode, 'paused');
  assert.equal(game.ticks, ticks);
  press(game, 'Enter'); run(game, 4);
  assert.equal(game.mode, 'fight');
  assert.equal(game.player.x, x);
});
