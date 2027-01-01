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

## Spell data from the game's own files
- `desktop/game-spells.cjs` reads (read-only) `spells_us.txt`, `spells_us_str.txt`, `dbstr_us.txt` (type 6 descriptions) and `Resources/SpellStackingGroups.txt` from the game folder. Parsed in ~2 s and cached (gzip) in the app data folder; rebuilt only when a file's size or date changes (game patches).
- Spells screen: every number, effect, description and land/wear-off message comes from the game files. eqlegends.tools is only used for which spells Legends currently has (the file holds all ~74,000 regular EverQuest spells; e.g. 430 Enchanter spells to level 55 vs 193 in Legends). Without the site, every player spell to level 60 is shown and marked as unfiltered. Spell lines use the game's stacking groups, otherwise matching effects (85 of 95 Enchanter upgrade steps match the site).
- Timers: the catalog is every timed spell in the game file with its exact text (about 29,000 after merging duplicates, mob spells included); instant spells' landing text is used to avoid false timers. The EQL wiki list is only used when the game folder is unknown.
- Rank rules now match eqlegends.tools' client-derived rules exactly (their tier.js): heal/damage trunc(v + rank·k·v) with k 0.06 direct damage / 0.03 DoT and heals; AC/attack 0.03, stats/resists/DS 0.02, max HP/mana 0.10 (roundf); haste +rank; CC level cap +1/rank; mana/duration/cast/recovery/recast with the client's integer rounding; no duration change for cast-on-fade spells; no effect changes when the spell window cannot list a slot. Confirmed in game: Gasping Embrace DoT 88 → 101 at rank 5.

