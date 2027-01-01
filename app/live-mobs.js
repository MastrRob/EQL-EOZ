// Live mobs for the map, read off the screen.
//
// The game's own map draws every mob you can track as a colored dot, and its tracking
// window lists their names. The desktop side sends small color-coded copies of those two
// windows; everything here works out where the dots are in the zone and which name
// belongs to which dot. A name you hover over in game is exact; the rest are matched by
// color and distance and marked as a guess. Nothing here touches the game.
import { LIST, MAP } from './live-mobs-letters.js';

export const COLORS = { 1:'red', 2:'yellow', 3:'white', 4:'blue', 5:'lightblue', 6:'green', 7:'gray' };
const DARK = 10, MARGIN = 6;

// The same rule the desktop side uses to sort a dot of color into a number.
export function colorClass(r, g, b) {
    const top = Math.max(r, g, b);
    if (top < 8) return DARK;
    if (top <= 110) return 0;
    const high = value => value >= top * .8, low = value => value <= top * .45;
    if (high(r) && high(g) && high(b)) return top < 170 ? 7 : 3;
    if (high(r) && low(g) && low(b)) return 1;
    if (high(r) && high(g) && low(b)) return 2;
    if (high(b) && low(r) && low(g)) return 4;
    if (high(g) && high(b) && low(r)) return 5;
    if (high(g) && low(r) && low(b)) return 6;
    return 9;
}
// Runs of (color, length) back to one number per dot.
export function unpackRuns(width, height, bytes) {
    const cells = new Uint8Array(width * height); let at = 0;
    for (let i = 0; i + 1 < bytes.length && at < cells.length; i += 2) { const end = Math.min(cells.length, at + bytes[i + 1] + 1); if (bytes[i]) cells.fill(bytes[i], at, end); at = end; }
    return at === cells.length ? { width, height, cells } : null;
}

