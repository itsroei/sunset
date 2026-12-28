# מה השקיעה? (read before working)
- PHP + vanilla ES modules, no build, no database. Hosting: iFastNet cPanel. Server root is `site/`.
- The formula lives only in `site/assets/engine.js`. Any change: bump `VERSION`, run `npm test`, update `docs/ACCURACY.md`. Never claim accuracy that was not measured.
- Never commit or print `site/.env` or `site/data/` (private reviews and photos).
- Visual rules: `DESIGN.md`. Hebrew text: neutral plural, short, no pressure, no emoji.
- Spots ship only through `tools/spots_keep.json` (proven sunset spots). Never invent people, credits or reviews.
- Before handing over: `npm test`, `python tests/e2e.py`, `python tests/contrast.py` (at most three parts in parallel).
