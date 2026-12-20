import Phaser from 'phaser'
import { Clock, Duel, Fighter } from './duel.ts'
import { Controls, Records } from './controls.ts'
import { Sound } from './sound.ts'
import { hud } from './hud.ts'
import { clips, pose } from './poses.ts'
import './style.css'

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

class Clearing extends Phaser.Scene {
  finish = 0
  dust: { image: Phaser.GameObjects.Image; birth: number; x: number; drift: number }[] = []
  clock = new Clock()
  actors: { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }[] = []
  saluteReach = 0
  advancedAt = 0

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
      if (name === 'guan-win') {
        this.saluteReach = Math.ceil(Math.max(...clip.frames.map(f => (f.w - f.px) / clip.resolution))) + 8
      }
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
    const dirt = this.textures.createCanvas('dirt', 96, 52)!
    const brush = dirt.context
    const light = brush.createRadialGradient(48, 26, 0, 48, 26, 26)
    light.addColorStop(0, '#edba81')
    light.addColorStop(1, '#c9926500')
    brush.fillStyle = light
    brush.fillRect(0, 0, 96, 52)
    dirt.refresh()
    for (let i = 0; i < 8; i++) {
      this.dust.push({ image: this.add.image(0, 0, 'dirt').setVisible(false), birth: -100, x: 0, drift: 0 })
    }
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
      this.advanceFight()
      // An input arriving at the instant of a KO is not a retry.
      if (prior === 'fight' && duel.mode !== 'fight') return sync()
      controls.down(e.code, duel, records)
      if (duel.mode === 'fight' && prior !== 'fight') {
        this.advancedAt = performance.now()
        if (prior !== 'paused' || e.code === 'KeyR') {
          this.clock.reset()
          this.finish = 0
          for (const puff of this.dust) puff.birth = -100
        }
      }
      if (!records.muted) sound.enable()
      sync()
    })
    window.addEventListener('keyup', e => {
      this.advanceFight()
      controls.up(e.code)
    })
    const blur = () => { this.advanceFight(); controls.blur(duel); sync() }
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', () => { if (document.hidden) blur() })
    if (import.meta.env.DEV) Object.assign(window, { duel })
  }

  display(f: Fighter, i: number) {
    const { image, shadow } = this.actors[i]
    const [name, tick] = pose(f, !i, duel, Math.floor(this.finish))
    const clip: Clip = this.cache.json.get(name)
    const index = clip.frames.findLastIndex(frame => frame.at <= tick)
    const frame = clip.frames[index]
    const dir = f.face * (i ? -1 : 1)
    const breathing = f.action === 'idle' ? 0.009 * Math.sin(duel.tick * .05 + i * 2) : 0
    const height = f.z * Math.max(0, 1 - (this.finish / 20) ** 2)
    const top = f.y - height
    // Fit occasional high peaks beneath the labels without lifting the soles.
    const scale = Math.min(1 / clip.resolution, (top - 102) / frame.py)
    const front = f.action === 'cut' || f.action === 'kick' || f.action === 'burst' || f.action === 'shoulder'
    const reaching = duel.boss.action === 'grab' && Math.abs(duel.player.y - duel.boss.y) < 46
    const depth = reaching || duel.player.action === 'held' ? duel.boss.y + i : f.y + (front ? 1 : 0)
    // A rear Burst can win while facing out of the arena. Ease back during
    // follow-through, then keep the same pivot for the entire salute.
    let x = f.x
    if (!i && this.finish > 0 && f.hp > 0) {
      const room = dir > 0 ? this.scale.width - x : x
      const t = Math.min(1, this.finish / 32)
      x -= dir * Math.max(0, this.saluteReach - room) * t * t * (3 - 2 * t)
    }
    image.setTexture(name, String(index)).setOrigin(frame.px / frame.w, frame.py / frame.h)
      .setScale(dir * scale, (1 + breathing) * scale).setPosition(x, top).setDepth(depth)
    shadow.setPosition(x + 6, f.y - 3).setAlpha(1 - height / 220)
  }

  scuff(f: Fighter) {
    const fall = f.action === 'down' && f.age === (f.landed ? 0 : 20)
    const ground = f.action === 'walk' && f.age % 22 === 2 || f.action === 'rush' && [40, 58, 83].includes(f.age)
    if (!fall && !ground && !(f.action === 'dash' && !f.age)) return
    if (fall && !f.landed) sound.play('land')
    const puff = this.dust.find(p => duel.tick - p.birth > 26)
    if (!puff) return
    puff.birth = duel.tick
    puff.drift = -f.face * (fall ? .4 : 1.1)
    puff.x = f.x + puff.drift * 48
    puff.image.setY(f.y - 4).setDepth(f.y + 2)
  }

  // Advance the old held state BEFORE each edge, even when the compositor
  // has not requested a frame. Use one monotonic time base for both paths.
  advanceFight() {
    if (duel.mode !== 'fight') return
    const now = performance.now()
    const elapsed = now - this.advancedAt
    this.advancedAt = now
    this.clock.advance(elapsed, () => {
      if (duel.mode !== 'fight') return
      duel.step(controls.read(duel.tick))
      records.update(duel)
      sound.score(duel.phase, duel.tick)
      for (const cue of duel.cues) sound.play(cue)
      this.scuff(duel.player)
      this.scuff(duel.boss)
    })
  }

  update(_time: number, delta: number) {
    if (duel.mode === 'fight') {
      this.advanceFight()
    } else if (duel.mode !== 'opening' && duel.mode !== 'paused') {
      // Only the result animation advances. Combat and the clock stay frozen.
      this.finish = Math.min(140, this.finish + delta * .06)
    }
    for (const puff of this.dust) {
      const age = duel.tick + this.finish - puff.birth
      puff.image.setVisible(age >= 0 && age < 26)
      if (puff.image.visible) puff.image.setScale(1 + age * .09, .5 + age * .035)
        .setX(puff.x + age * puff.drift).setAlpha(.29 * (1 - age / 26))
    }
    const trade = duel.trade && duel.tick - duel.trade.tick <= 1 && this.finish < 1 ? duel.trade.actors : undefined
    this.display(trade?.[0] ?? duel.player, 0)
    this.display(trade?.[1] ?? duel.boss, 1)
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
