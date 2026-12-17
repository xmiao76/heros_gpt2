// Presentation-only poses. Reuse intact, registered atlas art; these curves never move
// a fighter's simulation root or change a hit window. See production-archive/motion-assessment.md
// for provenance of the original takes. No separate pose atlas or media loader is required.
export type PoseKind = 'guard' | 'hit' | 'block' | 'stagger' | 'fall' | 'down' | 'recover' | 'throw' | 'thrown' | 'victory';
export type PoseImpact = 'high' | 'mid' | 'low' | 'heavy';
export type PoseRequest = {
  actor: 'guan' | 'lu';
  kind: PoseKind;
  /** Time since this pose/impact began, not the fight clock or a countdown. */
  ageMs: number;
  durationMs?: number;
  impact?: PoseImpact;
  /** For the first grounded fall after an airborne throw, to preserve landing continuity. */
  fromThrow?: boolean;
};
export type PoseSample = {
  atlas: string;
  frame: string;
  /** Clockwise degrees with the sprite facing right. Multiply by facing. */
  angle: number;
  /** Positive multipliers of the authored image scale. Keep the renderer's usual mirroring. */
  scaleX: number;
  scaleY: number;
  /** Add screen-down offsetY and facing-relative offsetX, in design pixels at y=536. */
  offsetX: number;
  offsetY: number;
  shadowScale: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
};

type Point = readonly [number, number];
type Key = Readonly<{atlas: string; frame: string; sole: readonly Point[]}>;
// Support points sampled from the authored alpha silhouettes at normal display scale, relative
// to the shared foot pivot. Pick the lowest rotated point rather than burying a boot/prop
// in the road as the artwork leans over. The longer extreme points matter during collapse.
const key = (atlas: string, frame: string, ...sole: Point[]): Key => ({atlas, frame, sole});
const G = {
  idle: key('guan', 'idle', [-84, 0], [92, 0]),
  brace0: key('guan-extra-shoulder', 'shoulder-00', [-83, 0], [92, -4], [96, -6]),
  brace1: key('guan-extra-shoulder', 'shoulder-03', [-84, 0], [96, -4]),
  brace2: key('guan-extra-shoulder', 'shoulder-05', [-83, 0], [97, -4]),
  brace3: key('guan-extra-shoulder', 'shoulder-06', [-83, 0], [97, -4]),
  step0: key('guan-extra-kick', 'kick-01', [-87, 1], [71, -2], [75, -4]),
  step1: key('guan-extra-kick', 'kick-02', [-75, 1], [-78, -4], [68, -2]),
  step2: key('guan-extra-kick', 'kick-03', [22, -1], [-52, -43], [-65, -53], [-69, -104], [58, -2]),
  tuck0: key('guan-extra-kick', 'kick-04', [31, 1], [23, 0], [-42, -63], [-74, -158], [42, 0]),
  tuck1: key('guan-extra-kick', 'kick-05', [24, -6], [-71, -158], [29, -6]),
  curl: key('guan-extra-kick', 'kick-06', [74, -26], [10, -35], [-64, -136], [78, -26]),
  catch: key('guan-extra-kick', 'kick-13', [-41, 2], [-78, -89], [117, -1]),
  stable: key('guan-extra-kick', 'kick-15', [-72, 1], [-74, 0], [103, -2]),
  lift0: key('guan-extra-burst', 'burst-18', [-74, 1], [-80, -89], [97, -4]),
  lift1: key('guan-extra-burst', 'burst-17', [-64, 1], [100, -4], [104, -6]),
  lift2: key('guan-extra-burst', 'burst-16', [-58, 1], [109, -9]),
  lift3: key('guan-extra-burst', 'burst-15', [-49, 1], [106, -4]),
  lift4: key('guan-extra-burst', 'burst-14', [-41, 1], [-43, 0], [113, -4]),
  finish: key('guan-extra-burst', 'burst-19', [-75, 1], [-78, -84], [96, -4]),
} as const;
const L = {
  idle: key('lu', 'idle', [-63, 0], [98, 0]),
  brace0: key('lu-extra-swing', 'swing-02', [-45, 1], [-52, 0], [-90, -31], [119, -2]),
  brace1: key('lu-extra-swing', 'swing-03', [-51, 0], [-95, -58], [120, -2]),
  brace2: key('lu-extra-swing', 'swing-04', [-48, 1], [-80, -58], [121, -2]),
  brace3: key('lu-extra-swing', 'swing-05', [-48, 0], [-78, -53], [120, -2]),
  lift0: key('lu-extra-spin', 'spin-00', [-36, 0], [-59, -90], [97, -1]),
  lift1: key('lu-extra-spin', 'spin-01', [-39, 0], [-44, -78], [79, -3], [83, -5]),
  lift2: key('lu-extra-spin', 'spin-02', [-45, 0], [68, -1]),
  lift3: key('lu-extra-spin', 'spin-03', [27, 1], [-33, -2], [-40, -5], [-56, -31], [-60, -47], [57, 0]),
  turn: key('lu-extra-spin', 'spin-04', [15, 1], [-48, -18], [-52, -21], [-60, -34], [46, 0]),
  curl: key('lu-extra-spin', 'spin-05', [2, 0], [-36, -18], [-50, -32], [82, -6]),
  finish: key('lu-extra-spin', 'spin-26', [-40, 1], [-43, 0], [-68, -94], [77, -1]),
  palm: key('lu-extra-grab', 'grab-09', [-75, 0], [-79, -2], [-93, -28], [107, -2]),
  close: key('lu-extra-grab', 'grab-10', [-75, 0], [-79, -2], [-93, -28], [107, -2]),
  pull0: key('lu-extra-grab', 'grab-11', [-75, 0], [-79, -2], [-86, -12], [-91, -29], [107, -2]),
  pull1: key('lu-extra-grab', 'grab-12', [-75, 0], [-79, -2], [-85, -11], [-87, -27], [107, -2]),
  pull2: key('lu-extra-grab', 'grab-13', [-75, 0], [-86, -11], [107, -2]),
  retract0: key('lu-extra-grab', 'grab-14', [-75, 0], [-87, -12], [107, -2]),
  retract1: key('lu-extra-grab', 'grab-16', [-75, 0], [-79, -1], [-84, -12], [107, -2]),
  retract2: key('lu-extra-grab', 'grab-18', [-78, 0], [-83, -21], [107, -2]),
} as const;

