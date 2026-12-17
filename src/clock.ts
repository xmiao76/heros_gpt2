import { TICK_MS } from './exchange.ts';

/** Game time is quantized; render cadence does not set combat timings. */
export class FixedClock {
  private accumulator = 0;
  reset() { this.accumulator = 0; }
  advance(delta: number, tick: () => void) {
    if (!Number.isFinite(delta) || delta <= 0) return 0;
    this.accumulator += Math.min(delta, 250);
    const steps = Math.floor((this.accumulator + 1e-8) / TICK_MS);
    this.accumulator -= steps * TICK_MS;
    for (let i = 0; i < steps; i++) tick();
    return steps;
  }
}
