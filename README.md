# Duel on Huarong Road

[Play this version on Cloudflare Pages](https://68e62d97.heros-gpt2.pages.dev/)

Duel on Huarong Road is an experimental project developed by DeepSeek superAgent.

- **Execution model:** GPT 6.3 Extra Medium
- **Evaluation model:** GPT 6.3 Extra X High

## How to play

A desktop, single-player polearm duel. Press Enter to fight. Move with WASD or arrows; up/down change lanes. Tap J again after each confirmed strike to chain four. Double-tap horizontally to dash, then J to shoulder rush. K jumps; J during ascent kicks. J+K spins through danger and costs 5 HP only on contact. Dodge the straight rush in depth; watch for grabs at 60% and a counter-spin at 30%.

P or Esc pauses; Enter resumes or retries after a result. R restarts while paused. M toggles audio. Records are local; if browser storage fails, they last only for the session.

## Run locally

Use Node 22.12+ and `npm ci`, then `npm run dev`. For a production check run `npm run typecheck`, `npm test`, `npm run build`, then `npm run preview` (localhost:4173) and `npm run e2e` in another terminal with desktop Chrome and Edge installed. The built game only needs the contents of `dist/` served over HTTP at the site root. No network services, accounts or media generation required at play time.

The tested ZIP and SHA-256 file list are under `evidence/g5/`. Unpack the ZIP and serve the extracted directory, not the repository. For example, run `python -m http.server 8000` inside the extracted directory and open http://localhost:8000/.

## Evidence

See [verification](VERIFICATION.md). `src/duel.ts` owns 60 Hz combat, `src/actors.ts` samples the local WebP atlases, and `src/audio.ts` synthesizes the music and sound effects. Original media, source credits and processing tools are separate in [production-archive](production-archive/CREDITS.md). `node e2e/contacts.mjs` targets the dev server. `node --import tsx e2e/film.mjs` uses the scripted input pilot and requires FFmpeg. Diagnostic query flags are optional and not needed for normal play.
