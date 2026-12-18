import { Score } from "./audio";
let audio: Score | undefined;
import Phaser from "phaser";
import { Actors, preload } from "./actors";
import { Duel, BOSS_HP } from "./duel";
import { Clock } from "./clock";
const params = new URLSearchParams(location.search);
const clock = new Clock(),
  keys = new Set<string>(),
  taps = new Set<string>(),
  trace: unknown[] = [];
let duel = new Duel(params.has("reverse")),
  actors: Actors;
let mode: "start" | "play" | "pause" | "end" = "start";
const prompt = document.querySelector("article")!;
const records = { fastest: 0, longest: 0, muted: false };
try {
  const data = JSON.parse(localStorage.getItem("huarong") || "{}");
  for (const key of ["fastest", "longest"] as const)
    if (Number.isSafeInteger(data[key]) && data[key] > 0)
      records[key] = data[key];
  records.muted = data.muted === true;
} catch {
  /* Session-only records. */
}
function save() {
  try {
    localStorage.setItem("huarong", JSON.stringify(records));
  } catch {
    /* Keep in memory. */
  }
}
function time(t: number) {
  return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}.${Math.floor((t % 60) / 6)}`;
}
function hud() {
  for (const [index, hp] of [
    duel.player.hp,
    (100 * duel.boss.hp) / BOSS_HP,
  ].entries()) {
    document.querySelectorAll("small")[index].textContent = Math.ceil(hp) + "%";
    document.querySelectorAll("i")[index].style.width = hp + "%";
  }
  document.querySelector("#score")!.textContent =
    `${time(duel.tick)} · Combo ${duel.combo} · Phase ${"I".repeat(duel.phase)}`;
  document.querySelector("#sound")!.textContent = records.muted
    ? "Muted"
    : "Sound";
  document.querySelector("#records")!.textContent =
    `Fastest ${records.fastest ? time(records.fastest) : "—"} · Longest ${records.longest}`;
}
function setMode(next: typeof mode) {
  mode = next;
  if (next === "play" && !audio && window.AudioContext)
    audio = new Score(params.has("trace"));
  audio?.enable(!records.muted && next !== "pause");
  keys.clear();
  taps.clear();
  clock.reset();
  duel.clearInput();
  prompt.hidden = next === "play";
  if (next === "pause")
    prompt.innerHTML = "Paused · Enter to resume · R to restart";
  if (next === "end")
    prompt.innerHTML = `${duel.result} · ${time(duel.tick)} · Best combo ${duel.bestCombo} · Enter to retry`;
  if (params.has("trace")) Object.assign(window, { duel, trace, mode });
  hud();
}
function pause() {
  if (mode === "play") setMode("pause");
}
function key(e: KeyboardEvent) {
  if (e.repeat) return;
  const code = e.code;
  if (code === "KeyM") {
    records.muted = !records.muted;
    audio?.enable(!records.muted && mode !== "pause");
    save();
    hud();
    return;
  }
  if (code === "Enter" || (mode === "pause" && code === "KeyR")) {
    if (mode === "play") return;
    if (mode === "end" || code === "KeyR") {
      duel = new Duel(params.has("reverse"));
      trace.length = 0;
    }
    setMode("play");
    return;
  }
  if (code === "KeyP" || code === "Escape") {
    if (mode === "pause") setMode("play");
    else pause();
    return;
  }
  if (mode === "play") {
    keys.add(code);
    taps.add(code);
  }
}
function step() {
  if (mode !== "play") return;
  const { hp, z } = duel.player,
    bossHP = duel.boss.hp,
    phase = duel.phase;
  const pilot = (window as Window & { pilot?: (d: Duel) => string[] }).pilot;
  duel.step(
    params.has("pilot") && pilot
      ? new Set(pilot(duel))
      : taps.size
        ? new Set([...keys, ...taps])
        : keys,
  );
  audio?.play(duel, hp, bossHP, z, phase);
  taps.clear();
  if (params.has("trace"))
    trace.push(
      structuredClone({
        tick: duel.tick,
        player: duel.player,
        boss: duel.boss,
        combo: duel.combo,
      }),
    );
  if (duel.bestCombo > records.longest) {
    records.longest = duel.bestCombo;
    save();
  }
  if (duel.result) {
    if (
      duel.result === "Victory" &&
      (!records.fastest || duel.tick < records.fastest)
    ) {
      records.fastest = duel.tick;
      save();
    }
    setMode("end");
  }
}
new Phaser.Game({
  parent: "arena",
  width: 1280,
  height: 720,
  type: Phaser.AUTO,
  banner: false,
  fps: { smoothStep: false },
  scene: {
    preload(this: Phaser.Scene) {
      preload(this);
    },
    create(this: Phaser.Scene) {
      actors = new Actors(this);
      actors.draw(duel);
      setMode("start");
      onkeydown = key;
      onkeyup = (e) => keys.delete(e.code);
      onblur = pause;
      document.onvisibilitychange = () => {
        if (document.hidden) pause();
      };
    },
    update(_: number, dt: number) {
      if (mode === "end") actors.draw(duel);
      if (mode !== "play") return;
      // A trade may occur on the first of several ticks in a slow frame.
      let trade: Duel['trade'];
      clock.advance(dt, () => { step(); trade ??= duel.trade; });
      if (trade) duel.trade = trade;
      actors.draw(duel);
      hud();
    },
  },
});
