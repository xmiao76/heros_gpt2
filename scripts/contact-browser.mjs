import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { Exchange, TICK_MS } from '../src/exchange.ts';

// Build, start `npm run preview`, then run `node scripts/contact-browser.mjs`.
// Exchange only scouts stock input routes. Chromium replays the keyboard edges
// through the unmodified built game. A paused Playwright virtual clock lets us
// capture the actual rendered frame at the exact simulation tick, not a later
// post-contact pose. The full-victory harness is the normal-speed recording.
// --grab-only limits the run to the two mirrored throw sequences; --plan-only
// prints the source-side scouting result without launching a browser.
const url = new URL(process.env.DUEL_URL || 'http://127.0.0.1:4173');
url.searchParams.set('trace', '');
const root = resolve(process.env.DUEL_ARTIFACTS || 'artifacts/g4/contact-browser');
const channel = process.env.DUEL_CHANNEL || 'chrome';
const viewport = { width: Number(process.env.DUEL_WIDTH || 1280), height: Number(process.env.DUEL_HEIGHT || 720) };
const capture = process.env.DUEL_CAPTURE !== '0';
const motionBytes = await readFile(new URL('../public/art/motion.json', import.meta.url));
const motion = JSON.parse(motionBytes);
const sha256 = data => createHash('sha256').update(data).digest('hex');
const side = facing => facing === 1 ? 'right' : 'left';
const horizontal = facing => facing === 1 ? 'KeyD' : 'KeyA';
const keyName = code => code.startsWith('Key') ? code.slice(3).toLowerCase() : code;
const is = (actor, kind, move) => e => e.actor === actor && e.kind === kind && (move == null || e.move === move);
const active = s => s.boss.actionName && s.boss.actionName !== 'guard' && s.warning !== 'Lü Bu is recovering';
const position = g => ({ ticks: g.ticks, mode: g.mode, phase: g.phase, combo: g.combo,
  player: { ...g.player }, boss: { ...g.boss }, warning: g.warning });

function trial(id) {
  const g = new Exchange();
  g.setMotion?.('guan', motion.guan);
  g.setMotion?.('lu', motion.lu);
  const inputs = [], shots = [];
  const key = (code, down) => {
    inputs.push({ tick: g.ticks, code, down });
    g.key(code, down);
  };
  const tap = code => { key(code, true); key(code, false); };
  const run = (n = 1) => { for (let i = 0; i < n && g.mode === 'fight'; i++) g.tick(); };
  const hold = (code, n) => { if (n) { key(code, true); run(n); key(code, false); } };
  const atTick = predicate => g.events.find(e => e.tick === g.ticks && predicate(e));
  function until(predicate, limit) {
    for (let i = 0; i <= limit; i++) {
      const event = atTick(predicate);
      if (event) return event;
      if (i === limit || g.mode !== 'fight') break;
      run();
    }
  }
  function shot(name, event, facing, actor = event.actor, checkpoint = false) {
    if (!checkpoint) assert.equal(event.tick, g.ticks, name);
    assert.equal((actor === 'guan' ? g.player : g.boss).facing, facing, name);
    shots.push({ name: `${actor}-${event.move === 'strike' && actor === 'lu' ? 'guard' : event.move}-${side(facing)}-${name}`,
      actor, facing, tick: g.ticks, ...(checkpoint && { checkpoint: name }), event: { ...event }, state: position(g) });
  }
  const start = position(g);
  tap('Enter');
  return { id, g, inputs, shots, start, key, tap, run, hold, atTick, until, shot };
}

// Travel around the far side through a second lane, never through the target in
// the contact lane. The walk lengths below are input budgets to scout, not reach
// requirements. A candidate only counts when Exchange emits the desired event.
function flank(t, facing, crossing) {
  if (facing === 1) return;
  const { key, run } = t;
  key('KeyS', true); run(19);
  key('KeyD', true); run(8); key('KeyS', false);
  run(crossing - 8);
  key('KeyW', true); run(8); key('KeyD', false);
  run(19); key('KeyW', false);
  // Release the lateral key before tapping the opposite direction later.
  run(1);
}

