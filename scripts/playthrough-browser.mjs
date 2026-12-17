import assert from 'node:assert/strict';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { armAudioRecorder, audioInfo, audioRecorderInfo, installAudioTap, measureAudio, saveAudioRecorder } from './playthrough-audio.mjs';

// Build and start `npm run preview`, then run `node scripts/playthrough-browser.mjs`.
// Uses only stock state read through ?trace and trusted Playwright keyboard input.
// The browser clock is never altered. DUEL_AUDIO=1 records the post-mix audio and
// raw canvas separately; Playwright's continuous WebM includes the HUD but is silent.
const url = new URL(process.env.DUEL_URL || 'http://127.0.0.1:4173');
url.searchParams.set('trace', '');
const root = resolve(process.env.DUEL_ARTIFACTS || 'artifacts/g4/playthrough');
const channel = process.env.DUEL_CHANNEL || 'chrome';
const viewport = { width: Number(process.env.DUEL_WIDTH || 1280), height: Number(process.env.DUEL_HEIGHT || 720) };
const capture = process.env.DUEL_CAPTURE !== '0';
const audioCapture = process.env.DUEL_AUDIO === '1';
const maxMs = Number(process.env.DUEL_MAX_MS || 180000);
assert.ok(Number.isFinite(maxMs) && maxMs > 0, 'DUEL_MAX_MS must be positive');
await mkdir(root, { recursive: true });
const videoDir = join(root, '.recording');

const browser = await chromium.launch({ channel, headless: true });
const startedAt = new Date().toISOString();
const timeZero = performance.now();
const wallMs = () => Math.round(performance.now() - timeZero);
const matchTime = tick => Math.round(tick * 1000 / 60);
const phaseLabels = ['I', 'II', 'III'];
const evidence = {
  method: 'Scripted, not human. Trusted Playwright keyboard events drive the built game at normal browser speed. The controller reads only the read-only ?trace snapshot; no game mutations or clock overrides.',
  timebase: 'wallMs and observedWallMs are monotonic host milliseconds since startedAt; gameMs derives from the 60 Hz combat ticks. Input observedTick is the trace tick before the key command, not a dispatch acknowledgement.',
  startedAt, url: url.href, channel, viewport, milestones: [], inputs: [], events: [], samples: [], errors: [],
};
let context, page, video, last, failure;
const held = new Set();
const seen = new Set();
const phaseAudio = [];
const read = () => page.evaluate(() => window.__duel());
function samplePhaseAudio(phase) {
  if (audioCapture) phaseAudio.push(measureAudio(page, 1600)
    .then(sample => ({ phase, ...sample }), error => ({ phase, error: String(error) })));
}
const mark = (name, state, detail = {}) => {
  const entry = { name, wallMs: wallMs(), tick: state.ticks, gameMs: matchTime(state.ticks), mode: state.mode,
    phase: state.phase, hp: [state.player.hp, state.boss.hp], ...detail };
  evidence.milestones.push(entry);
  return entry;
};
const snap = name => capture && page.screenshot({ path: join(root, `${name}.png`) });
const send = async (action, key, tick) => {
  const at = wallMs();
  await page.keyboard[action](key);
  evidence.inputs.push({ action, key, observedTick: tick, wallMs: at });
};
async function setMovement(next, tick) {
  for (const key of held) if (!next.includes(key)) {
    await send('up', key, tick);
    held.delete(key);
  }
  for (const key of next) if (!held.has(key)) {
    await send('down', key, tick);
    held.add(key);
  }
}

