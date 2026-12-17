// Contact annotations against the FINAL untrimmed 672×434 public/art atlas cels.
// Coordinates below are sprite pixels (not source clip or packed atlas coordinates).
// Only the moving blade/leading shaft, driving shoulder, extended boot, or closing
// hand is active. A held prop, loose fabric, plume, and the recovery are not attacks.
export type AttackMove = 'strike' | 'rush' | 'shoulder' | 'kick' | 'burst' | 'swing' | 'spin' | 'grab';
export type Facing = 1 | -1;
export type ContactActor = 'guan' | 'lu';
export interface AtlasFrame { atlas: string; frame: string }
export interface ContactPose { x: number; y: number; z: number; facing: Facing }
// x bounds, height-above-root bounds; lane clearance is independent of projected height.
export type Region = readonly [left: number, right: number, low: number, high: number];
type Segment = readonly [x0: number, y0: number, x1: number, y1: number, radius: number];
interface AttackCel extends AtlasFrame { index: number; regions: readonly Region[] }
interface Track {
  actor: ContactActor; duration: number; frameCount: number; lane: number;
  cells: Readonly<Record<number, readonly Segment[]>>;
  beat?: {index: number; tick: number; weights?: Readonly<Record<number, number>>};
}

const ART_ROOTS = {
  guan: {x:239.25, y:412.98, scale:.72},
  lu: {x:231, y:415.23, scale:.76},
} as const;
export const depthScale = (y: number) => 1 + (y - 536) * .0004;

const TRACKS: Record<AttackMove, Track> = {
  strike: {actor:'guan', duration:38, frameCount:15, lane:23, cells:{
    7:[[335,195,506,130,7]], 8:[[327,193,531,129,7]], 9:[[382,182,538,117,5]],
  }},
  rush: {actor:'lu', duration:73, frameCount:29, lane:23, cells:{
    11:[[299,231,530,198,8]], 12:[[351,214,589,205,8]],
    13:[[399,198,614,200,8]], 14:[[404,194,623,194,8]],
    15:[[401,197,625,194,8]], 16:[[402,199,621,199,8]],
  }},
  shoulder: {actor:'guan', duration:29, frameCount:14, lane:24, beat:{index:6,tick:16}, cells:{
    4:[[282,187,334,217,20]], 5:[[294,193,347,229,19]],
    6:[[306,199,351,231,19]], 7:[[309,198,352,233,19]],
  }},
  kick: {actor:'guan', duration:24, frameCount:16, lane:25, beat:{index:8,tick:13}, cells:{
    8:[[389,242,454,232,11]], 9:[[386,216,449,207,12]], 10:[[384,222,457,222,11]],
  }},
  burst: {actor:'guan', duration:42, frameCount:20, lane:38, beat:{index:13,tick:23,weights:{13:80,14:36}}, cells:{
    6:[[210,182,148,154,7]], 7:[[185,194,77,156,9]], 8:[[189,204,93,161,9]],
    // Cel 09 is the foreshortened turn across the camera, not a full-width sweep.
    10:[[260,220,351,187,9]], 11:[[313,214,433,181,8]],
    12:[[343,210,489,181,8]], 13:[[375,207,538,160,8]],
  }},
  swing: {actor:'lu', duration:70, frameCount:22, lane:30, beat:{index:15,tick:32}, cells:{
    // Rear-facing poses are the windup. The driving return passes to the front.
    13:[[269,143,386,144,7]], 14:[[325,147,495,148,9]],
    15:[[350,146,524,146,9]], 16:[[370,155,504,140,8]],
    17:[[377,168,514,127,8]],
  }},
  spin: {actor:'lu', duration:105, frameCount:27, lane:38, beat:{index:21,tick:38}, cells:{
    // The upright part of the turn cannot reach behind the body.
    17:[[310,160,422,64,8]], 18:[[320,161,447,65,8]], 19:[[338,166,461,94,8]],
    20:[[347,174,470,103,9]], 21:[[352,183,477,90,9]],
  }},
  grab: {actor:'lu', duration:100, frameCount:19, lane:19, beat:{index:10,tick:29}, cells:{
    // The hand closes here; the later held, closed fist cannot pick up a new target.
    10:[[322,137,344,134,10]],
  }},
};

function annotate(actor: ContactActor, [ax,ay,bx,by,radius]: Segment): Region[] {
  const root = ART_ROOTS[actor];
  // Four thin, corresponding pieces approximate the sloped silhouette. Keeping
  // piece identity across cels allows a sweep without filling one large empty box.
  return Array.from({length:4}, (_, i) => {
    const x0 = ax + (bx - ax) * i / 4, x1 = ax + (bx - ax) * (i + 1) / 4;
    const y0 = ay + (by - ay) * i / 4, y1 = ay + (by - ay) * (i + 1) / 4;
    return [(Math.min(x0,x1) - radius - root.x) * root.scale,
      (Math.max(x0,x1) + radius - root.x) * root.scale,
      (root.y - Math.max(y0,y1) - radius) * root.scale,
      (root.y - Math.min(y0,y1) + radius) * root.scale];
  });
}

