'use strict';
// The game window's position (physical pixels from Windows) in the units Electron
// windows use, limited to the screen it is on. null when it is not on a screen.
function screenBounds(screen, bounds) {
    if (!bounds) return null;
    let box = bounds;
    try { if (typeof screen.screenToDipRect === 'function') box = screen.screenToDipRect(null, bounds); } catch { /* Same units already. */ }
    let best = null, largest = 0;
    for (const { workArea:area } of screen.getAllDisplays()) {
        if (!area) continue;
        const x = Math.max(box.x, area.x), y = Math.max(box.y, area.y), width = Math.min(box.x + box.width, area.x + area.width) - x, height = Math.min(box.y + box.height, area.y + area.height) - y;
        if (width > 0 && height > 0 && width * height > largest) { largest = width * height; best = { x, y, width, height }; }
    }
    return best;
}
module.exports = { screenBounds };
