# Verification — Duel on Huarong Road

## G0 · Baseline and scope

**Before: no runnable game existed.** Baseline `3489d4ba798129f459a6bd7bb145c0059331f6b2` on `main`. `git ls-tree -r --name-only HEAD` listed only `.gitattributes` and `requirements.md`. The clean checkout had no `src/`, `tests/`, `e2e/`, `production-archive/`, manifest or prior verification. This is the Before evidence, not a recreated prior screen.

Independent GPT-6.3-Astra (`xhigh`): **PASS**. Reviewer reproduced the tree and directory absence, confirmed full G1–G6 gate coverage, and flagged unavailable preview authorization as a blocker to G6, not a waived check. Confirmed tool presence: Node/npm, Photoshop-free Python/FFmpeg atlas pipeline, subscription media tools, Playwright, desktop Chrome and Edge. No account/billing changes.

## G1 · Playable exchange

This proof targets only the opening, approach, Guan Yu's single guandao strike, Lü Bu's reaction and Rolling Rush, and recovery with directional playback. Walking and hit reaction at this gate use interim poses; the complete moveset, audio, outcome/retry regression suite, completion pacing and hosted preview are not yet verified.

- `npm run typecheck`, `npm test`, `npm run build`; browser script `npm run e2e` against `npm run preview`.
- `scripts/exchange-browser.mjs` records two uninterrupted, actual keyboard sequences around the same arena at game size. It checks one confirmed guandao hit and one depth-dodged rush per facing, with browser errors treated as test failures.
- Masters, original source clips, provenance and atlas/reference sheets: `production-archive/`. Muse was used after the existing Grok access returned HTTP 403 for both requests. No billing was enabled. `prepare-motion.py` decodes source frames in order; timings and contact markers are paired with the frame mapping in `public/art/motion.json`.
- After views and continuous gameplay evidence: `evidence/g1/` (Chrome headless 1280×720). Traces record actual simulation ticks; automated inputs prove the exchange, not human victory pacing. Audio is intentionally absent from the proof.
- Initial candidate `8156881`, independent GPT-6.3-Astra (`xhigh`): **REWORK**. The reviewer reproduced a 47–50 px backward snap when the runtime rushed from source frame 17 to 24, and identified Lü Bu's standing body (excluding the plumes) as smaller than Guan Yu's at equal depth. The revised atlas uses contiguous thrust frames, local same-clip prop-tip restoration, frame-pivot stabilization during the planted portion and a fixed larger Lü Bu body scale. The two directional recordings and trace were refreshed for the revised candidate.
- Revised candidate `6061164`, independent GPT-6.3-Astra (`xhigh`): **PASS**. Reviewed both regenerated game captures frame-by-frame and replayed both paths in built Chrome 1280×720. The previous backward jump was gone; post-contact front toe moved ≤5 px per authored recovery pose, prop edge margin ≥43 atlas px, and Lü Bu's eyes/shoulders were roughly 20 px higher at equal ground depth. The next gates still need to reconcile exact hit reach with final contact poses and finish the movement, recoil and audio presentation.
