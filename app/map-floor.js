// Which lines of a map belong to the floor you are on. A flat slice of heights mixes stacked
// floors in a dungeon and cuts hills apart outside, so this follows the ground instead: from your
// feet it spreads outward over the map's own lines, and every spot remembers the height it was
// reached at. A line near that height is on your floor; one far from it is another floor.
const STEP_FLAT = 7, STEP_SLOPE = .75;
// Following lines is cheap, crossing blank space costs more and passing over another floor's lines most,
// so a far room is reached by its corridor and not straight through the rock.
const EMPTY = 4, ACROSS = 9;
const SAME = 9, GONE = 20;   // full strength up to SAME units off the ground, another floor from GONE on

// Dungeons and cities are small maps with levels; there, a part you can walk to but that lies higher or lower
// is darker too. Outdoor maps are bigger, and their hills stay bright.
const INDOOR = 3750, LEVEL = 12, OTHER_LEVEL = 36, OTHER_LEVEL_AMOUNT = .2;

// The map in squares, each with the heights its lines pass through.
export function floorGrid(lines, { most = 260 } = {}) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const line of lines) { minX = Math.min(minX, line[0], line[3]); maxX = Math.max(maxX, line[0], line[3]); minY = Math.min(minY, line[1], line[4]); maxY = Math.max(maxY, line[1], line[4]); }
    if (!(maxX > minX) || !(maxY > minY)) return null;
    const size = Math.max(10, Math.max(maxX - minX, maxY - minY) / most), width = Math.ceil((maxX - minX) / size) + 3, height = Math.ceil((maxY - minY) / size) + 3, x0 = minX - size, y0 = minY - size, cells = new Array(width * height);
    for (const [ax, ay, az, bx, by, bz] of lines) {
        const run = Math.hypot(bx - ax, by - ay), rise = Math.abs(bz - az); if (rise > 6 && rise > run * 1.2) continue;   // a wall's edge is no ground
        const steps = Math.max(1, Math.min(4000, Math.ceil(run / size * 1.5)));
        for (let i = 0; i <= steps; i++) {
            const t = i / steps, at = Math.floor((ay + (by - ay) * t - y0) / size) * width + Math.floor((ax + (bx - ax) * t - x0) / size), z = az + (bz - az) * t, cell = cells[at] ||= [];
            if (cell.length < 24 && !cell.some(value => Math.abs(value - z) < 2)) cell.push(z);
        }
    }
    return { size, width, height, x0, y0, cells, indoor:Math.max(maxX - minX, maxY - minY) < INDOOR };
}
const cellAt = (grid, x, y) => { const cx = Math.floor((x - grid.x0) / grid.size), cy = Math.floor((y - grid.y0) / grid.size); return cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height ? -1 : cy * grid.width + cx; };
const NEXT = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];

