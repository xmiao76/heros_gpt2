# Duel on Huarong Road

This game is developed by DeepSeek Super Agent. Executor model is GPT-6.3Astra, and evaled by GPT-6.3 Astra.

Play **Guan Yu** against **Lü Bu** in one untimed, single-player desktop browser duel. Press **Enter** to fight. Reduce Lü Bu’s HP to zero before he defeats you. A knockout on both sides in the same tick is a draw.

[Play Live](https://heros-gpt2.pages.dev/) · [Play this release (`hr-ed6bd6a2f56cf6a1`)](https://1d3093f0.heros-gpt2.pages.dev/) · [Download this build](verification/motion/local/hr-ed6bd6a2f56cf6a1.zip) · [See the new reactions and victory poses](verification/motion/README.md).

## Run locally

Use Node.js 24 or 26 and npm. From the repository root in Windows PowerShell:

```powershell
npm ci
npm.cmd run dev -- --host 127.0.0.1 --port 43816 --strictPort
```

On macOS or Linux, use `npm` instead of `npm.cmd`. Open <http://127.0.0.1:43816/> in a desktop browser with a keyboard.

## Controls

| Keys | Action |
| --- | --- |
| WASD or arrows | Move. Left/right turns Guan Yu; up/down changes depth, not jump height. |
| Double-tap left or right | Dash. Tap **J** during the dash for a shoulder rush. |
| J | Strike with the crescent blade. Tap again after each hit. The fourth hit knocks Lü Bu down; a miss or block breaks the chain. |
| K, then J | Jump in place or on the move. Press **J** after takeoff to kick. |
| J + K together | Dragon Burst takes priority over a strike or jump. The spin briefly protects you and costs 5 HP once on hit, never taking you below 1 HP. A miss or block is free. |
| P or Esc | Pause or resume. **R** restarts from pause. |
| Enter | Start, resume or retry at full health after a result. |
| M | Mute or restore sound. |

Losing focus pauses combat and clears held inputs. Resume explicitly. Fastest victory, longest combo and mute preference stay in this browser’s local storage for this origin, or in memory for this session if storage is unavailable.

## Reading Lü Bu

Line up your feet with his to land a strike. Both fighters are briefly protected as they get up. Lü Bu keeps his earlier moves as his health falls:

- **Above 60%:** Watch for Broad Swing and wait out Guard. Rolling Rush locks direction at the warning. Step up or down, turn and counter.
- **60% down to just above 30%:** Grab and Throw targets you on the ground at close range. Step out of reach and punish a miss. A throw deals damage only on landing.
- **30% or less:** Lü Bu leaves shorter gaps and adds Spinning Breakaway. Clear both sides of the spin, then start a combo during his recovery.

## Check the production build locally

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

Leave that server running. Open <http://127.0.0.1:4173/> to play the built game. In a second terminal at the repository root, run:

```sh
npm run e2e
```

Playwright uses installed Google Chrome and Microsoft Edge at **1280 × 720** and **1920 × 1080**. Keep the production archive in the checkout for the asset tests. See the [verification report](verification/README.md) for results, build identity, captures and known issues.

## Runtime, credits and delivery

TypeScript and Phaser 3 render a fixed arena with a 60 Hz combat simulation independent of rendering. Vite packages the game and local [WebP art and JSON timelines](public/art/). The [score and effects](src/sound.ts) use Web Audio synthesis. No backend, AI service, credentials or source video is needed to play.

The separate [production archive](production-archive/README.md) documents the original GPT Image 2 masters, Muse Video action clips, reference sheets, processing scripts and credits. Keep it and the verification evidence out of the web root. Serve **only the contents of `dist/`** at `/` over HTTP(S), not via `file://`. Vite preview is a local check, not a production host or a Cloudflare deployment.

[Release rules](requirements.md#7-cloudflare-pages): a G5 local review pass triggers automatic upload of the exact tested build to a verified non-production Cloudflare Pages branch. Confirm the environment is `preview` and production is unchanged. Check the build ID, assets, an exchange and a retry at the unique deployment URL, not a branch alias. Keep automatic production deployment and promotion disabled. Live requires explicit owner authorization and a checksum match to the reviewed build.
