# Huarong Road · verification

## Dedicated reactions and salutes · `hr-ed6bd6a2f56cf6a1`

[Static ZIP](motion/local/hr-ed6bd6a2f56cf6a1.zip) · [39 SHA-256 entries](motion/local/files.sha256) · [full duel, comparisons, limitations and retests](motion/README.md) · [run locally](../README.md).

Focused revision: independent **G0 PASS** at `c33a88b`; previous G1–3 evidence valid. **G4 REWORK** `224fea4` → **G4 PASS** `c513c41` (GPT-6.3-Astra xhigh). The reviewer reproduced the corner clipping, verified the correction through all 109 salute ticks on both sides, including mirrored texture alpha, anchored foot, shadow and retry. Some outward Burst follow-through can leave the frame before the salute. At the lowest lane, result text can overlap lower bodies. See the [motion review](motion/README.md) for other visual limitations.

G5 source `c513c41943eec9c8ba490cf8f635b1e1ae581b46`. Typecheck, 39 tests and Vite build passed; large JS chunk warning (1.21 MB including Phaser). `npm run preview` → `npm run e2e`, `node e2e/cold.mjs`, `node e2e/gap.mjs` with `EVIDENCE_DIR` and `GAP_DIR` set to `verification/motion/local`. [Chrome 159 and Edge 159 at both 1280 × 720 and 1920 × 1080](motion/local/matrix.json): 39 keyboard/HUD checkpoints each, zero browser errors. All 156 non-image readings matched the preceding delivery. Includes defeat 33.25 s, victory 99.25 s, draw 117.48 s, two throws, three retries per configuration, using a controlled clock. [All four real-time cold starts](motion/local/cold.json) reached 88:1188 despite first-render delays as high as 907 ms. [All eight paint-gap pairs](motion/local/samples.json) agreed. No human playtest implied.

The ZIP contains only the 39 static files served at root, all verified against `dist/` (19,434,668 bytes extracted). ZIP SHA-256 `2094e0473c0d4e0a2151229ccb53520c75aa410bf83c2dd84a5fb4979a140d96`; manifest SHA-256 `ed6bd6a2f56cf6a1225dea77a7e91fdf20d7f80fdcba6ba4f784a39ed4273c22`.

Independent **G5 PASS** `3957f93` · GPT-6.3-Astra xhigh matched all 39 files on disk, in the ZIP and via HTTP. Separate Chrome and Edge cold-start checks and an Edge draw-call trace covered the new victory poses, mirrored Guard, recoil, both throws, a draw and three clean retries.

### Version-specific deployment

