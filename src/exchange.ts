export const TICK_MS = 1000 / 60;
export type Facing = 1 | -1;
type Actor = 'guan' | 'lu';
type Mode = 'ready' | 'fight' | 'paused' | 'win' | 'loss' | 'draw';
type Pose = 'idle' | 'walk' | 'action' | 'hurt';
interface Motion { frames: string[]; fps: number; contactFrame: number }
interface Fighter {
  x: number; y: number; z: number; facing: Facing; hp: number; maxHp: number;
  pose: Pose; frame: number; flash: number;
}
export interface DuelEvent { tick: number; kind: string; actor?: Actor; frame?: number; distance?: number; depth?: number }
interface Action { elapsed: number; facing: Facing; hit: boolean }
const keyDirections = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  back: ['ArrowUp', 'KeyW'], front: ['ArrowDown', 'KeyS'],
};
const X_MIN = 105;
const X_MAX = 1175;
const Y_MIN = 435;
const Y_MAX = 608;
const SWEEP_REACH = 162;
const RUSH_REACH = 154;
const RUSH_WARNING = 25;
const defaultMotion = { frames: Array<string>(18).fill(''), fps: 24, contactFrame: 8 };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const fighter = (x: number, facing: Facing, hp: number): Fighter => ({ x, y: 534, z: 0, facing, hp, maxHp: hp, pose: 'idle', frame: 0, flash: 0 });

/** G1 proof: production scene, but intentionally only the first two combat actions. */
export class Exchange {
  mode: Mode = 'ready';
  player = fighter(537, 1, 100);
  boss = fighter(743, -1, 120);
  ticks = 0;
  combo = 0;
  bestCombo = 0;
  warning = '';
  muted = false;
  events: DuelEvent[] = [];
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly motions: Record<Actor, Motion> = { guan: defaultMotion, lu: defaultMotion };
  private strike: Action | null = null;
  private rush: Action | null = null;
  private waitUntil = 182;

  setMotion(actor: Actor, motion: Motion) { this.motions[actor] = motion; }

  key(code: string, down: boolean) {
    if (!down) { this.held.delete(code); return; }
    if (this.held.has(code)) return;
    this.held.add(code);
    if (code === 'Enter') {
      if (this.mode === 'paused') this.mode = 'fight';
      else if (this.mode !== 'fight') this.restart();
    } else if (code === 'KeyP' || code === 'Escape') {
      if (this.mode === 'fight') this.blur();
      else if (this.mode === 'paused') this.mode = 'fight';
      this.held.add(code);
    } else if (code === 'KeyR' && this.mode === 'paused') this.restart();
    else if (code === 'KeyM') this.muted = !this.muted;
    else if (this.mode === 'fight') this.pressed.add(code);
  }

  blur() {
    if (this.mode === 'fight') this.mode = 'paused';
    this.held.clear(); this.pressed.clear();
  }

  restart() {
    this.player = fighter(537, 1, 100); this.boss = fighter(743, -1, 120);
    this.mode = 'fight'; this.ticks = 0; this.waitUntil = 182;
    this.combo = 0; this.bestCombo = 0; this.warning = ''; this.events = [];
    this.strike = null; this.rush = null; this.held.clear(); this.pressed.clear();
  }

  private direction(keys: string[]) { return Number(keys.some(key => this.held.has(key))); }
  private move(who: Fighter, dx: number, dy: number) {
    const x = who.x; const y = who.y;
    who.x = clamp(who.x + dx, X_MIN, X_MAX); who.y = clamp(who.y + dy, Y_MIN, Y_MAX);
    who.pose = x !== who.x || y !== who.y ? 'walk' : 'idle';
    who.frame = who.pose === 'walk' ? who.frame + 1 : 0;
  }
  private record(kind: string, actor: Actor, frame?: number, distance?: number, depth?: number) {
    this.events.push({ tick: this.ticks, kind, actor, frame, distance, depth });
    if (this.events.length > 400) this.events.shift();
  }
  private damage(actor: Actor, frame: number, facing: Facing, reach: number, amount: number) {
    const [source, target] = actor === 'guan' ? [this.player, this.boss] : [this.boss, this.player];
    const distance = (target.x - source.x) * facing;
    const depth = Math.abs(source.y - target.y);
    const hit = depth <= 24 && distance >= 0 && distance <= reach;
    this.record(hit ? 'hit' : 'miss', actor, frame, Math.round(distance), Math.round(depth));
    if (hit) {
      target.hp = Math.max(0, target.hp - amount); target.flash = 17;
      if (actor === 'guan') {
        this.combo++; this.bestCombo = Math.max(this.combo, this.bestCombo);
      } else this.combo = 0;
    } else if (actor === 'guan') this.combo = 0;
    return hit;
  }

