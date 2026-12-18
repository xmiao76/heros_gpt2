import type { Duel } from "./duel";

// Original pentatonic ostinato and synthesized spot effects, all on one mute bus.
export class Score {
  private ctx = new AudioContext();
  private bus = this.ctx.createGain();
  constructor(record: boolean) {
    this.bus.connect(this.ctx.destination);
    if (record) {
      const dest = this.ctx.createMediaStreamDestination();
      this.bus.connect(dest);
      Object.assign(window, { audioStream: dest.stream });
    }
  }
  enable(on: boolean) {
    if (on) void this.ctx.resume();
    this.bus.gain.value = on ? 0.65 : 0;
  }
  private note(
    hz: number,
    end: number,
    duration: number,
    volume: number,
    type: OscillatorType = "sine",
  ) {
    const t = this.ctx.currentTime,
      voice = this.ctx.createOscillator(),
      gain = this.ctx.createGain();
    voice.type = type;
    voice.frequency.value = hz;
    voice.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(volume, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    voice.connect(gain).connect(this.bus);
    voice.start();
    voice.stop(t + duration);
  }
  play(d: Duel, oldHP: number, oldBoss: number, oldZ: number, phase: number) {
    const beat = [0, 32, 25, 19][d.phase];
    if (d.tick % beat === 0) {
      const n = d.tick / beat,
        tone = [147, 220, 294, 330, 196, 220, 392, 294][n % 8];
      this.note(tone, tone, 0.73, 0.085, "triangle");
      if (n % 2 === 0) this.note(105, 42, 0.34, 0.24);
      if (d.phase === 3) this.note(tone / 2, tone / 2, 0.46, 0.09);
    }
    if (phase !== d.phase) this.note(585, 582, 1.7, 0.2, "triangle");
    for (const f of [d.player, d.boss]) {
      if ((f.action === "walk" || f.action === "dash") && f.age % 18 === 0)
        this.note(156, 54, 0.1, 0.12, "triangle");
      if (
        ["strike", "rush", "swing", "spin", "burst"].includes(f.action) &&
        f.age === 10
      )
        this.note(345, 65, 0.25, 0.09, "triangle");
    }
    if (oldZ > 0 && !d.player.z) this.note(132, 32, 0.35, 0.45);
    if (d.blocked) {
      this.note(1520, 1470, 0.56, 0.24, "triangle");
      this.note(2230, 2130, 0.29, 0.1);
    }
    if (oldHP > d.player.hp || oldBoss > d.boss.hp) {
      this.note(220, 38, 0.26, 0.43, "triangle");
      this.note(940, 343, 0.14, 0.17);
    }
    if (d.result)
      this.note(d.result === "Victory" ? 440 : 110, 147, 1.1, 0.24, "triangle");
  }
}
