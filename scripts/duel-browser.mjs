import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

// Run against `npm run preview` after building. Match the G1 harness's overrides.
const base = process.env.DUEL_URL || 'http://127.0.0.1:4173';
const root = resolve(process.env.DUEL_ARTIFACTS || 'artifacts/g2');
const channel = process.env.DUEL_CHANNEL || 'chrome';
const viewport = { width: Number(process.env.DUEL_WIDTH || 1280), height: Number(process.env.DUEL_HEIGHT || 720) };
const capture = process.env.DUEL_CAPTURE !== '0';
const tracedUrl = new URL(base);
tracedUrl.searchParams.set('trace', '');
const plainUrl = new URL(tracedUrl);
plainUrl.searchParams.delete('trace');
await mkdir(root, { recursive: true });
const browser = await chromium.launch({ channel, headless: true });
const errors = [];
const evidence = { url: tracedUrl.href, channel, viewport, errors };
let step = 'launch';
let page;

const read = (p = page) => p.evaluate(() => window.__duel());
const text = (selector, p = page) => p.locator(selector).innerText();
const wait = (fn, arg, timeout = 7000, p = page) => p.waitForFunction(fn, arg, { timeout });
const shown = (selector, p = page) => p.locator(selector).waitFor({ state: 'visible' });
const hidden = (selector, p = page) => p.locator(selector).waitFor({ state: 'hidden' });
const press = (key, p = page) => p.keyboard.press(key);
const snap = (name) => capture && page.screenshot({ path: join(root, `${name}.png`) });
const mode = (expected, timeout, p = page) => wait(m => window.__duel?.().mode === m, expected, timeout, p);
const afterTicks = (tick, n) => wait(t => window.__duel().ticks >= t, tick + n);
const findEvent = (s, kind, move, actor = 'guan') => s.events.find(e => e.kind === kind && e.move === move && e.actor === actor);
const event = (kind, move, actor = 'guan') => wait(
  ([kind, move, actor]) => window.__duel().events.some(e => e.kind === kind && e.move === move && e.actor === actor),
  [kind, move, actor]
);
function monitor(p, label) {
  p.on('pageerror', err => errors.push(`${label}: ${String(err)}`));
  p.on('console', msg => { if (msg.type() === 'error') errors.push(`${label}: ${msg.text()}`); });
  p.on('requestfailed', req => errors.push(`${label}: ${req.url()}: ${req.failure()?.errorText}`));
  p.on('response', res => { if (res.status() >= 400) errors.push(`${label}: ${res.status()} ${res.url()}`); });
}
async function open(p, url = tracedUrl) {
  const response = await p.goto(url.href, { waitUntil: 'load' });
  assert.ok(response?.ok(), `Could not load ${url.href}`);
  await shown('#opening', p);
  assert.equal(await p.locator('canvas').count(), 1);
  assert.equal(await p.locator('script[src*="/@vite/client"]').count(), 0, 'Test requires a built preview, not the dev server');
  if (url.searchParams.has('trace')) await mode('ready', undefined, p);
}
async function held(key, fn, arg) {
  await page.keyboard.down(key);
  try { await wait(fn, arg); }
  finally { await page.keyboard.up(key); }
}
async function travel(key, axis, sign, amount) {
  const start = await read();
  await held(key, ([axis, target, sign]) => sign * (window.__duel().player[axis] - target) >= 0,
    [axis, start.player[axis] + sign * amount, sign]);
  const next = await read();
  assert.equal(next.player[axis === 'x' ? 'y' : 'x'], start.player[axis === 'x' ? 'y' : 'x'], `${key} moved both axes`);
  assert.equal(next.player.facing, axis === 'x' ? sign : start.player.facing, `${key} facing`);
  return next.player[axis] - start.player[axis];
}
async function doubleTap(key) {
  // Observe movement as proof that the first press reached a tick before re-tapping.
  const { player } = await read();
  await held(key, x => window.__duel().player.x !== x, player.x);
  await press(key);
  await event('dash', undefined);
}
async function chord(first, second) {
  // Issue both real keydown commands without a host round trip or screenshot between them.
  await Promise.all([page.keyboard.down(first), page.keyboard.down(second)]);
  try { await event('windup', 'burst'); }
  finally { await page.keyboard.up(second); await page.keyboard.up(first); }
}
async function pause(key = 'p') {
  await press(key);
  await mode('paused');
  await shown('#pause');
}
async function resume(key = 'Enter') {
  await press(key);
  await mode('fight');
  await hidden('#pause');
}
async function cleanFrom(key, opening, records = opening.records) {
  await press(key);
  await mode('fight');
  const first = await read();
  await afterTicks(first.ticks, 4); // Exposes buffered inputs that might fire after chord latency.
  const now = await read();
  assert.deepEqual(now.player, opening.player, `${key}: player state leaked`);
  assert.deepEqual(now.boss, opening.boss, `${key}: boss state leaked`);
  assert.deepEqual(now.events, [], `${key}: event/input state leaked`);
  assert.equal(now.combo, 0);
  assert.equal(now.bestCombo, 0);
  assert.equal(now.phase, 1);
  assert.equal(now.warning, '');
  assert.deepEqual(now.records, records, 'Reset must preserve persistent records');
  assert.equal(await text('#elapsed'), '0:00', 'Reset must clear elapsed time');
  assert.equal(await page.locator('#player-health').getAttribute('aria-valuenow'), '100');
  assert.equal(await page.locator('#boss-health').getAttribute('aria-valuenow'), '100');
  await hidden('#pause');
  await hidden('#result');
  return now;
}
async function pauseRestart(opening) {
  await pause();
  return cleanFrom('r', opening);
}

