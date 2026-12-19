# Huarong Road · verification

**Candidate `hr-5241c0916db20997`** · [tested ZIP](g5/hr-5241c0916db20997.zip) · [SHA-256 per file](g5/files.sha256) · [matrix and capture index](g5/matrix.json) · [run instructions](../README.md). Game code and assets at `2565648`; G5 adds the harness, packaging, line-ending policy and documentation, not gameplay changes.

The ZIP contains only the 31 files served from `dist/` (16,135,358 bytes uncompressed), with no service, source clips or production tools. SHA-256 of the sorted, LF-delimited manifest: `5241c0916db20997e336cc2d8c033373e748102480e3120632d691f4b4a88831`. Its first 16 digits identify this build. ZIP SHA-256: `23d420663fdff37c9c06b0704b791d74ce9a6778d51f6a583dc6d7dfd8c215b8`. All ZIP entries were checked against the manifest. To check an extracted build, run `sha256sum -c /path/to/files.sha256` in its root.

## Local candidate · G5

Windows, Node 26.13.1, npm 11.18.0. `npm run typecheck`, `npm test` (36 passed, no skips), `npm run build`, then `npm run preview` on 127.0.0.1:4173 and `npm run e2e`. The initial PowerShell invocation with extra preview flags failed before startup; the script now supplies them directly. The complete matrix passed, including a rerun with strict network inventory. Vite warns about the 1.21 MB Phaser JS chunk. No runtime AI or other external requests; all served bodies matched the manifest. [Browser driver](../e2e/static.mjs) · [input generator](../e2e/draw.mjs). By default retests write to `.work/static`, not this evidence.

| Installed browser | Size | Captures · 39 checkpoints per row | Result |
| --- | --- | --- | --- |
| Chrome 159.0.8154.108 | 1280 × 720 | [Start](g5/chrome-1280-opening.jpg) · [strike](g5/chrome-1280-exchange.jpg) · [counter](g5/chrome-1280-counter.jpg) · [throw](g5/chrome-1280-draw-6183.jpg) | Passed |
| Chrome 159.0.8154.108 | 1920 × 1080 | [Start](g5/chrome-1920-opening.jpg) · [combo](g5/chrome-1920-victory-153.jpg) · [pause](g5/chrome-1920-blur.jpg) · [loss](g5/chrome-1920-defeat-settled.jpg) | Passed |
| Edge 159.0.4402.55 | 1280 × 720 | [Start](g5/msedge-1280-opening.jpg) · [phase II](g5/msedge-1280-victory-2277.jpg) · [phase III](g5/msedge-1280-victory-3993.jpg) · [win](g5/msedge-1280-victory-settled.jpg) | Passed |
| Edge 159.0.4402.55 | 1920 × 1080 | [Start](g5/msedge-1920-opening.jpg) · [rush](g5/msedge-1920-rush.jpg) · [landing](g5/msedge-1920-draw-6207.jpg) · [draw](g5/msedge-1920-draw-settled.jpg) | Passed |

Each row ran three full keyboard rounds from full health without state injection. Playwright advances time between inputs and observations; these are **scripted**, not human timings or a frame-rate test. All four runs checked the opening exchange (1188/1200, then 88/100), mute and synthetic blur/focus, explicit return, pause/restart, a 33.25 s loss, a 99.25 s victory, a 117.48 s simultaneous knockout and Enter after each result. Phase changes: 732→720 and 372→360. Throw landings: 85→69 and 32→16; last trade 1/12→0/0. Records persisted across retries. No page or network failures. Earlier motion, input and corner checks below supplement the static runs.

## Independent reviews · GPT-6.3-Astra xhigh

- **G0 PASS** `3489d4b`: the [1280](before-1280.png) and [1920](before-1920.png) baseline served only a directory listing. No prior game, tests or art in scope.
- **G1 PASS** `a82c672` after REWORK at `4f63886` and `9381bbb` on stalls, foot placement, startup and cape. [Normal-speed pilot](g1/exchange.webm).
- **G2 PASS** `a658643` after REWORK at `59a0679` on first-input audio latency. [Timing, storage denial and input evidence](g2/README.md).
- **G3 PASS** `dd02cd2` after REWORK at `146142e` on interrupted rush history. [Boss, corner and throw checks](g3/) · [six scripted victories in 99.25–144.35 s](g3/pacing.json).
- **G4 PASS** `2565648` after REWORK at `8287b68` on close cuts, moving kicks and aerial interruptions. [Full duel with audio, contact sequences and limitations](g4/README.md) · [retimed exchange](g4/exchange/exchange.webm) · [13 original takes and credits](../production-archive/README.md). The reviewer decoded the exchange, checked 1,653 observations and independently probed interruptions, trades and kick windows.

Remaining limitations: frame and audio signal analysis, not a subjective listening assessment. Fast turns and trades can blur, the windup-to-thrust transition is sharp, close silhouettes overlap, an outward weapon can leave the arena view at an edge and the result gradient darkens lower-lane falls. Guard, recoil and finishing poses use excerpts from the original takes. No Live release is authorized.
