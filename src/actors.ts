import type Phaser from 'phaser'
import type { Duel, Fighter } from './duel'

export function preload(scene: Phaser.Scene) {
  scene.load.image('clearing', 'art/clearing.webp')
  for (const key of [
    'guan', 'guan-extra-walk', 'guan-extra-kick', 'guan-extra-shoulder', 'guan-extra-burst',
    'lu', 'lu-extra-walk', 'lu-extra-swing', 'lu-extra-grab', 'lu-extra-spin',
  ]) {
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

const luBoots = [
  [12, 35], [15, 25], [4, 16], [-14, 59], [-26, 70], [-39, 69], [-49, 62], [-58, 49],
  [-57, 38], [-41, 28], [-17, 19], [0, 8], [5, 14], [-13, 50], [-25, 52], [-27, 47],
]

// Keep variable-duration frames (notably Lü Bu's second step) in the loop.
function strideIndex(ticks: number, durations: number[]) {
  const cycle = durations.reduce((sum, ms) => sum + ms, 0)
  let time = (ticks * 1000 / 60) % cycle
  for (let i = 0; i < durations.length; i++) {
    if (time + 1e-6 < durations[i]) return i
    time -= durations[i]
  }
  return 0
}

class Actor {
  private readonly motion: Motion
  private readonly body: Phaser.GameObjects.Image
  private readonly shade: Phaser.GameObjects.Image
  private readonly boots: Phaser.GameObjects.Image[]
  private readonly dust: Phaser.GameObjects.Image[]
  private readonly clips: Record<string, { fps: number; frames: string[]; timing: { durationMs: number }[] }>
  private readonly strideTimes: number[]

  constructor(scene: Phaser.Scene, private key: 'guan' | 'lu') {
    this.motion = scene.cache.json.get('motion')[key]
    this.clips = scene.cache.json.get('extra').actors[key].actions
    this.strideTimes = this.clips.walk.timing.map(frame => frame.durationMs)
    this.body = scene.add.image(0, 0, key, this.motion.idle)
      .setDisplayOrigin(this.motion.originX, this.motion.originY)
    this.shade = scene.add.image(0, 0, 'shade').setDisplaySize(325, 55).setAlpha(0.68)
    this.boots = [0, 1].map(() => scene.add.image(0, 0, 'shade').setDisplaySize(95, 19).setAlpha(0.86))
    this.dust = [0, 1, 2, 3].map(() => scene.add.image(0, 0, 'dust'))
  }

  draw(f: Fighter, opponent: Fighter, phase: number, ending: number) {
    const { x, y } = f
    let { age, action, face, z } = f
    const won = ending > 0 && f.hp > 0
    if (ending > 0) {
      // The clock stops on the contact frame. Only the visual follow-through continues.
      if (!won) {
        age = Math.min(30, (action === 'down' ? age : 0) + ending)
        action = 'down'
        z = 0
      } else {
        age += ending
        z = Math.max(0, z - ending * 4)
      }
    }
    if ((action === 'burst' || action === 'spin') && opponent.x !== x) {
      face = opponent.x > x ? 1 : -1
    }
    const m = this.motion
    let atlas: string = this.key
    let frame = m.idle
    let feet = this.key === 'guan' ? [-81, 78] : [-55, 68]
    let recoil = 0
    let puff = -1
    let tilt = 0
    let fall = 0
    let compress = 0
    if (won && ending >= 28) {
      // Settle the blade high over the fallen rival, then breathe in the final stance.
      const lift = Math.min(1, (ending - 28) / 18)
      if (this.key === 'lu') {
        atlas = 'lu-extra-spin'
        frame = this.clips.spin.frames[Math.round(26 - lift * 8)]
        feet = [-32, 60]
      } else {
        atlas = 'guan-extra-burst'
        frame = this.clips.burst.frames[Math.round(19 - lift * 4)]
        feet = [-44, 80]
      }
      compress = -0.005 * Math.sin(ending / 18)
    } else if (action === 'walk' || action === 'dash') {
      // Enter the stride on its widest stance, not mid-leg-crossing.
      const walk = this.clips.walk
      const stride = action === 'dash' ? age * 3 : age
      const index = this.key === 'lu' ? strideIndex(age + 35, this.strideTimes)
        : (Math.floor(stride * walk.fps / 60) + walk.frames.length - 1) % walk.frames.length
      atlas = `${this.key}-extra-walk`
      frame = walk.frames[index]
      feet = this.key === 'lu' ? luBoots[index] : walkBoots[index]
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
    } else if (action === 'swing' || action === 'spin' || action === 'grab') {
      const clip = this.clips[action]
      atlas = `lu-extra-${action}`
      let index = Math.floor(age * clip.fps / 60)
      if (action === 'grab') {
        // Fingers close on 10; play the extended fist through 13, then retract on release.
        if (age >= 25) index = age < 40 ? 10 + Math.floor((age - 25) * 4 / 15) : 14 + Math.floor((age - 40) / 4)
        feet = [-66, 89]
      } else if (action === 'swing') {
        feet = [-40, 104]
        puff = (age - 29) / 26
      } else {
        feet = index < 4 ? [-31, 55] : index < 13 ? [0, 56] : [-32, 55]
        puff = (age - 29) / 34
        // A spent, lower stance distinguishes the punishable end of Breakaway.
        compress = 0.075 * Math.max(0, Math.min(1, (age - 60) / 15, (128 - age) / 28))
      }
      frame = clip.frames[Math.min(index, clip.frames.length - 1)]
    } else if (action === 'held') {
      tilt = 0.05 * age / 15
    } else if (action === 'thrown') {
      // The simulation owns the entire arc. Arrive in the down-15 pose at landing.
      fall = age / 20
      tilt = 0.05 * (1 - fall) - Math.PI * 0.47 * fall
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
    if (action === 'idle' && phase > 1) {
      // Set the shaft across the chest, then lower into a wider offensive stance.
      frame = m.frames[phase === 2 ? 3 : 7]
      if (phase === 3) feet = [-64, 101]
    }
    const attacking = ['strike', 'rush', 'kick', 'burst', 'shoulder', 'grab', 'swing', 'spin'].includes(action)
    // Carry the hips forward with the final sweep, returning the weight to the heels.
    const extension = action === 'swing' ? 16 * Math.max(0, 1 - Math.abs(age - 38) / 10)
      : action === 'spin' ? 25 * Math.max(0, 1 - Math.abs(age - 53) / 12)
      : action === 'rush' ? 13 * Math.max(0, 1 - Math.abs(age - 47) / 10) : 0
    const root = x + face * extension
    if (fall > 0) {
      // Let the legs fold together and foreshorten against the floor instead of
      // rotating the broad planted guard (which leaves one boot high in the air).
      atlas = `${this.key}-extra-walk`
      const tuck = Math.min(1, fall * 3)
      frame = this.clips.walk.frames[this.key === 'guan' ? Math.round(4 * tuck) : 7 + Math.round(4 * tuck)]
    }
    const halfLength = this.key === 'guan' ? 116 : 146
    const fallenX = Math.max(halfLength, Math.min(1280 - halfLength, x)) + face * halfLength
    // Foreshorten vertical travel at the back edge. Keep the feet and all
    // horizontal reaches in world coordinates, including during the throw.
    const rear = Math.max(0, Math.min(1, (492 - y) / 72))
    const lift = z * (1 - 0.36 * rear)
    const arc = (25 - 23 * rear) * Math.sin(Math.PI * fall)
    this.body.setTexture(atlas, frame).setDisplayOrigin(m.originX, m.originY)
      .setPosition(root + (fallenX - root) * fall, y - lift - 17 * fall - arc)
      .setScale(face * m.displayScale * (1 - 0.29 * fall), m.displayScale * (1 + breath - compress - 0.025 * recoil - 0.045 * rear))
      .setRotation(face * (tilt - 0.095 * recoil)).setDepth(y + (attacking ? 0.5 : 0) - fall)
    this.shade.setPosition(root + 10, y - 3).setAlpha(0.68 - Math.min(0.3, z / 300) + fall * 0.18)
      .setDisplaySize(325 + 55 * fall, 55 + 31 * fall)
    this.boots.forEach((boot, i) => boot.setVisible(!z && !fall).setPosition(root + face * feet[i], y - 1))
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

  private endTime?: number

  draw(game: Duel) {
    const now = performance.now()
    if (!game.result) this.endTime = undefined
    else this.endTime ??= now
    const ending = this.endTime === undefined ? 0 : Math.floor((now - this.endTime) * 60 / 1000)
    // A simultaneous hit replaces both actions during resolution. Show both
    // attack poses on that tick, then the reactions (even on a frozen Draw).
    const pose = ending === 0 && game.trade ? game.trade : game
    this.player.draw(pose.player, pose.boss, 1, ending)
    this.boss.draw(pose.boss, pose.player, game.phase, ending)
  }
}
