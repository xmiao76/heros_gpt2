import type Phaser from 'phaser'
import type { Duel, Fighter } from './duel'

export function preload(scene: Phaser.Scene) {
  scene.load.image('clearing', 'art/clearing.webp')
  for (const key of ['guan', 'lu', 'guan-extra-walk', 'guan-extra-kick', 'guan-extra-shoulder', 'guan-extra-burst']) {
    scene.load.atlas(key, `art/${key}.webp`, `art/${key}.json`)
  }
  scene.load.json('motion', 'art/motion.json')
  scene.load.json('extra', 'art/motion-extra.json')
}

type Motion = {
  originX: number
  originY: number
  displayScale: number
  fps: number
  frames: string[]
  idle: string
}

// A soft footprint, reused for contact shadows and small puffs of earth.
function feather(scene: Phaser.Scene, key: string, color: string) {
  if (scene.textures.exists(key)) return
  const texture = scene.textures.createCanvas(key, 128, 128)!
  const ctx = texture.context
  const shade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  shade.addColorStop(0, color)
  shade.addColorStop(1, color + '00')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 128, 128)
  texture.refresh()
}

// Boot centres measured relative to the registered pivot, in arena pixels.
const walkBoots = [
  [-65, 41], [-64, 27], [-44, 15], [-20, 0], [-8, 4],
  [-16, 36], [-27, 39], [-32, 37], [-37, 24], [-22, 11],
  [-6, 5], [-12, 34], [-24, 56], [-37, 65], [-52, 61],
]

class Actor {
  private readonly motion: Motion
  private readonly body: Phaser.GameObjects.Image
  private readonly shade: Phaser.GameObjects.Image
  private readonly boots: Phaser.GameObjects.Image[]
  private readonly dust: Phaser.GameObjects.Image[]
  private readonly clips: Record<string, { fps: number; frames: string[] }>

  constructor(scene: Phaser.Scene, private key: 'guan' | 'lu') {
    this.motion = scene.cache.json.get('motion')[key]
    this.clips = scene.cache.json.get('extra').actors[key].actions
    this.body = scene.add.image(0, 0, key, this.motion.idle)
      .setDisplayOrigin(this.motion.originX, this.motion.originY)
    this.shade = scene.add.image(0, 0, 'shade').setDisplaySize(325, 55).setAlpha(0.68)
    this.boots = [0, 1].map(() => scene.add.image(0, 0, 'shade').setDisplaySize(95, 19).setAlpha(0.86))
    this.dust = [0, 1, 2, 3].map(() => scene.add.image(0, 0, 'dust'))
  }

  draw(f: Fighter) {
    const { x, y, face, age, action } = f
    const m = this.motion
    let atlas: string = this.key
    let frame = m.idle
    let feet = this.key === 'guan' ? [-81, 78] : [-55, 68]
    let recoil = 0
    let puff = -1
    let tilt = 0
    let fall = 0
    let compress = 0
    if (action === 'walk' || action === 'dash') {
      // Enter the stride on its widest stance, not mid-leg-crossing.
      const walk = this.clips.walk
      const stride = action === 'dash' ? age * 3 : age
      const index = (Math.floor(stride * walk.fps / 60) + walk.frames.length - 1) % walk.frames.length
      atlas = `${this.key}-extra-walk`
      frame = walk.frames[index]
      feet = walkBoots[index]
      puff = (age % 37.5) / 23
      if (action === 'dash') tilt = 0.12 * Math.sin(Math.PI * age / 18)
    } else if (action === 'shoulder' || action === 'burst' || action === 'kick' || action === 'jump') {
      const name = action === 'jump' ? 'kick' : action
      const clip = this.clips[name]
      atlas = `${this.key}-extra-${name}`
      let index = Math.min(clip.frames.length - 1, Math.floor(age * clip.fps / 60))
      // A plain jump tucks and unfolds instead of extending the boot.
      if (action === 'jump') index = Math.min(index, 6, 15 - index)
      frame = clip.frames[index]
      if (name === 'kick') {
        puff = (age - 38) / 16
        if (index >= 3 && index <= 12) feet = [0, 16]
      } else puff = (age - 3) / 26
    } else if (action === 'guard') {
      const brace = Math.max(0, Math.min(1, (age + 1) / 6, (48 - age) / 6))
      frame = m.frames[Math.round(4 * brace)]
      compress = 0.045 * brace
    } else if (action === 'down') {
      const progress = Math.max(0, Math.min(1, age / 15, (60 - age) / 18))
      fall = progress * progress * (3 - 2 * progress)
      tilt = -Math.PI * 0.47 * fall
      puff = (age - 12) / 26
    } else if (action === 'strike' || action === 'rush') {
      const index = Math.min(m.frames.length - 1, Math.floor(age * m.fps / 60))
      frame = m.frames[index]
      if (action === 'rush') {
        const step = Math.max(0, Math.min(1, (index - 4) / 3, (12 - index) / 3))
        const lean = Math.max(0, Math.min(1, (index - 6) / 5, (24 - index) / 6))
        feet = [-55 - 29 * lean, 68 + 34 * step + 6 * lean]
        puff = (age - 18) / 32
      }
    } else if (action === 'hit') {
      // Fast recoil, easing back to guard over the rest of the 24-tick stun.
      recoil = age < 5 ? Math.sin((age + 1) * Math.PI / 10) : (1 + Math.cos((age - 5) * Math.PI / 19)) / 2
      puff = age / 24
    }

    const breath = action === 'idle' ? 0.006 * Math.sin(age / 17) : 0
    const attacking = ['strike', 'rush', 'kick', 'burst', 'shoulder'].includes(action)
    this.body.setTexture(atlas, frame).setDisplayOrigin(m.originX, m.originY)
      .setPosition(x + face * 110 * fall, y - f.z - 52 * fall)
      .setScale(face * m.displayScale, m.displayScale * (1 + breath - compress - 0.025 * recoil))
      .setRotation(face * (tilt - 0.095 * recoil)).setDepth(y + (attacking ? 0.5 : 0))
    this.shade.setPosition(x + 10, y - 3).setAlpha(0.68 - Math.min(0.3, f.z / 300))
    this.boots.forEach((boot, i) => boot.setVisible(!f.z && !fall).setPosition(x + face * feet[i], y - 1))
    this.dust.forEach((cloud, i) => {
      const t = puff - i * 0.055
      cloud.setVisible(t > 0 && t < 1)
      if (!cloud.visible) return
      cloud.setPosition(x + face * (feet[0] - t * 34 + Math.sin(i * 4) * 18), y - t * (12 + 5 * i))
        .setDisplaySize(30 + 60 * t, 14 + 35 * t).setAlpha(0.21 * Math.sin(t * Math.PI)).setDepth(y + 1)
    })
  }
}

export class Actors {
  private readonly player: Actor
  private readonly boss: Actor

  constructor(scene: Phaser.Scene) {
    scene.add.image(640, 360, 'clearing').setDisplaySize(1440, 720).setDepth(-1)
    feather(scene, 'shade', '#170f08')
    feather(scene, 'dust', '#dab285')
    this.player = new Actor(scene, 'guan')
    this.boss = new Actor(scene, 'lu')
  }

  draw(game: Duel) {
    this.player.draw(game.player)
    this.boss.draw(game.boss)
  }
}