  private animate(actor: Actor, action: Action, who: Fighter) {
    const motion = this.motions[actor];
    const frame = Math.floor(action.elapsed * motion.fps / 60);
    who.pose = 'action'; who.frame = Math.min(frame, motion.frames.length - 1);
    who.facing = action.facing;
    return { frame, contact: motion.contactFrame, done: frame >= motion.frames.length };
  }

  tick() {
    if (this.mode !== 'fight') return;
    this.ticks++;
    const p = this.player; const b = this.boss;
    if (p.flash > 0) p.flash--;
    if (b.flash > 0) b.flash--;
    if (!this.strike && this.pressed.has('KeyJ') && !p.flash) {
      this.strike = { elapsed: 0, facing: p.facing, hit: false };
      this.record('windup', 'guan');
    }
    this.pressed.clear();

    if (this.strike) {
      const a = this.strike;
      const { frame, contact, done } = this.animate('guan', a, p);
      if (frame === contact && !a.hit) { a.hit = true; this.damage('guan', frame, a.facing, SWEEP_REACH, 14); }
      if (done) { this.strike = null; p.pose = 'idle'; p.frame = 0; this.record('recovered', 'guan'); }
      a.elapsed++;
    } else if (p.flash > 8) { p.pose = 'hurt'; }
    else {
      const dx = this.direction(keyDirections.right) - this.direction(keyDirections.left);
      const dy = this.direction(keyDirections.front) - this.direction(keyDirections.back);
      if (dx !== 0) p.facing = dx > 0 ? 1 : -1;
      const factor = dx && dy ? Math.SQRT1_2 : 1;
      this.move(p, 3.95 * factor * dx, 2.95 * factor * dy);
    }

    if (this.rush) {
      const a = this.rush;
      const { frame, contact, done } = this.animate('lu', a, b);
      // The commit window starts after the readable cue and stays on the locked ground lane.
      if (a.elapsed >= RUSH_WARNING && frame <= contact && !a.hit) b.x = clamp(b.x + a.facing * 3.8, X_MIN, X_MAX);
      if (frame === contact && !a.hit) {
        a.hit = true; this.damage('lu', frame, a.facing, RUSH_REACH, 17); this.warning = 'Lü Bu is recovering';
      }
      if (done) {
        this.rush = null; b.pose = 'idle'; b.frame = 0; this.warning = '';
        this.waitUntil = this.ticks + 140; this.record('recovered', 'lu');
      }
      a.elapsed++;
    } else if (b.flash > 0) { b.pose = 'hurt'; this.waitUntil = Math.max(this.waitUntil, this.ticks + 28); }
    else {
      const dx = p.x - b.x; const dy = p.y - b.y;
      if (Math.abs(dx) > 2) b.facing = dx > 0 ? 1 : -1;
      if (this.ticks >= this.waitUntil && Math.abs(dx) < 222 && Math.abs(dy) < 34) {
        this.rush = { elapsed: 0, facing: b.facing, hit: false };
        this.record('windup', 'lu'); this.warning = 'Rolling Rush';
      } else if (this.ticks >= this.waitUntil) {
        this.move(b, Math.abs(dx) > 160 ? b.facing * 1.45 : 0, Math.abs(dy) > 14 ? Math.sign(dy) * 1.1 : 0);
      } else { b.pose = 'idle'; b.frame = 0; }
    }

    if (p.hp === 0 || b.hp === 0) {
      this.mode = p.hp === b.hp ? 'draw' : b.hp === 0 ? 'win' : 'loss';
      this.warning = ''; this.held.clear(); this.pressed.clear();
    }
  }
}
