export const TICK_MS = 1000 / 60;
export type Facing = 1 | -1;
type Actor = 'guan' | 'lu';
type Mode = 'ready' | 'fight' | 'paused' | 'win' | 'loss' | 'draw';
type Move = 'strike' | 'rush' | 'burst' | 'shoulder' | 'kick';
type Pose = 'idle' | 'walk' | 'action' | 'hurt' | 'dash' | 'jump' | 'down' | 'recover' | 'throw' | 'guard';
interface Motion { frames: string[]; fps: number; contactFrame: number }
export interface Records { fastestVictory: number | null; longestCombo: number; muted: boolean }
interface StorageIO { getItem(key: string): string | null; setItem(key: string, value: string): void }
interface Fighter {
  x: number; y: number; z: number; facing: Facing; hp: number; maxHp: number;
  pose: Pose; frame: number; flash: number; actionName: Move | null;
  stun: number; down: number; protection: number; guarding: boolean;
}
export interface DuelEvent { tick: number; kind: string; actor?: Actor; frame?: number; distance?: number; depth?: number; move?: Move; hp?: number }
interface Action { elapsed: number; facing: Facing; resolved: boolean; move: Move; chain: number; confirmed: boolean }
interface Impact { actor: Actor; target: Fighter; amount: number; knockdown: boolean; cost: boolean; action: Action }
const keyDirections = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  back: ['ArrowUp', 'KeyW'], front: ['ArrowDown', 'KeyS'],
};
const X_MIN = 105;
const X_MAX = 1175;
const Y_MIN = 435;
const Y_MAX = 608;
const RUSH_WARNING = 25;
const KEY = 'huarong-road:records:v1';
const CHORD_WINDOW = 4;
const defaultMotion = { frames: Array<string>(15).fill(''), fps: 24, contactFrame: 8 };
const defaultRush = { frames: Array<string>(29).fill(''), fps: 24, contactFrame: 13 };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const fighter = (x: number, facing: Facing, hp: number): Fighter => ({ x, y: 534, z: 0, facing, hp, maxHp: hp, pose: 'idle', frame: 0, flash: 0, actionName: null, stun: 0, down: 0, protection: 0, guarding: false });
const makeAction = (move: Move, facing: Facing, chain = 0): Action => ({elapsed: 0, facing, move, chain, resolved: false, confirmed: false});
const positiveInt = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

function restore(storage?: StorageIO): Records {
  try {
    const value = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (value && typeof value === 'object') return {
      fastestVictory: positiveInt(value.fastestVictory) ? value.fastestVictory : null,
      longestCombo: positiveInt(value.longestCombo) ? value.longestCombo : 0,
      muted: value.muted === true,
    };
  } catch { /* Settings are optional, never a gameplay dependency. */ }
  return {fastestVictory: null, longestCombo: 0, muted: false};
}

export class Exchange {
  mode: Mode = 'ready';
  player = fighter(537, 1, 100);
  boss = fighter(743, -1, 120);
  ticks = 0;
  combo = 0;
  bestCombo = 0;
  warning = '';
  phase: 1 | 2 | 3 = 1;
  records: Records;
  events: DuelEvent[] = [];
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly motions: Record<Actor, Motion> = { guan: defaultMotion, lu: defaultRush };
  private strike: Action | null = null;
  private rush: Action | null = null;
  private waitUntil = 182;
  private pending: {code: 'KeyJ' | 'KeyK'; tick: number; context: 'air' | 'dash' | 'ground'} | null = null;
  private followThrough = false;
  private chainUntil = -1;
  private dash = 0;
  private dashFacing: Facing = 1;
  private lastTap: {facing: Facing; tick: number} | null = null;
  private vz = 0;
  private airKickUsed = false;
  private impacts: Impact[] = [];