// Preserve the reviewed dwell weights and authored beat while mapping them to the
// fixed 60 Hz duel timeline. Renderer consumes the exact resulting atlas key/cel.
const TIMELINES = Object.fromEntries((Object.keys(TRACKS) as AttackMove[]).map(move => {
  const t = TRACKS[move];
  const base = move === 'strike' || move === 'rush';
  const cells: AttackCel[] = Array.from({length:t.frameCount}, (_, index) => ({
    atlas: base ? t.actor : `${t.actor}-extra-${move}`,
    frame: `${base ? 'action' : move}-${String(index).padStart(2,'0')}`,
    index,
    regions: t.cells[index]?.flatMap(segment => annotate(t.actor, segment)) ?? [],
  }));
  const cumulative = [0];
  for (const cell of cells) cumulative.push(cumulative[cell.index] + (t.beat?.weights?.[cell.index] ?? 50));
  return [move, Array.from({length:t.duration}, (_, elapsed) => {
    if (!t.beat) return cells[Math.floor(elapsed * t.frameCount / t.duration)];
    const {index, tick} = t.beat;
    const beat = cumulative[index], end = cumulative[t.frameCount];
    const at = elapsed <= tick ? elapsed / tick * beat : beat + (elapsed - tick) / (t.duration - tick) * (end - beat);
    const following = cumulative.findIndex(endOfCel => endOfCel > at + 1e-6);
    return cells[(following < 0 ? cumulative.length - 1 : following) - 1];
  })];
})) as Record<AttackMove, AttackCel[]>;

export const attackDuration = (move: AttackMove) => TRACKS[move].duration;
export const sampleAttack = (move: AttackMove, elapsed: number): AttackCel | undefined => TIMELINES[move][elapsed];
const LAST_ACTIVE = Object.fromEntries((Object.keys(TRACKS) as AttackMove[]).map(move => [move,
  TIMELINES[move].reduce((last, cel, elapsed) => cel.regions.length ? elapsed : last, -1),
])) as Record<AttackMove, number>;
export const lastActiveTick = (move: AttackMove) => LAST_ACTIVE[move];

// Compact hurt volumes based on the neutral silhouettes: head, body, legs. The
// volumes exclude weapon, cloak, and ornamental headwear and are moved at the same
// simulation roots as the sprite. Attack cels retain more detailed contours above.
const HURT: Record<ContactActor, readonly Region[]> = {
  guan: [[-14,21,179,217], [-43,49,96,182], [-48,54,12,98]],
  lu: [[-9,27,185,230], [-44,45,100,185], [-51,61,12,102]],
};

function place(region: Region, {x,y,z,facing}: ContactPose): Region {
  const [left,right,low,high] = region, scale = depthScale(y);
  return [x + (facing === 1 ? left : -right) * scale,
    x + (facing === 1 ? right : -left) * scale, z + low * scale, z + high * scale];
}

// Clip the same time interval against every separating plane. A swept union box
// would incorrectly hit when horizontal and lane/height overlap at *different* times.
export function sweptOverlap(prior: readonly number[], next: readonly number[]): boolean {
  let start = 0, end = 1;
  for (let i = 0; i < prior.length; i++) {
    const from = prior[i], to = next[i];
    if (from < 0 && to < 0) return false;
    if (from < 0) start = Math.max(start, -from / (to - from));
    if (to < 0) end = Math.min(end, from / (from - to));
    if (start > end) return false;
  }
  return true;
}

export function findsContact(move: AttackMove, elapsed: number, source: ContactPose, target: ContactPose,
  beforeSource: ContactPose, beforeTarget: ContactPose): boolean {
  const cel = sampleAttack(move, elapsed);
  if (!cel?.regions.length) return false;
  const old = sampleAttack(move, elapsed - 1);
  // Never sweep between an inactive/hidden prop and a newly active sprite piece.
  const sweeps = old?.regions.length === cel.regions.length;
  const oldTarget = sweeps ? beforeTarget : target;
  const lane = TRACKS[move].lane;
  const separation = (a: Region, b: Region, dy: number) =>
    [a[1]-b[0], b[1]-a[0], a[3]-b[2], b[3]-a[2], lane+dy, lane-dy];
  const volumes = HURT[TRACKS[move].actor === 'guan' ? 'lu' : 'guan'];
  return cel.regions.some((region, i) => {
    const from = sweeps ? place(old.regions[i], beforeSource) : place(region, source);
    const to = place(region, source);
    return volumes.some(hurt => sweptOverlap(
      separation(from, place(hurt, oldTarget), (sweeps ? beforeSource.y : source.y) - oldTarget.y),
      separation(to, place(hurt, target), source.y - target.y),
    ));
  });
}
