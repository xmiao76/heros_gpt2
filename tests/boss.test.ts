import test from 'node:test';
import assert from 'node:assert/strict';
import { Exchange, type DuelEvent } from '../src/exchange.ts';

type Phase = 1 | 2 | 3;
type BossMove = 'rush' | 'swing' | 'guard' | 'grab' | 'spin';
type Corner = {x: number; y: number};
const corners: Corner[] = [{x: 105, y: 435}, {x: 1175, y: 435}, {x: 105, y: 608}, {x: 1175, y: 608}];

const run = (g: Exchange, n: number) => { for (let i = 0; i < n; i++) g.tick(); };
const press = (g: Exchange, code: string) => { g.key(code, true); g.key(code, false); };
const lu = (g: Exchange, kind: string, after = -1, move?: BossMove) => g.events.filter(e =>
  e.actor === 'lu' && e.kind === kind && e.tick > after && (move === undefined || e.move === move));
const phaseEvents = (g: Exchange) => g.events.filter(e => e.kind === 'phase-2' || e.kind === 'phase-3');

function waitFor(g: Exchange, predicate: (e: DuelEvent) => boolean, since: number, description: string, limit = 900) {
  const first = () => g.events.find(e => e.tick > since && predicate(e));
  let event = first();
  for (let i = 0; !event && g.mode === 'fight' && i < limit; i++) {
    g.tick();
    event = first();
  }
  assert.ok(event, `${description} not observed after tick ${since}; phase=${g.phase}, mode=${g.mode}, last events=${JSON.stringify(g.events.slice(-5))}`);
  return event;
}

function play(phase: Phase = 1) {
  const g = new Exchange();
  press(g, 'Enter');
  if (phase !== 1) {
    g.boss.hp = g.boss.maxHp * (phase === 2 ? 0.6 : 0.3);
    g.tick();
    assert.equal(g.phase, phase);
  }
  return g;
}

// Fixtures control initial spacing only; boss choices, warnings, and hits come from tick().
function placePair(g: Exchange, gap = 82, corner?: Corner) {
  const player = corner ?? {x: 550, y: 534};
  const direction = player.x < 640 ? 1 : -1;
  Object.assign(g.player, player, {facing: direction});
  Object.assign(g.boss, {x: player.x + gap * direction, y: player.y, facing: -direction});
}

function nextWindup(g: Exchange) {
  return waitFor(g, e => e.actor === 'lu' && e.kind === 'windup', g.ticks, 'boss windup');
}

function waitForRecovery(g: Exchange, windup: DuelEvent) {
  return waitFor(g, e => e.actor === 'lu' && e.kind === 'recovered' && e.move === windup.move,
    windup.tick, `${windup.move} recovery`);
}

function skipMove(g: Exchange, windup: DuelEvent) {
  // Move out of the lane only for irrelevant attacks while arranging the next fixture.
  g.player.y = g.boss.y > 520 ? 435 : 608;
  return waitForRecovery(g, windup);
}

function seekMove(g: Exchange, move: BossMove, corner?: Corner) {
  for (let attempts = 0; attempts < 15; attempts++) {
    placePair(g, move === 'rush' ? 135 : 82, corner);
    const windup = nextWindup(g);
    assert.ok(g.warning.trim(), `missing cue for ${windup.move}`);
    if (windup.move === move) return windup;
    skipMove(g, windup);
  }
  assert.fail(`Planner never picked ${move} in phase ${g.phase}`);
}

function assertNoDamage(g: Exchange, after: number) {
  assert.deepEqual(lu(g, 'damage', after), []);
  assert.equal(g.player.hp, g.player.maxHp);
}

test('phase thresholds are inclusive, retain one health bar, and emit once per duel', () => {
  const g = play();
  const maxHp = g.boss.maxHp;
  const at60 = maxHp * 0.6;
  const at30 = maxHp * 0.3;
  assert.ok(Number.isInteger(at60) && Number.isInteger(at30), 'fixture must represent both exact boundaries');
  for (const [hp, phase, changes] of [
    [at60 + 1, 1, []], [at60, 2, ['phase-2']], [at60 - 1, 2, ['phase-2']],
    [at30 + 1, 2, ['phase-2']], [at30, 3, ['phase-2', 'phase-3']], [at30 - 1, 3, ['phase-2', 'phase-3']],
  ] as const) {
    g.boss.hp = hp;
    g.tick();
    assert.equal(g.phase, phase, `phase at ${hp}/${maxHp} HP`);
    assert.equal(g.boss.hp, hp, 'transition must not refill or rewrite health');
    assert.equal(g.boss.maxHp, maxHp);
    assert.equal(g.mode, 'fight', 'a threshold must not pause combat');
    assert.deepEqual(phaseEvents(g).map(e => e.kind), changes);
    run(g, 3);
    assert.deepEqual(phaseEvents(g).map(e => e.kind), changes, 'transition repeated while holding a threshold');
  }
  press(g, 'KeyP');
  press(g, 'KeyR');
  assert.equal(g.phase, 1);
  assert.equal(g.boss.hp, maxHp);
  assert.deepEqual(phaseEvents(g), []);
  g.boss.hp = at60;
  g.tick();
  assert.deepEqual(phaseEvents(g).map(e => e.kind), ['phase-2'], 'threshold can fire again in a new duel');
});