// The height of the ground everywhere it leads from where you stand. x and y are map coordinates.
export function followFloor(grid, player) {
    const { width, height, cells, size } = grid, ground = new Float32Array(width * height).fill(NaN), cost = new Float32Array(width * height).fill(Infinity), done = new Uint8Array(width * height), left = new Uint8Array(width * height), start = cellAt(grid, player.x, player.y);
    if (start < 0 || !Number.isFinite(player.z)) return null;
    // Your position is a few units above your feet: stand on the nearest line at or below it, if one is close.
    const below = z => z <= player.z + 2 ? player.z - z : (z - player.z) * 2.5; let feet = player.z - 3, best = 14; const sx = start % width, sy = (start - sx) / width;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = sx + dx, y = sy + dy; if (x < 0 || y < 0 || x >= width || y >= height) continue; for (const z of cells[y * width + x] || []) { const far = below(z) + Math.hypot(dx, dy) * 2; if (far < best) { best = far; feet = z; } } }
    const heap = [[0, start]], push = item => { let i = heap.push(item) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= item[0]) break; heap[i] = heap[up]; i = up; } heap[i] = item; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let kid = 2 * i + 1; if (kid >= heap.length) break; if (kid + 1 < heap.length && heap[kid + 1][0] < heap[kid][0]) kid++; if (heap[kid][0] >= last[0]) break; heap[i] = heap[kid]; i = kid; } heap[i] = last; } return top; };
    ground[start] = feet; cost[start] = 0; const reach = STEP_FLAT + size * STEP_SLOPE;
    while (heap.length) {
        const [, at] = pop(); if (done[at]) continue; done[at] = 1; const x = at % width, y = (at - x) / width, z = ground[at];
        for (const [dx, dy, far] of NEXT) {
            const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue; const to = ny * width + nx; if (done[to]) continue;
            let next = z, off = Infinity; for (const value of cells[to] || []) if (Math.abs(value - z) < off) { off = Math.abs(value - z); next = value; }
            const open = off > reach, price = cost[at] + far * (!open ? 1 : cells[to] ? ACROSS : EMPTY) + (open ? 0 : off / size * 2); if (price >= cost[to]) continue;
            cost[to] = price; ground[to] = open ? z : next; left[to] = left[at] || Math.abs(ground[to] - feet) >= OTHER_LEVEL ? 1 : 0; push([price, to]);
        }
    }
    return { grid, ground, feet, left, at:start };
}
// 1 on your floor, 0 on another, in between while it leads up or down.
export function onFloorAmount(floor, x, y, z) {
    if (!floor || !Number.isFinite(z)) return 1;
    const at = cellAt(floor.grid, x, y), ground = at < 0 ? NaN : floor.ground[at]; if (Number.isNaN(ground)) return 1;
    const off = Math.abs(z - ground); return off <= SAME ? 1 : off >= GONE ? 0 : 1 - (off - SAME) / (GONE - SAME);
}
export const lineOnFloor = (floor, line) => Math.max(onFloorAmount(floor, line[0], line[1], line[2]), onFloorAmount(floor, line[3], line[4], line[5]));
// 1 at your own height, less for the levels above and below.
export function levelAmount(floor, z) {
    if (!floor?.grid.indoor || !Number.isFinite(z)) return 1;
    return 1 - (1 - OTHER_LEVEL_AMOUNT) * Math.min(1, Math.max(0, Math.abs(z - floor.feet) - LEVEL) / (OTHER_LEVEL - LEVEL));
}
// The height a spot is reached at, for names whose own height is not known.
export const groundAt = (floor, x, y) => { const at = floor ? cellAt(floor.grid, x, y) : -1; return at < 0 ? NaN : floor.ground[at]; };
// In a dungeon, a ceiling far below can peak at your own height. A line there is only bright if you can get to
// it without going down or up a whole level first.
const onYourLevel = (floor, x, y) => { const at = floor?.grid.indoor ? cellAt(floor.grid, x, y) : -1; return at < 0 || !floor.left[at]; };
export function lineStrength(floor, line) {
    const level = Math.max(levelAmount(floor, line[2]), levelAmount(floor, line[5]));
    return lineOnFloor(floor, line) * (onYourLevel(floor, line[0], line[1]) || onYourLevel(floor, line[3], line[4]) ? level : Math.min(level, OTHER_LEVEL_AMOUNT));
}
// Whether the map has any lines near a spot. The wiki has a few mobs at places outside every room.
export function onTheMap(grid, x, y, reach = 60) {
    if (!grid?.indoor) return true;
    const cx = Math.floor((x - grid.x0) / grid.size), cy = Math.floor((y - grid.y0) / grid.size), far = Math.ceil(reach / grid.size);
    for (let dy = -far; dy <= far; dy++) for (let dx = -far; dx <= far; dx++) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < grid.width && ny < grid.height && grid.cells[ny * grid.width + nx]) return true; }
    return false;
}
// How much of a line's color is left at each strength, from another floor (nearly black) to yours.
export const FLOOR_SHADES = [.12, .22, .38, .64, 1];
export const shadeLine = (color, strength) => color.map(value => Math.round(value * FLOOR_SHADES[strength]));

// Map files are drawn for a light background: most lines are black. The same hues, light enough for a
// dark one. One color channel always ends up in between, so no line can pass for a mob's dot (see live-mobs.js).
export function lightLine(r, g, b) {
    const top = Math.max(r, g, b), low = Math.min(r, g, b), spread = top - low;
    if (top < 60 || spread < top * .12) return top > 190 ? [226, 214, 172] : top > 90 ? [146, 160, 196] : [156, 178, 210];
    const hue = top === r ? ((g - b) / spread + 6) % 6 : top === g ? (b - r) / spread + 2 : (r - g) / spread + 4, value = Math.max(200, Math.min(235, top)), floor = value * .56, sector = Math.floor(hue), part = hue - sector;
    const up = Math.round(floor + (value - floor) * part), down = Math.round(value - (value - floor) * part), v = Math.round(value), f = Math.round(floor);
    return [[v, up, f], [down, v, f], [f, v, up], [f, down, v], [up, f, v], [v, f, down]][sector % 6];
}
