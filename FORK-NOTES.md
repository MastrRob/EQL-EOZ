# Personal build notes (MastrRob/EQL-EOZ)

Built on Eye of Zomm 1.0.22. Two branches:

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
- **Automatic spell timers** (Settings → Spell timers). Spell durations and log messages come from
  the EQL wiki's {{Spellpage}} articles (read-only API queries, cached in
  `eye-of-zomm-spells.json`, refreshed weekly). Tracks harmful effects on you (spoken), buffs on you
  (optional "fading" reminder), and your spells on mobs (target from the "cast on other" text).
  Durations use your level, and learn from your log when a spell lasts longer than the wiki says.
- **Session stats**: XP/hour and time to level (Legends logs "You gain experience! (x%)"), kills/hour,
  coin/hour, last tell.
- **Alert board layout**: left "On you" (harmful red, then buffs), middle timers + your spells on
  mobs, right recent alerts + last tell + session stats.
- `trigger-packs/EQL-Warrior-Druid-Enchanter-triggers.json`: starter pack using EverQuest Legends
  wording (charm spells, "worn off of <target>", "too far away", etc.).

Files: `app/timer-engine.js`, `app/timer-settings.js`, `app/timer-alerts.js`, `app/overlay-session.js`,
`app/overlay.js`, `app/alert-board.{html,css,js}`, `app/alert-board-settings.js`, `app/app.js`,
`app/index.html`, `desktop/alert-board-host.cjs`, `desktop/alert-board-preload.cjs`,
`desktop/overlay-host.cjs`, `desktop/main.cjs`, `desktop/preload.cjs`, `tests/alert-upgrades.mjs`,
`app/spell-catalog-core.js`, `app/spell-tracker.js`, `app/session-stats.js`, `app/spell-timer-settings.js`,
`desktop/spell-catalog.cjs`, `tests/spell-timers.mjs`.

Installing an official Eye of Zomm update replaces a build of this fork; rebase these branches onto
the new upstream release and rebuild to keep the features.

## Fight follow, pet-aware DPS, spell timers in the Triggers overlay

- **Fight tracker** (`app/fight-tracker.js`): learns your charmed pet from "<mob> has been charmed." and pet "… Master." speech, forgets it when the charm spell wears off. The fight target is the mob you hit (or your pet's target once you stop hitting for 6 s), never the pet itself. Same-named mobs (pet "a drolvarg guardian" vs. an enemy "a drolvarg guardian") are told apart by the direction of each hit. Known limit: an enemy with the pet's exact name hitting the pet counts as pet damage.
- **XENEON board fight line**: `<mob> · You N · Pet N · Total N DPS · time`. "Last:" while the fight is over but recent.
- **NPC overlay follows the fight**: the mob you or your pet start hitting is selected and its drops opened. Named mobs always; regular mobs when the data has drops (they are added to the list even with "named only" on).
- **Triggers overlay** now also lists spell timers: harmful on me, buffs on me, my spells on mobs — each with a checkbox in Settings → Spell timers.
- **Spell list fixes**: "Permanent" buffs (Firefist, Shielding) show "on" until their wear-off line, then the real length is learned. Messages an instant spell also uses ("You feel your skin freeze.") need a matching cast before a timer starts. Quick Buff landings count as your own casts. Wiki names without spaces match. The saved list format changed, so the app re-downloads the full list (including Spellpagesmart pages) on first start.
- **Check my log** lists spell-looking lines no spell in the list recognizes, with counts.

### Follow-up (your target only, DoTs, kills)
- NPC focus and the fight name follow only your own swings and direct spells. Damage shield hits, ripostes, cleave splash, DoT ticks, your pet and mobs hitting you no longer move it (they only name a fight you haven't acted in yet).
- DoTs that log no landing line (Drifting Death) start their timer from the first "has taken N damage from your …" tick, backdated to the cast.
- "You have slain X!" / "X has been slain by …" clears your timers on X, except mez and charm (a same-named add may still be mezzed).
- Wording whose words all match the wiki's ("resistant to cold" vs "resistant from cold") is accepted without a cast.

## Spells screen (rank-aware)
- New **Spells** screen: pick up to 3 classes, a level (1 to the current cap) and a rank (0–10). "My level" shows what's new at that level, what's coming in the next five, your current spells, and the ones already replaced. Each spell shows its line (Mesmerize → Enthrall → Entrance → Dazzle), stats at your level and rank, and the cast/land/wear-off messages from the wiki plus any wording seen in your log.
- Data: class spell lists from eqlegends.tools (unofficial fan project; data read from the game client), saved once as a gzip file (~80 KB, each spell stored once) in the app data folder. Every 3 days the app checks the site's data version with one small request and only downloads again when it changed; each update records what was added, changed or removed ("What changed in spell updates").
- Ranks: duration +10%/rank (+5% for heals, nukes, DoTs), mana −4% (−2%), cast −4%, recovery/recast −2% — rules worked out from the client by eqlegends.tools (tier.js), reimplemented here.
- Timers are rank-aware: a cast of "Entrancing Lights III" gets +30%. Spells with no wiki duration use the spell book's duration.

## Rebased on upstream 1.0.23
- 1.0.23 moves saved settings and triggers into a preferences file so they survive local port changes. The fork's spell timer settings, learned spell durations and wording, and Spells screen view are added to that file's key list, so they are kept (and copied over from the old storage on first start) too.
- Rank effects on the Spells screen: damage +3%/rank (measured: Gasping Embrace DoT 88 → 101 at rank 5, = 88 + round(5 × 3% × 88)); AC/attack +3%, stats/resists/damage shields +2%, max HP/mana +10%, haste +1 point (client rules). Heals unchanged until measured.