function guanRoute(facing, move) {
  for (const crossing of facing === 1 ? [0] : [112, 125, 98, 85]) {
    for (let steps = 0; steps <= 52; steps++) {
      const t = trial(`guan-${move}-${side(facing)}`);
      const { g, key, tap, run, hold, until, shot } = t;
      flank(t, facing, crossing);
      const direction = horizontal(facing);
      hold(direction, steps);
      if (g.player.facing !== facing && move !== 'shoulder') { tap(direction); run(); }
      if (Math.sign(g.boss.x - g.player.x) !== facing) continue;
      if (move === 'shoulder') {
        tap(direction); run(3); tap(direction); run(4);
        tap('KeyJ');
      } else if (move === 'kick') {
        tap('KeyK'); run(8);
        tap('KeyJ');
      } else if (move === 'burst') {
        key('KeyJ', true); tap('KeyK'); key('KeyJ', false);
      } else tap('KeyJ');
      const event = until(is('guan', 'hit', move), 55);
      if (!event || g.player.facing !== facing || !t.atTick(is('guan', 'damage', move))) continue;
      shot('hit', event, facing);
      return t;
    }
  }
  throw Error(`Could not scout stock Guan ${move} facing ${side(facing)}`);
}

function spawnBurstMiss() {
  const t = trial('guan-burst-stock-spawn');
  const { g, key, tap, until, shot } = t;
  const { player, boss } = t.start;
  key('KeyJ', true); tap('KeyK'); key('KeyJ', false);
  const miss = until(is('guan', 'miss', 'burst'), 80);
  assert.ok(miss, 'An unadvanced Burst from the stock spawn must miss');
  assert.equal(g.player.x, player.x);
  assert.equal(g.boss.x, boss.x);
  assert.equal(g.player.hp, player.hp, 'Burst miss must not charge health');
  assert.equal(g.boss.hp, boss.hp, 'Burst miss must not deal damage');
  shot('spawn-miss', miss, player.facing);
  return t;
}

function luOpening(facing) {
  const guan = -facing;
  for (const crossing of guan === 1 ? [0] : [101, 112, 125, 88]) {
    for (let steps = 0; steps <= 52; steps += 2) {
      const t = trial(`lu-opening-${side(facing)}`);
      const { g, tap, run, hold, until, shot } = t;
      flank(t, guan, crossing);
      const direction = horizontal(guan);
      hold(direction, steps);
      if (g.player.facing !== guan) { tap(direction); run(); }
      if (Math.sign(g.boss.x - g.player.x) !== guan) continue;
      let ok = true;
      for (const move of ['rush', 'swing']) {
        const e = until(is('lu', 'hit', move), 320);
        if (!e || g.boss.facing !== facing || !t.atTick(is('lu', 'damage', move))) { ok = false; break; }
        shot('hit', e, facing);
      }
      if (!ok) continue;
      const guard = until(is('lu', 'windup', 'guard'), 245);
      if (!guard) continue;
      // Drive J during the actual guard rather than assuming its frame window.
      while (g.ticks < guard.tick + 100 && !g.boss.guarding && g.mode === 'fight') run();
      if (!g.boss.guarding) continue;
      tap('KeyJ');
      const block = until(is('guan', 'blocked', 'strike'), 70);
      if (!block || !g.boss.guarding || g.boss.facing !== facing || t.atTick(is('guan', 'damage', 'strike'))) continue;
      shot('block', block, facing, 'lu');
      return t;
    }
  }
  throw Error(`Could not scout stock Lü rush/swing/guard facing ${side(facing)}`);
}

