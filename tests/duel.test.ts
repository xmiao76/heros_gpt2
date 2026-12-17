import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Exchange, TICK_MS } from '../src/exchange.ts';
import { FixedClock } from '../src/clock.ts';

const run = (game: Exchange, n = 1) => { for (let i = 0; i < n; i++) game.tick(); };
const press = (game: Exchange, key: string) => { game.key(key, true); game.key(key, false); };
const play = (gap = 140) => { const g = new Exchange(); g.restart(); g.player.x = g.boss.x - gap; return g; };
const events = (g: Exchange, kind: string) => g.events.filter(e => e.kind === kind);
const chord = (g: Exchange, first = 'KeyJ', second = 'KeyK', delay = 2) => {
  press(g, first); run(g, delay); press(g, second); run(g);
};

test('chord wins over both alternatives even if separated by a few ticks', () => {
  for (const order of [['KeyJ','KeyK'],['KeyK','KeyJ']]) {
    const g = play(); chord(g, ...order); run(g, 47);
    assert.equal(events(g, 'jump').length, 0);
    assert.deepEqual(events(g, 'windup').map(e => e.move), ['burst']);
    assert.equal(events(g,'damage').length, 1);
    assert.equal(events(g,'hit')[0].tick, events(g,'damage')[0].tick);
    assert.equal(g.player.hp, 95);
  }
});

test('Burst cost on hit only, with 1 HP floor; wake and guard block it', () => {
  for (const condition of ['hit','far','depth','height','guard','wake']) {
    const g = play(condition === 'far' ? 310 : 140); g.player.hp = 4;
    if (condition === 'depth') g.boss.y += 54;
    if (condition === 'height') g.boss.z = 260; // Elevated hurt volumes are clear of the blade.
    if (condition === 'guard') {
      // Reach a real guard window without taking damage from preceding moves.
      g.player.hp = 1000;
      while (!g.events.some(e => e.kind === 'windup' && e.move === 'guard') && g.ticks < 850) run(g);
      assert.ok(g.events.some(e => e.kind === 'windup' && e.move === 'guard'));
      run(g, 8); g.player.hp = 4;
    }
    if (condition === 'wake') g.boss.protection = 40;
    chord(g); run(g, 48);
    assert.equal(g.player.hp, condition === 'hit' ? 1 : 4, condition);
    assert.equal(events(g,'damage').filter(e => e.actor === 'guan').length, condition === 'hit' ? 1 : 0, condition);
    if (condition === 'wake' || condition === 'guard') assert.equal(events(g,'blocked').length, 1);
  }
});

test('dash leads to shoulder; stationary and moving jump produce one kick', () => {
  const g = play(220);
  press(g, 'KeyD'); run(g, 3); press(g, 'KeyD'); run(g, 4);
  assert.equal(g.player.pose, 'dash');
  press(g, 'KeyJ'); run(g, 32);
  assert.equal(events(g,'windup')[0].move, 'shoulder');
  assert.equal(events(g,'damage').length, 1);
  for (const moving of [false, true]) {
    const j = play(moving ? 185 : 127); const x = j.player.x; // Leave room for the extended boot after moving in.
    if (moving) j.key('ArrowRight', true);
    press(j, 'KeyK'); run(j, 8);
    assert.ok(j.player.z > 20);
    press(j, 'KeyJ'); run(j, 12); press(j,'KeyJ'); run(j, 26);
    assert.deepEqual(events(j,'windup').map(e => e.move), ['kick']);
    assert.equal(events(j,'damage').length, 1);
    assert.equal(events(j,'landing').length, 1);
    assert.equal(j.player.z, 0);
    assert.equal(j.player.x > x, moving);
  }
});

test('late jump kick cannot start or deal damage after landing', () => {
  for (const delay of [30, 40]) {
    const g = play(); run(g, 15); press(g, 'KeyK'); run(g, delay);
    assert.ok(g.player.z > 0);
    press(g, 'KeyJ'); run(g, 46);
    assert.equal(events(g, 'landing').length, 1);
    assert.equal(events(g, 'damage').length, 0);
    if (delay === 40) assert.equal(events(g, 'windup').length, 0);
  }
});

test('only four confirmed strikes chain, knocks down on fourth, miss or block resets', () => {
  const g = play();
  for (let hit = 1; hit <= 4; hit++) {
    press(g,'KeyJ'); run(g, 43);
    assert.equal(g.combo, hit);
    assert.equal(events(g,'damage').length, hit);
  }
  assert.ok(g.boss.down > 0);
  while (g.boss.down > 8) run(g);
  press(g,'KeyJ'); run(g, 45);
  assert.equal(events(g,'wake').length, 1);
  assert.equal(g.combo, 0);
  assert.equal(events(g,'blocked').length, 1);
  const m = play(); press(m,'KeyJ'); run(m, 43);
  m.boss.y += 60; press(m,'KeyJ'); run(m, 43);
  assert.equal(m.combo, 0); assert.equal(m.bestCombo, 1);
  assert.equal(events(m,'miss').length, 1);
});