// Pacing strategy 2: align for a strike, step out of the depth lane during a
// telegraph, and press J again during a confirmed strike to buffer a follow-up.
// Use minimum tick spacing, not tick modulo: real render frames can cross ticks.
function decision(s, lastJ) {
  const p = s.player, b = s.boss;
  const dx = b.x - p.x, dy = b.y - p.y;
  const threat = s.warning && s.warning !== 'Lü Bu is recovering' && b.actionName !== 'guard'
    && !s.warning.startsWith('Guard');
  const blocked = b.guarding || b.down || b.protection;
  const move = [];
  let strike = false;
  if (threat) {
    if (!(Math.abs(dy) < 24 && p.pose === 'action')) {
      move.push(p.y < 461 ? 's' : p.y > 583 ? 'w' : dy >= 0 ? 'w' : 's');
    }
  } else if (!p.stun && !p.down && !p.actionName) {
    if (Math.abs(dx) > 155 || (dx !== 0 && p.facing !== Math.sign(dx))) move.push(dx > 0 ? 'd' : 'a');
    if (Math.abs(dy) > 14) move.push(dy >= 0 ? 's' : 'w');
    strike = move.length === 0 && !blocked && s.ticks - lastJ >= 5;
  }
  if (p.actionName === 'strike' && !threat && !blocked && s.combo > 0 && s.ticks - lastJ >= 7) strike = true;
  return { move, strike };
}

