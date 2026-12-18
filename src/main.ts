import Phaser from 'phaser'
import { Clock, Duel, Fighter } from './duel.ts'
import './style.css'

const clips = ['guan-step', 'guan-cut', 'lu-hit', 'lu-rush']
interface Frame {
  x: number; y: number; w: number; h: number
  px: number; py: number; at: number; source: number
}
interface Clip { resolution: number; frames: Frame[]; duration: number }
const byId = (id: string) => document.getElementById(id)!
const duel = new Duel()
const keys = new Set<string>()
let strike = false

function readInput() {
  const held = (...codes: string[]) => Number(codes.some(code => keys.has(code)))
  const input = {
    x: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
    y: held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp'), strike,
  }
  strike = false
  return input
}

function hud() {
  byId('opening').hidden = duel.mode !== 'opening'
  for (const who of ['player', 'boss'] as const) {
    const f = duel[who]
    byId(`${who}-hp`).textContent = `${f.hp} / ${f.max}`
    byId(`${who}-bar`).style.transform = `scaleX(${f.hp / f.max})`
  }
  byId('combo').textContent = `Combo  ·  ${duel.combo}`
  byId('phase').textContent = `60%  /  30%    ·    Phase ${['I', 'II', 'III'][duel.phase - 1]}`
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  byId('time').textContent = `${pad(duel.tick / 3600)}:${pad(duel.tick / 60 % 60)}`
}

function pose(f: Fighter, player: boolean) {
  if (player) {
    if (f.action === 'walk' || f.settling) return ['guan-step', f.strideTick] as const
    return ['guan-cut', f.action === 'cut' ? f.age : 0] as const
  }
  if (f.action === 'hit') return ['lu-hit', f.age] as const
  return ['lu-rush', f.action === 'rush' ? f.age : 0] as const
}

class Clearing extends Phaser.Scene {
  clock = new Clock()
  actors: { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }[] = []
  lastHud = ''

  preload() {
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
    hud()
    overlay.getBoundingClientRect()
    document.fonts.ready.then(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        overlay.style.opacity = ''
        this.listen()
      }))
    })
  }

  listen() {
    window.addEventListener('keydown', e => {
      if (e.repeat) return
      keys.add(e.code)
      if (e.code === 'Enter') duel.mode = 'fight'
      if (e.code === 'KeyJ') strike = true
    })
    window.addEventListener('keyup', e => keys.delete(e.code))
    window.addEventListener('blur', () => { keys.clear(); strike = false })
    byId('hud').hidden = false
    if (import.meta.env.DEV) Object.assign(window, { duel })
  }

  display(f: Fighter, i: number) {
    const { image, shadow } = this.actors[i]
    const [name, tick] = pose(f, !i)
    const clip: Clip = this.cache.json.get(name)
    const index = clip.frames.findLastIndex(frame => frame.at <= tick)
    const frame = clip.frames[index]
    const dir = f.face * (i ? -1 : 1)
    const breathing = f.action === 'idle' ? 0.009 * Math.sin(this.time.now * .003 + i * 2) : 0
    const scale = 1 / clip.resolution
    image.setTexture(name, String(index)).setOrigin(frame.px / frame.w, frame.py / frame.h)
      .setScale(dir * scale, (1 + breathing) * scale).setPosition(f.x, f.y - f.z).setDepth(f.y + (f.action === 'cut' ? 1 : 0))
    shadow.setPosition(f.x + 6, f.y - 3).setAlpha(1 - f.z / 220)
  }

  update(_time: number, delta: number) {
    this.clock.advance(delta, () => duel.step(readInput()))
    this.display(duel.player, 0)
    this.display(duel.boss, 1)
    const key = `${duel.mode}:${duel.player.hp}:${duel.boss.hp}:${duel.combo}:${Math.floor(duel.tick / 60)}`
    if (key !== this.lastHud) { hud(); this.lastHud = key }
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
