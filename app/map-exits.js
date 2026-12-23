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
    const placed = [], boxes = [...blocked], near = exits.filter(exit => exit.screen.x >= 0 && exit.screen.x <= width && exit.screen.y >= 0 && exit.screen.y <= height);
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
export const exitBoxes = placed => placed.flatMap(exit => [exit.box, { x:exit.screen.x - 6, y:exit.screen.y - 7, width:12, height:14 }]);
export function drawExits(context, placed, font) {
    context.save(); context.font = font; context.textBaseline = 'middle';
    for (const { screen:{ x, y }, box, text, next } of placed) {
        context.fillStyle = '#0b1119e0'; context.strokeStyle = next ? '#ffd76a' : '#7fe3b4'; context.lineWidth = next ? 3 : 1.5;
        context.beginPath(); context.moveTo(x - 4, y + 6); context.lineTo(x - 4, y - 2); context.arc(x, y - 2, 4, Math.PI, 0); context.lineTo(x + 4, y + 6); context.closePath(); context.fill(); context.stroke();
        context.fillStyle = '#0b1119d9'; context.fillRect(box.x, box.y, box.width, box.height);
        if (next) context.strokeRect(box.x, box.y, box.width, box.height);
        context.fillStyle = next ? '#ffe9a8' : '#a5f0cd'; context.fillText(text, box.x + 4, box.y + box.height / 2 + .5);
    }
    context.restore();
}