// ---- the map picture -----------------------------------------------------------
function solveCircle(points) {
    // Least squares: x²+y² = 2ax + 2by + c
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sz = 0, sxz = 0, syz = 0; const n = points.length;
    for (const [x, y] of points) { const z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sz += z; sxz += x * z; syz += y * z; }
    const m = [[sxx, sxy, sx, sxz], [sxy, syy, sy, syz], [sx, sy, n, sz]];
    for (let i = 0; i < 3; i++) {
        let pivot = i; for (let j = i + 1; j < 3; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j;
        [m[i], m[pivot]] = [m[pivot], m[i]]; if (Math.abs(m[i][i]) < 1e-9) return null;
        for (let j = 0; j < 3; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let k = i; k < 4; k++) m[j][k] -= f * m[i][k]; }
    }
    const x = m[0][3] / m[0][0] / 2, y = m[1][3] / m[1][1] / 2, c = m[2][3] / m[2][2], square = c + x * x + y * y;
    return square > 0 ? { x, y, r:Math.sqrt(square) } : null;
}
const onCircle = (points, circle, slack = 1.3) => points.filter(([x, y]) => Math.abs(Math.hypot(x - circle.x, y - circle.y) - circle.r) < slack);
// The green range circle; its middle is you, even when the map has been dragged.
export function findRing(image, previous = null) {
    const { width, height, cells } = image, points = [];
    for (let y = MARGIN; y < height - MARGIN; y++) for (let x = MARGIN; x < width - MARGIN; x++) if (cells[y * width + x] === 6) points.push([x, y]);
    if (points.length < 60) return null;
    const need = Math.max(60, points.length * .35), settle = guess => { let circle = guess; for (let i = 0; i < 3; i++) { const near = onCircle(points, circle, i ? 1.3 : 2.5); if (near.length < need) return null; circle = solveCircle(near) || circle; } return { ...circle, hits:onCircle(points, circle).length }; };
    if (previous) { const kept = settle(previous); if (kept) return kept; }
    let best = null, seed = 7; const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
        const circle = solveCircle([0, 0, 0].map(() => points[Math.floor(random() * points.length)]));
        if (!circle || circle.r < 25 || circle.r > 4000) continue;
        const hits = onCircle(points, circle).length;
        if (!best || hits > best.hits) best = { ...circle, hits };
    }
    return best && settle(best);
}
// Joined dots of one color.
function blobs(image, wanted) {
    const { width, height, cells } = image, seen = new Uint8Array(cells.length), found = [];
    for (let y = MARGIN; y < height - MARGIN; y++) for (let x = MARGIN; x < width - MARGIN; x++) {
        const start = y * width + x; if (cells[start] !== wanted || seen[start]) continue;
        const stack = [start], list = []; seen[start] = 1; let left = x, right = x, top = y, bottom = y;
        while (stack.length) {
            const at = stack.pop(), cx = at % width, cy = (at - cx) / width; list.push(at);
            left = Math.min(left, cx); right = Math.max(right, cx); top = Math.min(top, cy); bottom = Math.max(bottom, cy);
            for (const next of [at - 1, at + 1, at - width, at + width]) if (cells[next] === wanted && !seen[next]) { seen[next] = 1; stack.push(next); }
        }
        found.push({ list, x:list.reduce((sum, at) => sum + at % width, 0) / list.length, y:list.reduce((sum, at) => sum + Math.floor(at / width), 0) / list.length, w:right - left + 1, h:bottom - top + 1 });
    }
    return found;
}
export function findArrow(image, near = null) {
    const all = blobs(image, 2).filter(blob => blob.list.length >= 75 && blob.w >= 11 && blob.h >= 11 && blob.w <= 34 && blob.h <= 34);
    const far = blob => near ? Math.hypot(blob.x - near.x, blob.y - near.y) : -blob.list.length;
    const arrow = all.sort((a, b) => far(a) - far(b))[0];
    return arrow && (!near || far(arrow) < 14) ? arrow : null;
}
// Every mob dot is the same little diamond.
const DIAMOND = ['..#..', '.###.', '#####', '#####', '.###.', '..#..'].flatMap((row, y) => [...row].flatMap((cell, x) => cell === '#' ? [[x - 2, y - 2]] : []));
export function findDots(image, arrow = null) {
    const { width, height } = image, cells = Uint8Array.from(image.cells), dots = [];
    if (arrow) for (const at of arrow.list) cells[at] = 0;
    for (const color of [1, 2, 3, 4, 5, 6, 7]) {
        const hits = [];
        for (let y = 3; y < height - 4; y++) for (let x = 3; x < width - 3; x++) {
            if (cells[y * width + x] !== color) continue;
            let same = 0, other = 0;
            for (const [dx, dy] of DIAMOND) { const cell = cells[(y + dy) * width + x + dx]; if (cell === color) same++; else if (cell && cell !== DARK && cell !== 9) other++; }
            // White and gray are also line colors; a real dot stands clear of its own color.
            if (same >= 15 && (color === 3 || color === 7)) { let touching = 0; for (let dy = -3; dy <= 4; dy++) for (let dx = -3; dx <= 3; dx++) if ((dx === -3 || dx === 3 || dy === -3 || dy === 4 || (Math.abs(dx) === 2 && (dy < 0 || dy > 1))) && cells[(y + dy) * width + x + dx] === color) touching++; if (touching > (color === 7 ? 1 : 2) || (color === 7 && same < 17)) continue; }
            // Another dot drawn on top may hide part of one; stray lines may not stand in for it.
            if (same >= (color === 3 || color === 7 || color === 6 ? 16 : 15) || (same >= 11 && same + other >= DIAMOND.length)) hits.push({ x, y, same });
        }
        hits.sort((a, b) => b.same - a.same);
        const claimed = new Set();
        for (const hit of hits) {
            const mine = DIAMOND.map(([dx, dy]) => (hit.y + dy) * width + hit.x + dx).filter(at => cells[at] === color);
            if (mine.filter(at => !claimed.has(at)).length < 8) continue;
            for (const at of mine) claimed.add(at);
            dots.push({ x:hit.x, y:hit.y + .5, color, cells:mine });
        }
    }
    return dots;
}
// The black line around the map window. The picture can reach a little past it, into the game view.
export function mapFrame(image) {
    const { width, height, cells } = image, reach = 28, dark = (x, y) => cells[y * width + x] === DARK;
    const column = x => { let count = 0; for (let y = 0; y < height; y++) if (dark(x, y)) count++; return count > height * .8; }, row = y => { let count = 0; for (let x = 0; x < width; x++) if (dark(x, y)) count++; return count > width * .8; };
    const last = (from, step, test) => { let found = -1; for (let i = 0; i < reach; i++) if (test(from + i * step)) found = from + i * step; return found; };
    const right = last(width - 1, -1, column), bottom = last(height - 1, -1, row);
    return { left:last(0, 1, column), top:last(0, 1, row), right:right < 0 ? width : right, bottom:bottom < 0 ? height : bottom };
}
// Big floating combat text beside the map can look like dots of the same color. Every mob you can track is
// inside the range circle and inside the map's own frame, so anything else is not a mob.
export function realDots(dots, image, ring = null) {
    const frame = mapFrame(image);
    return dots.filter(dot => dot.x > frame.left && dot.x < frame.right && dot.y > frame.top && dot.y < frame.bottom && (!ring || Math.hypot(dot.x - ring.x, dot.y - ring.y) <= ring.r + 6));
}
// The game draws only the walls near your height (its height filter), so in a zone with floors above
// each other the rest of the map file would never line up.
const FLOOR = 60;
export const floorLines = (lines, z) => Number.isFinite(z) ? lines.filter(line => Math.max(line[2], line[5]) >= z - FLOOR && Math.min(line[2], line[5]) <= z + FLOOR) : lines;
export function fitMap(image, middle, me, lines) {
    if (!lines.length) return null;
    const near = floorLines(lines, me.z), floor = near.length && near.length < lines.length ? mapScale(image, middle, me, near) : null;
    if (floor?.score < 1) return floor;
    const all = mapScale(image, middle, me, lines);
    return !all || floor?.score < all.score ? floor : all;
}
// How many zone units one dot of the picture covers, by laying the zone's own map lines
// over the picture and taking the size where the walls line up. `lines` are map-file
// coordinates; `me` is your place in the same coordinates.
export function mapScale(image, middle, me, lines, { low = .6, high = 14 } = {}) {
    const { width, height, cells } = image, far = 5, away = new Float32Array(width * height).fill(far);
    for (let y = MARGIN + 2; y < height - MARGIN - 2; y++) for (let x = MARGIN + 2; x < width - MARGIN - 2; x++) { const cell = cells[y * width + x]; if (cell === DARK || cell === 9 || cell === 7 || cell === 3) away[y * width + x] = 0; }
    for (let y = 1; y < height; y++) for (let x = 1; x < width - 1; x++) { const at = y * width + x; away[at] = Math.min(away[at], away[at - 1] + 1, away[at - width] + 1, away[at - width - 1] + 1.4, away[at - width + 1] + 1.4); }
    for (let y = height - 2; y >= 0; y--) for (let x = width - 2; x > 0; x--) { const at = y * width + x; away[at] = Math.min(away[at], away[at + 1] + 1, away[at + width] + 1, away[at + width + 1] + 1.4, away[at + width - 1] + 1.4); }
    const points = [];
    for (const line of lines) { const length = Math.hypot(line[3] - line[0], line[4] - line[1]), steps = Math.max(1, Math.min(60, Math.round(length / 10))); for (let i = 0; i <= steps; i++) points.push([line[0] + (line[3] - line[0]) * i / steps - me.x, line[1] + (line[4] - line[1]) * i / steps - me.y]); }
    const stride = Math.max(1, points.length / 6000), sample = []; for (let i = 0; i < points.length; i += stride) sample.push(points[Math.floor(i)]);
    const score = units => {
        let total = 0, count = 0;
        for (const [px, py] of sample) { const x = Math.round(middle.x + px / units), y = Math.round(middle.y + py / units); if (x < MARGIN + 3 || y < MARGIN + 3 || x >= width - MARGIN - 3 || y >= height - MARGIN - 3) continue; total += away[y * width + x]; count++; }
        return count < 120 ? null : { units, score:total / count, count };
    };
    const tries = []; for (let units = low; units <= high; units *= 1.006) { const result = score(units); if (result) tries.push(result); }
    if (tries.length < 30) return null;
    const usual = [...tries].sort((a, b) => a.score - b.score)[tries.length >> 1].score;
    let best = tries.reduce((a, b) => b.score < a.score ? b : a);
    for (let units = best.units * .994; units <= best.units * 1.006; units *= 1.0008) { const result = score(units); if (result && result.score < best.score) best = result; }
    return best.score < usual * .5 && best.score < 1.6 ? { units:best.units, score:best.score, usual } : null;
}