test('a strike that reaches either threshold updates the phase on that same combat tick', () => {
  for (const [percent, phase] of [[0.6, 2], [0.3, 3]] as const) {
    const g = play(phase === 2 ? 1 : 2);
    placePair(g);
    const threshold = g.boss.maxHp * percent;
    g.boss.hp = threshold + 10; // First confirmed J strike deals 10 HP.
    press(g, 'KeyJ');
    const damage = waitFor(g, e => e.actor === 'guan' && e.kind === 'damage', g.ticks, 'threshold-crossing strike');
    assert.equal(damage.hp, threshold);
    assert.equal(g.boss.hp, threshold);
    assert.equal(g.phase, phase);
    assert.deepEqual(phaseEvents(g).filter(e => e.tick === damage.tick).map(e => e.kind), [`phase-${phase}`]);
  }
});

test('boss planner retains earlier moves, warns distinctly, and never opens three identical moves in a row', () => {
  const expected: Record<Phase, BossMove[]> = {
    1: ['guard', 'rush', 'swing'],
    2: ['grab', 'guard', 'rush', 'swing'],
    3: ['grab', 'guard', 'rush', 'spin', 'swing'],
  };
  const g = play();
  const cues = new Map<string, string>();
  const allMoves: string[] = [];
  const idleGaps: Record<Phase, number[]> = {1: [], 2: [], 3: []};
  for (const phase of [1, 2, 3] as const) {
    if (phase > 1) {
      g.boss.hp = g.boss.maxHp * (phase === 2 ? 0.6 : 0.3);
      g.tick();
      assert.equal(g.phase, phase);
    }
    const seen = new Set<string>();
    let lastRecovery: DuelEvent | undefined;
    for (let i = 0; i < 18; i++) {
      placePair(g, 82);
      const windup = nextWindup(g);
      if (lastRecovery) idleGaps[phase].push(windup.tick - lastRecovery.tick);
      assert.ok(windup.move);
      const cue = g.warning.trim();
      assert.ok(cue, `empty warning for ${windup.move}`);
      if (!cues.has(windup.move)) cues.set(windup.move, cue);
      allMoves.push(windup.move);
      seen.add(windup.move);
      lastRecovery = skipMove(g, windup);
    }
    assert.deepEqual([...seen].sort(), expected[phase], `phase ${phase} move pool`);
  }
  assert.ok(Math.max(...idleGaps[3]) < Math.min(...idleGaps[1], ...idleGaps[2]), 'phase 3 must shorten in-range idle gaps');
  assert.equal(new Set(cues.values()).size, 5);
  for (let i = 2; i < allMoves.length; i++) {
    assert.ok(allMoves[i] !== allMoves[i - 1] || allMoves[i] !== allMoves[i - 2],
      `${allMoves[i]} repeated at windups ${i - 1}, ${i}, ${i + 1}`);
  }
  assertNoDamage(g, -1);
});

test('Rolling Rush stays in its warned lane and keeps its original direction if Guan Yu crosses behind', () => {
  for (const direction of [-1, 1] as const) {
    const g = play();
    placePair(g, 135);
    if (direction === 1) g.player.x = g.boss.x + 135;
    const windup = nextWindup(g);
    assert.equal(windup.move, 'rush');
    assert.equal(g.boss.facing, direction);
    const {x, y} = g.boss;
    g.player.x = x - direction * 100; // Cross the boss while the warning is displayed.
    let advanced = false;
    for (let i = 0; i < 100 && !lu(g, 'miss', windup.tick, 'rush').length; i++) {
      g.tick();
      assert.equal(g.boss.facing, direction, 'rush tracked the new position after its warning');
      assert.equal(g.boss.y, y, 'rush left the warned depth');
      assert.ok((g.boss.x - x) * direction >= 0, 'rush moved opposite its warning');
      advanced ||= g.boss.x !== x;
    }
    assert.ok(advanced, 'rush never moved along its warned direction');
    assert.equal(lu(g, 'miss', windup.tick, 'rush').length, 1);
    assertNoDamage(g, windup.tick);
  }
});