function controller(t, aim) {
  const { g, key, tap } = t;
  const held = new Set();
  let lastJ = -Infinity;
  function movement(next = []) {
    for (const code of held) if (!next.includes(code)) { key(code, false); held.delete(code); }
    for (const code of next) if (!held.has(code)) { key(code, true); held.add(code); }
  }
  function attack() {
    const p = g.player, b = g.boss;
    const dx = b.x - p.x, dy = b.y - p.y;
    const blocked = b.guarding || b.down || b.protection;
    const move = [];
    let j = false;
    if (active(g)) {
      if (!(Math.abs(dy) < 24 && p.pose === 'action')) move.push(p.y < 461 ? 'KeyS' : p.y > 583 ? 'KeyW' : dy >= 0 ? 'KeyW' : 'KeyS');
    } else if (!p.stun && !p.down && !p.actionName) {
      if (Math.abs(dx) > aim || (dx && p.facing !== Math.sign(dx))) move.push(horizontal(Math.sign(dx)));
      if (Math.abs(dy) > 14) move.push(dy > 0 ? 'KeyS' : 'KeyW');
      j = move.length === 0 && !blocked && g.ticks - lastJ >= 5;
    }
    if (p.actionName === 'strike' && !active(g) && !blocked && g.combo && g.ticks - lastJ >= 7) j = true;
    if (j) { tap('KeyJ'); lastJ = g.ticks; }
    movement(move);
  }
  // Diagnostic inputs use a close aim and stay still as the windup begins.
  // This is a movement policy only; shot assertions depend on emitted events.
  function invite(move, facing, aim) {
    const dx = g.boss.x - g.player.x, dy = g.boss.y - g.player.y;
    const offset = dx + facing * aim;
    const next = [];
    // Reposition on the requested side, retreating as well as approaching.
    const correctWindup = (g.boss.actionName === move || t.atTick(is('lu', 'windup', move))) && g.boss.facing === facing;
    if (!correctWindup && Math.sign(dx) === facing) {
      // Circle into the other lane before passing him.
      if (Math.abs(dy) < 53) next.push(g.boss.y < 520 ? 'KeyS' : 'KeyW');
      else next.push(horizontal(Math.sign(offset)));
    } else {
      if (Math.abs(offset) > 6) next.push(horizontal(Math.sign(offset)));
      if (Math.abs(dy) > 6) next.push(dy > 0 ? 'KeyS' : 'KeyW');
    }
    movement(next);
  }
  return { attack, invite, movement };
}

function luLate(facing, move) {
  const guan = -facing, phase = move === 'grab' ? 2 : 3;
  for (const aim of [153, 126, 167, 101]) {
    for (const closeAim of move === 'grab' ? [64, 48, 72, 35] : [113, 90, 134, 65]) {
      const t = trial(`lu-${move}-${side(facing)}`);
      const { g, run, hold, shot, atTick } = t;
      flank(t, guan, 104);
      hold(horizontal(guan), 12);
      const control = controller(t, aim);
      for (let n = 0; n < 9000 && g.mode === 'fight' && g.phase < phase; n++) { control.attack(); run(); }
      if (g.phase !== phase || g.mode !== 'fight') continue;
      control.movement();
      for (let n = 0; n < 1100 && g.mode === 'fight'; n++) {
        control.invite(move, facing, closeAim); run();
        if (move === 'spin') {
          const hit = atTick(is('lu', 'hit', move));
          if (!hit || g.boss.facing !== facing || !atTick(is('lu', 'damage', move))) continue;
          shot('hit', hit, facing);
          return t;
        }
        const seize = atTick(is('lu', 'grabbed', move));
        if (!seize || g.boss.facing !== facing) continue;
        shot('grabbed', seize, facing);
        control.movement();
        run(9);
        assert.equal(g.player.throwPhase, 'held');
        assert.ok(g.player.z > 0);
        shot('held-midpoint', seize, facing, 'lu', true);
        const release = t.until(is('lu', 'released', move), 100);
        assert.ok(release, `${t.id}: missing release`);
        shot('released', release, facing);
        const land = t.until(is('lu', 'throw-land', move), 100);
        assert.ok(land && atTick(is('lu', 'damage', move)), `${t.id}: missing landing damage`);
        shot('throw-land', land, facing);
        // The same landing event anchors both the damage tick and the first
        // normal grounded-down render. This checkpoint is not a second hit.
        run();
        assert.ok(g.player.down && g.player.pose === 'down' && g.player.z === 0);
        shot('grounded-down', land, facing, 'lu', true);
        return t;
      }
    }
  }
  throw Error(`Could not scout stock Lü ${move} facing ${side(facing)}`);
}

