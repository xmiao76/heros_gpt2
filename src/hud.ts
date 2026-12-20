import type { Duel } from './duel.ts'
import type { Records } from './controls.ts'

const byId = (id: string) => document.getElementById(id)!
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
const clock = (seconds: number) => `${pad(seconds / 60)}:${pad(seconds % 60)}`
const finishTime = (ticks: number) => `${clock(ticks / 60)}.${pad(Math.round(ticks % 60 * 100 / 60))}`
const hits = (n: number) => `${n} ${n === 1 ? 'hit' : 'hits'}`
const outcomes = { victory: 'Victory', defeat: 'Defeat', draw: 'Draw' }
const alerts: Partial<Record<Duel['boss']['action'], [string, number]>> = {
  swing: ['Broad Swing', 42], guard: ['Guard', 49], rush: ['Rolling Rush', 77],
  grab: ['Grab', 34], throw: ['Throw', 42], spin: ['Spinning Breakaway', 53],
}

function gauge(who: 'player' | 'boss') {
  let hp = -1, max = -1
  return (fighter: Duel[typeof who]) => {
    if (hp === fighter.hp && max === fighter.max) return
    hp = fighter.hp
    max = fighter.max
    byId(`${who}-hp`).textContent = `${hp} / ${max}`
    byId(`${who}-bar`).style.transform = `scaleX(${hp / max})`
  }
}

const player = gauge('player'), boss = gauge('boss')
// Keep scalar snapshots: the duel and record objects can change in place.
const shown = {
  mode: '', warning: '', muted: false, combo: -1, phase: -1, seconds: -1,
  elapsed: -1, best: -1, fastest: -1, longest: -1,
}

export function hud(duel: Duel, records: Records) {
  const { mode, combo, phase, tick, bestCombo } = duel
  const { muted, fastest, longest } = records
  const seconds = Math.floor(tick / 60)
  const ended = mode === 'victory' || mode === 'defeat' || mode === 'draw'
  if (shown.mode !== mode) {
    shown.mode = mode
    byId('opening').hidden = mode !== 'opening'
    byId('paused').hidden = mode !== 'paused'
    byId('result').hidden = !ended
    if (ended) byId('outcome').textContent = outcomes[mode]
  }
  if (shown.muted !== muted) {
    shown.muted = muted
    byId('mute').hidden = !muted
  }
  player(duel.player)
  boss(duel.boss)
  const alert = alerts[duel.boss.action]
  const warning = mode === 'fight' && alert && duel.boss.age <= alert[1] ? alert[0] : ''
  if (shown.warning !== warning) {
    shown.warning = warning
    byId('warning').textContent = warning
  }
  if (shown.combo !== combo) {
    shown.combo = combo
    byId('combo').textContent = `Combo  ·  ${combo}`
  }
  if (shown.phase !== phase) {
    shown.phase = phase
    byId('phase').textContent = `60%  /  30%    ·    Phase ${['I', 'II', 'III'][phase - 1]}`
  }
  if (shown.seconds !== seconds) {
    shown.seconds = seconds
    byId('time').textContent = clock(seconds)
  }
  if (ended && shown.elapsed !== tick) {
    shown.elapsed = tick
    byId('elapsed').textContent = finishTime(tick)
  }
  if (ended && shown.best !== bestCombo) {
    shown.best = bestCombo
    byId('best-combo').textContent = hits(bestCombo)
  }
  if (shown.fastest !== fastest) {
    shown.fastest = fastest
    byId('fastest').textContent = byId('pause-fastest').textContent = fastest ? finishTime(fastest) : '—'
  }
  if (shown.longest !== longest) {
    shown.longest = longest
    byId('longest').textContent = byId('pause-longest').textContent = hits(longest)
  }
}