test('real depth input after the warning escapes each damaging move from all four corners', () => {
  const moves: [BossMove, Phase][] = [['rush', 1], ['swing', 1], ['grab', 2], ['spin', 3]];
  for (const [move, phase] of moves) {
    for (const corner of corners) {
      const g = play(phase);
      const windup = seekMove(g, move, corner);
      assert.deepEqual({x: g.player.x, y: g.player.y}, corner, `${move}: fixture must begin against both walls`);
      const dodge = corner.y === 435 ? 'KeyS' : 'KeyW';
      g.key(dodge, true);
      const contact = waitFor(g, e => e.actor === 'lu' && e.move === move &&
        ['miss', 'hit', 'grabbed', 'blocked'].includes(e.kind), windup.tick, `${move} contact at ${corner.x},${corner.y}`);
      g.key(dodge, false);
      assert.equal(contact.kind, 'miss', `${move} could not be sidestepped at ${corner.x},${corner.y}`);
      assert.ok(contact.tick > windup.tick);
      assert.equal(g.player.x, corner.x);
      assert.ok(Math.abs(g.player.y - corner.y) > 0, 'player must actually move from the wall');
      waitForRecovery(g, windup);
      assertNoDamage(g, windup.tick);
    }
  }
});

test('Rush, Swing and Spin each damage an in-range target exactly once on contact', () => {
  const moves: [BossMove, Phase][] = [['rush', 1], ['swing', 1], ['spin', 3]];
  for (const [move, phase] of moves) {
    const g = play(phase);
    const windup = seekMove(g, move);
    assertNoDamage(g, windup.tick);
    const hit = waitFor(g, e => e.actor === 'lu' && e.kind === 'hit' && e.move === move, windup.tick, `${move} hit`);
    const hp = g.player.hp;
    assert.ok(hp > 0 && hp < g.player.maxHp);
    const recovery = waitForRecovery(g, windup);
    assert.ok(recovery.tick > hit.tick);
    assert.deepEqual(lu(g, 'hit', windup.tick, move), [hit]);
    assert.deepEqual(lu(g, 'damage', windup.tick, move).map(e => [e.tick, e.hp]), [[hit.tick, hp]]);
    assert.equal(g.player.hp, hp);
  }
});

test('Guard blocks a real strike without dealing damage, then releases', () => {
  const g = play();
  const windup = seekMove(g, 'guard');
  const hp = g.boss.hp;
  press(g, 'KeyJ');
  waitFor(g, e => e.actor === 'guan' && e.kind === 'blocked' && e.move === 'strike', windup.tick, 'guard block');
  assert.equal(g.boss.hp, hp);
  assert.equal(g.combo, 0);
  waitForRecovery(g, windup);
  assert.equal(g.boss.guarding, false);
  assertNoDamage(g, windup.tick);
});

test('Grab releases before landing and deals exactly one damage event on the landing tick', () => {
  const g = play(2);
  const windup = seekMove(g, 'grab');
  const grabEvent = (e: DuelEvent) => e.actor === 'lu' && e.move === 'grab';
  const grabbed = waitFor(g, e => grabEvent(e) && e.kind === 'grabbed', windup.tick, 'grab');
  assert.equal(g.player.throwPhase, 'held');
  assert.deepEqual(g.boss.attackFrame, {atlas:grabbed.atlas, frame:grabbed.cel});
  assertNoDamage(g, windup.tick);
  const released = waitFor(g, e => grabEvent(e) && e.kind === 'released', windup.tick, 'release');
  assert.ok(released.tick > grabbed.tick);
  assert.equal(g.player.throwPhase, 'launch');
  assert.deepEqual(g.boss.attackFrame, {atlas:released.atlas, frame:released.cel});
  assertNoDamage(g, windup.tick);
  const landed = waitFor(g, e => grabEvent(e) && e.kind === 'throw-land', windup.tick, 'throw landing');
  assert.ok(landed.tick > released.tick);
  assert.deepEqual(g.boss.attackFrame, {atlas:landed.atlas, frame:landed.cel});
  assert.ok(g.player.hp < g.player.maxHp);
  assert.equal(g.player.z, 0, 'throw damage must coincide with grounded pose');
  assert.deepEqual(lu(g, 'damage', windup.tick, 'grab').map(e => [e.tick, e.hp]), [[landed.tick, g.player.hp]]);
  const recovery = waitForRecovery(g, windup);
  assert.ok(recovery.tick > landed.tick);
  assert.deepEqual(g.events.filter(e => e.tick > windup.tick && grabEvent(e) &&
    ['grabbed', 'released', 'throw-land', 'damage'].includes(e.kind)).map(e => e.kind),
  ['grabbed', 'released', 'throw-land', 'damage']);
});

