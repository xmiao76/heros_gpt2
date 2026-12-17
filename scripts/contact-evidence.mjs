import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {Exchange, TICK_MS} from '../src/exchange.ts';

const repo = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, repo));
const motions = JSON.parse(read('public/art/motion.json'));
for (const actor of ['guan', 'lu']) {
  const {frames, fps, contactFrame} = motions[actor] ?? {};
  assert.ok(Array.isArray(frames) && frames.length && fps > 0 &&
    Number.isInteger(contactFrame) && contactFrame >= 0 && contactFrame < frames.length,
  `${actor}: expected base motion metadata used by Exchange.setMotion`);
}
const round = x => Number(x.toFixed(6));
const time = tick => ({tick, seconds: round(tick * TICK_MS / 1000)});
const snapshot = ({x, y, z, facing, hp, pose, frame, actionName, guarding, down, stun, protection}) =>
  ({x: round(x), y: round(y), z: round(z), facing, hp, pose, frame, actionName, guarding, down, stun, protection});
const eventIs = (actor, kind, move) => e => e.actor === actor && e.kind === kind && (move === undefined || e.move === move);
const directionKey = facing => facing === 1 ? 'KeyD' : 'KeyA';
const trials = [];

function start(id, actor, facing, setup = 'fixture') {
  const g = new Exchange();
  g.setMotion('guan', motions.guan);
  g.setMotion('lu', motions.lu);
  const samples = [];
  const input = [];
  const fixtures = [];
  const take = () => ({...time(g.ticks), phase: g.phase, mode: g.mode, warning: g.warning,
    combo: g.combo, guan: snapshot(g.player), lu: snapshot(g.boss)});
  const key = (code, down) => { input.push({atTick: g.ticks, code, down}); g.key(code, down); };
  const tap = code => { key(code, true); key(code, false); };
  const run = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      assert.equal(g.mode, 'fight', `${id}: unexpected ${g.mode} at tick ${g.ticks}`);
      g.tick(); samples[g.ticks] = take();
    }
  };
  const hold = (code, ticks) => { key(code, true); run(ticks); key(code, false); };
  const until = (predicate, since = g.ticks, max = 900) => {
    for (let i = 0; i <= max; i++) {
      const event = g.events.find(e => e.tick > since && predicate(e));
      if (event) return event;
      if (i < max) run();
    }
    assert.fail(`${id}, facing ${facing}: event not found after tick ${since}. Last events: ${JSON.stringify(g.events.slice(-6))}`);
  };
  function fixture(note, apply) {
    assert.notEqual(setup, 'stock input only');
    apply(); fixtures.push({atTick: g.ticks, note, guan: snapshot(g.player), lu: snapshot(g.boss)});
  }
  const place = (gap, guanFacing) => fixture(`Mirror centered, same-lane pair; gap ${gap}`, () => {
    Object.assign(g.player, {x: 640 - guanFacing * gap / 2, y: 534, facing: guanFacing});
    Object.assign(g.boss, {x: 640 + guanFacing * gap / 2, y: 534, facing: -guanFacing});
  });
  function finish() {
    const windups = new Map();
    const watched = new Set([0, g.ticks]);
    const watch = (tick, radius = 2) => {
      for (let t = tick - radius; t <= tick + radius; t++) if (samples[t]) watched.add(t);
    };
    const events = g.events.map(e => {
      const moveKey = `${e.actor}/${e.move}`;
      if (e.kind === 'windup') windups.set(moveKey, e.tick);
      const from = windups.get(moveKey);
      watch(e.tick);
      return {...e, ...time(e.tick), ...(from === undefined ? {} : {ticksSinceWindup: e.tick - from})};
    });
    // Retain every post-tick pose/frame transition for actions and reactions, and
    // every fifth tick of sustained movement (plus start/end and contact windows).
    const locomotion = new Set(['walk', 'dash', 'jump']);
    for (let i = 1; i < samples.length; i++) {
      for (const who of ['guan', 'lu']) {
        const before = samples[i - 1][who], after = samples[i][who];
        if (before.pose !== after.pose || before.actionName !== after.actionName || before.guarding !== after.guarding) watch(i, 1);
        else if (after.pose !== 'idle' && after.frame !== before.frame &&
          (!locomotion.has(after.pose) || after.frame % 5 === 0)) watch(i, 0);
      }
    }
    const shown = [...watched].sort((a, b) => a - b).map(tick => samples[tick]);
    trials.push({id, actor, facing, setup, inputs: input, fixtures, endedAt: time(g.ticks), events, samples: shown});
  }
  tap('Enter'); samples[0] = take();
  return {g, key, tap, run, hold, until, fixture, place, finish};
}

