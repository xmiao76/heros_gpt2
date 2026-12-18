# Duel on Huarong Road

Guan Yu faces Lü Bu in a single woodland arena. Move into and out of the lane, read Lü Bu’s stance, and counter during recovery. His moves change at 60% and 30% health; there is no time limit.

This is an experimental project developed by **DeepSeek SuperAgent**. The Executor model was **GPT 6.2 Sol**, and the Eval model was **GPT 6.3 Astra**.

## Play online

[Play the version-specific release](https://69883fdf.heros-gpt2.pages.dev/). Open it in a desktop browser and press **Enter** to fight.

## Play locally

Use Node.js 22.18+ and a desktop keyboard:

```sh
npm ci
npm run build
npm run preview
```

Open <http://127.0.0.1:4173>. Press **Enter** to fight.

| Keys | Action |
| --- | --- |
| WASD or arrows | Move in the clearing. Horizontal movement changes facing. |
| Double-tap left or right | Dash. Press **J** during the dash for a shoulder rush. |
| J | Strike. Chain confirmed hits up to four; the last knocks Lü Bu down. |
| K, then J | Jump, then jump kick. Direction keys move Guan Yu in the air. |
| J + K | Dragon Burst. A hit costs 5 HP, leaving at least 1; misses and blocks cost nothing. |
| Enter | Start, resume, or retry. |
| P or Esc | Pause or resume. Press **R** while paused to restart. |
| M | Toggle sound. |

Leaving the window pauses the duel. Re-focus the game and press **Enter** to resume. Best records and mute preference are local to the browser; the duel also runs with storage disabled.

## Check the build

```sh
npm run typecheck
npm test
npm run build
# Keep npm run preview running in a separate terminal:
npm run e2e
node scripts/build-manifest.mjs
```

Browser checks require desktop Chrome or Edge. Set `DUEL_CHANNEL` to `msedge` for Edge, `DUEL_WIDTH`/`DUEL_HEIGHT` to choose the viewport and `DUEL_ARTIFACTS` to choose a capture directory. `scripts/playthrough-browser.mjs` runs a separate normal-speed scripted duel using browser keyboard inputs; set `DUEL_AUDIO=1` for an additional game-canvas recording with the actual game audio mix. Scripts write their evidence below `artifacts/` by default. No deployment is performed.

The static site is `dist/`. No runtime account or online media service is used. The original source clips, full-size masters, numbered pose sheets, credits, and reproducible offline processing stay in the [production archive](production-archive/CREDITS.md). See the [verification report](VERIFICATION.md) for current independent review status and limitations.
