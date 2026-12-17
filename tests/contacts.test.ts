import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Exchange } from '../src/exchange.ts';
import { attackDuration, findsContact, lastActiveTick, sampleAttack, sweptOverlap } from '../src/contacts.ts';
import type { AttackMove } from '../src/contacts.ts';

const moves: AttackMove[] = ['strike','rush','shoulder','kick','burst','swing','spin','grab'];
const run = (game: Exchange, n: number) => { for (let i = 0; i < n; i++) game.tick(); };
const tap = (game: Exchange, key: string) => { game.key(key, true); game.key(key, false); };
const contactKinds = ['hit','miss','blocked'];
const contact = (game: Exchange, actor: 'guan' | 'lu') => game.events.filter(e => e.actor === actor && contactKinds.includes(e.kind));

function assertSingleDamageOnContact(game: Exchange, actor: 'guan' | 'lu') {
  const [hit] = contact(game, actor);
  assert.deepEqual(contact(game, actor).map(e => e.kind), ['hit']);
  assert.deepEqual(game.events.filter(e => e.actor === actor && e.kind === 'damage'), [
    {...hit, kind:'damage', hp:actor === 'guan' ? game.boss.hp : game.player.hp},
  ]);
}

test('every attack tick points to a real final atlas cel', () => {
  const atlases = new Map<string, Record<string, unknown>>();
  for (const move of moves) {
    assert.equal(sampleAttack(move, -1), undefined);
    assert.equal(sampleAttack(move, attackDuration(move)), undefined);
    for (let elapsed = 0; elapsed < attackDuration(move); elapsed++) {
      const cel = sampleAttack(move, elapsed);
      assert.ok(cel, `${move} at ${elapsed} lacks a renderer pose`);
      if (!atlases.has(cel.atlas)) {
        const json = new URL(`../public/art/${cel.atlas}.json`, import.meta.url);
        atlases.set(cel.atlas, JSON.parse(readFileSync(json, 'utf8')).frames);
      }
      assert.ok(atlases.get(cel.atlas)![cel.frame], `${move}: missing ${cel.atlas}/${cel.frame}`);
      assert.equal(cel.regions.length > 0 && elapsed > lastActiveTick(move), false);
    }
    assert.ok(sampleAttack(move, lastActiveTick(move))?.regions.length);
  }
});

test('stationary J hits at former 206 gap in both directions, but misses at the new stock spawn', () => {
  for (const facing of [1,-1] as const) {
    const game = new Exchange(); game.restart();
    game.player.facing = facing;
    game.boss.x = game.player.x + 206 * facing;
    game.boss.facing = -facing;
    tap(game, 'KeyJ'); run(game, 22);
    assert.deepEqual(contact(game, 'guan'), []);
    game.tick();
    const hit = contact(game, 'guan')[0];
    assert.equal(hit.cel, 'action-07');
    assert.equal(hit.tick, game.ticks);
    assert.deepEqual(game.player.attackFrame, {atlas:hit.atlas, frame:hit.cel});
    run(game, 45);
    assertSingleDamageOnContact(game, 'guan');
  }
  const game = new Exchange(); game.restart();
  assert.equal(game.boss.x - game.player.x, 276);
  tap(game, 'KeyJ'); run(game, 60);
  const windup = game.events.find(e => e.actor === 'guan' && e.kind === 'windup')!;
  assert.deepEqual(contact(game, 'guan').map(e => [e.kind,e.tick]), [['miss',windup.tick + lastActiveTick('strike')]]);
  assert.equal(game.boss.hp, game.boss.maxHp);
});

test('Rolling Rush damages on its first intersecting cel at the former 206 gap', () => {
  const game = new Exchange(); game.restart();
  game.boss.x = game.player.x + 206;
  run(game, 209);
  assert.equal(game.player.hp, game.player.maxHp);
  assert.deepEqual(contact(game, 'lu'), []);
  game.tick();
  const [hit] = contact(game, 'lu');
  assert.deepEqual([hit.tick,hit.cel,hit.distance], [210,'action-11',191]);
  assert.deepEqual(game.boss.attackFrame, {atlas:hit.atlas, frame:hit.cel});
  run(game, 55);
  assertSingleDamageOnContact(game, 'lu');
});

test('Burst rear hit is limited by rear artwork, not the much longer forward extension', () => {
  for (const facing of [1,-1] as const) {
    for (const [gap, kind] of [[-190,'miss'],[-130,'hit'],[190,'hit']] as const) {
      const game = new Exchange(); game.restart();
      game.player.facing = facing;
      game.boss.facing = gap < 0 ? facing : -facing;
      game.boss.x = game.player.x + facing * gap;
      tap(game,'KeyJ'); tap(game,'KeyK'); run(game, 60);
      assert.deepEqual(contact(game,'guan').map(e => [e.kind,e.distance]), [[kind,gap]], `facing=${facing}, gap=${gap}`);
      assert.equal(game.player.hp, kind === 'hit' ? 95 : 100);
      if (kind === 'hit') assertSingleDamageOnContact(game,'guan');
      else assert.equal(game.boss.hp, game.boss.maxHp);
    }
  }
});

test('sweep catches crossings between endpoints, never joins a lane/height overlap at different times', () => {
  assert.equal(sweptOverlap([-20,50], [50,-20]), true);
  assert.equal(sweptOverlap([-80,20], [20,-80]), false);
  const source = {x:500,y:534,z:0,facing:1 as const};
  const below = {x:690,y:481,z:0,facing:-1 as const};
  const above = {...below,y:586};
  assert.equal(findsContact('strike', 22, source, below, source, below), false);
  assert.equal(findsContact('strike', 22, source, above, source, above), false);
  assert.equal(findsContact('strike', 22, source, above, source, below), true);
  assert.equal(findsContact('strike', 18, source, above, source, below), false, 'no sweep through inactive preceding cel');
});