  private readonly storage?: StorageIO;
  constructor(storage?: StorageIO) { this.storage = storage; this.records = restore(storage); }
  get muted() { return this.records.muted; }
  private save() { try { this.storage?.setItem(KEY, JSON.stringify(this.records)); } catch { /* Works with disabled storage. */ } }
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
    else if (code === 'KeyM') { this.records.muted = !this.records.muted; this.save(); }
    else if (this.mode === 'fight') this.pressed.add(code);
  }

  private clearInput() { this.held.clear(); this.pressed.clear(); this.pending = null; this.lastTap = null; this.followThrough = false; }
  blur() { if (this.mode === 'fight') this.mode = 'paused'; this.clearInput(); }

  restart() {
    this.player = fighter(537, 1, 100); this.boss = fighter(743, -1, 120);
    this.mode = 'fight'; this.ticks = 0; this.waitUntil = 182; this.phase = 1;
    this.combo = 0; this.bestCombo = 0; this.chainUntil = -1; this.warning = ''; this.events = [];
    this.strike = null; this.rush = null; this.dash = 0; this.dashFacing = 1; this.vz = 0; this.airKickUsed = false;
    this.impacts = []; this.clearInput();
  }

  private direction(keys: string[]) { return Number(keys.some(key => this.held.has(key))); }
  private move(who: Fighter, dx: number, dy: number) {
    const x = who.x; const y = who.y;
    who.x = clamp(who.x + dx, X_MIN, X_MAX); who.y = clamp(who.y + dy, Y_MIN, Y_MAX);
    who.pose = x !== who.x || y !== who.y ? 'walk' : 'idle';
    who.frame = who.pose === 'walk' ? who.frame + 1 : 0;
  }
  private record(kind: string, actor: Actor, extra: Omit<DuelEvent, 'kind'|'actor'|'tick'> = {}) {
    this.events.push({ tick: this.ticks, kind, actor, ...extra });
    if (this.events.length > 500) this.events.shift();
  }
  private clearChain() { this.combo = 0; this.followThrough = false; this.chainUntil = -1; }
  private canAct(who: Fighter) { return !who.stun && !who.down && who.protection <= 15; }

  private attackInput(move: 'strike' | 'jump' | 'burst', context: 'air' | 'dash' | 'ground' = 'ground') {
    const p = this.player;
    if (!this.canAct(p)) return;
    if (move === 'jump') {
      if (!this.strike && p.z === 0 && !this.dash) {
        this.vz = 8.7; p.z = 0.01; this.airKickUsed = false; this.record('jump', 'guan');
      }
      return;
    }
    if (this.strike) {
      if (move === 'strike' && this.strike.move === 'strike' && this.strike.confirmed && this.strike.chain < 4) this.followThrough = true;
      return;
    }
    if (move === 'burst' && p.z > 0) return;
    let chosen: Move = move;
    if (move === 'strike' && (p.z > 0 || context === 'air')) {
      if (this.airKickUsed || p.z <= 0) return;
      this.airKickUsed = true; chosen = 'kick';
    } else if (move === 'strike' && (this.dash || context === 'dash')) chosen = 'shoulder';
    if (chosen !== 'strike') this.clearChain();
    const chain = chosen === 'strike' && this.ticks <= this.chainUntil && this.combo < 4 ? this.combo + 1 : 1;
    this.startStrike(chosen, chain);
  }
  private startStrike(move: Move, chain: number) {
    this.strike = makeAction(move, this.player.facing, chain);
    this.record('windup', 'guan', {move});
  }
  private handleInputs() {
    const p = this.player;
    const left = keyDirections.left.some(k => this.pressed.has(k));
    const right = keyDirections.right.some(k => this.pressed.has(k));
    if (left !== right && this.canAct(p) && !this.strike && p.z === 0) {
      const facing = right ? 1 : -1;
      p.facing = facing;
      if (this.lastTap?.facing === facing && this.ticks - this.lastTap.tick <= 17 && !this.dash) {
        this.dash = 20; this.dashFacing = facing; this.lastTap = null; this.record('dash', 'guan');
      } else this.lastTap = {tick: this.ticks, facing};
    }
    const j = this.pressed.has('KeyJ'); const k = this.pressed.has('KeyK');
    if ((j && k) || (j && this.held.has('KeyK') && !p.z) || (k && this.held.has('KeyJ') && !p.z)
      || (this.pending && ((j && this.pending.code === 'KeyK') || (k && this.pending.code === 'KeyJ')) && this.ticks - this.pending.tick <= CHORD_WINDOW)) {
      this.pending = null; this.attackInput('burst');
    } else {
      if (this.pending && this.ticks - this.pending.tick >= CHORD_WINDOW) {
        const {code, context} = this.pending; this.pending = null;
        this.attackInput(code === 'KeyJ' ? 'strike' : 'jump', context);
      }
      if (j || k) {
        // Store the first key's movement context across the short chord window.
        this.pending = {code: j ? 'KeyJ' : 'KeyK', tick: this.ticks,
          context: p.z > 0 ? 'air' : this.dash > 0 ? 'dash' : 'ground'};
      }
    }
    this.pressed.clear();
  }

  private damage(actor: Actor, a: Action, frame: number, reach: number, amount: number, depthReach: number, knockdown = false) {
    const [source, target] = actor === 'guan' ? [this.player, this.boss] : [this.boss, this.player];
    const distance = (target.x - source.x) * a.facing;
    const depth = Math.abs(source.y - target.y);
    const extra = {frame, distance: Math.round(distance), depth: Math.round(depth), move: a.move};
    const height = Math.abs(source.z - target.z);
    const protectedBurst = actor === 'lu' && this.strike?.move === 'burst' && this.strike.elapsed >= 5 && this.strike.elapsed <= 20;
    const contact = depth <= depthReach && height <= (a.move === 'kick' ? 86 : 35)
      && (a.move === 'burst' ? Math.abs(distance) <= reach : distance >= -22 && distance <= reach);
    if (!contact) this.record('miss', actor, extra);
    else if (target.guarding || target.down || target.protection || protectedBurst) this.record('blocked', actor, extra);
    else {
      this.record('hit', actor, extra);
      this.impacts.push({actor, target, amount, knockdown, cost: a.move === 'burst', action: a});
      return;
    }
    if (actor === 'guan') this.clearChain();
  }

  private applyImpacts() {
    // Evaluate both attack windows first: simultaneous zero HP is a draw.
    for (const impact of this.impacts) {
      const {actor, target, amount, knockdown, cost, action} = impact;
      target.hp = Math.max(0, target.hp - amount); target.flash = 14; target.stun = 13;
      if (knockdown) { target.down = 41; target.stun = 0; }
      if (actor === 'guan') {
        if (cost && this.player.hp > 0) this.player.hp = Math.max(1, this.player.hp - 5);
        if (action.move === 'strike') {
          action.confirmed = true; this.combo = action.chain; this.chainUntil = this.ticks + 62;
          this.bestCombo = Math.max(this.combo, this.bestCombo);
          if (this.bestCombo > this.records.longestCombo) { this.records.longestCombo = this.bestCombo; this.save(); }
        }
      } else this.clearChain();
      this.record('damage', actor, {move: action.move, hp: target.hp});
    }
    this.impacts = [];
    if (this.player.down) { this.strike = null; this.dash = 0; this.player.z = 0; this.vz = 0; }
    else if (this.player.stun) { this.strike = null; this.dash = 0; }
    if (this.boss.down) { this.rush = null; this.warning = ''; this.waitUntil = Math.max(this.waitUntil, this.ticks + 62); }
  }

  private animate(actor: Actor, action: Action, who: Fighter) {
    const motion = this.motions[actor];
    const duration = action.move === 'burst' ? 42 : action.move === 'kick' ? 24 : action.move === 'shoulder' ? 29 : Math.ceil(motion.frames.length * 60 / motion.fps);
    const frame = Math.floor(action.elapsed * motion.frames.length / duration);
    who.pose = 'action'; who.frame = Math.min(frame, motion.frames.length - 1);
    who.facing = action.facing; who.actionName = action.move;
    return { frame, contact: motion.contactFrame, done: action.elapsed >= duration };
  }

  private age(who: Fighter, actor: Actor) {
    if (who.flash > 0) who.flash--;
    if (who.stun > 0) who.stun--;
    if (who.protection > 0) who.protection--;
    if (who.down > 0 && --who.down === 0) { who.protection = 24; this.record('wake', actor); }
    who.actionName = null;
  }
  private inactive(who: Fighter) {
    if (who.down) { who.pose = 'down'; who.frame = who.down; return true; }
    if (who.protection > 15) { who.pose = 'recover'; who.frame = who.protection; return true; }
    if (who.stun) { who.pose = 'hurt'; who.frame = who.stun; return true; }
    return false;
  }
  private playerStep() {
    const p = this.player;
    this.handleInputs();
    if (p.z > 0) {
      p.z += this.vz; this.vz -= .48;
      if (p.z <= 0) {
        p.z = 0; this.vz = 0; this.record('landing', 'guan');
        if (this.strike?.move === 'kick') {
          this.strike = null; this.record('recovered', 'guan', { move: 'kick' });
        }
      }
    }
    if (this.inactive(p)) return;
    const dx = this.direction(keyDirections.right) - this.direction(keyDirections.left);
    const dy = this.direction(keyDirections.front) - this.direction(keyDirections.back);
    const factor = dx && dy ? Math.SQRT1_2 : 1;
    if (this.strike) {
      const a = this.strike;
      if (a.move === 'shoulder' && a.elapsed < 14) p.x = clamp(p.x + a.facing * 6, X_MIN, X_MAX);
      if (a.move === 'kick') { p.x = clamp(p.x + dx * 3, X_MIN, X_MAX); p.y = clamp(p.y + dy * 2, Y_MIN, Y_MAX); }
      const {frame, contact, done} = this.animate('guan', a, p);
      if (frame >= contact && !a.resolved) {
        a.resolved = true;
        const spec = a.move === 'burst' ? [194, 16, 51] : a.move === 'shoulder' ? [126, 13, 27] : a.move === 'kick' ? [170, 12, 29] : [181, 8 + a.chain * 2, 24];
        this.damage('guan', a, frame, spec[0], spec[1], spec[2], a.move === 'strike' && a.chain === 4);
      }
      if (done) {
        this.strike = null; p.pose = 'idle'; p.frame = 0; p.actionName = null; this.record('recovered', 'guan', {move: a.move});
        if (this.followThrough && a.confirmed && a.chain < 4) this.startStrike('strike', a.chain + 1);
        this.followThrough = false;
      }
      a.elapsed++;
    } else if (this.dash) {
      this.move(p, this.dashFacing * 8.4, dy * 2.1);
      p.facing = this.dashFacing; p.pose = 'dash'; p.frame = 20 - this.dash;
    } else {
      if (dx !== 0) p.facing = dx > 0 ? 1 : -1;
      this.move(p, 3.95 * factor * dx, 2.95 * factor * dy);
      if (p.z > 0) { p.pose = 'jump'; p.frame++; }
    }
    if (this.dash) this.dash--;
  }

  private bossStep() {
    const p = this.player; const b = this.boss;
    if (this.rush) {
      const a = this.rush;
      const { frame, contact, done } = this.animate('lu', a, b);
      if (a.elapsed >= RUSH_WARNING && frame <= contact && !a.resolved) b.x = clamp(b.x + a.facing * 3.8, X_MIN, X_MAX);
      if (frame >= contact && !a.resolved) {
        a.resolved = true; this.damage('lu', a, frame, 177, 17, 24); this.warning = 'Lü Bu is recovering';
      }
      if (done) {
        this.rush = null; b.pose = 'idle'; b.frame = 0; b.actionName = null; this.warning = '';
        this.waitUntil = this.ticks + 140; this.record('recovered', 'lu', {move: a.move});
      }
      a.elapsed++;
    } else if (this.inactive(b)) { this.waitUntil = Math.max(this.waitUntil, this.ticks + 25); }
    else {
      const dx = p.x - b.x; const dy = p.y - b.y;
      if (Math.abs(dx) > 2) b.facing = dx > 0 ? 1 : -1;
      if (this.ticks >= this.waitUntil && Math.abs(dx) < 222 && Math.abs(dy) < 34) {
        this.rush = makeAction('rush', b.facing);
        this.record('windup', 'lu', {move: 'rush'}); this.warning = 'Rolling Rush';
      } else if (this.ticks >= this.waitUntil) {
        this.move(b, Math.abs(dx) > 160 ? b.facing * 1.45 : 0, Math.abs(dy) > 14 ? Math.sign(dy) * 1.1 : 0);
      } else { b.pose = 'idle'; b.frame = 0; }
    }
  }

  tick() {
    if (this.mode !== 'fight') return;
    this.ticks++;
    if (this.combo && this.ticks > this.chainUntil && !this.strike) this.clearChain();
    this.age(this.player, 'guan'); this.age(this.boss, 'lu');
    this.playerStep(); this.bossStep(); this.applyImpacts();
    if (this.player.hp === 0 || this.boss.hp === 0) {
      this.mode = this.player.hp === this.boss.hp ? 'draw' : this.boss.hp === 0 ? 'win' : 'loss';
      if (this.mode === 'win' && (this.records.fastestVictory === null || this.ticks < this.records.fastestVictory)) {
        this.records.fastestVictory = this.ticks; this.save();
      }
      this.warning = ''; this.strike = this.rush = null; this.clearInput();
    }
  }
}
