# Personal build notes: auto-hide overlays

This branch adds one behavior on top of Eye of Zomm 1.0.21:

- **Hide overlays when EverQuest isn't the active window** (Settings → Native overlays, on by default).
  Overlays leave the screen while another app is in front and come back when EverQuest
  or Eye of Zomm is active again. Saved Show/Lock choices are not changed.

Files:
- `desktop/game-focus-watcher.cjs`: asks Windows which window is in front (read-only; a hidden
  PowerShell helper calls GetForegroundWindow). Never sends input or reads game memory.
  If the helper fails, overlays stay visible.
- `desktop/overlay-host.cjs`: `setGameFocus`, `hiddenForFocus`, `auto-hide` control action,
  `autoHideUnfocused` preference.
- `desktop/main.cjs`: starts/stops the watcher.
- `app/overlay-controller.js`: the Settings checkbox.
- `tests/game-focus-watcher.mjs`, `tests/native-overlays.mjs`: tests.

Installing an official Eye of Zomm update replaces this build; reapply the branch to keep the feature.
