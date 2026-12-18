import Phaser from 'phaser'
import { Clock, Duel, Fighter } from './duel.ts'
import { Controls, Records } from './controls.ts'
import { Sound } from './sound.ts'
import { hud } from './hud.ts'
import './style.css'

const clips = ['guan-step', 'guan-cut', 'lu-hit', 'lu-rush']
interface Frame {
  x: number; y: number; w: number; h: number
  px: number; py: number; at: number; source: number
}
interface Clip { resolution: number; frames: Frame[]; duration: number }
const byId = (id: string) => document.getElementById(id)!
const duel = new Duel()
const controls = new Controls()
const records = new Records()
const sound = new Sound()

function pose(f: Fighter, player: boolean) {
  if (player) {
    if (f.action === 'walk' || f.settling) return ['guan-step', f.strideTick] as const
    if (f.action === 'dash' || f.action === 'shoulder') return ['guan-step', f.age * 2 % 46] as const
    if (f.action === 'kick') return ['guan-step', 32] as const
    if (f.action === 'burst') return ['guan-cut', f.age] as const
    return ['guan-cut', f.action === 'cut' ? f.age : 0] as const
  }
  if (f.action === 'hit') return ['lu-hit', f.age] as const
  if (f.action === 'idle' && duel.phase > 1) return ['lu-rush', duel.phase === 2 ? 20 : 29] as const
  if (f.action === 'guard' && f.age < 50) return ['lu-rush', 29] as const
  if (f.action === 'swing') return ['lu-rush', Math.max(0, 36 - Math.abs(f.age - 38))] as const
  if (f.action === 'grab' || f.action === 'throw') return ['lu-rush', 36] as const
  if (f.action === 'spin') return ['lu-hit', Math.min(f.age, 37)] as const
  return ['lu-rush', f.action === 'rush' ? f.age : 0] as const
}

class Clearing extends Phaser.Scene {
  clock = new Clock()
  actors: { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }[] = []
  startedAt = 0

  preload() {
    sound.prepare()
    this.load.image('road', 'art/road.webp')
    for (const clip of clips) {
      this.load.image(clip, `art/${clip}.webp`)
      this.load.json(clip, `art/${clip}.json`)
    }
  }

  create() {
    this.add.image(640, 360, 'road').setDisplaySize(1280, 720)
    for (const name of clips) {
      const clip: Clip = this.cache.json.get(name)
      // Chrome can defer WebP decoding until the first visible draw. Bake the
      // image once during loading, before accepting keyboard input.
      const original = this.textures.get(name).getSourceImage() as HTMLImageElement
      const canvas = document.createElement('canvas')
      canvas.width = original.width
      canvas.height = original.height
      const buffer = canvas.getContext('2d', { willReadFrequently: true })!
      buffer.drawImage(original, 0, 0)
      buffer.getImageData(0, 0, 1, 1)
      this.textures.remove(name)
      const texture = this.textures.addCanvas(name, canvas)!
      clip.frames.forEach(({ x, y, w, h }, i) => texture.add(String(i), 0, x, y, w, h))
    }
    const shadow = this.textures.createCanvas('shadow', 304, 54)!
    const ctx = shadow.context
    ctx.scale(152, 27)
    const gradient = ctx.createRadialGradient(1, 1, 0, 1, 1, 1)
    gradient.addColorStop(0, 'rgba(38,18,5,0.78)')
    gradient.addColorStop(0.62, 'rgba(40,16,4,0.43)')
    gradient.addColorStop(1, 'rgba(36,12,4,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 2, 2)
    shadow.refresh()
    for (let i = 0; i < 2; i++) {
      this.actors.push({ image: this.add.image(0, 0, 'guan-cut', '0'), shadow: this.add.image(0, 0, 'shadow').setDepth(1) })
    }
    // Lay out and paint the HUD (including fallback glyphs) before the clock
    // starts. On a cold browser the first font lookup can be very slow.
    const overlay = byId('hud')
    overlay.style.opacity = '0.01'
    overlay.hidden = false
    hud(duel, records)
    overlay.getBoundingClientRect()
    document.fonts.ready.then(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        overlay.style.opacity = ''
        this.listen()
      }))
    })
  }

  listen() {
    const sync = () => {
      sound.silence(records.muted || duel.mode === 'paused')
      hud(duel, records)
    }
    window.addEventListener('keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.hidden) return
      const prior = duel.mode
      controls.down(e.code, duel, records)
      if (duel.mode === 'fight' && prior !== 'fight') {
        this.clock.reset()
        this.startedAt = performance.now()
      }
      if (!records.muted) sound.enable()
      sync()
    })
    window.addEventListener('keyup', e => controls.up(e.code))
    const blur = () => { controls.blur(duel); sync() }
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', () => { if (document.hidden) blur() })
    if (import.meta.env.DEV) Object.assign(window, { duel })
  }

  display(f: Fighter, i: number) {
    const { image, shadow } = this.actors[i]
    const [name, tick] = pose(f, !i)
    const clip: Clip = this.cache.json.get(name)
    const index = clip.frames.findLastIndex(frame => frame.at <= tick)
    const frame = clip.frames[index]
    const dir = f.face * (i ? -1 : 1)
    const breathing = f.action === 'idle' ? 0.009 * Math.sin(duel.tick * .05 + i * 2) : 0
    const scale = 1 / clip.resolution
    image.setTexture(name, String(index)).setOrigin(frame.px / frame.w, frame.py / frame.h)
      .setScale(dir * scale, (1 + breathing) * scale).setPosition(f.x, f.y - f.z).setDepth(f.y + (f.action === 'cut' ? 1 : 0))
    shadow.setPosition(f.x + 6, f.y - 3).setAlpha(1 - f.z / 220)
  }

  update(_time: number, delta: number) {
    if (duel.mode === 'fight') {
      const dt = this.startedAt ? Math.min(delta, performance.now() - this.startedAt) : delta
      this.startedAt = 0
      this.clock.advance(dt, () => {
        if (duel.mode !== 'fight') return
        duel.step(controls.read(duel.tick))
        records.update(duel)
        sound.score(duel.phase, duel.tick)
        for (const cue of duel.cues) sound.play(cue)
      })
    }
    this.display(duel.player, 0)
    this.display(duel.boss, 1)
    hud(duel, records)
  }
}

// Keep sprite sheets on the same CPU path as the render target; otherwise
// the first draw of a new move can force an atlas-sized GPU transfer.
const surface = document.createElement('canvas')
const context = surface.getContext('2d', { willReadFrequently: true })!
new Phaser.Game({
  parent: 'stage', type: Phaser.CANVAS, width: 1280, height: 720, canvas: surface, context,
  scene: Clearing, audio: { noAudio: true }, banner: false,
  backgroundColor: '#241d13', fps: { smoothStep: false },
})
