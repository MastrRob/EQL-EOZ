# Personal build notes (MastrRob/EQL-EOZ)

Built on Eye of Zomm 1.0.21. Two branches:

## `auto-hide-overlays`
- **Hide overlays when EverQuest isn't the active window** (Settings → Native overlays, on by default).
  A read-only watcher asks Windows which window is in front (GetForegroundWindow via a hidden
  PowerShell helper). Never sends input or reads game memory. If it fails, overlays stay visible.

## `alert-upgrades` (includes auto-hide)
- **Trigger priority.** Normal; High (attention tone first, full volume); Critical (distinct voice,
  spoken once, flashes on the alert board and clears on its own after `alertSeconds`, default 8).
  Repeating the voice is optional per trigger (`repeatSeconds`, 0 = off, the default).
- **Clear early** (optional) by tapping the alert board, Ctrl+Alt+A, or Triggers → Running.
- **Collapse repeats**: a burst of the same trigger speaks once and shows "×N".
- **Stop countdown of another trigger** (e.g. Charm break ends "Charm held").
- **Count-up timers** (show time elapsed), used for "Charm held".
- **Import / Export** triggers as JSON (merge by name). Limit raised from 64 to 256 triggers.
- **Check my log**: replays the last ~2 MB of the active log through every text trigger and
  reports hits, last match and never-matched triggers. Nothing fires. Uses a new read-only
  `/api/log-tail` route that does not touch the live reader.
- **Alert board** (Settings → Alert board): opaque full-screen window on a chosen monitor
  (built for a Corsair XENEON EDGE, 2560×720). Critical alerts flash red for a few seconds, timers as
  big bars, recent alerts list, current fight DPS. Double-tap empty space opens the main app.
- `trigger-packs/EQL-Warrior-Druid-Enchanter-triggers.json`: starter pack using EverQuest Legends
  wording (charm spells, "worn off of <target>", "too far away", etc.).

Files: `app/timer-engine.js`, `app/timer-settings.js`, `app/timer-alerts.js`, `app/overlay-session.js`,
`app/overlay.js`, `app/alert-board.{html,css,js}`, `app/alert-board-settings.js`, `app/app.js`,
`app/index.html`, `desktop/alert-board-host.cjs`, `desktop/alert-board-preload.cjs`,
`desktop/overlay-host.cjs`, `desktop/main.cjs`, `desktop/preload.cjs`, `tests/alert-upgrades.mjs`.

Installing an official Eye of Zomm update replaces a build of this fork; rebase these branches onto
the new upstream release and rebuild to keep the features.