## Level-up note and spell sets
- When the log shows "Welcome to level N!", the Spells screen shows a note (and a dot on its nav button) listing the upgrades ("Dazzle replaces Entrance (30)") and new spells for your classes at that level, and moves the level slider there.
- Spell sets tab (suggest only, never writes game files): reads the SpellLoadout lines of `<Character>_<server>_LO1.ini` (read-only; only those lines leave the main process). Review a saved set (newer spell replaces it, needs a higher level, buffs that can't be on together), suggest Buffs / Self buffs / Damage / Crowd control / Balanced sets, or build by hand ("Add to gems" replaces an older spell of the same line). Gem count comes from your saved sets. Modeled on the eqlegends.tools Spellgem Loadout Builder: its buff weights, best-of-line, stacking check, single-target-over-group tie break; plus only one haste counts (pet haste separate). Crowd control is a Zomm addition.

## Your spells and ranks from the log
- `desktop/spell-usage.cjs` reads "You begin casting <Spell>[ <rank>]." lines: casts, last cast and highest rank per spell. First read covers the whole log (~0.4 s for 48 MB), later reads only new lines.
- Spells screen: "My ranks" (on by default) shows each spell at the rank your log shows you casting; rows show "cast 183× · today · rank V"; "Spells I've cast" view, most recent first; "Not in my spell book" checkbox in a spell's details (saved). Quick Buff casts are not in the log.
- Spell sets: suggestions skip spells marked not in your book (using the older one in the line) and score buffs at your rank; reviews don't flag an "upgrade" you don't have.

## Rebased on upstream 1.0.25
- 1.0.24 counts all tiers of an item together in Drops; 1.0.25 sends drop reports at most once a minute. No conflicts with the fork's changes.

## Shared landing text (Choking vs Gasping Embrace)
- Seven spells print "You feel a shortness of breath." The tracker now takes the spell name from nearby lines ("hit you … by Choking", "You have taken … from Choking", "You resist …'s Choking!", "begins casting"), guesses a mob spell over a player spell when nothing names it (marked ~), and relabels an effect with the right name and duration when a later damage tick names a different spell.

## Kunark spells (levels 51–60) from the EQL wiki
- eqlegends.tools' class lists stop at 50–51 for Druid/Enchanter. Above the highest level it lists for a class, the Spells screen adds the spells the EQL wiki lists for that class, if the wiki page is tagged Classic or Kunark era or untagged (Velious-tagged pages are left out), matched by name to the game file's record (wiki typos find nothing and are skipped). They're marked "Listed on the EQL wiki". `desktop/spell-book-merge.cjs`.
- Level slider goes to 60. Wiki spell list re-downloads (schema 3 adds each page's era) and is refreshed every 2 days; eqlegends.tools is checked daily.

## Rebased on upstream 1.0.26 (+ server-pack docs, #71)
- 1.0.26 keeps Sebilis drop reports together (Old Sebilis as the shared zone). No conflicts with the fork.

## Rebased on upstream 1.1.0 (1.0.27, 1.0.28, 1.1.0)
- Conflicts resolved by hand: overlay host (auto-hide check kept on the new map reset/crash handling), app.js (new overlay controller options and cleanup list plus the fork's alert board, spell timer settings and fight-follow NPC list), overlay-session.js (new `availability.triggers` gating; the fight tracker runs before the triggers-off early return; spell/stat snapshots and fight data still published).
- "Spells" added to the remembered-view list so the app reopens on it.

## DPS meter fix (long DoTs, charmed pet)
- A disease DoT ticking on you (1 damage every 6 s from Rabies, cast by a mob you then charmed) started a "fight" named after your charmed pet and held it open for 14 minutes, so the board showed the pet and DPS kept dropping (Grand Herbalist Mak`ha: 924 s, 16 DPS). DoT ticks on you and hits from your pet no longer start or hold a fight, and DPS is timed from your/your pet's first to last damage (same fight: 52 s, 286 DPS).

## Pet damage after a restart, Parse header pet total, spell timer rows
- Starting the app while a mob was already charmed showed no pet damage until the next charm or "… Master" line. The pet is now learned from the log lines read at startup, and once from the last 2 MB if needed. Old lines never start a fight. "You have entered an area where …" no longer forgets the pet; another character's log does.
- Parse header: `80.5 dps + 148.4 pet = 228.9` for a fight. Not shown for the whole session, after combining by hand, or when the enemy has the pet's exact name (the log cannot separate them).
- 1.1.2 added a `.spell-row` style that broke the spell timer rows in the Triggers overlay (merge fallout). Ours is now `.spell-timer-row`.

## All classes: overlays that follow what you are playing
- **Classes** (`app/class-tracker.js`): from your own `/who` line (exact, with race), spells you memorize or cast, and attacks only one class has. A spell none of your classes can use means you switched: item filters, con colors, Spells, spell sets and overlays follow. `?` means a class is not known yet: type `/who` or click the classes in Triggers. Remembered per character.
- **Spell kinds** (`desktop/game-spells.cjs` `spellKind`): mez, charm, slow, root, stun, fear, calm, DoT, snare, debuff, heal over time, song, discipline, buff, from the effects in the game's spell file, not from names. Cache schema 4.
- **Sections** (`app/combat-sections.js`, shared by Triggers and the alert board): pet bar (time, broke/died), harmful on you, crowd control by mob, damage and debuffs, healing, songs, disciplines (active, ready in), tanking (damage taken, missed, avoided, stance), buffs next to fade, your buffs on others. Each shows only when it has something. Settings → Spell timers: tanking auto/always/off, mez warning.
- **Pet died**: a summoned pet by name; a charmed one only when a differently named mob killed it, because same-named mobs look alike in the log.
- **Startup**: buffs, spells on mobs, pet and classes are read once from the last 2 MB of the log. Nothing old is spoken.
- **Parse**: live header is the mob you are on; the table is the whole pull, your side first, enemies dimmed.
- **Zone & loot**: upgrades first, worse items last; a focused mob shows three drops, the rest behind Show More.
- Undo everything: branch `backup-pre-all-classes`.

## Current target panel, alert banner, two-panel layout
- **Current target** (`app/target-panel.js`, overlay panel `target`, part of Combat parsing): the mob you are on, DPS with you/pet bars, and its drops with one verdict each: Upgrade (gains, no loss), Trade-off, Check (effects or unknown values), or counted as skipped. Items your classes cannot use are skipped. Verdicts need an imported inventory. Between fights: XP, kills, coin, recent alerts. The footer shows/hides Zone & loot and Parse. As tall as its content.
- A finished fight stays up until the next one, for two minutes at most (`kept`; the Parse panel and alert board still drop it after 30 s), with XP per hour under it. A mob's last blow logged after its death starts no new fight. The panel grows at once and shrinks after two minutes.
- **Two-panel layout** (Settings → Native overlays): Triggers left, Current target right, inside the game window, everything else hidden. It is also what a new profile gets from its first Show. Existing layouts are never moved.
- Hide/show all brings back the panels you had instead of opening every panel.
- **Alert banner** (`desktop/alert-banner-host.cjs`): critical alerts and a lost pet over the game, click-through, centered on the game window. Automatic = only while the alert board is off. Settings → Alert board.
- The focus helper also reports the game window's position (GetWindowRect). Nothing is read from or sent to the game.
- Your own "Charm: <pet>" count-up is not drawn while the pet bar is up; the trigger still runs.
- Undo: branch `backup-pre-target-panel`.

## Item card at the mouse
- Hover a drop in Current target: its full item box and the comparison with what you wear appear at the mouse in a click-through window (`desktop/item-card-host.cjs`, `app/item-card.*`). It follows the mouse and hides when the mouse leaves the panel. The panel only sends the item's name; the stats come from the session snapshot.

## Live position, better map, crits and gear (branch `alert-upgrades`)
- **Live position** (Settings → Live position, off by default). `desktop/position-reader.cjs` copies the top 72
  rows of the game window from the screen about three times a second and reads the X, Y and Z that the Zomm
  interface shows beside the compass. No game memory, no input, no pictures kept. Stops when Live Map or
  Screen reading is off. Letter shapes are in `desktop/position-glyphs.cjs`; shown X, Y, Z are `/loc`'s three
  numbers in order. A single odd reading is ignored until it repeats.
- **Map overlay:** walked path, "Your corpse", green names for mobs with a clear upgrade, "killed 4m ago",
  and a find box (Enter goes there).
- **Crits panel** (`app/crit-tracker.js`): critical hits, spells, DoTs and heals with the best of each this session.
- **Gear screen** (`app/gear-helper.js`): clear upgrades by slot from this zone and the next ones over, where an
  owned item is, and gear that beats nothing you wear. It only lists things.

## Live mobs (on top of 1.1.8)

- **Live mobs on the map** (Settings → Live position, off by default; turns Live position on too).
  `desktop/mob-reader.cjs` finds the game's map and tracking windows from `UI_<Character>_<server>*.ini`, copies
  those two areas of the screen about twice a second as color numbers, and `app/live-mobs.js` reads them: the green
  range circle (your place), the walls against the zone's map lines (the scale), the diamond dots, the tracking list,
  and the name shown while the mouse rests on a dot. It never reads the game's memory, sends input or writes files.
- Zones with stacked floors (Chardok): the scale is fitted with the walls within 60 of your height first, as the game's height filter shows them, then with all walls. Bright walls count too.
- Names: hovering in game is exact; a named mob near its usual spot is taken as certain; the rest pair the two
  nearest-first lists by color and show a `?`. `app/live-mobs-letters.js` holds the letter shapes.
- Only dots inside the range circle and the map window's black frame count (`realDots`): the copied area reaches about 15
  pixels past the window, where floating combat text was read as mobs.
- Map: solid dots are live, hollow rings are usual spots, "not up" is dimmed, other floors are sketched faintly, and
  the view opens close in when position is live. "Up:" notices cover mobs with a clear upgrade or a starred drop.
- "Zomm's map can cover the game's map" uses content protection, so that panel is missing from screenshots while on.
- Tests: `tests/live-mobs.mjs` (all pictures are drawn in the test).

## Journal, watch list, respawn times

- **Journal** screen (`app/journal-view.js`, `desktop/log-journal.cjs`, `/api/journal`): loot history with motes per hour,
  drop rates (your loot over your kills), faction points earned and which mobs move them, named kills. The whole log is
  read once, then only new lines. A kill by someone else counts when you were paid experience for it.
- **Watch list and respawn times** (`app/mob-watch.js`): watched mobs get a violet ring and an "Up:" notice; a respawn is
  the shortest wait between your kill and the mob's return to the tracking list while the list was being read, or a time
  you type in. The map shows "back in ~4:10" at the usual spot.
- Fixed: `/api/spell-usage` and `/api/spell-sets` failed on every request (an undefined `config`).
- Undo: branch `backup-pre-journal`.

## Goals

- **Goals** screen (`app/goals.js`, `app/epic-steps.js`, `/api/goal-exports`): epic checklists for all 16 classes, the two
  Kunark keys, race unlocks, named mobs (Hunter) and raid bosses (Conqueror). The exports in the game folder decide what
  is done; the log adds only what happened after them; a tick by hand always wins.
- Quest steps were compiled from the EverQuest Legends Wiki, which every quest links to.
- Mobs needed for the epics you follow get the watch ring, the item name on the map and an "Up:" notice.
- Lockouts are the game's own replay timer lines, not a guessed reset day.

## Crits window

- `app/crit-tracker.js`: every hit and heal of yours is counted per attack, not only the tagged ones. A crit gets its own
  row when it is in the top fifth for that attack; the rest share one "Smaller" line. Rows stay 20 seconds.
- `desktop/crit-history.cjs` (`/api/crit-history`) counts the whole log once at startup, so the usual rate is known at once.
- Records per character are saved (`eye-of-zomm-crits-v1`) and survive a cleared log. A beaten record (after 10 crits of
  that attack) is shown and said at most once a minute. Settings: "Crits overlay" has switches for that and for pet crits.
- Click the top line for rate, average crit and best per attack; it closes when the next fight starts.
- Undo: branch `backup-pre-crits`.

## Zone exits on the map

- `app/map-exits.js`: every exit the map files name gets a doorway and its zone name, on any floor (▲/▼ when it is above
  or below you) and ahead of mob names. Before, names further than the floor slice (25 units) were hidden.
- `app/zone-identity.js`: 16 more of the game's own zone names (both Guks, the Karanas, Cazic-Thule, Greater Faydark...)
  find their zone, so their map, mobs and drops load. Cabilis uses the redrawn `cabeast` map.

## Travel

- **Travel** screen (`app/travel-view.js`, `app/travel-routes.js`, `/api/travel`): a map of how the zones connect, a search
  (nicknames work: "kc", "lguk"), and the quickest route. It replaces the small "Zone travel" list on the Live Map.
- Port spells, their class levels and landing zones come from the game's `spells_us.txt` (`ports` in
  `desktop/game-spells.cjs`), so patches are picked up. A class you leveled but are not playing counts as a ritual; a druid
  or wizard in your group can be ticked. "Bring everyone" leaves out self-only spells.
- `desktop/travel-log.cjs` learns where Gate and Origin take you, and your level, from the log.
- The overlay map says the next step and rings the exit to take in gold.
- `CLOSED` in `travel-routes.js` lists Velious. Empty it when Velious opens, and give the zones a place in `PLACES`.
- Undo: branch `backup-pre-travel`.

## Edge arrows, trigger packs, exaltations

- **Edge arrows** (`edgeExits` in `app/map-exits.js`): an exit out of view gets an arrow, its name and the distance at the
  map's edge. The exit to take on a trip comes first, in gold.
- **Trigger packs** (`app/trigger-pack.js`): Import on the Triggers screen reads GINA (`.gtp`, `.xml`) and EQLogParser
  (`.tgf`, `.tgf.gz`) packs. Groups are picked before anything is added; triggers you already have by name stay as they
  are. A line that ends a timer early becomes a second, silent trigger. The saved trigger limit is 600 (was 256).
- **Exaltation planner** (Gear screen, `app/exalt-planner.js`, `desktop/exalt-data.cjs`, `/api/exaltations`): reads the
  inventory export, takes every item effect's own limits from `spells_us.txt`, and finds the best focus set for the
  spells you cast. Procs are listed by damage, since proc rates are not in the files. It never changes the game.
- Undo: branch `backup-pre-imports`.

## Map floors

- `app/map-floor.js`: the overlay map follows the ground from your feet instead of cutting a flat slice of ±25. It works from
  the map's own lines, so every zone has it. Dark map lines get a light version of their color.
- Stacked floors are nearly black (`FLOOR_SHADES`). In dungeons and cities (maps under 3,750 units) a part you can walk to
  but that lies 12 to 36 units higher or lower gets darker too, and so do its names. Hills in outdoor zones stay bright.
- Controls: **My floor** (the default), **All**, and **By height**, which brings back the slider and the ± box.
- **Clear trail** erases the line of where you have walked. Changing zones also starts a new one.
- Undo: branch `backup-pre-floors`.
- The UI pack's installer writes the same light colors into `maps\Zomm light` for the game's own map (`lightLine` in
  `app/map-floor.js` and `light` in the pack's installer must stay the same). Zomm itself keeps reading the originals.

## Contribute to Wiki

- **Only adds.** `app/add-only.js` compares the page before and after. `WikiClient` with `addOnly:true` (set in
  `desktop/wiki-host.cjs`) refuses any contribution edit that drops or changes existing text, in Preview and again right
  before sending. Filling in a `?` is allowed. Sharing your own character sheet still refreshes your own user page.
- **Nothing publishes itself.** The automatic drop source edits (`main.cjs`) and new-item pages (`preload.cjs`, no
  `submitCapturedItem`) are off. Drop reports are separate and still sent.
- **Reasons.** A failed live check says why (`trouble` in `contribution-gap-verifier.cjs`, wording in
  `app/contribution-check-all.js`), and the code goes to `logs/eye-of-zomm.log` as `contribution.check`. When the wiki turns
  down the anonymous connection's signature, the page is read once more over the signed-in connection.
- **Check all** (`app/contribution-check-all.js`): checks every entry shown, waits when 20 pages a minute are used up.
- **Auto-fill** (`app/contribution-autofill.js`, `/api/contribution-facts`): scrolls from `spells_us.txt`, mob levels from the
  consider lines in your log, and "Use where I am standing" for a spawn point. Never replaces a value.
- **Shorter list:** drop sources are hidden while signed-in drop reports are on. A full entry keeps one note per mob and
  zone, and no longer holds up the others.
- Undo: branch `backup-pre-contribute`.

## Collections and class quests (Goals)

- `app/collections.js` reads the game's own list (`Resources\Collection*.txt`, sent by `/api/goal-exports`). A piece counts as
  in when the log says "stored it in your collections", the achievements export marks its page done, or you tick it. The
  inventory export has no collection slots, so pieces found there are listed under "You already own these".
- `app/sky-tests.js`: giver and hand-ins for all 96 Plane of Sky rewards, from the wiki. Drops come from the catalog.
- `app/class-quests.js`: quests collections do not cover. `linkOnly` ones have no steps here, only the wiki link.
- Looting a missing piece announces it (Timers overlay and alert board); missing pieces say "Collection" in the NPC loot list. A page's
  mobs are only ringed and announced when you follow that page.
- "You offered 1 X to Y" lines tick hand-in steps. `className` turns WAR into Warrior; before, Goals never knew your classes.
- Undo: branch `backup-pre-collections`.

## Gear for every level (Gear screen)

- **For my pet:** same picker with `petRules`. Slots are 4 plus MAG 3, BST 3, NEC 2, ENC/DRU/SHM 1; a pet wears what WAR, its second
  class (`PETS`) and yours can. Weapons count by ratio only (fixed swing speed), haste up to 70%. The game's export has no pet gear,
  so what it wears is listed by hand, per character.
- **Locked zones:** `app/zone-keys.js` says which zones need a key. Gear marks them, or leaves them out with "Only zones I can enter".
- `app/gear-path.js` picks the best piece per slot at every level for any class mix. Two ways to get gear: "before I reset"
  (mobs up to your level now) or "on the way up" (mobs up to the level you are at). Saved in `eye-of-zomm-gear-path-v1`.
- About a dozen of 7,000 pieces list a level limit on the wiki, so mob level is what separates the levels.
- Points are rough (1 = 1 hit point) from the classic HP and mana formulas, so flat HP wins early and Stamina, Wisdom and
  Intelligence win later. Only the best haste counts. A new piece must be clearly better (8%) to replace the last one.
  Effects, focuses and procs are not scored.
- Mobs listed far below the rest of their zone count as the low end of that zone (`mobLevels`).
- Pieces with no mob and level on the wiki (quests, crafted, vendors) are left out and counted on the page.
- Undo: branch `backup-pre-gear-path`.

## Keys, update notice, map and meter (on top of 1.1.14)

- **Keys** (Goals): the list is the game's own ("General: Keys" in the achievements export), so new keys show by themselves. Steps
  for Nektropos Castle, Howling Stones, The Hole and Paineel are in `app/epic-steps.js`.
- **Update notice:** `customBuild` in `app-update-ui.js` and `app-updater.cjs`. A new original version is announced, never
  downloaded or installed.
- **Map:** a line at your height that can only be reached by way of another level stays dark (`lineStrength`). Mobs whose wiki spot is
  outside every room say "place unsure"; they are not hidden, since some maps lack a room (Trakanon's).
- **Meter:** `petOwnDps` is the pet's rate from its first hit, shown when it joined two seconds or more after you. Totals did not change.
- **Crits:** every crit has a row, big ones brighter. The old view is Settings → "Show every crit" off.
- Undo: branch `backup-pre-1.1.14`.

## Newest exports by themselves, and stats from the Zomm skin (Character screen)

- **Exports:** `app/auto-import.js` decides when; `autoImport` in `capture-workspace.js` checks `/api/export-dates` every 12 seconds
  (dates only) and imports through the normal path. It waits while you type, pick, review or read stats, tries a bad pair three times,
  and never opens a file window (`automatic` in `character-import-files.cjs`). It also sets the level from the log's last level-up.
  The switch and "cleared by hand" times are in `eye-of-zomm-auto-import-v1`.
- **Import files** stays visible during the walkthrough and loads in place once a character has been imported before.
- **Stats:** `app/screen-read-zomm.js` reads our skin: Stats and Resists side by side, the bottom strip, and the three bars (green
  channel only). Positions come from the labels in the picture. A line whose cap differs from the others counts as misread.
  Default and Default Modern still use the author's reader.
- The skin's own bars sit in a fixed spot beside the Inventory; the class line is only used when a window was moved, because a
  target's bars look the same.
- **Save snapshot:** item pages with a colon ("Petamorph Wand: Murderbee") are allowed (`isMainNamespaceTitle`); namespaces and other
  wikis are still refused, and the message names the item.
- Undo: branch `backup-pre-auto-import`.

## Map: starting inside a zone, and solo instances

- The map window could ask for its map before the zone list was loaded, and kept "no matching map identity" until the next zone.
  Loading the list now makes it ask again (`mapDataRevision` in `loadPack`).
- `plainVisit` in `app/zone-identity.js`: " - Solo", " - Group" and " +5" are the same zone. An exact name still comes first.

## Reincarnation planner, "In this zone", cooldowns, fight sightings, export reminder

- **Goals → Reincarnation** (`app/reincarnation.js`): rewards and the 10% per reincarnation rule are from the EQL wiki (December 2026).
  Counted from the log ("You have gained the ability "Class Reincarnation: …"", `reborn` in `log-journal.cjs`, `countLogged`), or by
  hand for older ones; saved with the other goals (`reborn`). The same lines set the level back to 1 everywhere.
  "Plan gear for these classes" sets the classes in Gear for every level (`plan` in `gear-path.js`).
- **Goals → In this zone** (`app/zone-needs.js`, `needsHere` in `goals.js`): followed epics, keys and quests, starred gear, your classes'
  collection pages, watch list, Hunter mobs. The same list is "You need here" at the top of the Zone & loot overlay.
- **Cooldowns** (`app/cooldowns.js`): from "You activate …", spell recasts of 10 seconds or more (30 for buffs and ports) and the game's
  own "again in N minute(s)" answer, which also teaches the real length (`eye-of-zomm-cooldowns-v1`). Shown in Triggers and on the board.
- **Fight sightings** (`app/fight-sighting.js`, `noticeInFight` in `app.js`): a watched or needed mob named in a combat, casting or
  consider line. Shares the 3 minute silence with the tracking alert. Switch on the Journal's Watch list tab.
- **Export reminder** (`exportsAge`, `exportsStale` in `auto-import.js`): when each export was last run, on Goals, Gear and Character,
  and a silent note once a day after 24 hours.
- Undo: branch `backup-pre-reborn`.

## Mobs that can't be charmed or mezzed

- `app/immunity.js`: the game says "This NPC cannot be charmed." and names the mob on the next line ("… resisted your …!"). Same for
  mez, root, snare, slow and fear. Remembered per mob name in `eye-of-zomm-immune-v1`, and filled once from the whole log through
  `/api/journal`. "(with this spell)" and "too high of a level" count for that spell only. A later success clears it.
- Spoken on a failed cast and when you consider a known mob; labels on the Current target overlay. Switch in Spell timers.
- Undo: branch `backup-pre-immunity`.

## Zone levels, "Where to level" and the XP note (on top of 1.1.16)

- `app/zone-levels.js`: a zone's range is the middle 80% of its wiki mobs, without shopkeepers, trainers, guards, raid mobs and the few far
  above the rest. `fit` says easy, right, tough or high for a level. Worked out from the downloaded catalog, so it follows the wiki.
- **Travel**: the range under each zone name and a dot colored for your level.
- **Goals → Where to level** (`app/level-guide.js`, `levelZoneRows` in `app.js`): zones that fit, how far, what you want there, keys, a Route
  button, and your own XP an hour, XP a kill and deaths by difficulty.
- **Results** come from `desktop/level-log.cjs`, fed by `log-journal.cjs` and sent with `/api/journal` (`leveling`). The run back after a death counts
  against that zone; breaks over ten minutes are left out; each reincarnation starts a new set.
- **XP note** (`XpWatch`, `noticeXp`): once a sitting, when the last ten minutes are under 40% of the best here, or under 70% in a zone below
  your level. Silent. The switch is on the same tab (`levelNotes` in the main settings).
- `eye-of-zomm-immune-v1` is a list; it had to be named in `arrayPreferences`, or no setting could be saved.
- Undo: branch `backup-pre-1.1.16`.

## Saving spell sets to the game

- **Spells → Spell sets → Save it to the game** adds a set or changes one you have. `desktop/spell-set-writer.cjs` is the only code that writes to a
  game file: `<Character>_<server>_LO1.ini`, `[SpellLoadouts]`, and only the lines of that one set.
- Only on a click (trusted POST `/api/spell-sets/save` and `/undo`) and only while `eqgame.exe` is not running. The file is copied to
  `spell-set-backups` in Zomm's own data folder first (the last 20 are kept), written beside itself and swapped in.
- It refuses when the set changed since it was read, the name is taken, or all 60 places are full. Undo works until the game writes the file again.
- Deleted sets keep their old lines in the file with `inuse=0`; those no longer show as saved.
- Fixed: Skin like Rock and other HP buffs that also heal once were treated as heals and never suggested.

## Travel around danger, and Spells tabs

- `findRoute` takes a `risk(zone)` cost for zones passed through. Travel uses the zone levels: too high costs about three zones, tough a little.
  "Go around zones too high for me" turns it off (`risky` in the saved travel settings). Steps and the Gate box say when a zone is tough or too high, and the quicker way through one, such as Gate, is listed under the route with its warning.
- The teleport arc carries the spell's name. Origin no longer wins over a walk with as many steps.
- Spells and Spell sets are tabs at the top of the Spells screen, in the style of Goals and Journal.

## Order of the gems in a spell set
- Drag a gem to move it, or use the arrow keys on its handle (`moveGem`): an empty gem just takes the spell; otherwise the ones between move over by one.

## Reagents in spell set suggestions
- `desktop/game-spells.cjs` reads the reagents of every spell (`reagents`: used up, `carried`: only needed in your bags). A spell that uses one up counts for half, rising to full at rank 10 (each rank keeps it 10% more often, player-reported). Pets are left out of this: one reagent lasts as long as the pet. Each gem says what it needs.

## Balanced spell sets cover crowd control
- Balanced keeps a gem each for a mez, a calming spell and a slow when your classes have them (an area mez too from 10 gems), taken from the share for nukes and buffs. Crowd control sets get a calming spell too.
- Lull, Calm and Pacify are marked helpful in the game's file, so `roleOf` checks for them first. Spells for one kind of mob, or that only work outdoors, wait behind those that work on anything.

## Goals → AAs

- `/alternateadv list` prints every AA of your classes to the log: the rank you have and the next one. `desktop/aa-log.cjs` (fed by
  `log-journal.cjs`, sent as `aa` with `/api/journal`) keeps the newest list, later purchases, AAs you have activated and your points.
- Weights: 0 to 10 per way of playing, times 1.3 for AAs that five player guides say to buy early and 0.6 for those they leave for later (`GUIDES`, sources at the top of `aa-plan.js`). An AA that only opens another gets its part of the credit by cost.
- "How I play" (the default) weighs them by your own fights: `desktop/play-log.cjs` adds up weapon hits, direct spells, damage over time, pet hits, heals and hits taken since your last reincarnation, newer fights counting more.
- Class guides: `CLASS_GUIDES` adds each class's own early AAs for all 16 classes, and the planner counts the ones of your current three (x1.3 once, not per class). Thin spots: Berserker, Rogue, Beastlord and Enchanter rest on few player guides. For an Ogre, Steadfast Will counts as later.
- Levels: ranks the wiki gives no level for (`guess`) wait until 51, shown as "51?". "Can't yet" holds an AA until your next level (`low`).
- An answer given by hand ("Do you have these?") counts until the log shows a purchase of at least that rank (`handCounts`).
- `app/aa-plan.js`: `ownedAas` works out your ranks. A line with nothing after it is the last rank for your class mix. AAs with one rank look the
  same either way, so the tab asks once unless your log shows you bought or used it.
- `planAas` buys the best worth for its cost, by focus, within your level and what each AA needs first. Costs, levels and values come from the EQL
  wiki (December 2026) and give way to your own list; the worth numbers are judgment. An AA missing from the table is listed as "Also on offer".
- Saved with the other goals of the character (`aa`): focus, skipped, moved up, set by hand, points typed in.

## Map note, AA alert, old spell sets
- The map overlay says why mob dots are missing (`MobNote` in `app/live-position.js`, sent as `map.mobsNote`), only for trouble that lasts 8 seconds.
- A new ability point that pays for the next step of the AA plan is announced once per rank (`aaTell`; switch on Goals, AAs; `told` and `quiet` are kept with the tab's choices).
- Level-up checks your saved sets for outgrown spells (`oldSets` in `app/spell-sets.js`): a line with the timers, and the sets with a "Show the updated set" button on the Spells screen. Nothing is saved without the save button.
- `lineKey`: instant and lasting spells of one stacking group are separate lines, and each port and illusion is its own.