function stockExchange(facing) {
  const t = start('stock-exchange', 'guan', facing, 'stock input only');
  const {g, tap, run, hold, until} = t;
  // Input-only side swap from tests/exchange.test.ts; reset positions are never edited.
  if (facing === -1) { hold('KeyS', 25); hold('KeyD', 91); hold('KeyW', 23); }
  hold(directionKey(facing), 17);
  assert.equal(g.player.facing, facing);
  tap('KeyJ'); run(46);
  assert.equal(g.boss.hp, g.boss.maxHp - 10);
  until(eventIs('lu', 'windup', 'rush'), 0);
  assert.equal(g.boss.facing, -facing);
  hold('KeyW', 80);
  assert.equal(g.player.hp, g.player.maxHp);
  assert.deepEqual(g.events.filter(e => e.kind === 'hit' || e.kind === 'miss').map(e => [e.actor, e.kind]),
    [['guan', 'hit'], ['lu', 'miss']]);
  t.finish();
}

function playerAction(facing, id, gap, move, drive, result = 'hit', hits = 1) {
  const t = start(id, 'guan', facing);
  t.place(gap, facing);
  drive(t);
  const events = t.g.events.filter(e => e.actor === 'guan' && e.move === move);
  const contacts = events.filter(e => ['hit', 'miss', 'blocked'].includes(e.kind));
  const damage = events.filter(e => e.kind === 'damage');
  assert.deepEqual(contacts.map(e => e.kind), Array(hits).fill(result), id);
  assert.deepEqual(damage.map(e => e.tick), result === 'hit' ? contacts.map(e => e.tick) : [], id);
  assert.equal(events.filter(e => e.kind === 'windup').length, hits, id);
  if (id === 'strike-chain') {
    assert.equal(t.g.bestCombo, 4);
    assert.ok(t.g.events.some(eventIs('lu', 'wake')));
  }
  t.finish();
}

function bossAction(facing, move, phase, dodge = false) {
  const t = start(`boss-${move}-${dodge ? 'sidestep' : move === 'guard' ? 'block' : 'contact'}`, 'lu', facing);
  const {g, run, until, fixture, place, key, tap} = t;
  if (phase > 1) {
    fixture(`Start at exact phase ${phase} HP threshold`, () => { g.boss.hp = g.boss.maxHp * (phase === 2 ? .6 : .3); });
    run(); assert.equal(g.phase, phase);
  }
  let windup;
  for (let attempt = 0; attempt < 15; attempt++) {
    place(move === 'rush' ? 135 : 82, -facing);
    const current = until(eventIs('lu', 'windup'));
    if (current.move === move) { windup = current; break; }
    fixture(`Clear lane only for preceding ${current.move}`, () => { g.player.y = 435; });
    until(eventIs('lu', 'recovered', current.move), current.tick);
  }
  assert.ok(windup, `Planner never picked ${move}`);
  assert.equal(g.boss.facing, facing);
  const since = windup.tick;
  const one = (who, kind, action = move) => until(eventIs(who, kind, action), since);
  let damageAt = null;
  if (dodge) {
    key('KeyW', true); one('lu', 'miss'); key('KeyW', false);
  } else if (move === 'guard') {
    run(8); tap('KeyJ'); one('guan', 'blocked', 'strike');
    assert.ok(g.boss.guarding);
    assert.equal(g.boss.hp, g.boss.maxHp);
  } else if (move === 'grab') {
    const grabbed = one('lu', 'grabbed');
    const released = one('lu', 'released');
    const landed = one('lu', 'throw-land');
    assert.ok(grabbed.tick < released.tick && released.tick < landed.tick);
    assert.equal(g.player.z, 0);
    damageAt = landed.tick;
  } else {
    damageAt = one('lu', 'hit').tick;
  }
  one('lu', 'recovered');
  const damage = g.events.filter(e => e.tick > since && eventIs('lu', 'damage', move)(e));
  assert.deepEqual(damage.map(e => e.tick), damageAt === null ? [] : [damageAt]);
  if (move === 'grab' && dodge) assert.ok(!g.events.some(e => e.tick > since && e.actor === 'lu' && ['grabbed', 'released', 'throw-land'].includes(e.kind)));
  if (damageAt === null) assert.equal(g.player.hp, g.player.maxHp);
  t.finish();
}

