import assert from 'node:assert/strict';
import {mkdir, writeFile, copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';

const url = process.env.DUEL_URL || 'http://127.0.0.1:4173';
const root = resolve(process.env.DUEL_ARTIFACTS || 'artifacts/g1');
const channel = process.env.DUEL_CHANNEL || 'chrome';
const width = Number(process.env.DUEL_WIDTH || 1280);
const height = Number(process.env.DUEL_HEIGHT || 720);
const capture = process.env.DUEL_CAPTURE !== '0';
await mkdir(root, {recursive: true});
const browser = await chromium.launch({channel, headless: true});
const errors = [];
const trace = {};
const wait = async (page, predicate) => page.waitForFunction(predicate, undefined, {timeout: 8000});
const read = (page) => page.evaluate(() => window.__duel());
const press = (page, key) => page.keyboard.press(key);
async function held(page, key, predicate) {
  await page.keyboard.down(key);
  try { await wait(page, predicate); } finally { await page.keyboard.up(key); }
}

try {
  for (const direction of ['right', 'left']) {
    const context = await browser.newContext({viewport: {width,height}, deviceScaleFactor: 1,
      ...(capture && {recordVideo: {dir: root, size: {width,height}}})});
    const page = await context.newPage();
    const video = page.video();
    page.on('pageerror', err => errors.push(String(err)));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.goto(`${url}/?trace`, {waitUntil: 'networkidle'});
    await wait(page, () => window.__duel?.().mode === 'ready');
    assert.equal(await page.locator('canvas').count(), 1);
    assert.match(await page.locator('#opening').innerText(), /enter to fight/i);
    if (direction === 'right') await page.screenshot({path: `${root}/opening.png`});
    await press(page, 'Enter');

    if (direction === 'right') {
      await held(page, 'ArrowRight', () => {
        const {player,boss} = window.__duel();
        return boss.x - player.x < 145;
      });
    } else {
      // Use the second depth lane to circle and come back on Lü Bu's far side.
      await held(page, 'ArrowDown', () => window.__duel().player.y > 597);
      await held(page, 'ArrowRight', () => {
        const {player,boss} = window.__duel();
        return player.x - boss.x > 157;
      });
      await held(page, 'ArrowUp', () => window.__duel().player.y < 548);
      await held(page, 'ArrowLeft', () => {
        const {player,boss} = window.__duel();
        return player.x - boss.x < 144;
      });
    }
    const prior = await read(page);
    assert.equal(prior.player.facing, direction === 'right' ? 1 : -1);
    await press(page, 'j');
    await wait(page, () => window.__duel().events.some(e => e.actor === 'guan' && e.kind === 'hit'));
    if (width <= 1280) await page.screenshot({path: `${root}/${direction}-hit.png`});
    await wait(page, () => window.__duel().events.some(e => e.actor === 'lu' && e.kind === 'windup'));
    await held(page, 'ArrowUp', () => window.__duel().player.y < 452);
    await wait(page, () => window.__duel().events.some(e => e.actor === 'lu' && e.kind === 'miss'));
    await page.screenshot({path: `${root}/${direction}-sidestep.png`});
    await wait(page, () => window.__duel().events.some(e => e.actor === 'lu' && e.kind === 'recovered'));
    const after = await read(page);
    assert.equal(after.player.hp, after.player.maxHp, 'avoided rush dealt damage');
    assert.ok(after.boss.hp < after.boss.maxHp);
    assert.equal(after.boss.facing, direction === 'right' ? -1 : 1);
    assert.equal(after.events.filter(e => e.kind === 'hit' || e.kind === 'miss').length, 2, 'exactly one resolution per action');
    trace[direction] = {prior, after};
    await context.close();
    if (video) await copyFile(await video.path(), `${root}/${direction}-continuous.webm`);
  }
  assert.deepEqual(errors, []);
  await writeFile(`${root}/trace.json`, JSON.stringify({url, channel, viewport: {width,height}, errors, ...trace}, null, 2));
  console.log(`PASS: two uninterrupted directions in ${channel} ${width}×${height}; ${root}`);
} finally { await browser.close(); }
