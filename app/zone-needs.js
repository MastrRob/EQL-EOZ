// "What you need here": everything in this zone that something you are working on wants,
// gathered from the lists that already know it. One row per mob.
import { goalKey } from './goal-key.js';
const KINDS = { epic:0, key:0, quest:1, star:2, collection:3, watch:4, hunter:5 };
/** entries: [{ name, gives, why, kind }] already limited to this zone. */
export function zoneNeeds(entries = [], { limit = 60 } = {}) {
    const mobs = new Map();
    for (const entry of entries) {
        const key = goalKey(entry?.name); if (!key) continue;
        const row = mobs.get(key) || { key, name:entry.name, rank:9, gives:[] }; mobs.set(key, row);
        row.rank = Math.min(row.rank, KINDS[entry.kind] ?? 9);
        const what = entry.gives || '', old = row.gives.find(give => goalKey(give.what) === goalKey(what));
        if (old) { if (entry.why && !old.why.includes(entry.why)) old.why.push(entry.why); } else row.gives.push({ what, why:entry.why ? [entry.why] : [], kind:entry.kind });
    }
    return [...mobs.values()].sort((a, b) => a.rank - b.rank || b.gives.length - a.gives.length || a.name.localeCompare(b.name)).slice(0, limit);
}
const WORDS = { watch:'on your watch list', hunter:'Hunter achievement' };
export const needText = give => give.what ? `${give.what}${give.why.length ? ` (${give.why.join(', ')})` : ''}` : WORDS[give.kind] || give.why.join(', ');
// Small enough for the overlay's one snapshot a second.
export function overlayNeeds(rows, isUp = () => false, limit = 30) {
    const wanted = rows.filter(row => row.rank < KINDS.hunter).slice(0, limit).map(row => ({ name:String(row.name).slice(0, 80), up:isUp(row.name) === true, gives:row.gives.filter(give => give.kind !== 'hunter').slice(0, 4).map(give => needText(give).slice(0, 120)), more:Math.max(0, row.gives.filter(give => give.kind !== 'hunter').length - 4) }));
    // Named mobs that only count for the Hunter achievement share one row.
    const named = rows.filter(row => row.rank >= KINDS.hunter), up = named.filter(row => isUp(row.name));
    if (named.length) wanted.push({ name:`${named.length} named left for Hunter`, up:up.length > 0, gives:[[...up, ...named.filter(row => !up.includes(row))].slice(0, 6).map(row => row.name).join(', ').slice(0, 200)], more:Math.max(0, named.length - 6) });
    return wanted;
}