[Play `hr-ed6bd6a2f56cf6a1`](https://4f5dbda1.heros-gpt2.pages.dev/) · [`heros-gpt2` deployment evidence](motion/remote/pages.json). Wrangler 4.176.0 directly uploaded the G5 `dist/` without rebuilding. Cloudflare reported **Preview** on the fresh branch `preview-3957f93-daf41a94` at `3957f93`. The branch alias is not the delivery URL. No Git provider, no Live promotion. Production `live` remained `69883fdf-9066-4656-b0d9-90fab123b4db` at `bc80c36`; both its unique and canonical homepages matched the recorded SHA-256 before and after.

On the unique deployment URL, `GAME_URL=https://4f5dbda1.heros-gpt2.pages.dev/` and both evidence directories set to `verification/motion/remote`, the same three browser commands passed. [Remote matrix](motion/remote/matrix.json): 39/39 files matched [local SHA-256](motion/local/files.sha256); the entire report matched locally apart from the base URL. All three outcomes and retries, including both throws, passed in each configuration. Of 52 screenshots, 47 were byte-identical; in the other five, only small background patches differed near the lower left. [Cold tests](motion/remote/cold.json) finished 88:1188 (first render 531–605 ms); [delayed-paint comparisons](motion/remote/samples.json) agreed on every paired action.

Independent **G6 PASS** `3957f93` · GPT-6.3-Astra xhigh verified the Preview classification, unchanged production records, HTTP 200 responses without redirects for all 39 assets, ZIP and manifest match, and fresh real-time Chrome and Edge play. Both browsers accepted input before the first visible update. The strike and counter landed, the game paused on simulated focus loss and Enter reset the duel after defeat. A Python urllib probe received Cloudflare 1010; Node fetch and both target browsers succeeded. No production release.

## Prior version · historical evidence

**Repaired build `hr-686ca0d4742d42f9`** · [tested ZIP](g5-retest/hr-686ca0d4742d42f9.zip) · [SHA-256 per file](g5-retest/files.sha256) · [local checks](g5-retest/matrix.json) · [run instructions](../README.md).

Source `d0cbcf0`. All 31 files in the ZIP matched the served output (16,135,518 bytes). Manifest SHA-256 `686ca0d4742d42f9c85c7da96daa5868f017c6280c1b6cb28d62918fda310d9b`; ZIP SHA-256 `9edfc57283c6eda80b47e33a8dced5783e0c428665d9c11f5035777199724140`. The [input repair](#reopening-the-input-check) changes the JS and its reference in the HTML, not the art or combat rules.

After the first preview triggered **G6 REWORK**, independent **G2 PASS** `d0cbcf0` covered the new clock, a paint-suppressed opening hit at 650 ms, a full no-paint draw, held-input retry and both chord boundaries. The G5 retest reran typecheck, all 36 tests, build and the entire static Chrome/Edge matrix using `npm run preview` and `npm run e2e`. All four combinations passed with identical HUD observations to the table below. The new index reuses 49 byte-identical captures and retains three distinct files. Run `node e2e/gap.mjs` and `node e2e/cold.mjs` for the new startup regressions; use `GAME_URL` to target a version-specific preview.

Independent **G5 PASS** `abf1833` · GPT-6.3-Astra xhigh reproduced the build, 31-file comparison, cold exchange, no-paint timing and pause/retry. The corrected build matched all eight interrupted/uninterrupted input pairs, versus none before.

## Repaired preview · G6

[Open the version-specific preview](https://31510667.heros-gpt2.pages.dev/) · [Pages records](g6-retest/pages.json) · [cold launches](g6-retest/cold.json). The direct-upload `heros-gpt2` project recorded `31510667-284a-4b4d-9501-b74911a7b292` in **Preview** on `preview-abf1833-dc6a7737`, source `abf1833`. Wrangler uploaded only the two changed files and reused the 29 unchanged ones. Production remained on `live`, `69883fdf-9066-4656-b0d9-90fab123b4db` / `bc80c36`, with the same production home document hash as before. No Live release or promotion.

All four cold launches on the unique URL accepted the immediate approach and hit, then showed the counter (1188/88 HP). The first callback arrived 587–789 ms after Enter, after all six keyboard events in every run. This is wall-clock browser automation, not a human playtest.

The [remote matrix](g6-retest/matrix.json) matched all 31 SHA-256 entries, all 156 local HUD observations and all 12 retries. [Withheld-frame trials](g6-retest/samples.json) matched the uninterrupted controls. Of 52 preview screenshots, 43 were byte-identical and link to the shared file, seven differ by one intensity level on 22–33 pixels, and two pause overlays differ by at most 12 levels. All distinct files are retained. No page or asset failures.

**G6 PASS** `abf1833` / `hr-686ca0d4742d42f9` · GPT-6.3-Astra xhigh independently confirmed the Preview environment, unchanged production, all 31 HTTP 200 bodies against the ZIP and manifest, both cold-browser exchanges, defeat, full reset and the repeated exchange. The first callbacks came at +827 and +519 ms. No blocking findings. The fixed input clock preserves delivered events; a stalled compositor can still hide frames.

## First candidate · retained for comparison

**Superseded build `hr-5241c0916db20997`** · [tested ZIP](g5/hr-5241c0916db20997.zip) · [SHA-256 per file](g5/files.sha256) · [matrix and capture index](g5/matrix.json) · [run instructions](../README.md). Game code and assets at `2565648`; G5 adds the harness, packaging, line-ending policy and documentation, not gameplay changes.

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

## First preview · G6 REWORK

[Superseded preview for comparison](https://96b96b54.heros-gpt2.pages.dev/) · **`hr-5241c0916db20997`** · [deployment records](g6/pages.json) · [remote browser observations](g6/matrix.json). The `heros-gpt2` direct-upload project has no connected Git provider. The [previous release](https://github.com/xmiao76/heros_gpt2/pull/4) and prior preview branch identify this repository. After G5 approval, the executor compared the manifest again and uploaded the unchanged `dist/` on the explicit non-production branch `preview-9e0efe2-bb7ab024`. Wrangler reported environment `Preview`, deployment `96b96b54-a5a1-4fe1-8240-a5b2e69ee6d3`, source `9e0efe2`.

Production stayed on `live`, deployment `69883fdf-9066-4656-b0d9-90fab123b4db`, source `bc80c36`. Before and after, both the production domain and its unique deployment URL served the same home document (SHA-256 `98a83f3e1df4e76b3c3944567bc855a983a8768a19834a9792b563cdf6108109`). No automatic production deployment or preview promotion is configured.

With `GAME_URL=https://96b96b54.heros-gpt2.pages.dev/`, `npm run e2e` verified all 31 remote response hashes and replayed the four browser/size combinations, including exchanges, double KOs and repeated retries. All 156 HUD observations matched G5. The remote index points to the shared G5 file where the remote screenshot was byte-identical (49/52); the other three differed by at most one intensity level on 22–33 pixels each and are retained separately. No branch alias or local server was used for this check.

### Reopening the input check

**G6 REWORK** on `9e0efe2`: the reviewer found a failure outside that virtual-clock matrix. On cold launches Enter, Right for 315 ms, J could all arrive before the first paint. Processing the latest input once per render reduced the held direction to one step and the strike missed. Combat now consumes the previous inputs up to each delivered edge and up to each render on a shared monotonic time base. Pause preserves fractional steps, while restart discards them. There is no extra delay before accepting keys.

- [Gap harness](../e2e/gap.mjs): the same 1280 × 720 start, Right for 320 ms, J and a suppressed frame callback through 464 ms; images at 720 ms [before](g6/before-gap/chrome-gap.jpg) and [after](g6/after-gap/chrome-gap.jpg). In both browsers, 1188 boss HP and the 88 HP counter now agree with the uninterrupted control. Checks include a three-tick chord, a longer K→J interval, restart and pause across the gap. [Failing samples](g6/before-gap/samples.json) · [retest](g6/after-gap/samples.json).
- [New-process launches](../e2e/cold.mjs) exercise actual wall-clock input without waiting for a warm-up. [All four local cold starts](g6/after-gap/cold.json) landed both blows, even with the first callback 654 ms after Enter. A compositor stall can still hide motion until rendering resumes; the fix preserves input intervals, not frames the browser cannot display.

## Independent reviews · GPT-6.3-Astra xhigh

- **G0 PASS** `3489d4b`: the [1280](before-1280.png) and [1920](before-1920.png) baseline served only a directory listing. No prior game, tests or art in scope.
- **G1 PASS** `a82c672` after REWORK at `4f63886` and `9381bbb` on stalls, foot placement, startup and cape. [Normal-speed pilot](g1/exchange.webm).
- **G2 PASS** `a658643` after REWORK at `59a0679` on first-input audio latency. [Timing, storage denial and input evidence](g2/README.md).
- **G3 PASS** `dd02cd2` after REWORK at `146142e` on interrupted rush history. [Boss, corner and throw checks](g3/) · [six scripted victories in 99.25–144.35 s](g3/pacing.json).
- **G4 PASS** `2565648` after REWORK at `8287b68` on close cuts, moving kicks and aerial interruptions. [Full duel with audio, contact sequences and limitations](g4/README.md) · [retimed exchange](g4/exchange/exchange.webm) · [13 original takes and credits](../production-archive/README.md). The reviewer decoded the exchange, checked 1,653 observations and independently probed interruptions, trades and kick windows.

- **G5 PASS** `9e0efe2` for `hr-5241c0916db20997`. Independent typecheck, 36 tests, in-memory build, 31-file ZIP/disk/HTTP comparison and browser retests. Reproduced the three-tick Burst chord, both throw landings, final draw and held-key retry against the static candidate.

Remaining limitations: frame and audio signal analysis, not a subjective listening assessment. Fast turns and trades can blur, the windup-to-thrust transition is sharp, close silhouettes overlap, an outward weapon can leave the arena view at an edge and the result gradient darkens lower-lane falls. Guard, recoil and finishing poses use excerpts from the original takes. No Live release is authorized.
