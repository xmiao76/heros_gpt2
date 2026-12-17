# Duel on Huarong Road

A desktop browser duel between Guan Yu and Lü Bu in one woodland clearing. This repository currently contains the **playable exchange proof**, not the finished game.

## Try it locally

Use Node.js 22.18+ and a desktop keyboard. From this checkout:

```sh
npm ci
npm run build
npm run preview
```

Open <http://127.0.0.1:4173>. Press **Enter** to begin. Move with **WASD** or the **arrow keys**, including into and out of the clearing. Move a little closer and press **J** to strike. When Lü Bu starts a Rolling Rush, step out of his lane. **Esc** or **P** pauses; **Enter** resumes and **R** restarts from pause. The M toggle is shown but audio is not implemented in the proof.

## Check the build

```sh
npm run typecheck
npm test
npm run build
# Keep npm run preview running in a separate terminal:
npm run e2e
```

The exchange browser check requires Chrome, sends actual keyboard inputs in both directions and saves uninterrupted recordings and traces under `artifacts/g1/`. The static site lives in `dist/` and does not use online media services. No deployment is performed by the project commands.

The development brief is in [requirements.md](requirements.md). See [verification and the current gate status](VERIFICATION.md) and [art source credits and rebuild instructions](production-archive/CREDITS.md). Only runtime atlases and the clearing are copied to `dist/`; the masters, video clips and numbered pose sheets stay in the production archive.