test('a missed Grab leaves Guan Yu free to move immediately and cannot produce throw events later', () => {
  const g = play(2);
  const windup = seekMove(g, 'grab');
  g.key('KeyW', true);
  const miss = waitFor(g, e => e.actor === 'lu' && e.move === 'grab' && e.kind === 'miss', windup.tick, 'missed grab');
  g.key('KeyW', false);
  const {x} = g.player;
  g.key('KeyD', true);
  g.tick();
  g.key('KeyD', false);
  assert.ok(g.player.x > x, `player froze after the missed grab on tick ${miss.tick}`);
  assert.equal(g.player.down, 0);
  assert.equal(g.player.stun, 0);
  waitForRecovery(g, windup);
  for (const kind of ['grabbed', 'released', 'throw-land']) assert.deepEqual(lu(g, kind, windup.tick), []);
  assertNoDamage(g, windup.tick);
});

test('Grab cannot catch an airborne or wake-protected target on contact', () => {
  for (const condition of ['airborne', 'protected']) {
    const g = play(2);
    const windup = seekMove(g, 'grab');
    if (condition === 'airborne') press(g, 'KeyK');
    else g.player.protection = 60;
    const miss = waitFor(g, e => e.actor === 'lu' && e.move === 'grab' && e.kind === 'miss', windup.tick, `${condition} grab miss`);
    assert.equal(g.ticks, miss.tick);
    assert.ok(condition === 'airborne' ? g.player.z > 0 : g.player.protection > 0);
    waitForRecovery(g, windup);
    for (const kind of ['grabbed', 'released', 'throw-land']) assert.deepEqual(lu(g, kind, windup.tick), []);
    assertNoDamage(g, windup.tick);
  }
});

test('a real pre-contact hit interrupts the boss windup without a delayed attack', () => {
  const g = play();
  const windup = seekMove(g, 'rush');
  press(g, 'KeyJ');
  const counter = waitFor(g, e => e.actor === 'guan' && e.kind === 'damage', windup.tick, 'windup interrupt');
  assert.ok(counter.tick > windup.tick);
  assert.deepEqual(lu(g, 'interrupted', windup.tick, 'rush').map(e => e.tick), [counter.tick]);
  assert.equal(g.warning, '');
  assert.equal(g.mode, 'fight');
  assert.ok(g.boss.hp > 0, 'interrupt must not rely on KO');
  // Keep the original target in reach throughout what would have been the rush's contact window.
  run(g, 45);
  for (const kind of ['hit', 'miss', 'blocked', 'damage']) assert.deepEqual(lu(g, kind, windup.tick, 'rush'), []);
  assertNoDamage(g, windup.tick);
});

test('KO during boss windup or on throw landing freezes combat until retry', () => {
  for (const outcome of ['win', 'loss']) {
    const g = play(outcome === 'win' ? 1 : 2);
    const windup = seekMove(g, outcome === 'win' ? 'rush' : 'grab');
    if (outcome === 'win') {
      g.boss.hp = 1;
      press(g, 'KeyJ');
      waitFor(g, e => e.actor === 'guan' && e.kind === 'damage', windup.tick, 'lethal strike during rush windup');
      assertNoDamage(g, windup.tick);
    } else {
      g.player.hp = 1;
      const land = waitFor(g, e => e.actor === 'lu' && e.kind === 'throw-land', windup.tick, 'lethal throw landing');
      assert.deepEqual(lu(g, 'damage', windup.tick).map(e => [e.tick, e.hp]), [[land.tick, 0]]);
    }
    assert.equal(g.mode, outcome);
    assert.equal(g.warning, '');
    const snapshot = {ticks: g.ticks, hp: [g.player.hp, g.boss.hp], events: [...g.events]};
    for (const key of ['KeyJ', 'KeyK', 'KeyD']) g.key(key, true);
    run(g, 240);
    assert.deepEqual({ticks: g.ticks, hp: [g.player.hp, g.boss.hp], events: g.events}, snapshot);
    press(g, 'Enter');
    assert.equal(g.mode, 'fight');
    assert.equal(g.phase, 1);
    assert.equal(g.ticks, 0);
    assert.equal(g.player.hp, g.player.maxHp);
    assert.equal(g.boss.hp, g.boss.maxHp);
    assert.deepEqual(g.events, []);
  }
});
