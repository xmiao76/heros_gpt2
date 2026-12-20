# Presentation evidence · G4

Initial gameplay `8aa4d51` vs `dd02cd2` (last G3), then a timing revision against `8287b68`. Chrome 159, fixed 1280 × 720 arena. No deployment. [Source clips, timing, credits, exceptions and reproduction](../../production-archive/README.md) · [pose selector](../../src/poses.ts) · [simulation](../../src/duel.ts).

## Normal-speed duel

[Play or download the 139 s game recording with sound](duel/duel.mp4) · [checkpoints](duel/checkpoints.jpg) · [trusted input arrivals](duel/keys.csv) · [per-render observations](duel/frames.csv) · [measured sync and replay](duel/summary.json) · [result](duel/end.png).

This is an uninterrupted **scripted**, not human, victory. Chrome received real key events at normal speed. No clock acceleration, HP staging or simulation hooks were used in the run. From Enter to victory: 8,079 ticks, **134.65 s**, 100 successful strikes, best chain 4. The controller steps out of the attack lane, turns after the rush and counters. The full run therefore does not demonstrate the player being hit or using every optional move. The targeted captures below do. The initial full run predates grab layering/flight changes, additional shoulder frames, the cut windup retime, kick reach and aerial-hit repair. It includes missed grabs but no catch, shoulder or airborne attack. For the **current** cut and its close/long contact timing use the fresh [two-way exchange](exchange/exchange.webm) and [observations](exchange/trace.csv) plus the complete contact rerun below. The original movie documents pacing, stage, phases and audio; it is **not** evidence for changed timing.

- 00:02.07 Enter; 00:03.37 approach; 00:04.30 Broad Swing warning and sidestep; 00:05.2 first counter; 00:09.4 Guard; 00:14.5 rush past Guan.
- 00:53.73 phase II, 720 HP, tick 3099; 00:55.03 changed stance; 00:56.6 grab evaded. 01:38.16 phase III, 360 HP, tick 5764; 01:40.63 lower stance; 01:57.73 spin.
- 02:16.77 Victory appears in encoded movie (10.6 ms from estimated timestamp). The result does not advance the combat clock.

`node e2e/performance.mjs` captures the browser and actual Web Audio master to `.work/performance/duel-<timestamp>` via Playwright and MediaRecorder. Set `PYTHON` to the production-tools interpreter with imageio-ffmpeg, or set `FFMPEG_PATH` and optionally `TIMECODE_FONT`. Only the load prefix is trimmed. A clock is burned into the lower left; Opus is synchronized via measured samples, not an added soundtrack. Replay of the recorded keys matched each observation. At 30 fps there can be two 60 Hz steps per render; maximum observed gap was two ticks. All nine 15 s master-to-AAC windows aligned within the 2 ms search step, correlation ≥ .982. Web Audio came up about 103 ms after Enter. Cues before the context runs are dropped, not queued; the game doesn't wait for the device. Audio checks are signal and timing measurements, not subjective listening.

`node e2e/audio.mjs` verifies the [actual destination gain and per-voice levels](audio.json), including eight effects, 32/27/22-tick beats, threshold chords, mute, pause, synthetic blur and explicit return. The delayed-context fixture held sound through the first hit to check that movement and strike timing still work.

## Damage and motion

Run `npm run dev -- --host 127.0.0.1 --port 43816 --strictPort` then `node e2e/contacts.mjs`. [Index](contacts/index.json) · [1,653 ticks of actual state, HUD, transforms, atlas and source ordinals](contacts/trace.jsonl). These are **21 staged starts** using Chrome's virtual clock and keyboard, not the full-run policy. A separate page lays out 1:1 crops; the matching filenames without `-row` are uncropped screenshots. Every event sequence includes the preceding, actual and following tick. Expected HP events are compared to all observed HP changes; the script cannot on its own judge visual contact.

