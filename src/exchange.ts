export const TICK_MS = 1000 / 60;
export type Facing = 1 | -1;
type Actor = 'guan' | 'lu';
type Mode = 'ready' | 'fight' | 'paused' | 'win' | 'loss' | 'draw';
type Move = 'strike' | 'rush' | 'burst' | 'shoulder' | 'kick' | 'swing' | 'guard' | 'grab' | 'spin';
type BossMove = 'rush' | 'swing' | 'guard' | 'grab' | 'spin';
const BOSS_MOVES: Record<BossMove, { cue: string; contact: number; duration: number; reach: number; depth: number; damage: number }> = {
  rush: {cue:'Rolling Rush · Step out of the lane', contact:33, duration:74, reach:177, depth:24, damage:17},
  swing: {cue:'Broad Swing · Give ground', contact:32, duration:70, reach:187, depth:31, damage:15},
  guard: {cue:'Guard · Hold your strike', contact:15, duration:66, reach:0, depth:0, damage:0},
  grab: {cue:'Grab · Step back', contact:29, duration:100, reach:105, depth:27, damage:21},
  spin: {cue:'Spinning Breakaway · Clear the arc', contact:38, duration:105, reach:158, depth:43, damage:20},
};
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
const BOSS_HP = 1050;
const FIRST_RUSH = 182;
const RUNS: Record<1|2|3, readonly BossMove[]> = {
  1: ['rush','swing','guard','swing'], 2: ['grab','swing','rush','guard','swing'], 3: ['spin','rush','swing','grab','guard','swing'],
};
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
  boss = fighter(743, -1, BOSS_HP);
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
  private waitUntil = FIRST_RUSH;
  private cursor = 0;
  private lastMoves: BossMove[] = [];
  private throwState: {start: number; x: number; released: boolean; action: Action} | null = null;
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
    this.player = fighter(537, 1, 100); this.boss = fighter(743, -1, BOSS_HP);
    this.mode = 'fight'; this.ticks = 0; this.waitUntil = FIRST_RUSH; this.phase = 1;
    this.cursor = 0; this.lastMoves = []; this.throwState = null;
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

  private burstProtected() { return this.strike?.move === 'burst' && this.strike.elapsed >= 5 && this.strike.elapsed <= 20; }

  private damage(actor: Actor, a: Action, frame: number, reach: number, amount: number, depthReach: number, knockdown = false) {
    const [source, target] = actor === 'guan' ? [this.player, this.boss] : [this.boss, this.player];
    const distance = (target.x - source.x) * a.facing;
    const depth = Math.abs(source.y - target.y);
    const extra = {frame, distance: Math.round(distance), depth: Math.round(depth), move: a.move};
    const height = Math.abs(source.z - target.z);
    const protectedBurst = actor === 'lu' && this.burstProtected();
    const contact = depth <= depthReach && height <= (a.move === 'kick' ? 86 : 35)
      && (a.move === 'burst' || a.move === 'spin' ? Math.abs(distance) <= reach : distance >= -22 && distance <= reach);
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
    if (this.boss.down || (this.boss.stun && this.rush && !this.rush.resolved)) {
      if (this.rush) this.record('interrupted', 'lu', {move: this.rush.move});
      this.rush = null; this.warning = ''; this.boss.guarding = false;
      this.waitUntil = Math.max(this.waitUntil, this.ticks + (this.boss.down ? 62 : 31));
    }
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
    if (this.throwState) { this.pressed.clear(); return; }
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

  private updatePhase() {
    const hp = this.boss.hp * 10;
    if (this.phase === 1 && hp <= this.boss.maxHp * 6) { this.phase = 2; this.cursor = 0; this.record('phase-2', 'lu'); }
    if (this.phase === 2 && hp <= this.boss.maxHp * 3) { this.phase = 3; this.cursor = 0; this.record('phase-3', 'lu'); }
  }

  private bossStep() {
    const p = this.player; const b = this.boss;
    b.guarding = false;
    if (this.rush) {
      const a = this.rush;
      const move = a.move as BossMove;
      const spec = BOSS_MOVES[move];
      const elapsed = a.elapsed;
      b.facing = a.facing;
      let frame = Math.floor(elapsed * 28 / spec.duration);
      let contact = spec.contact;
      let done = elapsed >= spec.duration;
      if (move === 'rush') {
        const motion = this.animate('lu', a, b); frame = motion.frame; done = motion.done;
        contact = Math.ceil(motion.contact * Math.ceil(this.motions.lu.frames.length * 60 / this.motions.lu.fps) / this.motions.lu.frames.length);
        if (elapsed >= RUSH_WARNING && elapsed <= contact) b.x = clamp(b.x + a.facing * 3.8, X_MIN, X_MAX);
      } else {
        b.pose = move === 'guard' ? 'guard' : 'action'; b.frame = Math.min(28, frame); b.actionName = move;
      }
      if (move === 'guard') b.guarding = elapsed >= contact && elapsed < 44;
      if (elapsed >= contact && !a.resolved) {
        a.resolved = true;
        if (move === 'grab') {
          const distance = (p.x - b.x) * a.facing;
          const depth = Math.abs(p.y - b.y);
          if (distance >= 0 && distance <= spec.reach && depth <= spec.depth && !p.z && !p.down && !p.protection && !this.burstProtected() && !this.impacts.some(i => i.target === b)) {
            this.strike = null; this.dash = 0; this.pending = null; this.clearChain();
            this.throwState = {start:elapsed, x:p.x, released:false, action:a}; this.record('grabbed', 'lu', {move, frame});
          } else { this.record('miss', 'lu', {move, frame, distance, depth}); this.warning = 'Lü Bu is recovering'; }
        } else if (move !== 'guard') {
          this.damage('lu', a, frame, spec.reach, spec.damage, spec.depth, move === 'spin');
          this.warning = 'Lü Bu is recovering';
        }
      }
      this.advanceThrow();
      if (done) {
        this.rush = null; b.pose = 'idle'; b.frame = 0; b.actionName = null; this.warning = ''; b.guarding = false;
        this.waitUntil = this.ticks + (this.phase === 1 ? 67 : this.phase === 2 ? 49 : 27);
        this.record('recovered', 'lu', {move});
      }
      a.elapsed++;
    } else if (this.inactive(b)) { this.waitUntil = Math.max(this.waitUntil, this.ticks + 17); }
    else {
      const dx = p.x - b.x; const dy = p.y - b.y;
      if (Math.abs(dx) > 2) b.facing = dx > 0 ? 1 : -1;
      const cycle = RUNS[this.phase];
      const move = cycle[this.cursor % cycle.length];
      const gap = Math.abs(dx), lane = Math.abs(dy);
      const valid = lane < 32 && gap < (move === 'grab' ? 85 : move === 'spin' ? 161 : move === 'rush' ? 222 : 192);
      if (this.ticks >= this.waitUntil && valid && (move !== 'grab' || (!p.z && !p.down && !p.protection))) {
        this.cursor++;
        const repeated = this.lastMoves.length === 2 && this.lastMoves.every(m => m === move);
        const next = repeated ? (move === 'swing' ? 'guard' : 'swing') : move;
        this.lastMoves = [...this.lastMoves.slice(-1), next];
        this.rush = makeAction(next, b.facing);
        this.record('windup', 'lu', {move:next}); this.warning = BOSS_MOVES[next].cue;
      } else if (this.ticks >= this.waitUntil) {
        const ideal = move === 'grab' ? 74 : move === 'spin' ? 135 : 156;
        this.move(b, gap > ideal ? b.facing * (this.phase === 3 ? 2.3 : 1.8) : 0, lane > 12 ? Math.sign(dy) * 1.3 : 0);
      } else { b.pose = 'idle'; b.frame = 0; }
    }
  }

  private advanceThrow() {
    const held = this.throwState;
    if (!held) return;
    const p = this.player, b = this.boss;
    const elapsed = held.action.elapsed - held.start;
    const side = held.action.facing;
    p.pose = 'throw'; p.frame = elapsed; p.actionName = null; p.y = b.y;
    if (elapsed < 18) {
      const u = elapsed / 18;
      p.x = clamp(held.x + (b.x + side * 66 - held.x) * u, X_MIN, X_MAX);
      p.z = 35 * u;
      return;
    }
    if (!held.released) { held.released = true; this.record('released', 'lu', {move:'grab'}); }
    const u = Math.min(1, (elapsed - 18) / 27);
    p.x = clamp(b.x + side * (66 + 156 * u), X_MIN, X_MAX);
    p.z = 35 * (1 - u) + 230 * u * (1 - u);
    if (u >= 1) {
      this.throwState = null; this.warning = 'Lü Bu is recovering';
      this.record('throw-land', 'lu', {move:'grab'}); this.record('hit', 'lu', {move:'grab'});
      this.impacts.push({actor:'lu',target:p,amount:BOSS_MOVES.grab.damage,knockdown:true,cost:false,action:held.action});
    }
  }

  tick() {
    if (this.mode !== 'fight') return;
    this.ticks++;
    if (this.combo && this.ticks > this.chainUntil && !this.strike) this.clearChain();
    this.age(this.player, 'guan'); this.age(this.boss, 'lu');
    this.updatePhase();
    if (this.rush?.move === 'guard') this.boss.guarding = this.rush.elapsed >= BOSS_MOVES.guard.contact && this.rush.elapsed < 44;
    this.playerStep(); this.bossStep(); this.applyImpacts();
    if (this.boss.hp > 0) this.updatePhase();
    if (this.player.hp === 0 || this.boss.hp === 0) {
      this.mode = this.player.hp === this.boss.hp ? 'draw' : this.boss.hp === 0 ? 'win' : 'loss';
      if (this.mode === 'win' && (this.records.fastestVictory === null || this.ticks < this.records.fastestVictory)) {
        this.records.fastestVictory = this.ticks; this.save();
      }
      this.warning = ''; this.strike = this.rush = null; this.clearInput();
    }
  }
}