test('same-tick double KO is a draw, timer and attacks stop, then clean retries', () => {
  const g = play(); g.player.hp = 3;
  run(g, 187); // Windup 182; strike cel 07 and rush cel 11 enter reach together.
  assert.equal(events(g, 'windup')[0].move, 'rush');
  g.boss.hp = 3;
  press(g, 'KeyJ'); run(g, 28);
  assert.equal(g.mode, 'draw');
  const contact = events(g,'damage');
  assert.equal(contact.length, 2); assert.equal(contact[0].tick, contact[1].tick);
  const tick = g.ticks;
  g.key('ArrowRight', true); run(g, 35);
  assert.equal(g.ticks, tick); assert.equal(events(g,'damage').length, 2);
  for (let retry = 0; retry < 3; retry++) {
    if (retry) { press(g,'KeyP'); press(g,'KeyR'); } else press(g,'Enter');
    assert.equal(g.mode, 'fight'); assert.deepEqual(g.events, []);
    assert.equal(g.ticks, 0); assert.equal(g.combo, 0);
    assert.equal(g.player.hp, g.player.maxHp); assert.equal(g.boss.hp, g.boss.maxHp);
    run(g, 10); assert.equal(g.player.x, 537);
  }
});

test('win, loss, fastest win, longest combo, and mute persistence; denied storage works', () => {
  let value: string | null = null;
  const storage = {getItem: () => value, setItem: (_: string, v: string) => {value = v;}};
  const g = new Exchange(storage); g.restart(); g.boss.hp = 3; g.player.x = 610;
  run(g,35); press(g,'KeyJ'); run(g,45); assert.equal(g.mode,'win');
  const slowest = g.records.fastestVictory!;
  assert.ok(slowest > 35); assert.equal(g.records.longestCombo, 1);
  press(g,'Enter'); g.boss.hp = 3; g.player.x = 610;
  press(g,'KeyJ'); run(g,45); assert.ok(g.records.fastestVictory! < slowest);
  press(g,'KeyM');
  assert.deepEqual(new Exchange(storage).records,g.records);
  const loss = play(); loss.player.hp = 4;
  run(loss, 230); assert.equal(loss.mode, 'loss');
  assert.equal(loss.records.fastestVictory, null);
  const deny = () => {throw new Error('disabled');};
  const blocked = new Exchange({getItem: deny, setItem: deny});
  press(blocked,'Enter'); press(blocked,'KeyM'); run(blocked, 10);
  assert.equal(blocked.muted, true); assert.equal(blocked.mode, 'fight');
});

test('equal scripted ticks and contact outcomes across 30, 59.94, 60, 144 Hz and jitter', () => {
  const trial = (durations: number[]) => {
    const clock = new FixedClock(); const g = play();
    const input = new Map([[2,'KeyJ'], [57,'KeyJ'], [105,'KeyJ'], [151,'KeyJ']]);
    let elapsed = 0;
    for (let i = 0; elapsed < 8_000 - 1e-6; i++) {
      const dt = Math.min(durations[i % durations.length], 8_000 - elapsed); elapsed += dt;
      clock.advance(dt, () => {
        const code = input.get(g.ticks + 1); if (code) press(g, code);
        if (g.ticks === 196) g.key('KeyW', true);
        if (g.ticks === 231) g.key('KeyW', false);
        run(g);
      });
    }
    return {tick: g.ticks, hp: [g.player.hp,g.boss.hp], events:g.events};
  };
  const baseline = trial([TICK_MS]);
  assert.equal(baseline.tick, 480);
  const trials = Object.fromEntries(Object.entries({'30': [1000/30], '59.94': [1000/59.94], '144': [1000/144], jitter: [9,28,1,18,29,4]}).map(([name, pattern]) => [name, trial(pattern)]));
  for (const actual of Object.values(trials)) assert.deepEqual(actual, baseline);
  if (process.env.DUEL_TICK_EVIDENCE) {
    mkdirSync(process.env.DUEL_TICK_EVIDENCE, {recursive: true});
    writeFileSync(join(process.env.DUEL_TICK_EVIDENCE, 'render-rate-traces.json'), JSON.stringify({'60': baseline, ...trials}, null, 2));
  }
});