const ratio = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {const t = ratio(value); return t * t * (3 - 2 * t);};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function envelope(at: number, values: readonly Point[]): number {
  for (let i = 1; i < values.length; i++) {
    const [end, endValue] = values[i];
    if (at <= end) {
      const [start, startValue] = values[i - 1];
      return mix(startValue, endValue, smooth((at - start) / (end - start)));
    }
  }
  return values[values.length - 1][1];
}
function keys(at: number, changes: readonly (readonly [number, Key])[]): Key {
  for (let i = changes.length - 1; i > 0; i--) if (at >= changes[i][0]) return changes[i][1];
  return changes[0][1];
}
function sample(k: Key, angle = 0, scaleX = 1, scaleY = 1, offsetX = 0, extraY = 0,
  floorBlend = 1, shadowScale = 1, shadowOffsetX = 0, shadowOffsetY = 0): PoseSample {
  const rad = angle * Math.PI / 180;
  const sin = Math.sin(rad) * scaleX, cos = Math.cos(rad) * scaleY;
  const floor = Math.max(...k.sole.map(([x, y]) => x * sin + y * cos));
  // A compression pose can be airborne too: its simulation z is still applied by the renderer.
  return {atlas: k.atlas, frame: k.frame, angle, scaleX, scaleY, offsetX,
    offsetY: extraY - floor * floorBlend, shadowScale, shadowOffsetX: shadowOffsetX || 0, shadowOffsetY: shadowOffsetY || 0};
}

const DEFAULT_MS: Record<PoseKind, number> = {
  guard: 1100, hit: 220, block: 200, stagger: 430, fall: 205, down: 475, recover: 150,
  throw: 750, thrown: 750, victory: 1120,
};

