# Four dedicated animations · focused revision

**G0 PASS** · GPT-6.3-Astra xhigh checked `c33a88b`, 31/31 served files and the four reused excerpts. Scope: G4 → G5 → G6. Reuse G1–G3 because the original exchange, combat, controls, movement and boss logic are unchanged. Only the registered clips and pose selection changed in the game. [Sources, repairs, prompts and timing](../../production-archive/README.md#dedicated-reactions-and-salutes) · [runtime](../../src/poses.ts).

## G4 evidence

[Normal-speed staged gameplay](reactions.webm) · [decoded frames and timestamps](sequence.jpg). Uncut 1280 × 720 Chrome, 30 fps, no audio track. Includes initial loading. The harness started Guard, nonlethal Swing, lethal Swing and a lethal cut at gaps 300/250/250/300 with the indicated HP. Guard raised, took the strike and lowered (4.83–5.97 s); Guan rocked back with both boots planted, then recovered (7.17–7.97); Lü planted his halberd after victory (9.30–11.43); Guan stepped together and saluted (12.60–15.20). Pause/restart between nonlethal trials and Enter after defeat. These are staged tests, not play times.

| Matched state · 1280 × 720 | Before · c33a88b | After · dedicated motion |
| --- | --- | --- |
| Swing hit at t38, reaction t48 | [fall excerpt](before/guan-hit-t48.jpg) | [recoil, source 31](after/guan-hit-t48.jpg) |
| J blocked t21 | [swing excerpt](before/lu-guard-t21.jpg) | [brace, source 46](after/lu-guard-t21.jpg) |
| Guan wins t21 + 120 result ticks | [shoulder excerpt](before/guan-win-t21-f120.jpg) | [salute, source 56](after/guan-win-t21-f120.jpg) |
| Lü wins t38 + 120 | [swing excerpt](before/lu-win-t38-f120.jpg) | [plant, source 76](after/lu-win-t38-f120.jpg) |

`node e2e/reactions.mjs after` requires the development server on port 43816. [Case descriptions](after/index.json) · [baseline](before/trace.jsonl) / [actual Phaser samples](after/trace.jsonl). All 985 recorded states agree on tick, result time, action, health, age, height, mode, combo and cues. The [last protected tick](after/block-t49.jpg) blocked; [tick 50](after/punish-t50.jpg) lost 12 HP. [Throw KO](after/throw-loss-t76-f120.jpg) only dealt damage on landing at 76; [draw](after/draw-t38-f120.jpg) at 38, no salute. All four endings froze combat through 140 result ticks; Enter restored full health and cleared both actions. [Affected contact retests](contacts/index.json): `CONTACT_CASES=swing,air-swing,trade-swing node e2e/contacts.mjs`, 211 ticks, single contact at 38, 10 HP lost, 12 dealt only on the trade. [Other attack windows](../g4/contacts/index.json) unchanged.

[Uncut full duel with game audio](duel/duel.mp4) · [measurements](duel/summary.json) · [frames](duel/frames.csv) · [keys](duel/keys.csv). `node e2e/performance.mjs` on Chrome 159 at 1280 × 720; actual keyboard events, scripted counter policy, 133.58 s victory, 8,015 simulation ticks. Phases at t3135 and t5807, video ~54.44 and 98.99 s, KO ~135.79 s. Recorded frame states agreed with deterministic replay; the largest observed frame gap was seven simulation ticks. Master audio in all phases; nine sync checks within 4 ms. This win took no damage. Use the separate staged run above for the missing reactions. `AUDIO_DIR=verification/motion node e2e/audio.mjs` [checked eight effects, both musical transitions and silence on mute, pause and blur](audio.json). `python production-archive/verify.py`: 17 clips and 618 poses. Typecheck and 39 tests passed.

Limitations: decoded video frames, timing traces and signal measurements, not a human playtest or subjective listening review. Some motion blur through the recoil, weapon overlap at close range, fast transitions from recovery to salute and darkening from the lower result gradient remain. Camera movement and clipped tips in the source footage are corrected during packing; the full untrimmed source frames, not the margin-cropped sheets, define the inputs.
