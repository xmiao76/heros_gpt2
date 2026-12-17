/// <reference types="vite/client" />
import Phaser from 'phaser';
import { Exchange, TICK_MS } from './exchange';
import { FixedClock } from './clock';
import { DuelAudio } from './audio';
import { samplePose } from './poses';
import { depthScale } from './contacts';
import './style.css';

const WIDTH = 1280;
const HEIGHT = 720;
const TRACE = new URLSearchParams(window.location.search).has('trace');
const ART = `${import.meta.env.BASE_URL}art/`;
const FIGHTERS = ['guan', 'lu'] as const;
// One fixed framing transform for the whole duel. Leave space beyond the
// fighters' walkable boundary for an outward-facing polearm at either edge.
const VIEW_SCALE = 0.74;
const viewX = (x: number) => WIDTH / 2 + (x - WIDTH / 2) * VIEW_SCALE;
const viewY = (y: number) => 552 + (y - 552) * VIEW_SCALE;
const HANDLED_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyK',
  'Enter', 'KeyP', 'Escape', 'KeyM', 'KeyR',
]);

type Fighter = Exchange['player'];
type FighterName = (typeof FIGHTERS)[number];
type Motion = {
  width: number;
  height: number;
  originX: number;
  originY: number;
  displayScale: number;
  idle: string;
  frames: string[];
  fps: number;
  contactFrame: number;
};
type MotionAtlas = Record<FighterName, Motion>;
type ExtraEntry = { frame: string; atlas: string; durationMs: number };
type ExtraTrack = { loop: boolean; timing: ExtraEntry[]; events: {kind: string; frame: number}[] };
type ExtraMotion = {
  atlases: Record<string, {image: string; json: string}>;
  actors: Partial<Record<FighterName, {actions: Record<string, ExtraTrack>}>>;
};
type Figure = {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  motion: Motion;
  left: boolean;
};

