// G2. Real browser keyboard input; only the stated combat fixtures mutate state.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

import { pathToFileURL } from "node:url";

export async function controls({
  channel = "chrome",
  width = 1280,
  url = "http://localhost:5173/",
  out = "evidence/g3/controls",
} = {}) {
  const viewport = { width, height: (width * 9) / 16 };
  let bossMax;
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel, headless: true });
  const errors = [],
    checkpoints = [];
  const report = {
    channel,
    viewport,
    url,
    browser: browser.version(),
    errors,
    checkpoints,
    completed: false,
  };

  async function open(blockStorage = false) {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("console", (msg) => {
      if (msg.type() === "error")
        errors.push(`${msg.location().url}: ${msg.text()}`);
    });
    page.on("pageerror", (e) => errors.push(e.stack || e.message));
    page.on("requestfailed", (req) =>
      errors.push(`${req.url()}: ${req.failure()?.errorText}`),
    );
    page.on("response", (res) => {
      if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`);
    });
    if (blockStorage)
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException("Storage denied", "SecurityError");
          },
        });
      });
    await page.goto(new URL("?trace", url).href);
    await page.waitForFunction(
      () => window.duel && window.mode === "start",
      null,
      { timeout: 15000 },
    );
    report.userAgent = await page.evaluate(() => navigator.userAgent);
    report.canvas = await page.locator("canvas").boundingBox();
    assert.ok(Math.abs(report.canvas.width - viewport.width) < 1);
    assert.ok(Math.abs(report.canvas.height - viewport.height) < 1);
    return page;
  }

  async function record(page, label, screenshot = false) {
    const state = await page.evaluate(() => {
      const { tick, player, boss, combo, bestCombo, result } = window.duel;
      return {
        mode: window.mode,
        tick,
        player,
        boss,
        combo,
        bestCombo,
        result,
        ui: document.body.innerText,
      };
    });
    checkpoints.push({ label, ...state });
    if (screenshot) await page.screenshot({ path: `${out}/${label}.png` });
    return state;
  }

  const mode = (page, name) =>
    page.waitForFunction((n) => window.mode === n, name);
  const action = (page, name) =>
    page.waitForFunction((n) => window.duel.player.action === n, name);
  const saved = (page) =>
    page.evaluate(() => JSON.parse(localStorage.getItem("huarong")));
  async function retry(page, key = "Enter") {
    await page.keyboard.press(key);
    await mode(page, "play");
    await page.waitForFunction(() => window.duel.tick >= 5);
    const s = await record(page, `retry-${key}`);
    assert.ok(s.tick < 30 && s.player.hp === 100 && s.boss.hp === bossMax);
    assert.equal(s.player.action, "idle");
    assert.equal(s.player.x, 464);
    assert.equal(s.player.z, 0);
    assert.equal(s.combo, 0);
    assert.equal(s.bestCombo, 0);
    assert.equal(s.result, "");
    assert.equal(await page.locator("article").isVisible(), false);
  }
  async function restart(page) {
    await page.keyboard.press("Escape");
    await mode(page, "pause");
    await retry(page, "r");
  }

  async function outcomes(page, name, label = name) {
    // Next tick: attacker(s) one tick before impact; both health bars at 1.
    await page.evaluate((name) => {
      const d = window.duel;
      Object.assign(d.player, {
        x: 500,
        hp: 1,
        action: name === "Defeat" ? "idle" : "strike",
        age: name === "Defeat" ? 0 : 19,
      });
      Object.assign(d.boss, {
        x: 720,
        hp: 1,
        action: name === "Victory" ? "idle" : "rush",
        age: name === "Victory" ? 0 : 27,
      });
    }, name);
    await mode(page, "end");
    const s = await record(page, label, true);
    assert.equal(s.result, name);
    assert.equal(s.player.hp, name === "Victory" ? 1 : 0);
    assert.equal(s.boss.hp, name === "Defeat" ? 1 : 0);
    const overlay = await page.locator("article").innerText();
    assert.ok(overlay.includes(name), overlay);
    assert.match(overlay, /Enter\s+to retry/i);
    assert.match(overlay, /best.*combo/i);
    assert.equal(await page.evaluate(() => window.duel.tick), s.tick);
    return s.tick;
  }

  async function movement(page) {
    const key = page.keyboard;
    for (const [code, axis, sign] of [
      ["KeyD", "x", 1],
      ["KeyA", "x", -1],
      ["KeyW", "y", -1],
      ["KeyS", "y", 1],
      ["ArrowRight", "x", 1],
      ["ArrowLeft", "x", -1],
      ["ArrowUp", "y", -1],
      ["ArrowDown", "y", 1],
    ]) {
      const start = await page.evaluate((a) => window.duel.player[a], axis);
      await key.down(code);
      await page.waitForFunction(
        ([a, s, n]) => (window.duel.player[a] - n) * s >= 8,
        [axis, sign, start],
      );
      await key.up(code);
      await action(page, "idle");
      const { player } = await record(page, code);
      if (axis === "x") assert.equal(player.face, sign);
    }
    await key.press("p");
    await mode(page, "pause");
    const paused = await record(page, "pause", true);
    assert.match(paused.ui, /paused/i);
    assert.match(paused.ui, /restart/i);
    assert.match(paused.ui, /Jump/i);
    await key.press("j", { delay: 80 });
    assert.equal(await page.evaluate(() => window.duel.tick), paused.tick);
    await key.press("Escape");
    await mode(page, "play");
    await key.down("ArrowDown");
    await action(page, "walk");
    // Chromium automation may emulate focus even on background tabs. Disable that
    // emulation before activating the second tab, rather than injecting a blur.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
    const other = await page.context().newPage();
    await other.bringToFront();
    await page.waitForFunction(() => window.mode === "pause", null, {
      polling: 100,
    });
    await page.bringToFront();
    await other.close();
    const blur = await record(page, "focus-loss", true);
    assert.equal(blur.mode, "pause");
    await key.press("Enter");
    await mode(page, "play");
    await page.waitForFunction((t) => window.duel.tick >= t + 10, blur.tick);
    const resume = await record(page, "resume-with-key-held");
    assert.equal(resume.player.y, blur.player.y);
    assert.equal(resume.player.action, "idle");
    await key.up("ArrowDown");
    await key.press("Escape");
    await mode(page, "pause");
    await key.press("p");
    await mode(page, "play");
    await key.down("a");
    await action(page, "walk");
    await restart(page);
    await key.up("a");
  }

  async function attacks(page) {
    const key = page.keyboard;
    for (const code of ["ArrowLeft", "KeyD"]) {
      await key.press(code, { delay: 45 });
      await action(page, "idle");
      await key.down(code);
      await action(page, "dash");
      const { player } = await record(page, `dash-${code}`);
      assert.equal(player.face, code === "KeyD" ? 1 : -1);
      await key.press("j", { delay: 50 });
      await key.up(code);
      await action(page, "shoulder");
      await record(page, `shoulder-${code}`, true);
      await restart(page);
    }
    for (const moving of [false, true]) {
      if (moving) await key.down("d");
      await key.press("k", { delay: 50 });
      await action(page, "jump");
      await key.press("j", { delay: 50 });
      await action(page, "kick");
      await page.waitForFunction(() => window.duel.player.age >= 14);
      const { player } = await record(
        page,
        moving ? "moving-kick" : "stationary-kick",
        true,
      );
      assert.ok(player.z > 0 && player.action === "kick");
      assert.equal(player.x > 464, moving);
      if (moving) await key.up("d");
      await restart(page);
    }
    await page.evaluate(() => {
      window.duel.player.x = 600;
    });
    await key.down("j");
    await key.down("k");
    await action(page, "burst");
    await key.up("j");
    await key.up("k");
    await page.waitForFunction((max) => window.duel.boss.hp < max, bossMax);
    const burst = await record(page, "burst", true);
    assert.equal(burst.player.hp, 95);
    await restart(page);
    await page.evaluate(() => {
      window.duel.player.x = 600;
    });
    for (let i = 1; i <= 4; i++) {
      await key.press("j", { delay: 55 });
      await page.waitForFunction(
        (n) => window.duel.combo === n && window.duel.player.age >= 22,
        i,
      );
      const contact = await record(page, `strike-${i}`);
      assert.equal(contact.boss.hp, bossMax - 10 * i);
      if (i === 4) assert.equal(contact.boss.action, "down");
    }
    await record(page, "knockdown", true);
    await writeFile(
      `${out}/chain.json`,
      JSON.stringify(await page.evaluate(() => window.trace)),
    );
  }

  try {
    const page = await open();
    const opening = await record(page, "opening", true);
    bossMax = opening.boss.hp;
    assert.match(opening.ui, /Press\s+Enter\s+to fight/i);
    await retry(page);
    // Normal encounter, no state edits. Prove both the hit and an escaped rush.
    await page.keyboard.down("d");
    await page.waitForFunction(() => window.duel.player.x >= 590);
    await page.keyboard.up("d");
    await page.keyboard.press("j", { delay: 60 });
    await action(page, "strike");
    await page.waitForFunction(() => window.duel.boss.action === "rush");
    await page.keyboard.down("ArrowDown");
    await page.waitForFunction(() => window.duel.boss.age >= 33);
    await page.keyboard.up("ArrowDown");
    const dodge = await record(page, "gameplay", true);
    assert.equal(dodge.boss.action, "rush");
    assert.equal(dodge.boss.hp, bossMax - 10);
    assert.ok(dodge.player.y - dodge.boss.y > 32);
    await page.waitForFunction(() => window.duel.boss.action !== "rush");
    const frames = await page.evaluate(() => window.trace);
    assert.ok(frames.every((t) => t.player.hp === 100));
    assert.ok(frames.some((t) => t.boss.action === "hit"));
    await writeFile(`${out}/exchange.json`, JSON.stringify(frames));
    report.exchangeTicks = frames.length;
    await restart(page);
    await movement(page);
    await attacks(page);
    await restart(page);
    await page.keyboard.press("m");
    assert.match(await page.locator("#sound").innerText(), /Muted/i);
    await page.waitForFunction(() => window.duel.tick >= 65);
    const first = await outcomes(page, "Victory");
    assert.equal((await saved(page)).fastest, first);
    await retry(page);
    for (const name of ["Defeat", "Draw"]) {
      await outcomes(page, name);
      assert.equal((await saved(page)).fastest, first);
      await retry(page);
    }
    const faster = await outcomes(page, "Victory", "faster");
    assert.ok(faster < first);
    const records = await saved(page);
    assert.equal(records.fastest, faster);
    assert.equal(records.longest, 4);
    assert.equal(records.muted, true);
    await page.reload();
    await mode(page, "start");
    await record(page, "records", true);
    assert.match(
      await page.locator("#records").innerText(),
      /Fastest.*Longest\s+4/i,
    );
    assert.match(await page.locator("#sound").innerText(), /Muted/i);
    await page.keyboard.press("m");
    assert.equal((await saved(page)).muted, false);
    await page.close();
    const denied = await open(true);
    await retry(denied);
    await denied.keyboard.press("m");
    assert.match(await denied.locator("#sound").innerText(), /Muted/i);
    await outcomes(denied, "Victory", "storage-denied");
    await retry(denied);
    assert.deepEqual(errors, []);
    report.completed = true;
    console.log(
      channel,
      viewport,
      checkpoints.length,
      "checkpoints;",
      records,
      "errors:",
      errors,
    );
    return report;
  } finally {
    await browser.close();
    await writeFile(`${out}/controls.json`, JSON.stringify(report, null, 2));
    if (errors.length) console.error(errors);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  await controls({ out: process.env.CONTROLS_DIR });