const grabOnly = process.argv.includes('--grab-only');
const routes = grabOnly ? [] : [spawnBurstMiss()];
for (const facing of [1, -1]) {
  if (!grabOnly) {
    for (const move of ['strike', 'shoulder', 'kick', 'burst']) routes.push(guanRoute(facing, move));
    routes.push(luOpening(facing));
  }
  routes.push(luLate(facing, 'grab'));
  if (!grabOnly) routes.push(luLate(facing, 'spin'));
}
const summary = routes.map(({ id, shots, inputs }) => ({ id, inputEdges: inputs.length, captures: shots.map(s => [s.name, s.tick]) }));
if (process.argv.includes('--plan-only')) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  await mkdir(root, { recursive: true });
  const browser = await chromium.launch({ channel, headless: true });
  const evidence = {
    method: 'Unmodified stock production build in Chromium, scripted trusted Playwright keyboard edges from normal reset health and position. No writable game hook, injected combat logic, or synthetic fixture. Pure Exchange scouts the input route only. The paused Playwright virtual clock advances the browser scheduler to exact rendered combat ticks; this is not a normal-speed playthrough.',
    snapshot: 'Post-tick values from immutable ?trace; each screenshot is taken while the clock is held on its trace tick. A source simulation comparison validates fighter state and exact event equality. Facing is the named capture actor’s horizontal direction.',
    eventWindow: 'Includes same-tick events and the immediately preceding windup of the action, when available. Tick ms is simulation time, not wall time.',
    url: url.href, channel, viewport, tickMs: TICK_MS, build: null, routes: [], errors: [],
  };
  let failure;
  try {
    for (const route of routes) await replay(route);
    assert.deepEqual(evidence.errors, []);
  } catch (error) {
    failure = error;
    evidence.failure = String(error.stack ?? error);
  } finally {
    await browser.close();
    await writeFile(join(root, failure ? 'failure.json' : 'contacts.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  }
  if (failure) throw failure;
  console.log(`PASS: ${summary.length} stock browser routes, ${routes.flatMap(route => route.shots).length} exact-tick contact states; ${root}`);

  async function replay(route) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const report = { id: route.id, inputs: [], shots: [] };
    evidence.routes.push(report);
    const errors = evidence.errors;
    page.on('pageerror', error => errors.push(`${route.id}: ${error}`));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(`${route.id}: ${msg.text()}`); });
    page.on('requestfailed', req => errors.push(`${route.id}: ${req.url()}: ${req.failure()?.errorText}`));
    page.on('response', res => { if (res.status() >= 400) errors.push(`${route.id}: ${res.status()} ${res.url()}`); });
    const read = () => page.evaluate(() => window.__duel());
    try {
      await page.clock.install();
      await page.clock.pauseAt(Date.now() + 1000);
      assert.ok((await page.goto(url.href, { waitUntil: 'load' }))?.ok(), `Cannot load ${url.href}`);
      for (let i = 0; i < 60 && !await page.evaluate(() => typeof window.__duel === 'function'); i++) {
        await page.clock.runFor(100);
      }
      assert.ok(await page.evaluate(() => typeof window.__duel === 'function'), `${route.id}: built game did not boot`);
      const initial = await read();
      assert.deepEqual(position(initial), route.start, `${route.id}: stock opening differs from pure reset; verify matching preview build`);
      report.opening = { mode: initial.mode, tick: initial.ticks, hp: [initial.player.hp, initial.boss.hp],
        position: [[initial.player.x, initial.player.y], [initial.boss.x, initial.boss.y]] };
      assert.equal(await page.locator('canvas').count(), 1);
      assert.equal(await page.locator('script[src*="/@vite/client"]').count(), 0, 'Run a built preview, not the dev server');
      const entry = await page.locator('script[type="module"][src]').getAttribute('src');
      assert.ok(entry);
      if (process.env.DUEL_EXPECT_ENTRY) assert.equal(basename(entry), process.env.DUEL_EXPECT_ENTRY);
      if (!evidence.build) {
        const get = async name => {
          const result = await context.request.get(new URL(name, url).href);
          assert.ok(result.ok(), `Cannot read served built asset ${name}`);
          return result.body();
        };
        assert.equal(sha256(await get('art/motion.json')), sha256(motionBytes), 'Served base motion differs from pure planner');
        evidence.build = { entry, sha256: sha256(await get(entry)), baseMotionSha256: sha256(motionBytes),
          extraMotionSha256: sha256(await get('art/motion-extra.json')) };
      } else assert.equal(entry, evidence.build.entry, 'Preview build changed during the capture run');
      assert.deepEqual(await page.evaluate(() => {
        const d = Object.getOwnPropertyDescriptor(window, '__duel');
        const s = window.__duel();
        return [document.hasFocus() && document.activeElement?.id === 'stage', d.writable, d.configurable,
          ...[s, s.player, s.boss, s.events].map(Object.isFrozen)];
      }), [true, false, false, true, true, true, true]);
      // This listener only audits delivered isTrusted/code values. It never
      // prevents defaults, calls game objects, changes timers, or writes state.
      await page.evaluate(() => {
        const edges = [];
        for (const type of ['keydown', 'keyup']) window.addEventListener(type, event => {
          edges.push({ code: event.code, down: type === 'keydown', trusted: event.isTrusted });
        }, { capture: true });
        Object.defineProperty(window, '__readContactInputAudit', { value: () => structuredClone(edges) });
      });
      let tick = initial.ticks;
      async function advance(target) {
        for (let attempt = 0; tick < target && attempt < 200; attempt++) {
          const remaining = target - tick;
          await page.clock.runFor(remaining > 4 ? Math.round((remaining - 3) * TICK_MS) : 8);
          ({ ticks: tick } = await read());
        }
        assert.equal(tick, target, `${route.id}: virtual browser clock could not reach exact tick ${target}`);
      }
      let i = 0;
      for (const expected of route.shots) {
        while (i < route.inputs.length && route.inputs[i].tick < expected.tick) {
          const edge = route.inputs[i++];
          await advance(edge.tick);
          await page.keyboard[edge.down ? 'down' : 'up'](keyName(edge.code));
          report.inputs.push(edge);
        }
        await advance(expected.tick);
        const actual = await read();
        assert.deepEqual(position(actual), expected.state, `${expected.name}: browser diverged from its input-only route`);
        assert.ok(actual.events.some(e => JSON.stringify(e) === JSON.stringify(expected.event)), `${expected.name}: actual event missing`);
        const sameTick = actual.events.filter(e => e.tick === tick);
        const damage = sameTick.find(is(expected.event.actor, 'damage', expected.event.move));
        if (!expected.checkpoint && (expected.event.kind === 'hit' || expected.event.kind === 'throw-land')) {
          assert.equal(damage?.hp, expected.actor === 'guan' ? actual.boss.hp : actual.player.hp, `${expected.name}: missing damage`);
        } else assert.ok(!damage, `${expected.name}: early or blocked damage`);
        const windupMove = expected.actor === 'lu' && expected.event.kind === 'blocked' ? 'guard' : expected.event.move;
        const windup = actual.events.findLast(is(expected.actor, 'windup', windupMove));
        const [guanCel, luCel] = actual.rendered;
        assert.ok(guanCel?.atlas && guanCel.frame && luCel?.atlas && luCel.frame, 'Expected both rendered atlas cels');
        assert.equal((expected.actor === 'guan' ? guanCel : luCel).flipX, expected.facing === -1);
        const attackingCel = expected.event.actor === 'guan' ? guanCel : luCel;
        const eventCel = { atlas: expected.event.atlas, frame: expected.event.cel };
        const renderedAttackCel = { atlas: attackingCel.atlas, frame: attackingCel.frame };
        assert.ok(eventCel.atlas && eventCel.frame, `${expected.name}: expected event cel metadata`);
        if (!expected.checkpoint && (expected.event.move !== 'grab' || expected.event.kind === 'grabbed')) {
          assert.deepEqual(renderedAttackCel, eventCel, `${expected.name}: displayed attack cel disagrees with contact`);
        }
        if (expected.event.kind === 'blocked') assert.ok(actual.boss.guarding);
        if (expected.event.move === 'grab') {
          if (expected.checkpoint === 'grounded-down') {
            assert.ok(actual.player.down && actual.player.pose === 'down' && actual.player.z === 0);
          } else assert.equal(actual.player.throwPhase, expected.event.kind === 'grabbed' ? 'held' : 'launch');
        }
        const output = { ...expected, state: position(actual), sameTick, windup, rendered: { guan: guanCel, lu: luCel },
          displayedEventCel: renderedAttackCel.atlas === eventCel.atlas && renderedAttackCel.frame === eventCel.frame };
        report.shots.push(output);
        if (capture) {
          const png = `${expected.name}.png`;
          const bytes = await page.screenshot({ path: join(root, png), animations: 'allow' });
          assert.ok(bytes.length > 0);
          assert.deepEqual(position(await read()), output.state, `${expected.name}: game advanced during screenshot`);
          output.png = { name: png, bytes: bytes.length, sha256: sha256(bytes) };
        }
      }
      const keyboardAudit = await page.evaluate(() => window.__readContactInputAudit());
      assert.deepEqual(keyboardAudit, report.inputs.map(({ code, down }) => ({ code, down, trusted: true })));
      report.isTrusted = { edges: keyboardAudit.length, all: true };
      console.log(`${route.id}: ${report.shots.map(s => `${s.checkpoint ?? s.event.kind}@${s.tick}`).join(', ')}`);
    } finally { await context.close(); }
  }
}
