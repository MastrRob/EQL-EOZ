// Zone exits on the overlay map. The game's map files name them ("to_Chardok",
// "Portal_to_The_Feerrott"); here they get a doorway and a name you can always read:
// on any floor, over any mob name.
import { viewerZoneName } from './zone-identity.js';
const EXIT = /^(?:(?:portal|teleport(?:er)?) )?to (.+)$/i;
export function exitName(label) {
    const name = EXIT.exec(String(label ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim())?.[1] || '';
    return name.charAt(0).toUpperCase() + name.slice(1);
}
// "The Burning Woods" is the zone Zomm knows as "Burning Wood" or "Burning Woods".
const bare = name => String(name || '').toLowerCase().replace(/\s*\([^)]*\)/g, '').replace(/^the /, '').trim();
export function exitLeadsTo(exit, names = []) { const wanted = new Set(names.map(bare)); return [exit, viewerZoneName(exit), viewerZoneName(String(exit).replace(/\s*\([^)]*\)/g, ''))].some(name => wanted.has(bare(name))); }
export const mapExits = labels => (labels || []).flatMap(label => { const name = exitName(label.label); return name ? [{ name, x:label.x, y:label.y, z:label.z }] : []; });

const hits = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
// Every exit in view gets a name. Two marks for one doorway share one; a name that
// has no free spot around its door slides down instead of being left out.
export function placeExits(exits, { width, height, measure, line = 12, floor = null, tolerance = 25, blocked = [] }) {
    const inside = exit => exit.screen.x >= 0 && exit.screen.x <= width && exit.screen.y >= 0 && exit.screen.y <= height, placed = [], boxes = [...blocked], near = exits.filter(inside);
    for (const exit of near) {
        if (placed.some(other => other.name === exit.name && Math.hypot(other.screen.x - exit.screen.x, other.screen.y - exit.screen.y) < 40)) continue;
        const known = Number.isFinite(floor) && Number.isFinite(exit.z), way = known && exit.z > floor + tolerance ? ' ▲' : known && exit.z < floor - tolerance ? ' ▼' : '';
        const text = exit.name + way, w = Math.ceil(measure(text)) + 8, h = line + 6, { x, y } = exit.screen;
        const fit = (left, top) => ({ x:Math.max(1, Math.min(width - w - 1, left)), y:Math.max(1, Math.min(height - h - 1, top)), width:w, height:h });
        const spots = [fit(x + 9, y - h / 2), fit(x - w - 9, y - h / 2), fit(x - w / 2, y - h - 9), fit(x - w / 2, y + 9)];
        for (let step = 1; step <= 6; step++) spots.push(fit(x + 9, y - h / 2 + step * (h + 2)));
        const free = box => !boxes.some(other => hits(box, other)) && !hits(box, { x:x - 6, y:y - 7, width:12, height:14 });
        const box = spots.find(free) || spots[0];
        boxes.push(box); placed.push({ ...exit, text, box });
    }
    return placed;
}
// Exits out of view, as arrows on the map's edge pointing the way. One per zone: the nearest.
export function edgeExits(exits, { width, height, measure, line = 12, player = null, scale = 1, boxes = [], limit = 8 }) {
    const center = { x:width / 2, y:height / 2 }, from = player && player.x >= 0 && player.x <= width && player.y >= 0 && player.y <= height ? player : center, best = new Map(), placed = [], used = [...boxes];
    for (const exit of exits) {
        const { x, y } = exit.screen, seen = x >= 0 && x <= width && y >= 0 && y <= height, far = Math.hypot(x - from.x, y - from.y), old = best.get(exit.name);
        // A zone with an exit in view needs no arrow, unless the one to take is out of view.
        if (!old || (seen && !old.seen) || (seen === old.seen && far < old.far)) best.set(exit.name, { ...exit, seen, far });
    }
    for (const exit of [...best.values()].filter(row => !row.seen).sort((a, b) => Number(b.next === true) - Number(a.next === true) || a.far - b.far).slice(0, limit)) {
        const dx = exit.screen.x - from.x, dy = exit.screen.y - from.y, inset = 9, reach = Math.min(dx ? ((dx > 0 ? width - inset : inset) - from.x) / dx : Infinity, dy ? ((dy > 0 ? height - inset : inset) - from.y) / dy : Infinity);
        const tip = { x:Math.max(inset, Math.min(width - inset, from.x + dx * reach)), y:Math.max(inset, Math.min(height - inset, from.y + dy * reach)) }, text = player ? `${exit.name} ${Math.round(exit.far / scale / 10) * 10}` : exit.name, w = Math.ceil(measure(text)) + 8, h = line + 6;
        const fit = (left, top) => ({ x:Math.max(1, Math.min(width - w - 1, left)), y:Math.max(1, Math.min(height - h - 1, top)), width:w, height:h }), side = tip.x < width * .25 ? 12 : tip.x > width * .75 ? -w - 12 : -w / 2, down = tip.y < height * .15 ? 12 : tip.y > height * .85 ? -h - 12 : -h / 2;
        const flat = tip.x <= inset || tip.x >= width - inset, spots = [fit(tip.x + side, tip.y + (flat ? -h / 2 : down))]; for (let step = 1; step <= 5; step++) for (const way of [1, -1]) spots.push(flat ? fit(tip.x + side, tip.y - h / 2 + way * step * (h + 2)) : fit(tip.x + side + way * step * (w / 2 + 6), tip.y + down));
        const box = spots.find(spot => !used.some(other => hits(spot, other))); if (!box) continue;
        used.push(box); placed.push({ ...exit, text, box, tip, angle:Math.atan2(dy, dx), edge:true });
    }
    return placed;
}
export const exitBoxes = placed => placed.flatMap(exit => exit.edge ? [exit.box, { x:exit.tip.x - 8, y:exit.tip.y - 8, width:16, height:16 }] : [exit.box, { x:exit.screen.x - 6, y:exit.screen.y - 7, width:12, height:14 }]);
export function drawExits(context, placed, font) {
    context.save(); context.font = font; context.textBaseline = 'middle';
    for (const { screen:{ x, y }, box, text, next, edge, tip, angle } of placed) {
        context.fillStyle = '#0b1119e0'; context.strokeStyle = next ? '#ffd76a' : '#7fe3b4'; context.lineWidth = next ? 3 : 1.5;
        if (edge) { context.save(); context.translate(tip.x, tip.y); context.rotate(angle); context.fillStyle = next ? '#ffd76a' : '#7fe3b4'; context.beginPath(); context.moveTo(8, 0); context.lineTo(-5, -6); context.lineTo(-2, 0); context.lineTo(-5, 6); context.closePath(); context.fill(); context.restore(); }
        else { context.beginPath(); context.moveTo(x - 4, y + 6); context.lineTo(x - 4, y - 2); context.arc(x, y - 2, 4, Math.PI, 0); context.lineTo(x + 4, y + 6); context.closePath(); context.fill(); context.stroke(); }
        context.fillStyle = '#0b1119d9'; context.fillRect(box.x, box.y, box.width, box.height);
        if (next) context.strokeRect(box.x, box.y, box.width, box.height);
        context.fillStyle = next ? '#ffe9a8' : '#a5f0cd'; context.fillText(text, box.x + 4, box.y + box.height / 2 + .5);
    }
    context.restore();
}
