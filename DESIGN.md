# DESIGN.md · מה השקיעה?

Direction: **the sky is the interface.** The first screen is the forecast itself, drawn from the real cloud, haze and light data. Everything else is quiet text on dark water. One accent: the sun.

## Rules
- Three views, no tabs: the opening screen, the forecast, the map. The sun icon at the top always returns to the opening screen. "מאיפה לראות אותה" leads from the forecast to the map. The phone's back button walks back.
- Words sit directly on the scene: dark sea, dark hills or a dark city skyline. No panel and no box behind them. The shader keeps the scene dark enough under words (`uText` in `sky.js`), and `tests/contrast.py` checks at least 4.5 in every sky and scene.
- The forecast fits one phone screen: place, sky, time, verdict, reason, four evenings, where to watch. Details are below.
- The map: closest first. Only places somebody really recommends for sunset, or that a real sunset photo was taken from (`tools/spots_keep.json`). Each shows who published it and who recommends it. Never invent people or credits.
- One yellow. `--sun` marks the sun, the score and the main button, nothing else.
- Five steps everywhere: skip, calm, nice, worth it, rare. The same five skies are the rating scale, the link previews and the score (two points per step).
- Quality and certainty are separate: the score says how beautiful, "5 מתוך 7 המקורות" in the details says how sure.
- No emoji, no countdown pressure, no popups, no streaks. Sharing is one icon. The rating request appears once, after the sunset, and only for a place the person looked at.
- Never promise. "תחזית, לא הבטחה."

## Tokens
Colours, radius and fonts are variables at the top of `site/assets/style.css`. Ink `#0e1228`, text `#fff4e4`, sun `#ffc65e`. Display: Suez One. Text: Assistant. Both OFL, self hosted.

## Motion
- Opening: the sun goes down and stops at the best minute, 4.2 seconds. Tap the sky to replay, drag to move in time.
- The sun moves left to right, as it does when you look west. The timeline is LTR for the same reason.
- After that only a slow drift. Rendering stops when hidden, scrolled away or under a sheet, and drops resolution on weak phones. `prefers-reduced-motion` gets a still picture.