try {
  context = await browser.newContext({ viewport, deviceScaleFactor: 1,
    ...(capture && { recordVideo: { dir: videoDir, size: viewport } }) });
  evidence.recordingContextWallMs = wallMs();
  page = await context.newPage();
  video = page.video();
  if (audioCapture) await installAudioTap(page);
  page.on('pageerror', error => evidence.errors.push(String(error)));
  page.on('console', msg => { if (msg.type() === 'error') evidence.errors.push(msg.text()); });
  page.on('requestfailed', req => evidence.errors.push(`${req.url()}: ${req.failure()?.errorText}`));
  page.on('response', res => { if (res.status() >= 400) evidence.errors.push(`${res.status()} ${res.url()}`); });
  const response = await page.goto(url.href, { waitUntil: 'load' });
  assert.ok(response?.ok(), `Could not load ${url.href}`);
  await page.waitForFunction(() => window.__duel?.().mode === 'ready');
  assert.equal(await page.locator('canvas').count(), 1);
  assert.equal(await page.locator('script[src*="/@vite/client"]').count(), 0, 'Use a production build, not the dev server');
  evidence.entry = await page.locator('script[type="module"][src]').getAttribute('src');
  assert.ok(evidence.entry, 'Missing built module entry');
  if (process.env.DUEL_EXPECT_ENTRY) {
    assert.equal(basename(evidence.entry), process.env.DUEL_EXPECT_ENTRY, 'Unexpected build entry');
  }
  assert.deepEqual(await page.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(window, '__duel');
    const s = window.__duel();
    return [document.hasFocus() && document.activeElement?.id === 'stage', d.writable, d.configurable,
      ...[s, s.player, s.boss, s.records, s.events].map(Object.isFrozen)];
  }), [true, false, false, true, true, true, true, true], 'Stage focus and immutable trace');
  const opening = evidence.opening = await read();
  assert.deepEqual([opening.player.hp, opening.player.maxHp, opening.boss.hp, opening.boss.maxHp], [100, 100, 1050, 1050]);
  assert.equal(opening.ticks, 0);
  assert.equal(opening.phase, 1);
  assert.equal(await page.locator('#boss-phase').innerText(), 'I');
  assert.match(await page.locator('#opening').innerText(), /enter\s+to fight/i);
  mark('opening', opening);
  await snap('opening');
  if (capture) await sleep(600);
  if (audioCapture) {
    assert.deepEqual(await audioInfo(page), [], 'Production audio must not initialize before a trusted gesture');
    assert.equal(opening.muted, false);
    await armAudioRecorder(page);
  }
  await send('press', 'Enter', 0);
  if (audioCapture) {
    evidence.audioCapture = await audioRecorderInfo(page);
    const contexts = evidence.audioCapture.contexts = await audioInfo(page);
    assert.equal(contexts.length, 1);
    assert.equal(contexts[0].userActivation, true, 'AudioContext constructed during trusted activation');
    assert.deepEqual(contexts[0].tracks, ['live']);
    assert.equal(evidence.audioCapture.recorderState, 'recording');
    assert.equal(evidence.audioCapture.audio.length, 1);
    assert.equal(evidence.audioCapture.video.length, 1);
  }
  last = await read();
  assert.equal(last.mode, 'fight');
  const start = mark('phase-I', last);
  samplePhaseAudio(1);
  const phases = [1];
  let lastJ = -Infinity, lastSample = -60, minPlayerHp = opening.player.hp, previousTick = -1;

  for (;;) {
    last = await read();
    const observedAt = wallMs();
    const { ticks, phase, player, boss, mode } = last;
    minPlayerHp = Math.min(minPlayerHp, player.hp);
    for (const e of last.events) {
      const identity = JSON.stringify(e);
      if (seen.has(identity)) continue;
      seen.add(identity);
      evidence.events.push({ ...e, gameMs: matchTime(e.tick), observedWallMs: observedAt });
    }
    if (phase !== phases.at(-1)) {
      phases.push(phase);
      const transition = evidence.events.find(e => e.kind === `phase-${phase}`);
      assert.ok(transition, `Missing trace event for phase ${phase}`);
      const hud = await page.locator('#boss-phase').innerText();
      assert.equal(hud, phaseLabels[phase - 1]);
      mark(`phase-${hud}`, last, { transitionTick: transition.tick, hud });
      samplePhaseAudio(phase);
      console.log(`Phase ${phase}: tick ${ticks}, HP ${player.hp}/${boss.hp}`);
    }
    if (ticks - lastSample >= 60 || mode !== 'fight') {
      evidence.samples.push({ wallMs: observedAt, tick: ticks, gameMs: matchTime(ticks), phase, mode,
        hp: [player.hp, boss.hp], position: [[player.x, player.y], [boss.x, boss.y]], warning: last.warning });
      lastSample = ticks;
    }
    if (mode !== 'fight') break;
    assert.ok(observedAt - start.wallMs < maxMs, `Duel exceeded ${maxMs} ms at tick ${ticks}`);
    if (ticks !== previousTick) {
      const { move, strike } = decision(last, lastJ);
      if (strike) { await send('press', 'j', ticks); lastJ = ticks; }
      await setMovement(move, ticks);
      previousTick = ticks;
    }
    await sleep(8);
  }
  await setMovement([], last.ticks);
  const finished = evidence.finished = last;
  const finish = mark(last.mode, last);
  evidence.summary = { phases, minPlayerHp, bestCombo: last.bestCombo,
    bossWindups: [...new Set(evidence.events.filter(e => e.actor === 'lu' && e.kind === 'windup').map(e => e.move))],
    gameSeconds: last.ticks / 60, fightWallSeconds: (finish.wallMs - start.wallMs) / 1000 };
  assert.equal(last.mode, 'win', 'Expected stock-health victory');
  assert.deepEqual(phases, [1, 2, 3]);
  assert.equal(last.boss.hp, 0);
  assert.ok(last.player.hp > 0);
  assert.deepEqual([last.player.maxHp, last.boss.maxHp], [100, 1050]);
  assert.deepEqual(evidence.summary.bossWindups.toSorted(), ['grab', 'guard', 'rush', 'spin', 'swing']);
  assert.equal(finished.records.fastestVictory, finished.ticks);
  await page.locator('#result').waitFor({ state: 'visible' });
  const result = evidence.resultText = await page.locator('#result').innerText();
  assert.match(result, /victory.*elapsed.*best combo.*enter\s+to retry/is);
  await sleep(capture ? 1700 : 200);
  await snap('victory');
  const { rendered: _settled, ...settledCombat } = await read();
  const { rendered: _initial, ...finishedCombat } = finished;
  assert.deepEqual(settledCombat, finishedCombat, 'Result should freeze combat, not presentation');

  await send('press', 'Enter', finished.ticks);
  await page.locator('#result').waitFor({ state: 'hidden' });
  const retry = evidence.retry = await read();
  assert.equal(retry.mode, 'fight');
  assert.equal(retry.phase, 1);
  assert.equal(retry.combo, 0);
  assert.equal(retry.bestCombo, 0);
  assert.deepEqual(retry.events, []);
  assert.deepEqual(retry.player, opening.player);
  assert.deepEqual(retry.boss, opening.boss);
  assert.deepEqual(retry.records, finished.records);
  assert.equal(await page.locator('#player-health').getAttribute('aria-valuenow'), '100');
  assert.equal(await page.locator('#boss-health').getAttribute('aria-valuenow'), '100');
  mark('Enter retry', retry);
  await snap('retry');
  if (audioCapture) {
    const phases = evidence.audioCapture.phasePcm = await Promise.all(phaseAudio);
    assert.deepEqual(phases.map(sample => sample.phase), [1, 2, 3]);
    for (const sample of phases) {
      assert.equal(sample.context, 'running', JSON.stringify(sample));
      assert.ok(sample.peak > 0.01 && sample.rms > 0.001, `No post-mix signal: ${JSON.stringify(sample)}`);
    }
    // Prove mute after the uninterrupted duel, using the same live production mix.
    const mute = evidence.audioCapture.mutePcm = {};
    mute.before = await measureAudio(page, 500);
    await send('press', 'm', (await read()).ticks);
    assert.equal((await read()).muted, true);
    assert.equal(await page.locator('#sound-state').innerText(), 'Sound muted');
    mark('M muted after retry', await read());
    await sleep(200); // Exclude release fade and the analyser's history buffer.
    mute.muted = await measureAudio(page, 500);
    await send('press', 'm', (await read()).ticks);
    assert.equal((await read()).muted, false);
    assert.equal(await page.locator('#sound-state').innerText(), 'Sound on');
    mark('M unmuted after retry', await read());
    await sleep(100);
    mute.after = await measureAudio(page, 500);
    assert.ok(mute.before.peak > 0.01 && mute.after.peak > 0.01, 'Expected audio before mute and after unmute');
    assert.ok(mute.muted.peak <= 1e-5, `Mute leaked audible signal: ${mute.muted.peak}`);
  }
  if (capture) await sleep(800);
  assert.deepEqual(evidence.errors, []);
} catch (error) {
  failure = error;
  evidence.failure = { error: String(error), last };
  if (page && capture) await snap('failure').catch(() => {});
} finally {
  if (audioCapture && evidence.audioCapture) {
    try {
      const name = failure ? 'failed-playthrough-av.webm' : 'playthrough-av.webm';
      const output = join(root, name);
      const saved = await saveAudioRecorder(page, output);
      assert.ok(saved, 'Expected canvas A/V recording');
      assert.equal((await stat(output)).size, saved.bytes);
      evidence.audioCapture.file = { name, includesHud: false, audio: 'Native post-mix, Opus', ...saved };
    } catch (error) {
      failure ??= error;
      evidence.audioCapture.recordingError = String(error);
    }
  }
  try {
    evidence.recordingEndWallMs = wallMs();
    await context?.close();
    if (video) {
      const name = failure ? 'failed-playthrough.webm' : 'playthrough.webm';
      const output = join(root, name);
      await video.saveAs(output);
      const size = (await stat(output)).size;
      assert.ok(size > 0, 'Browser recording is empty');
      evidence.video = { name, bytes: size, audio: false, continuous: true };
    }
  } catch (error) {
    failure ??= error;
    evidence.recordingError = String(error);
  } finally { await browser.close(); }
  await writeFile(join(root, failure ? 'failure.json' : 'playthrough.json'), `${JSON.stringify(evidence, null, 2)}\n`);
}
if (failure) throw failure;
console.log(`PASS: scripted browser victory in ${evidence.summary.gameSeconds.toFixed(2)}s game / ${evidence.summary.fightWallSeconds.toFixed(2)}s wall; phases I–III and clean Enter retry: ${root}`);