| Move | Game ticks and frame sequences |
| --- | --- |
| Confirmed cuts | [21](contacts/chain-cut-1-t21-row.jpg), [57](contacts/chain-cut-2-t57-row.jpg), [93](contacts/chain-cut-3-t93-row.jpg), [129](contacts/chain-cut-4-t129-row.jpg) · 12 each, fourth knocks down |
| Shoulder | [14](contacts/shoulder-t14-row.jpg), [23](contacts/shoulder-late-t23-row.jpg) · first/last active age 7/16 |
| Jump kick | [20](contacts/kick-t20-row.jpg), [27](contacts/kick-apex-t27-row.jpg), [34](contacts/kick-late-t34-row.jpg), [37](contacts/kick-last-t37-row.jpg) · stationary, moving apex, late, last active tick |
| Dragon Burst | [15 rear](contacts/burst-rear-t15-row.jpg), [21 front](contacts/burst-front-t21-row.jpg) · one 30 HP hit and one 5 HP cost |
| Broad Swing | [38](contacts/swing-t38-row.jpg) · strike with the halberd's butt spike |
| Rolling Rush | [39](contacts/rush-t39-row.jpg), [57](contacts/rush-middle-t57-row.jpg), [77](contacts/rush-late-t77-row.jpg) · one moving contact |
| Spinning Breakaway | [40 front](contacts/spin-front-t40-row.jpg), [51 rear](contacts/spin-rear-t51-row.jpg) · split direction windows |
| Grab and Throw | [34 catch](contacts/throw-catch-t34-row.jpg), [52 release](contacts/throw-release-t52-row.jpg), [76 landing](contacts/throw-landing-t76-row.jpg) · 16 on landing only |
| Simultaneous contacts | [38 vs swing](contacts/trade-swing-t38-row.jpg), [39 vs rush](contacts/trade-rush-t39-row.jpg) · both contacts precede reactions |

## Independent G4 review and retest

`8287b68` — GPT-6.3-Astra xhigh **REWORK**: late moving boot contact, close trades cutting through the torso early and abrupt grounding on an interrupted jump. The boot now accounts for the helmet's leading edge: gap 324 [before](before-air/kick-late-t37-row.jpg) → [after](contacts/kick-late-t34-row.jpg). The cut holds the drawn-back part of the take before the final thrust; [gap 200](contacts/close-cut-t21-row.jpg) and the two simultaneous exchanges above keep tick-17 damage, with blade extension on tick 16. Source 45 is now atlas frame 7. The fighter keeps his height on a hit and falls to ground in 20 ticks (knockdown) or 15 (light recoil). Compare the same gap 250, lane 466, K after t13 [before spin](before-air/air-spin-t40-row.jpg) → [after](contacts/air-spin-t40-row.jpg) → [descent](contacts/air-spin-descent-t57-row.jpg), and K after t22 [before swing](before-air/air-swing-t38-row.jpg) → [after](contacts/air-swing-t38-row.jpg) → [landing](contacts/air-swing-descent-t53-row.jpg). The Chrome harness asserts rendered vs physical altitude and checks through each landing. Both one-hit lethal states, frozen combat, restart, and wake-up are also covered in [tests](../../tests/art.test.mjs).

## Comparisons and scope

`node e2e/compare.mjs --before` against a separate dd02cd2 Vite server at 43817 and `node e2e/compare.mjs` against this revision: identical deterministic state setup. [Before](before/) / [After](after/) opening, swing at tick 158 after Enter, staged release at 52 and spin at 54. The older version had temporary poses. [Controls log](after/browser.json) covers keyboard play, focus loss, mute, repeated retries, disabled storage and pre-contact [draw](after/draw.png), [defeat](after/defeat.png) and [victory](after/victory.png) fixtures. The last victory screenshot is the storage-denied retry. `npm run controls` writes fresh results to `.work/controls`.

`npm run typecheck`, `npm test` (36 tests), `npm run build`, `node tests/pacing.mjs` (same six outcomes as G3), `python production-archive/verify.py` (13 MP4s, 514 packed poses) passed. Vite reports the Phaser bundle exceeds 500 kB. See [G2](../g2/README.md) and [G3](../g3/) for unchanged earlier checks.

Visual review uses the unretimed capture, extracted sequences, live screenshots and tick data, not a claim to have personally heard or watched the file. Remaining risks: fast moves show some source blur and cloth/hand variation, especially the weapon side change on turns. The dash footage is a low sprint into the collision. Small stride drift can occur on changing lanes or clipping movement against a boundary. At the extreme edge an outward swing can extend offscreen; the fixed camera never pans. No measured viewport overflow in the full counter run. A first contact at an arbitrary diagonal or in heavy overlapping poses can be harder to see than a staged same-lane hit.