for (const facing of [1, -1]) {
  stockExchange(facing);
  playerAction(facing, 'strike-chain', 140, 'strike', ({g, tap, run}) => {
    for (let i = 0; i < 4; i++) { tap('KeyJ'); run(43); }
    while (g.boss.down) run();
    run(10);
  }, 'hit', 4);
  playerAction(facing, 'dash-shoulder', 220, 'shoulder', ({g, tap, run}) => {
    const direction = directionKey(facing);
    tap(direction); run(3); tap(direction); run(4);
    assert.equal(g.player.pose, 'dash'); tap('KeyJ'); run(36);
  });
  for (const moving of [false, true]) {
    playerAction(facing, moving ? 'moving-jump-kick' : 'stationary-jump-kick', moving ? 185 : 127, 'kick', ({g, key, tap, run}) => {
      const x = g.player.x, direction = directionKey(facing);
      if (moving) key(direction, true);
      tap('KeyK'); run(8);
      assert.ok(g.player.z > 20); tap('KeyJ'); run(43);
      if (moving) key(direction, false);
      assert.equal(g.player.z, 0);
      assert.equal((g.player.x - x) * facing > 0, moving);
    });
  }
  for (const hit of [true, false]) {
    playerAction(facing, `dragon-burst-${hit ? 'hit' : 'miss'}`, hit ? 140 : 310, 'burst', ({g, tap, run}) => {
      tap('KeyJ'); run(2); tap('KeyK'); run(47);
      assert.equal(g.player.hp, hit ? 95 : 100);
    }, hit ? 'hit' : 'miss');
  }
  for (const [move, phase] of [['rush', 1], ['swing', 1], ['guard', 1], ['grab', 2], ['spin', 3]]) {
    bossAction(facing, move, phase);
    if (move !== 'guard') bossAction(facing, move, phase, true);
  }
  const t = start('boss-approach', 'lu', facing);
  t.place(330, -facing);
  t.until(eventIs('lu', 'windup', 'rush'));
  assert.ok(t.g.events.some(eventIs('lu', 'windup', 'rush')));
  t.finish();
  assert.ok(trials.at(-1).samples.some(s => s.lu.pose === 'walk'));
}

// Mirrored coordinate fixtures must yield the same event timings and logically
// identical actions; the stock input-only side swap deliberately takes longer.
for (const trial of trials.filter(item => item.facing === 1 && !item.id.startsWith('stock'))) {
  const other = trials.find(item => item.id === trial.id && item.facing === -1);
  const signature = item => item.events.map(({tick, kind, actor, move, frame, hp}) => [tick, kind, actor, move, frame, hp]);
  assert.deepEqual(signature(trial), signature(other), `${trial.id} left/right event mismatch`);
}

const evidence = {
  scope: 'Pure 60 Hz Exchange simulation; does not verify visual contact, displayed atlas frame, or render timing. Compare against final mapped poses and real gameplay independently.',
  sampleConvention: 'Post-tick state. Atlas and cel on attack events identify the sampled gameplay art; reactions and throw presentation may use different frames. Guard transitions have state samples, not a damage event. Positions are rounded for reporting; apply fixtures and controller edges at atTick, before the next simulation tick.',
  facingConvention: 'facing is the named trial actor’s horizontal direction: +1 right, -1 left. In stock-exchange Lü Bu faces opposite Guan Yu.',
  tickMs: TICK_MS,
  inputsSha256: Object.fromEntries(['src/exchange.ts', 'public/art/motion.json', 'scripts/contact-evidence.mjs'].map(path =>
    [path, createHash('sha256').update(read(path)).digest('hex')])),
  trials,
};
const directory = new URL('artifacts/g4/', repo);
mkdirSync(directory, {recursive: true});
writeFileSync(new URL('contact-traces.json', directory), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`Wrote artifacts/g4/contact-traces.json: ${trials.length} traces; ${trials.reduce((n, t) => n + t.events.filter(e => e.kind === 'damage').length, 0)} damage events; both facings.`);