// ---- lettering -------------------------------------------------------------------
const prepared = (set, space) => {
    const letters = Object.entries(set).map(([character, rows]) => ({ character, rows:rows.map(row => [...row].map(Number)) }));
    return { space, height:letters[0].rows.length, letters:letters.map(({ character, rows }) => ({ character, width:rows[0].length - (set === LIST ? 1 : 2), tail:rows.flatMap((row, y) => row[row.length - (set === LIST ? 1 : 2)] > 4 ? [y] : []), on:rows.map(row => row.map(value => -Math.log(Math.max(.04, Math.min(.96, value / 9))))), off:rows.map(row => row.map(value => -Math.log(1 - Math.max(.04, Math.min(.96, value / 9))))) })) };
};
const indexed = font => Object.assign(font, { byName:Object.fromEntries(font.letters.map(letter => [letter.character, letter])), widths:Object.fromEntries(font.letters.map(letter => [letter.character, letter.width])) });
const LIST_FONT = indexed(prepared(LIST, 3)), MAP_FONT = indexed(prepared(MAP, 3)), BLANK_ON = -Math.log(.03), BLANK_OFF = -Math.log(.97);
// The likeliest spelling of one line of dots that starts at x0. `lit(x, y)` says whether
// a dot is on, y = 0 being one row above the capitals.
function spell(lit, x0, end, font) {
    const columns = end - x0 + 2, grid = Array.from({ length:font.height }, (_, y) => Uint8Array.from({ length:columns + 12 }, (_, x) => lit(x0 + x, y) ? 1 : 0));
    const cost = new Float64Array(columns + 12).fill(Infinity), from = new Array(columns + 12); cost[0] = 0;
    const blank = Array.from({ length:columns + 12 }, (_, x) => { let sum = 0; for (let y = 0; y < font.height; y++) sum += grid[y][x] ? BLANK_ON : BLANK_OFF; return sum; });
    for (let x = 0; x < columns; x++) {
        if (cost[x] === Infinity) continue;
        let gap = cost[x]; for (let i = 0; i < font.space; i++) gap += blank[x + i];
        if (from[x]?.character !== ' ' && gap < cost[x + font.space]) { cost[x + font.space] = gap; from[x + font.space] = { character:' ', x }; }
        for (const letter of font.letters) {
            const next = x + letter.width; if (next > columns + 1) continue;
            let sum = cost[x] + .35;
            for (let y = 0; y < font.height; y++) { const row = grid[y], on = letter.on[y], off = letter.off[y]; for (let i = 0; i < letter.width; i++) sum += row[x + i] ? on[i] : off[i]; }
            // Strokes that reach into the next letter's space (t and f) tell t from l.
            for (const y of letter.tail) sum += grid[y][next] ? -2.6 : 2.6;
            if (sum < cost[next]) { cost[next] = sum; from[next] = { character:letter.character, x }; }
        }
    }
    let best = -1; for (let x = Math.max(1, columns - 1); x <= columns + 1; x++) if (cost[x] < Infinity && (best < 0 || cost[x] < cost[best])) best = x;
    if (best < 0) return null;
    let text = ''; for (let x = best; x > 0; x = from[x].x) text = from[x].character + text;
    // Capital i and small L are the same stroke in this font.
    text = text.replace(/(?<=[A-Za-z`'])I/g, 'l');
    text = text.replace(/(^|[ -])l(?=[b-df-hj-np-tv-xz])/g, '$1I');
    return { text:text.trim(), cost:cost[best] / (best * font.height) };
}
const lettersWidth = (name, font) => [...name].reduce((sum, character) => sum + (font.widths[character] ?? font.space), 0);
// How badly a name fits the dots when its letters are laid out from x0 (0 is perfect).
function fits(lit, x0, name, font) {
    let x = x0, sum = 0;
    for (const character of name) {
        const letter = font.byName[character], width = letter?.width || font.space;
        for (let y = 0; y < font.height; y++) for (let i = 0; i < width; i++) sum += lit(x + i, y) ? letter ? letter.on[y][i] : BLANK_ON : letter ? letter.off[y][i] : BLANK_OFF;
        x += width;
    }
    return sum / Math.max(1, (x - x0) * font.height);
}
const plain = name => String(name || '').toLowerCase().replace(/['’‘`]/g, '').replace(/[_\s]+/g, ' ').trim();
export const mobKey = plain;
function distance(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let row = Array.from({ length:b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (Math.min(...next) > limit) return limit + 1; row = next; }
    return row[b.length];
}
// The known name a reading most likely is, or '' when none is close.
export function nearestName(text, names, slack = .2) {
    const key = plain(text), limit = Math.max(1, Math.floor(key.length * slack)); let best = '', score = limit + 1, tie = false;
    for (const name of names) { const d = distance(key, plain(name), limit); if (d < score) { best = name; score = d; tie = false; } else if (d === score && d && plain(name) !== plain(best)) tie = true; }
    return score <= limit && !tie ? best : '';
}
// One name per line of the tracking window, top to bottom, with its color.
export function readList(image, names = [], cache = new Map()) {
    const { width, height, cells } = image, step = 15, ink = new Uint16Array(height);
    const right = width - 22; // the scroll bar
    const lit = (x, y) => x >= 0 && y >= 0 && x < right && y < height && cells[y * width + x] > 0 && cells[y * width + x] !== DARK;
    for (let y = 0; y < height; y++) for (let x = 0; x < right; x++) if (lit(x, y)) ink[y]++;
    let phase = 0, least = Infinity;
    for (let p = 0; p < step; p++) { let sum = 0; for (let y = p; y < height; y += step) sum += ink[y] + (ink[y + 1] || 0) + (ink[y + 2] || 0) + (ink[y + 3] || 0); if (sum < least) { least = sum; phase = p; } }
    // Four empty rows part one line from the next.
    const starts = new Map(), lines = [];
    for (let top = phase + 4 - step; top + 12 <= height; top += step) {
        if (top < 0) continue;
        let left = right, end = -1; const counts = new Array(11).fill(0);
        for (let y = top - 1; y < top + 12; y++) for (let x = 0; x < right; x++) if (lit(x, y)) { left = Math.min(left, x); end = Math.max(end, x); counts[cells[y * width + x]]++; }
        if (end < 0) { lines.push(null); continue; }
        starts.set(left, (starts.get(left) || 0) + 1); lines.push({ top, left, end, counts });
    }
    const edge = [...starts].sort((a, b) => b[1] - a[1])[0]?.[0]; if (edge === undefined) return [];
    const result = [];
    for (const line of lines) {
        if (!line || line.end - edge < 12) continue;
        let bits = ''; for (let y = 0; y < 13; y++) { let value = 0; for (let x = edge - 1; x <= line.end; x++) { value = value * 2 + (lit(x, line.top - 1 + y) ? 1 : 0); if ((x - edge + 2) % 26 === 0) { bits += value.toString(36) + '.'; value = 0; } } bits += value.toString(36) + '/'; }
        let read = cache.get(bits);
        if (read === undefined) { read = [edge - 1, edge].map(x => spell((px, y) => lit(px, line.top - 1 + y), x, line.end, LIST_FONT)).filter(Boolean).sort((a, b) => a.cost - b.cost)[0] || null; if (cache.size > 3000) cache.clear(); cache.set(bits, read); }
        const { 3:white, 7:gray } = line.counts, ranked = [1, 2, 4, 5, 6].map(color => [color, line.counts[color]]).concat([[white * 2 > gray ? 3 : 7, white + gray]]).sort((a, b) => b[1] - a[1]);
        if (!read || read.cost > .2) { result.push({ name:'', color:ranked[0][0], y:line.top }); continue; }
        const text = read.text.replace(/^[^A-Za-z]+/, ''), known = nearestName(text, names);
        // Keep the game's own capitals when only those differ.
        result.push({ name:known && plain(known) !== plain(text) ? known : text, known:Boolean(known), color:ranked[0][0], y:line.top });
    }
    return result;
}
// The name the game shows beside the mouse while it rests on a dot.
export function readHover(image, dots, cursor, names = []) {
    if (!cursor) return null;
    const dot = dots.map(entry => ({ entry, far:Math.hypot(entry.x - cursor.x, entry.y - cursor.y) })).sort((a, b) => a.far - b.far)[0];
    if (!dot || dot.far > 9) return null;
    const { width, height, cells } = image, hidden = new Set(dots.flatMap(entry => entry.cells)), color = dot.entry.color;
    const lit = (x, y) => x >= 0 && y >= 0 && x < width && y < height && cells[y * width + x] === color && !hidden.has(y * width + x);
    // Score each known name against the picture rather than spelling the letters out:
    // the lettering is tiny, but a zone has only so many names.
    const wanted = names.map(name => ({ name, width:lettersWidth(name, MAP_FONT) })), scores = new Map();
    for (let top = Math.max(1, Math.round(dot.entry.y) - 26); top < dot.entry.y + 26 && top + 9 < height; top++) {
        let left = width, end = -1, count = 0;
        for (let y = top; y < top + 7; y++) for (let x = Math.max(0, dot.entry.x - 170); x < Math.min(width, dot.entry.x + 190); x++) if (lit(x, y)) { left = Math.min(left, x); end = Math.max(end, x); count++; }
        if (count < 30 || end - left < 20) continue;
        // The name is one run of letters; a wide gap means something else on the map.
        const inked = x => { for (let y = top; y < top + 9; y++) if (lit(x, y)) return true; return false; }, runs = []; let run = null, gap = 0;
        for (let x = left; x <= end; x++) { if (inked(x)) { if (!run || gap > 7) runs.push(run = { left:x, end:x }); run.end = x; gap = 0; } else gap++; }
        run = runs.sort((a, b) => (b.end - b.left) - (a.end - a.left))[0]; if (run.end - run.left < 20) continue;
        for (const { name, width:wide } of wanted) {
            if (Math.abs(wide - (run.end - run.left + 1)) > 4) continue;
            for (const x of [run.left - 1, run.left]) { const cost = fits((px, y) => lit(px, top - 1 + y), x, name, MAP_FONT); if (cost < (scores.get(name) ?? Infinity)) scores.set(name, cost); }
        }
    }
    // The same name spelled with other capitals is not a rival.
    const ranked = [...scores].sort((a, b) => a[1] - b[1]), first = ranked[0], second = ranked.find(entry => plain(entry[0]) !== plain(first[0]));
    return { dot:dot.entry, name:first && first[1] < .42 && (!second || second[1] - first[1] > .02) ? first[0] : '', scores:[first, second] };
}

// ---- which name belongs to which dot ------------------------------------------------
// Both run nearest first, so line the two color sequences up, allowing for a dot hidden
// under another and for the odd pair in the wrong order.
export function pairByDistance(list, dots) {
    const n = Math.min(list.length, 90), m = Math.min(dots.length, n + 25), cost = Array.from({ length:n + 1 }, () => new Float64Array(m + 1)), step = Array.from({ length:n + 1 }, () => new Uint8Array(m + 1));
    for (let i = 1; i <= n; i++) { cost[i][0] = i; step[i][0] = 1; } for (let j = 1; j <= m; j++) { cost[0][j] = j; step[0][j] = 2; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
        const same = list[i - 1].color === dots[j - 1].color ? cost[i - 1][j - 1] : Infinity, skipName = cost[i - 1][j] + 1, skipDot = cost[i][j - 1] + 1;
        cost[i][j] = Math.min(same, skipName, skipDot); step[i][j] = cost[i][j] === same ? 0 : cost[i][j] === skipName ? 1 : 2;
    }
    // The list stops where the window ends, so dots past its last name are free.
    let j = 0; for (let k = 1; k <= m; k++) if (cost[n][k] <= cost[n][j]) j = k;
    let i = n; const pairs = [], left = { names:[], dots:dots.slice(j).map((_, k) => j + k) };
    while (i > 0 || j > 0) { const move = i > 0 && j > 0 ? step[i][j] : i > 0 ? 1 : 2; if (move === 0) pairs.push([--i, --j]); else if (move === 1) left.names.push(--i); else left.dots.push(--j); }
    for (const at of left.names.sort((a, b) => a - b)) { const found = left.dots.filter(k => dots[k].color === list[at].color && Math.abs(k - at) <= 8).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0]; if (found !== undefined) { pairs.push([at, found]); left.dots.splice(left.dots.indexOf(found), 1); } }
    return pairs;
}

const STALE_MS = 6000, FORGET_MS = 4000;
export class LiveMobs {
    constructor({ now = Date.now } = {}) { this.now = now; this.cache = new Map(); this.reset(); this.reach = 0; }
    reset() { this.ring = null; this.scale = null; this.mobs = []; this.list = []; this.listAt = 0; this.at = 0; this.scope = ''; this.status = 'looking'; this.nextId = 1; }
    // map/list: unpacked pictures (or null; list may be 'same' when it has not changed). me/lines: map-file coordinates. spots: known
    // spawn points [{ name, x, y }] in the same coordinates.
    consume({ map = null, list = null, cursor = null, sorted = true } = {}, { zone = '', me = null, lines = [], names = [], spots = [] } = {}) {
        const at = this.now();
        if (zone !== this.scope) { const reach = this.reach; this.reset(); this.reach = reach; this.scope = zone; }
        if (list === 'same') { if (this.list.length) this.listAt = at; }
        else if (list) { const rows = readList(list, names, this.cache); if (rows.some(row => row.name)) { this.list = rows; this.listAt = at; } else if (at - this.listAt > STALE_MS) this.list = []; }
        else if (list === null && at - this.listAt > STALE_MS) this.list = [];
        if (!map) { this.status = 'no-map'; this.expire(at); return this; }
        const ring = findRing(map, this.ring); this.ring = ring;
        const arrow = findArrow(map, ring), middle = ring || arrow;
        if (!middle) { this.status = 'no-map'; this.expire(at); return this; }
        if (!me) { this.status = 'no-position'; this.expire(at); return this; }
        const view = JSON.stringify([zone, map.width, map.height, ring ? Math.round(ring.r) : 0, lines.length]);
        if (!this.scale || this.scale.view !== view || (!this.scale.sure && at - this.scale.at > 3000) || (!ring && at - this.scale.at > 5000)) {
            const fit = fitMap(map, middle, me, lines);
            if (fit && ring) this.reach = fit.units * ring.r;
            // The circle is always your tracking range, so once measured it gives the scale
            // even where a zone has no map lines to lay over the picture.
            const units = fit?.units || (ring && this.reach ? this.reach / ring.r : this.scale?.view === view ? this.scale.units : 0);
            this.scale = units ? { units, view, sure:Boolean(fit), at } : null;
        }
        if (!this.scale) { this.status = 'no-scale'; this.expire(at); return this; }
        const units = this.scale.units, dots = realDots(findDots(map, arrow), map, ring);
        const seen = dots.map(dot => ({ dot, color:dot.color, x:me.x + (dot.x - middle.x) * units, y:me.y + (dot.y - middle.y) * units, far:Math.hypot(dot.x - middle.x, dot.y - middle.y) * units })).sort((a, b) => a.far - b.far);
        this.follow(seen, at, units);
        const hover = readHover(map, dots, cursor, [...new Set([...this.list.map(row => row.name).filter(Boolean), ...names, ...names.filter(name => /^An? /.test(name)).map(name => name[0].toLowerCase() + name.slice(1))])]);
        if (hover?.name) { const entry = seen.find(item => item.dot === hover.dot); if (entry?.mob) Object.assign(entry.mob, { name:hover.name, sure:true }); }
        this.name(seen, spots, sorted, at);
        this.me = me; this.at = at; this.status = 'reading';
        return this;
    }
    // Keep each dot's identity from one look to the next.
    follow(seen, at, units) {
        const room = Math.max(30, units * 8), free = new Set(this.mobs), pairs = [];
        for (const item of seen) for (const mob of this.mobs) { if (mob.color !== item.color) continue; const d = Math.hypot(mob.x - item.x, mob.y - item.y); if (d <= room) pairs.push([d, item, mob]); }
        for (const [, item, mob] of pairs.sort((a, b) => a[0] - b[0])) if (!item.mob && free.has(mob)) { item.mob = mob; free.delete(mob); }
        for (const item of seen) { if (!item.mob) { item.mob = { id:this.nextId++, votes:new Map(), name:'', sure:false, since:at }; this.mobs.push(item.mob); } Object.assign(item.mob, { x:item.x, y:item.y, color:item.color, far:item.far, seenAt:at }); }
        this.expire(at);
    }
    expire(at) { this.mobs = this.mobs.filter(mob => at - mob.seenAt < FORGET_MS); }
    name(seen, spots, sorted, at) {
        if (!this.list.length || at - this.listAt > STALE_MS) return;
        const rows = this.list, takenRows = new Set(), taken = new Set(), votes = [];
        const vote = (item, name, weight) => votes.push([item, name, weight]);
        // A name you confirmed uses up one matching row.
        for (const item of seen) if (item.mob.sure) { const row = rows.findIndex((entry, i) => !takenRows.has(i) && plain(entry.name) === plain(item.mob.name)); if (row >= 0) takenRows.add(row); taken.add(item); }
        // A named mob standing near its usual spot, in the right color, is a safe match.
        rows.forEach((row, i) => {
            if (!row.name || takenRows.has(i) || rows.filter(entry => plain(entry.name) === plain(row.name)).length > 1) return;
            const known = spots.filter(spot => plain(spot.name) === plain(row.name)); if (!known.length) return;
            const near = seen.filter(item => !taken.has(item) && item.color === row.color).map(item => ({ item, d:Math.min(...known.map(spot => Math.hypot(spot.x - item.x, spot.y - item.y))) })).sort((a, b) => a.d - b.d);
            if (near[0] && near[0].d <= 40) { takenRows.add(i); taken.add(near[0].item); vote(near[0].item, row.name, 4); }
        });
        if (sorted) { const openRows = rows.filter((_, i) => !takenRows.has(i)), open = seen.filter(item => !taken.has(item)); for (const [i, j] of pairByDistance(openRows, open)) if (openRows[i].name) vote(open[j], openRows[i].name, 1); }
        for (const [item, name, weight] of votes) {
            const mob = item.mob; for (const [key, value] of mob.votes) mob.votes.set(key, value * .9);
            mob.votes.set(name, (mob.votes.get(name) || 0) + weight);
            mob.name = [...mob.votes].sort((a, b) => b[1] - a[1])[0][0]; mob.firm = weight > 1 && mob.name === name;
        }
    }
    reading() { return this.status === 'reading' && this.now() - this.at < STALE_MS; }
    listReading() { return this.list.length > 0 && this.now() - this.listAt < STALE_MS; }
    // Is this mob on the tracking list right now? null when that can't be told.
    onTrack(name) { return this.listReading() ? this.list.some(row => plain(row.name) === plain(name)) : null; }
    // How far out the visible part of the list reaches.
    listedOut() { const rows = this.list.filter(row => row.name).length; return rows ? this.mobs.map(mob => mob.far).sort((a, b) => a - b)[Math.min(rows, this.mobs.length) - 1] || 0 : 0; }
}
