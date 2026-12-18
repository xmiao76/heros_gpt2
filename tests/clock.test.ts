import assert from "node:assert/strict";
import test from "node:test";
import { Clock } from "../src/clock";
import { Duel } from "../src/duel";
function run(rate: number) {
  const clock = new Clock(),
    duel = new Duel(),
    trace: string[] = [];
  for (let i = 0; i < rate * 4; i++)
    clock.advance(1000 / rate, () => {
      const n = duel.tick;
      duel.step(
        new Set(
          n < 42
            ? ["KeyD"]
            : n === 42
              ? ["KeyJ"]
              : n > 90 && n < 132
                ? ["KeyS"]
                : [],
        ),
      );
      trace.push(JSON.stringify(duel));
    });
  return trace;
}
test("identical four-second combat traces at 24, 30, 60 and 144 fps", () => {
  const reference = run(60);
  assert.equal(reference.length, 240);
  for (const rate of [24, 30, 144]) assert.deepEqual(run(rate), reference);
});
