import { clamp, type Duel, type Fighter } from './duel.ts'

export const clips = [
  'guan-step', 'guan-cut', 'guan-kick', 'guan-burst', 'guan-shoulder', 'guan-down',
  'lu-step', 'lu-rush', 'lu-swing', 'lu-grab', 'lu-spin', 'lu-hit', 'lu-down',
] as const

type Pose = [typeof clips[number], number]

// Select a time within a clip, not an ordinal: asymmetric holds, including
// a single frame of contact, are baked into each atlas's time track.
export function pose(f: Fighter, player: boolean, duel: Duel, finish: number): Pose {
  const age = f.age + finish
  const down = player ? 'guan-down' : 'lu-down'
  if (finish > 0) {
    if (f.hp === 0) return [down, Math.min(24, (f.landed ? 20 : 0) + finish)]
    // Finish the follow-through rather than freezing the winning strike. Salute
    // with the raised guandao / upright halberd from the two live takes.
    if (finish >= 32) {
      const lift = Math.min(1, (finish - 32) / 36)
      return player ? ['guan-shoulder', 32 - Math.round(lift * 4)] : ['lu-swing', Math.round(lift * 14)]
    }
  }
  if (f.action === 'down') {
    // The thrown fighter already completed the fall before hitting earth.
    return [down, f.landed ? Math.max(age, Math.min(24, age + 20)) : age]
  }
  // A light hit plays only the first stumble, then regains the footing.
  if (f.action === 'hit') return player ? ['guan-down', clamp(Math.min(age, Math.floor((24 - age) / 2)), 0, 8)] : ['lu-hit', age]
  if (player) {
    if (f.action === 'walk' || f.settling) return ['guan-step', f.strideTick]
    switch (f.action) {
      case 'held': return ['guan-down', Math.floor(age / 3)]
      case 'thrown': return ['guan-down', 6 + Math.floor(age * 14 / 24)]
      case 'dash': return ['guan-shoulder', 33 + age]
      case 'shoulder': return ['guan-shoulder', Math.min(32, age)]
      case 'jump': return ['guan-kick', 32 + f.air]
      case 'kick': {
        const recovery = 46 - (f.air - age) - 17
        const after = 17 + Math.floor(15 * (age - 17) / Math.max(1, recovery))
        return ['guan-kick', age < 17 ? age : clamp(after, 17, 31)]
      }
      case 'idle': if (age < f.settleKick) return ['guan-kick', 17 + age * 2]; break
      case 'burst': return ['guan-burst', age]
      case 'cut': return ['guan-cut', age]
    }
    return ['guan-cut', 0]
  }
  switch (f.action) {
    case 'walk': return ['lu-step', Math.floor(age * (2.2 + .32 * duel.phase) / 2.52) % 84]
    // Brace behind the rising pole, then lower it during the punish window.
    case 'guard': return ['lu-swing', Math.max(0, Math.min(12, age * 2, Math.floor((74 - age) / 2)))]
    case 'swing': return ['lu-swing', age]
    case 'grab': return ['lu-grab', age <= 34 ? age : Math.max(0, 68 - age)]
    case 'throw': return ['lu-grab', 34 + age]
    case 'spin': return ['lu-spin', age]
    case 'rush': return ['lu-rush', age]
  }
  return ['lu-rush', [0, 0, 20, 29][duel.phase]]
}