function element(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing interface element: ${id}`);
  return node;
}

function setText(node: Element, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

function clock(ticks: number, precise = false) {
  const hundredths = Math.floor((ticks * TICK_MS + 1e-7) / 10);
  const seconds = Math.floor(hundredths / 100);
  const whole = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return precise ? `${whole}.${String(hundredths % 100).padStart(2, '0')}` : whole;
}

function optionalStorage(): Storage | undefined {
  // Some browsers throw on the property getter itself, before any reads or writes.
  try { return window.localStorage; } catch { return undefined; }
}

function makeMeter(id: string, readoutId: string) {
  const track = element(id);
  const readout = element(readoutId).firstElementChild!;
  let previous = 1;
  return (fighter: Fighter) => {
    const ratio = Phaser.Math.Clamp(fighter.hp / fighter.maxHp, 0, 1);
    if (ratio === previous) return;
    previous = ratio;
    track.style.setProperty('--health', String(ratio));
    const percentage = Math.ceil(ratio * 100 - 1e-9);
    track.setAttribute('aria-valuenow', String(percentage));
    setText(readout, String(percentage));
  };
}

class Interface {
  private readonly stage = element('stage');
  private readonly loading = element('loading');
  private readonly opening = element('opening');
  private readonly pause = element('pause');
  private readonly result = element('result');
  private readonly resultTitle = element('result-title');
  private readonly resultMetrics = element('result-metrics');
  private readonly elapsed = element('elapsed');
  private readonly combo = element('combo');
  private readonly phase = element('boss-phase');
  private readonly status = element('status');
  private readonly announcement = element('mode-announcement');
  private readonly fastest = element('record-fastest');
  private readonly longest = element('record-combo');
  private readonly mute = element('sound-state');
  private readonly playerHealth = makeMeter('player-health', 'player-hp');
  private readonly bossHealth = makeMeter('boss-health', 'boss-hp');

  failed() {
    this.stage.dataset.mode = 'error';
    setText(element('loading-label'), 'Unable to enter the clearing');
    setText(element('loading-message'), 'The duel artwork could not load. Reload to try again.');
  }

  render(duel: Exchange) {
    const { mode, ticks, boss, records } = duel;
    if (this.stage.dataset.mode !== mode) {
      this.loading.hidden = true;
      this.stage.dataset.mode = mode;
      this.opening.hidden = mode !== 'ready';
      this.pause.hidden = mode !== 'paused';
      this.result.hidden = mode !== 'win' && mode !== 'loss' && mode !== 'draw';
      if (!this.result.hidden) {
        const title = mode === 'win' ? 'Victory' : mode === 'loss' ? 'Defeat' : 'Draw';
        const metrics = `${clock(ticks, true)} elapsed · Best combo ${duel.bestCombo}`;
        setText(this.resultTitle, title);
        setText(this.resultMetrics, metrics);
        setText(this.announcement, `${title}. ${metrics}. Enter to retry.`);
      } else {
        setText(this.announcement, mode === 'ready' ? 'Press Enter to fight.' : mode === 'paused'
          ? 'Duel paused. Enter, P or Escape to resume. R to restart.' : '');
      }
    }
    this.playerHealth(duel.player);
    this.bossHealth(boss);
    setText(this.elapsed, clock(ticks));
    setText(this.combo, String(duel.combo));
    setText(this.phase, ['I', 'II', 'III'][duel.phase - 1]);
    setText(this.fastest, records.fastestVictory === null ? '—' : clock(records.fastestVictory, true));
    setText(this.longest, String(records.longestCombo));
    setText(this.mute, duel.muted ? 'Sound muted' : 'Sound on');
    setText(this.status, mode === 'fight' ? duel.warning : '');
  }
}

function exposeTrace(duel: Exchange, figures: () => ReadonlyArray<Figure>) {
  if (!TRACE) return;
  const snapshot = () => Object.freeze({
    mode: duel.mode,
    player: Object.freeze({ ...duel.player }),
    boss: Object.freeze({ ...duel.boss }),
    ticks: duel.ticks,
    phase: duel.phase,
    combo: duel.combo,
    bestCombo: duel.bestCombo,
    muted: duel.muted,
    records: Object.freeze({ ...duel.records }),
    warning: duel.warning,
    rendered: Object.freeze(figures().map(({sprite}) => Object.freeze({atlas:sprite.texture.key, frame:sprite.frame.name, x:sprite.x, y:sprite.y, scaleX:sprite.scaleX, scaleY:sprite.scaleY, flipX:sprite.flipX}))),
    events: Object.freeze(duel.events.map((event) => Object.freeze({ ...event }))),
  });
  Object.defineProperty(window, '__duel', { value: snapshot, writable: false });
}

class Clearing extends Phaser.Scene {
  private readonly duel = new Exchange(optionalStorage());
  private readonly hud = new Interface();
  private readonly audio = new DuelAudio();
  private extra?: ExtraMotion;
  private readonly simulationClock = new FixedClock();
  private readonly simulationTick = () => this.duel.tick();
  private playerFigure?: Figure;
  private bossFigure?: Figure;
  private skipDelta = true;
  private assetFailed = false;
  private resultAge = 0;

  constructor() {
    super('clearing');
  }

  preload() {
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      this.assetFailed = true;
      console.error('Duel asset failed to load:', file.key);
    });
    this.load.image('road', `${ART}clearing.webp`);
    for (const name of FIGHTERS) this.load.atlas(name, `${ART}${name}.webp`, `${ART}${name}.json`);
    this.load.json('motion', `${ART}motion.json`);
    this.load.once('filecomplete-json-extra', (_key: string, _type: string, data: ExtraMotion) => {
      for (const [key, asset] of Object.entries(data.atlases)) this.load.atlas(key, `${ART}${asset.image}`, `${ART}${asset.json}`);
    });
    this.load.json('extra', `${ART}motion-extra.json`);
  }

  create() {
    if (this.textures.exists('road')) {
      const road = this.add.image(WIDTH / 2, HEIGHT / 2, 'road').setDepth(-1);
      // Scale uniformly to cover; the photographed rear edge stays centered vertically.
      road.setScale(Math.max(WIDTH / road.width, HEIGHT / road.height));
    }
    this.extra = this.cache.json.get('extra') as ExtraMotion | undefined;
    const metadata = this.cache.json.get('motion') as Partial<MotionAtlas> | undefined;
    const guan = metadata?.guan;
    const lu = metadata?.lu;
    if (this.assetFailed || !guan || !lu || !this.validMotion('guan', guan) || !this.validMotion('lu', lu)) {
      this.hud.failed();
      return;
    }

    this.createShadowTexture();
    this.duel.setMotion('guan', guan);
    this.duel.setMotion('lu', lu);
    this.playerFigure = this.figure('guan', guan);
    this.bossFigure = this.figure('lu', lu);
    this.bindKeys();
    this.place(this.playerFigure, this.duel.player);
    this.place(this.bossFigure, this.duel.boss);
    this.hud.render(this.duel);
    exposeTrace(this.duel, () => [this.playerFigure!, this.bossFigure!]);
  }

  private validMotion(name: FighterName, motion: Motion) {
    const texture = this.textures.exists(name) && this.textures.get(name);
    return texture && Number.isFinite(motion.width) && motion.width > 0
      && Number.isFinite(motion.height) && motion.height > 0
      && Number.isFinite(motion.originX) && Number.isFinite(motion.originY)
      && Number.isFinite(motion.displayScale) && motion.displayScale > 0
      && typeof motion.idle === 'string' && texture.has(motion.idle)
      && Array.isArray(motion.frames) && motion.frames.length > 0 && motion.frames.every((frame) => texture.has(frame))
      && Number.isFinite(motion.fps) && motion.fps > 0
      && Number.isInteger(motion.contactFrame) && motion.contactFrame >= 0 && motion.contactFrame < motion.frames.length;
  }

  private createShadowTexture() {
    const shadow = this.textures.createCanvas('ground-shadow', 160, 48)!;
    const ctx = shadow.getContext();
    const softEllipse = (x: number, y: number, rx: number, ry: number, alpha: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const gradient = ctx.createRadialGradient(0, 0, 0.02, 0, 0, 1);
      gradient.addColorStop(0, `rgba(23, 20, 14, ${alpha})`);
      gradient.addColorStop(0.48, `rgba(22, 19, 13, ${alpha * 0.48})`);
      gradient.addColorStop(1, 'rgba(22, 19, 13, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    softEllipse(91, 26, 67, 19, 0.59);
    softEllipse(76, 22, 46, 11, 0.65);
    shadow.refresh();
  }

  private figure(name: FighterName, motion: Motion): Figure {
    return {
      sprite: this.add.image(0, 0, name, motion.idle),
      shadow: this.add.image(0, 0, 'ground-shadow').setDepth(0),
      motion,
      left: name === 'guan',
    };
  }

  private bindKeys() {
    const stage = element('stage');
    const resetTiming = () => {
      this.simulationClock.reset();
      this.skipDelta = true;
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
        || document.hidden || document.activeElement !== stage || !HANDLED_KEYS.has(event.code)) return;
      event.preventDefault();
      if (event.repeat) return;
      const previous = this.duel.mode;
      this.duel.key(event.code, true);
      if (event.isTrusted && this.duel.mode === 'fight' && !this.duel.muted) this.audio.unlock();
      this.audio.sync(this.duel);
      if (this.duel.mode !== previous) resetTiming();
      this.hud.render(this.duel);
    };
    const keyUp = (event: KeyboardEvent) => {
      // Release a tracked key even if the modifier or focus changed since keydown.
      if (HANDLED_KEYS.has(event.code)) this.duel.key(event.code, false);
    };
    const blur = () => {
      resetTiming();
      this.duel.blur();
      this.audio.sync(this.duel);
      this.hud.render(this.duel);
    };
    const focusStage = () => stage.focus({ preventScroll: true });
    const visibility = () => document.hidden ? blur() : resetTiming();
    stage.addEventListener('pointerdown', focusStage);
    stage.addEventListener('blur', blur);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', resetTiming);
    document.addEventListener('visibilitychange', visibility);
    if (document.activeElement === document.body || document.activeElement === document.documentElement) focusStage();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      stage.removeEventListener('pointerdown', focusStage);
      stage.removeEventListener('blur', blur);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', resetTiming);
      document.removeEventListener('visibilitychange', visibility);
    });
  }

  private trackFrame(track: ExtraTrack, actor: Fighter) {
    const duration = track.timing.reduce((sum, item) => sum + item.durationMs, 0);
    if (!duration) return undefined;
    let time = (actor.frame * TICK_MS) % duration;
    for (const item of track.timing) {
      if (time < item.durationMs) return item;
      time -= item.durationMs;
    }
    return track.timing.at(-1);
  }
  private reaction(figure: Figure, actor: Fighter) {
    const name = figure.left ? 'guan' : 'lu';
    const result = this.duel.mode === 'win' || this.duel.mode === 'loss' || this.duel.mode === 'draw';
    if (result && this.resultAge >= 72) {
      const fromThrow = name === 'guan' && this.duel.events.some(event => event.kind === 'throw-land' && event.tick === this.duel.ticks);
      return samplePose({actor:name, kind:actor.hp ? 'victory' : 'fall', ageMs:this.resultAge - 72, fromThrow});
    }
    if (actor.pose === 'guard') {
      const elapsed = (actor.actionElapsed ?? 0) * TICK_MS;
      const event = this.duel.events.at(-1);
      const blocked = event?.kind === 'blocked' && event.actor === 'guan' && this.duel.ticks - event.tick < 10;
      return samplePose({actor:name,kind:blocked?'block':'guard',ageMs:blocked?(this.duel.ticks-event.tick)*TICK_MS:elapsed,durationMs:blocked?167:1100});
    }
    if (actor.pose === 'down') {
      const ageMs = (41 - actor.down) * TICK_MS;
      const fromThrow = name === 'guan' && this.duel.events.some(event => event.kind === 'throw-land' && event.tick >= this.duel.ticks - 41);
      return samplePose({actor:name, kind:ageMs < 205 ? 'fall' : 'down', ageMs, fromThrow});
    }
    if (actor.pose === 'recover') return samplePose({actor:name,kind:'recover',ageMs:(24-actor.protection)*TICK_MS,durationMs:150});
    if (actor.pose === 'hurt') {
      const source = name === 'guan' ? 'lu' : 'guan';
      const damage = this.duel.events.slice(-16).reverse().find(event => event.kind === 'damage' && event.actor === source);
      const heavy = damage?.move === 'spin' || damage?.move === 'rush';
      return samplePose({actor:name,kind:heavy?'stagger':'hit',impact:heavy?'heavy':damage?.move==='kick'?'high':'mid',ageMs:(13-actor.stun)*TICK_MS,durationMs:217});
    }
    if (actor.pose === 'throw') return samplePose({actor:name,kind:'thrown',ageMs:actor.frame*TICK_MS, durationMs:750});
    if (name === 'lu' && actor.actionName === 'grab' && this.duel.player.pose === 'throw') {
      return samplePose({actor:name,kind:'throw',ageMs:this.duel.player.frame*TICK_MS,durationMs:750});
    }
    return undefined;
  }

  private place(figure: Figure, actor: Fighter) {
    const { sprite, motion, shadow } = figure;
    const { pose, facing } = actor;
    const distance = depthScale(actor.y);
    const scale = motion.displayScale * distance * VIEW_SCALE;
    const z = actor.z * (1 - Math.min(1, this.resultAge / 190));
    const airborne = Phaser.Math.Clamp(z / 110, 0, 1);
    // The thrown fighter curls back toward the holder while his head leads
    // the trajectory. Give the two silhouettes separate draw planes at a tie.
    const visualFacing = pose === 'throw' ? (this.duel.boss.facing === 1 ? -1 : 1) : facing;
    const foreground = pose === 'throw' ? 44 : actor.actionName === 'shoulder' ? 24 : (figure.left ? 0 : 0.01);
    let tilt = 0;
    let height = 1;
    let width = 1;
    let lift = 0;
    let shiftX = 0;
    let shadowX = 0;
    let shadowY = 0;
    let shadowScale = 1;
    let frame = motion.idle;
    let texture: string = figure.left ? 'guan' : 'lu';
    const walking = pose === 'walk' || pose === 'dash';
    const track = walking ? this.extra?.actors[figure.left ? 'guan' : 'lu']?.actions.walk : undefined;
    const extra = actor.attackFrame ?? (track ? this.trackFrame(track, actor) : undefined);

    const reaction = this.reaction(figure, actor);
    if (reaction) {
      texture = reaction.atlas ?? texture; frame = reaction.frame ?? frame;
      tilt = reaction.angle * visualFacing * Math.PI / 180;
      width = reaction.scaleX; height = reaction.scaleY;
      shiftX = reaction.offsetX * visualFacing * distance;
      lift = -reaction.offsetY * distance;
      if (pose === 'throw') {
        // Align the shoulder with the reaching hand, then follow the pull in.
        // Blend registration out shortly after release; the flight keeps its physics root.
        const grip = Phaser.Math.Clamp(actor.frame / 18, 0, 1);
        const launch = Phaser.Math.Clamp((actor.frame - 18) / 12, 0, 1);
        shiftX -= this.duel.boss.facing * (10 + 35 * grip) * (1 - launch) * distance;
        lift += 13 * (1 - launch) * distance;
      }
      shadowX = reaction.shadowOffsetX * visualFacing * distance;
      shadowY = reaction.shadowOffsetY * distance;
      shadowScale = reaction.shadowScale;
    } else if (extra && this.textures.exists(extra.atlas) && this.textures.get(extra.atlas).has(extra.frame)) {
      frame = extra.frame; texture = extra.atlas;
    } else if (pose === 'idle') {
      const phaseStance = figure.left ? 0 : this.duel.phase - 1;
      height -= 0.002 * (1 + Math.sin(this.duel.ticks * 0.09 + (figure.left ? 0 : 1.7))) + phaseStance * 0.026;
      tilt = facing * phaseStance * 0.023;
    } else if (pose === 'jump') {
      tilt = facing * (0.055 + 0.04 * airborne);
      height -= 0.08 * airborne;
    }
    if (!this.textures.exists(texture) || !this.textures.get(texture).has(frame)) {
      texture = figure.left ? 'guan' : 'lu'; frame = motion.idle;
    }
    if (sprite.texture.key !== texture) sprite.setTexture(texture, frame);
    else if (sprite.frame.name !== frame) sprite.setFrame(frame);
    // Flip around the texture center, then translate it so the authored foot/body pivot stays fixed.
    // This gives identical anchors with packed/trimmed atlas frames and with either renderer.
    const center = (0.5 - motion.originX / motion.width) * sprite.width * visualFacing * scale * width;
    sprite
      .setOrigin(0.5, motion.originY / motion.height)
      .setFlipX(visualFacing === -1)
      .setScale(scale * width, scale * height)
      .setRotation(tilt)
      .setPosition(viewX(actor.x + shiftX) + center * Math.cos(tilt), viewY(actor.y - z - lift) + center * Math.sin(tilt))
      .setDepth(10 + actor.y + foreground);

    shadow
      .setPosition(viewX(actor.x + 3 + airborne * 8 + shadowX), viewY(actor.y + 3 + shadowY))
      .setScale(distance * VIEW_SCALE * (0.92 + airborne * 0.12) * shadowScale, distance * VIEW_SCALE * (0.83 + airborne * 0.15))
      .setAlpha(1 - airborne * 0.46);
  }

  update(_time: number, delta: number) {
    if (!this.playerFigure || !this.bossFigure || document.hidden) return;
    if (this.skipDelta) {
      this.skipDelta = false;
    } else if (this.duel.mode === 'fight') {
      this.simulationClock.advance(delta, this.simulationTick);
    }
    if (this.duel.mode === 'win' || this.duel.mode === 'loss' || this.duel.mode === 'draw') {
      this.resultAge = Math.min(this.resultAge + Math.min(80, delta), 1800);
    } else if (this.duel.mode !== 'paused') this.resultAge = 0;
    this.place(this.playerFigure, this.duel.player);
    this.place(this.bossFigure, this.duel.boss);
    this.hud.render(this.duel);
    this.audio.sync(this.duel);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'arena',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#252922',
  scene: Clearing,
  scale: { mode: Phaser.Scale.NONE },
  fps: { target: 60, smoothStep: false },
  render: { antialias: true, roundPixels: false },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  audio: { noAudio: true },
  banner: false,
});