export function samplePose(request: PoseRequest): PoseSample {
  const {actor, kind, impact = 'mid', fromThrow = false} = request;
  const age = Number.isFinite(request.ageMs) ? Math.max(0, request.ageMs) : 0;
  const d = request.durationMs;
  const t = ratio(age / (d !== undefined && Number.isFinite(d) && d > 0 ? d : DEFAULT_MS[kind]));
  const guan = actor === 'guan';
  const art = guan ? G : L;
  const lossCurl = guan ? G.curl : L.curl;
  const fallAngle = guan ? -81 : -85;

  switch (kind) {
    case 'guard': {
      // Both roles settle into a visibly braced hold. An explicitly timed guard lowers
      // again near the end; an open-ended guard holds the ready key indefinitely.
      const release = d !== undefined && Number.isFinite(d) && d > 0 ? smooth((t - .74) / .26) : 0;
      const set = smooth(age / 210) * (1 - release);
      const k = keys(set, [[0, art.idle], [.20, art.brace0], [.48, art.brace1], [.75, art.brace2], [.92, art.brace3]]);
      return sample(k, (guan ? 3 : -5) * set, 1 + .025 * set, 1 - .075 * set, -4 * set);
    }
    case 'block': {
      // Keep the brace, read the incoming blow as a short compression, and return to guard.
      const press = envelope(t, [[0, .55], [.16, 1], [.47, .40], [.73, -.12], [1, 0]]);
      const power = impact === 'heavy' ? 1.25 : 1;
      const low = impact === 'low', high = impact === 'high';
      const k = high && !guan && press >= .64 ? L.lift1 : press >= .45 ? art.brace3 : art.brace2;
      return sample(k, -5 + (low ? 4 : high ? -11 : -7) * press * power, 1.02 + .035 * press,
        .93 - (low ? .12 : high ? .053 : .08) * press, -4 - 7 * press * power);
    }
    case 'hit': {
      const recoil = envelope(t, [[0, .69], [.18, 1], [.44, .69], [.74, -.10], [1, 0]]);
      const high = impact === 'high', low = impact === 'low', heavy = impact === 'heavy';
      const k = t >= .84 ? art.idle : low ? (t < .55 ? art.brace3 : art.brace1)
        : guan ? (t < .49 ? G.catch : G.step1) : (t < .53 ? L.lift2 : L.lift0);
      const angle = (low ? 14 : high ? -24 : heavy ? -27 : -16) * recoil;
      return sample(k, angle, 1 - .07 * recoil, 1 - (low ? .19 : high ? .08 : .12) * recoil,
        -(heavy ? 16 : low ? 6 : 11) * recoil);
    }
    case 'stagger': {
      // Lose the silhouette, catch a different plant, then return the weapon to ready.
      const lean = envelope(t, [[0, -.46], [.17, -1], [.42, -.30], [.65, .32], [1, 0]]);
      const load = envelope(t, [[0, .5], [.26, 1], [.62, .68], [1, 0]]);
      const k = guan ? keys(t, [[0, G.catch], [.39, G.step1], [.53, G.step2], [.75, G.stable], [.92, G.idle]])
        : keys(t, [[0, L.lift2], [.27, L.lift3], [.53, L.brace1], [.79, L.finish], [.92, L.idle]]);
      return sample(k, 32 * lean, 1 - .13 * load, 1 - .19 * load, -17 * load);
    }
    case 'fall': {
      // The turn/tuck art, not a rotated idle. Accelerate into the ground, overshoot,
      // and use the exact same contact sample as the start of the down hold.
      const fold = envelope(t, [[0, 0], [.25, .30], [.69, 1], [.86, 1.05], [1, 1]]);
      const k = fromThrow ? lossCurl : guan ? keys(t, [[0, G.catch], [.22, G.tuck0], [.47, G.tuck1], [.66, G.curl]])
        : keys(t, [[0, L.lift2], [.24, L.lift3], [.50, L.turn], [.70, L.curl]]);
      const startAngle = fromThrow ? -67 : -22;
      return sample(k, mix(startAngle, fallAngle, fold), mix(fromThrow ? .95 : .99, .91, fold),
        mix(fromThrow ? .87 : .91, .78, fold), mix(fromThrow ? 2 : -7, -11, fold), 0, 1,
        mix(1, 1.62, fold), -73 * fold, -10 * fold);
    }
    case 'down':
      return sample(lossCurl, fallAngle, .91, .78, -11, 0, 1, 1.62, -73, -10);
    case 'recover': {
      // Roll onto a support, remain crouched for a beat, then rise from the plant.
      const rise = envelope(t, [[0, 0], [.18, .17], [.52, .71], [.78, .94], [1, 1]]);
      const k = guan ? keys(t, [[0, G.curl], [.23, G.tuck0], [.50, G.step2], [.72, G.brace2], [.93, G.idle]])
        : keys(t, [[0, L.curl], [.24, L.turn], [.48, L.lift3], [.68, L.brace1], [.93, L.idle]]);
      const squat = Math.sin(Math.PI * rise);
      return sample(k, fallAngle * (1 - rise), mix(.91, 1, rise), mix(.78, 1, rise) - .15 * squat,
        -11 * (1 - rise), 0, 1, mix(1.62, 1, rise), -73 * (1 - rise), -10 * (1 - rise));
    }
    case 'throw': {
      // Thrower only: preserve visible grip closure, retract, extend on release, recover.
      // In the current throw mechanic release is at 18/45 of the whole phase.
      const pull = envelope(t, [[0, 0], [.27, 1], [.40, .68], [.51, -.68], [.73, .15], [1, 0]]);
      const k = guan ? keys(t, [[0, G.brace1], [.17, G.brace2], [.34, G.brace3], [.56, G.brace1], [.77, G.brace0], [.94, G.idle]])
        : keys(t, [[0, L.close], [.10, L.pull0], [.19, L.pull1], [.28, L.pull2], [.40, L.close],
          [.47, L.palm], [.56, L.retract0], [.69, L.retract1], [.82, L.retract2], [.94, L.idle]]);
      return sample(k, -11 * pull, 1 - .045 * pull, 1 - .10 * Math.abs(pull), -8 * pull);
    }
    case 'thrown': {
      // Victim only: lift into a tucked hang, open at release, then arrive folded.
      // Simulation supplies the launch arc; don't synthesize an independent jump height.
      const peel = envelope(t, [[0, -14], [.23, -32], [.40, -39], [.55, -54], [.71, -45], [1, -67]]);
      const k = guan ? keys(t, [[0, G.catch], [.11, G.tuck0], [.32, G.tuck1], [.48, G.curl]])
        : keys(t, [[0, L.lift2], [.12, L.lift3], [.29, L.turn], [.48, L.curl]]);
      const tuck = envelope(t, [[0, 0], [.30, 1], [.60, .66], [1, .77]]);
      return sample(k, peel, mix(1, .95, t), mix(1, .87, t) - .08 * tuck * (1 - t),
        2 * t, 0, mix(.48, 1, smooth((t - .65) / .35)));
    }
    case 'victory': {
      // Quick recoil out of the winning strike, deliberate polearm lift, then a
      // stable planted finish. Guan's lift keys come from the burst recovery in
      // reverse; Lü's raise comes from the first (pre-turn) poses of the spin.
      const k = guan ? keys(t, [[0, G.stable], [.10, G.lift0], [.19, G.lift1], [.25, G.lift2],
        [.31, G.lift3], [.39, G.lift4], [.59, G.lift3], [.65, G.lift2], [.71, G.lift1], [.78, G.lift0], [.88, G.finish]])
        : keys(t, [[0, L.finish], [.10, L.lift0], [.20, L.lift1], [.29, L.lift2], [.40, L.lift3],
          [.63, L.lift2], [.72, L.lift1], [.81, L.lift0], [.91, L.finish]]);
      const lift = envelope(t, [[0, 0], [.14, -.44], [.43, 1], [.60, .93], [.89, 0], [1, 0]]);
      // Align Guan's rear boot across the different registered source keys.
      const align = guan ? (k === G.lift4 ? -31 : k === G.lift3 ? -23 : k === G.lift2 ? -15 : k === G.lift1 ? -9 : 0) : 0;
      return sample(k, -5 * lift, 1, 1 + .026 * lift, align);
    }
  }
}