try {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const away = await context.newPage();
  page = await context.newPage();
  monitor(page, 'game');
  // Playwright otherwise emulates focus continuously for each page, even in a background tab.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await page.bringToFront();

  step = 'opening and keyboard guide';
  await open(page);
  const opening = await read();
  assert.equal(opening.ticks, 0);
  assert.ok(opening.player.x < opening.boss.x);
  assert.equal(opening.player.facing, 1);
  assert.equal(opening.boss.facing, -1);
  assert.match(await text('#opening'), /press\s+enter\s+to fight/i);
  assert.equal(await page.locator('#player-health').getAttribute('aria-valuenow'), '100');
  assert.equal(await page.locator('#boss-health').getAttribute('aria-valuenow'), '100');
  assert.equal(await text('#boss-phase'), 'I');
  assert.equal(await text('#elapsed'), '0:00');
  assert.equal(await text('#combo'), '0');
  assert.equal(await text('#record-combo'), '0');
  assert.equal(await text('#record-fastest'), '—');
  assert.ok(await page.locator('[title="Phase threshold: 60 percent"]').isVisible());
  assert.ok(await page.locator('[title="Phase threshold: 30 percent"]').isVisible());
  const guide = await text('.controls');
  for (const label of [/\bWASD\b/i, /Arrows/i, /Dash/i, /Chain/i, /Shoulder rush/i, /Jump kick/i, /Dragon Burst/i, /\bEnter\b/i, /\bP\b/i, /(?:Esc|Escape)/i]) {
    assert.match(guide, label, `Opening guide missing ${label}`);
  }
  assert.match(await text('.sound'), /\bM\b/i);
  assert.equal(await page.evaluate(() => document.hasFocus() && document.activeElement?.id === 'stage'), true);
  assert.deepEqual(await page.evaluate(() => {
    const trace = window.__duel();
    const descriptor = Object.getOwnPropertyDescriptor(window, '__duel');
    return [descriptor.writable, descriptor.configurable,
      ...[trace, trace.player, trace.boss, trace.records, trace.events].map(Object.isFrozen)];
  }), [false, false, true, true, true, true, true]);
  evidence.opening = { guide, state: opening };
  evidence.entry = await page.locator('script[type="module"][src]').getAttribute('src');
  await snap('opening');

  step = 'WASD and arrow movement';
  await press('Enter');
  await mode('fight');
  await hidden('#opening');
  evidence.movement = {};
  for (const [key, axis, sign] of [
    ['w', 'y', -1], ['s', 'y', 1], ['a', 'x', -1], ['d', 'x', 1],
    ['ArrowUp', 'y', -1], ['ArrowDown', 'y', 1], ['ArrowLeft', 'x', -1], ['ArrowRight', 'x', 1],
  ]) evidence.movement[key] = await travel(key, axis, sign, 8);
  await pauseRestart(opening);

  step = 'trusted tab focus loss, frozen clock and held-input clear';
  // A foreground tab switch is not a synthetic game blur or a forced game state change.
  await afterTicks(0, 65);
  const fromFocus = await read();
  await page.keyboard.down('ArrowDown');
  try {
    await wait(y => window.__duel().player.y >= y + 12, fromFocus.player.y);
    await away.bringToFront();
    await wait(() => !document.hasFocus() && window.__duel().mode === 'paused');
    await shown('#pause');
    const focusedWhilePaused = await page.evaluate(() => document.hasFocus());
    assert.equal(focusedWhilePaused, false);
    const frozen = await read();
    const clock = await text('#elapsed');
    assert.notEqual(clock, '0:00', 'Focus test must freeze a running clock');
    assert.match(await text('#pause'), /R\s+to restart/i);
    assert.ok(await page.locator('.controls').isVisible());
    // 1.1 s is intentional: elapsed text must not advance even by one display unit.
    await new Promise(resolve => setTimeout(resolve, 1100));
    assert.deepEqual(await read(), frozen);
    assert.equal(await text('#elapsed'), clock);
    await page.bringToFront();
    await wait(() => document.hasFocus());
    assert.deepEqual(await read(), frozen, 'Refocus must not automatically resume');
    await snap('pause');
    await resume();
    await afterTicks(frozen.ticks, 10);
    const afterResume = await read();
    assert.equal(afterResume.player.y, frozen.player.y, 'Held arrow moved the player after focus recovery');
    evidence.focus = { fromFocus, frozen, clock, afterResume };
  } finally { await page.keyboard.up('ArrowDown'); }
  await pause('p');
  await resume('p');
  await pause('Escape');
  await resume('Escape');
  await pauseRestart(opening);

  step = 'left and right double-tap dash; J shoulder';
  await doubleTap('ArrowLeft');
  await wait(() => window.__duel().player.pose === 'dash');
  const leftDash = await read();
  assert.equal(leftDash.player.facing, -1);
  assert.ok(leftDash.player.x < opening.player.x);
  await pauseRestart(opening);
  await doubleTap('d');
  // Playwright polls the durable dash event, then sends J while its 20-tick window is open.
  await press('j');
  await event('windup', 'shoulder');
  await event('recovered', 'shoulder');
  const shoulder = await read();
  assert.equal(shoulder.player.facing, 1);
  assert.ok(shoulder.player.x > opening.player.x);
  assert.equal(shoulder.events.some(e => e.move === 'strike'), false);
  evidence.dash = { leftDash, shoulder };
  await pauseRestart(opening);

  step = 'J+K overlap: J first, different-depth miss';
  await travel('s', 'y', 1, 62);
  await chord('j', 'k');
  await event('miss', 'burst');
  const miss = await read();
  assert.equal(miss.player.hp, opening.player.hp);
  assert.equal(miss.boss.hp, opening.boss.hp);
  assert.equal(miss.player.z, 0);
  assert.deepEqual(miss.events.filter(e => e.actor === 'guan' && e.kind !== 'recovered').map(e => [e.kind, e.move]),
    [['windup', 'burst'], ['miss', 'burst']], 'Chord must not leak strike/jump or damage');
  await pauseRestart(opening);

  step = 'J+K overlap: K first, close-range hit and HP cost';
  await travel('d', 'x', 1, 48);
  await chord('k', 'j');
  await event('hit', 'burst');
  // Pause on contact for evidence: screenshots can take longer than an attack at 1080p.
  await pause();
  const burstPose = await read();
  assert.equal(burstPose.player.actionName, 'burst');
  await snap('paused-burst');
  await resume();
  await event('recovered', 'burst');
  const hit = await read();
  assert.equal(hit.player.hp, opening.player.hp - 5);
  assert.ok(hit.boss.hp < opening.boss.hp);
  assert.equal(hit.player.z, 0);
  assert.deepEqual(hit.events.filter(e => e.actor === 'guan').map(e => [e.kind, e.move]),
    [['windup', 'burst'], ['hit', 'burst'], ['damage', 'burst'], ['recovered', 'burst']]);
  assert.equal(findEvent(hit, 'hit', 'burst').tick, findEvent(hit, 'damage', 'burst').tick);
  assert.equal(await page.evaluate(() => window.__duel().events.every(Object.isFrozen)), true);
  evidence.burst = { miss, burstPose, hit };
  await pauseRestart(opening);

  step = 'stationary and moving K then J; restart while held and airborne';
  evidence.jumpKick = {};
  for (const moving of [false, true]) {
    if (moving) await page.keyboard.down('ArrowLeft');
    try {
      await press('k');
      await wait(() => window.__duel().player.pose === 'jump' && window.__duel().player.z > 0);
      const jump = await read();
      await press('j');
      await wait(() => window.__duel().player.actionName === 'kick' && window.__duel().player.frame >= 3);
      await pause();
      const kick = await read();
      assert.equal(kick.player.actionName, 'kick');
      assert.ok(kick.player.z > 0);
      assert.equal(kick.events.some(e => e.move === 'burst' || e.move === 'strike'), false);
      if (moving) {
        assert.ok(kick.player.x < jump.player.x && jump.player.x < opening.player.x, 'Moving kick needs airborne horizontal travel');
        await snap('paused-moving-kick');
        evidence.jumpKick.moving = { jump, kick, reset: await cleanFrom('r', opening) };
      } else {
        assert.equal(kick.player.x, opening.player.x, 'Stationary kick moved horizontally');
        await snap('paused-stationary-kick');
        await resume();
        await event('landing', undefined);
        const landed = await read();
        assert.equal(landed.player.z, 0);
        evidence.jumpKick.stationary = { jump, kick, landed };
        await pauseRestart(opening);
      }
    } finally { if (moving) await page.keyboard.up('ArrowLeft'); }
  }

  step = 'confirmed J strike and longest combo persistence';
  await travel('ArrowRight', 'x', 1, 64);
  await press('j');
  await event('damage', 'strike');
  const strike = await read();
  assert.equal(strike.combo, 1);
  assert.equal(strike.records.longestCombo, 1);
  assert.equal(await text('#record-combo'), '1');
  await press('m');
  await wait(() => window.__duel().muted === true);
  await wait(() => document.getElementById('sound-state').textContent === 'Sound muted');
  await page.reload({ waitUntil: 'load' });
  await mode('ready');
  const persisted = await read();
  assert.equal(persisted.muted, true);
  assert.deepEqual(persisted.records, { fastestVictory: null, longestCombo: 1, muted: true });
  assert.equal(await text('#sound-state'), 'Sound muted');
  assert.equal(await text('#record-combo'), '1');
  await press('m');
  await wait(() => document.getElementById('sound-state').textContent === 'Sound on');
  await open(page, plainUrl);
  assert.equal(await page.evaluate(() => typeof window.__duel), 'undefined', 'Production URL must not expose trace');
  assert.equal(await text('#sound-state'), 'Sound on');
  assert.equal(await text('#record-combo'), '1');
  await press('Enter');
  await hidden('#opening');
  await press('p');
  await shown('#pause');
  evidence.persistence = { strike, persisted };

  step = 'real defeat overlay, frozen result and clean Enter retries';
  await open(page);
  const withRecords = await read();
  assert.equal(withRecords.records.longestCombo, 1);
  assert.equal(withRecords.records.muted, false);
  await press('Enter');
  evidence.losses = [];
  for (let i = 0; i < 2; i++) {
    await travel('ArrowRight', 'x', 1, 60);
    await mode('loss', 65000);
    await shown('#result');
    assert.match(await text('#result-title'), /^defeat$/i);
    assert.match(await text('#result'), /\d+:\d{2}(?:\.\d{2})?\s+elapsed.*Best combo\s+0.*Enter\s+to retry/is);
    const finished = await read();
    assert.equal(finished.player.hp, 0);
    assert.equal(finished.boss.hp, finished.boss.maxHp);
    if (i === 0) {
      await new Promise(resolve => setTimeout(resolve, 1250));
      await snap('defeat');
    }
    const { rendered: _current, ...frozenCombat } = await read();
    const { rendered: _initial, ...finishedCombat } = finished;
    assert.deepEqual(frozenCombat, finishedCombat, 'Combat advanced after defeat');
    evidence.losses.push({ finished, retried: await cleanFrom('Enter', withRecords) });
  }
  await context.close();

  step = 'unavailable localStorage and failing storage methods';
  evidence.storageFailure = {};
  for (const failure of ['getter', 'methods']) {
    const blocked = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    await blocked.addInitScript(failure => {
      const deny = () => { throw new DOMException('Storage blocked by browser test', 'SecurityError'); };
      if (failure === 'getter') Object.defineProperty(window, 'localStorage', { get: deny });
      else for (const method of ['getItem', 'setItem']) Object.defineProperty(Storage.prototype, method, { value: deny });
    }, failure);
    page = await blocked.newPage();
    monitor(page, `storage ${failure}`);
    await open(page);
    await press('Enter');
    await mode('fight');
    await travel('d', 'x', 1, 64);
    await press('j');
    await event('damage', 'strike');
    await press('m');
    await wait(() => document.getElementById('sound-state').textContent === 'Sound muted');
    const inMemory = await read();
    assert.equal(inMemory.records.longestCombo, 1);
    assert.equal(inMemory.muted, true);
    await page.reload({ waitUntil: 'load' });
    await mode('ready');
    const reloaded = await read();
    assert.deepEqual(reloaded.records, { fastestVictory: null, longestCombo: 0, muted: false });
    assert.equal(await text('#sound-state'), 'Sound on');
    evidence.storageFailure[failure] = { inMemory, reloaded };
    await blocked.close();
  }

  assert.deepEqual(errors, []);
  await writeFile(join(root, 'trace.json'), JSON.stringify(evidence, null, 2));
  console.log(`PASS: G2 browser controls, pause/focus, defeat/retries and storage in ${channel} ${viewport.width}×${viewport.height}; ${root}`);
} catch (error) {
  const state = page && await read().catch(() => undefined);
  await writeFile(join(root, 'failure.json'), JSON.stringify({ ...evidence, step, state, error: String(error) }, null, 2));
  if (capture && page) await snap('failure').catch(() => {});
  console.error(`FAIL: ${step}; ${root}`);
  throw error;
} finally {
  await browser.close();
}
