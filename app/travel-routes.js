// Getting from one zone to another: walking, boats and translocators, portals, and every
// port spell in the game's own spell file. No screen here; see travel-view.js.
import { zoneLinks } from './zone-links.js';
// Kunark is the newest land. Velious and later are in the files but not open.
const CLOSED = new Set(['Cobalt Scar', 'Crystal Caverns', 'Dragon Necropolis', 'Eastern Wastes', 'Iceclad Ocean', 'Icewell Keep', 'Kael Drakkal', 'Plane of Growth', 'Plane of Mischief', "Siren's Grotto", "Sleeper's Tomb", 'Skyshrine', 'Temple of Veeshan', 'The Great Divide', 'Thurgadin', 'Tower of Frozen Shadow', "Velketor's Labyrinth", 'Wakening Land', 'Western Wastes']);
// Legends has one Cabilis.
const MERGED = { 'East Cabilis':'Cabilis', 'West Cabilis':'Cabilis' };
export const travelZone = name => MERGED[name] || name;
// Where the wiki's connection list differs from the maps the game ships.
const WRONG = new Set(['West Commonlands|New Sebilis Expedition', 'South Ro|Timorous Deep']);
const EXTRA = [['North Ro', 'New Sebilis Expedition', 'land'], ['Oasis of Marr', 'Timorous Deep', 'water'], ['Field of Bone', 'Timorous Deep', 'water'], ['South Qeynos', 'East Freeport', 'water'],
    ['Timorous Deep', 'Grobb', 'portal', true], ['Nektulos Forest', 'Lake Nerius', 'land'], ['Lake Nerius', 'Nektropos Castle', 'land']];
export const LINKS = [...new Map([...zoneLinks.filter(([a, b]) => !WRONG.has(`${a}|${b}`) && !CLOSED.has(a) && !CLOSED.has(b)), ...EXTRA]
    .map(([a, b, type, oneWay]) => [travelZone(a), travelZone(b), type, oneWay === true]).filter(([a, b]) => a !== b).map(link => [[link[0], link[1]].sort().join('|') + (link[3] ? link[0] : ''), link])).values()];
export const ZONES = [...new Set(LINKS.flatMap(([a, b]) => [a, b]))].sort();
const NEXT = new Map(ZONES.map(zone => [zone, []]));
for (const [a, b, type, oneWay] of LINKS) { NEXT.get(a).push({ to:b, type }); if (!oneWay) NEXT.get(b).push({ to:a, type }); }
const COST = { land:10, portal:8, teleport:8, water:15 };

// The quickest way there. Ports only make sense first: they start from anywhere.
// risk: extra cost for a zone you would pass through, so a dangerous shortcut loses to a longer safe way.
export function findRoute(from, to, ports = [], risk = () => 0) {
    if (!NEXT.has(from) || !NEXT.has(to)) return null;
    const best = new Map([[from, { cost:0, legs:[] }]]), open = new Set([from]), done = new Set();
    while (open.size) {
        const zone = [...open].reduce((a, b) => best.get(b).cost < best.get(a).cost ? b : a), here = best.get(zone);
        if (zone === to) return here.legs;
        open.delete(zone); done.add(zone);
        const steps = NEXT.get(zone).map(step => ({ ...step, cost:COST[step.type] || 10 }));
        if (zone === from) for (const port of ports) if (NEXT.has(port.to)) steps.push({ to:port.to, type:'spell', port, cost:port.cost ?? 6 });
        for (const step of steps) {
            const cost = here.cost + step.cost + (step.to === to ? 0 : risk(step.to) || 0); if (done.has(step.to) || cost >= (best.get(step.to)?.cost ?? Infinity)) continue;
            const { cost:_, ...leg } = step; best.set(step.to, { cost, legs:[...here.legs, { from:zone, ...leg }] }); open.add(step.to);
        }
    }
    return null;
}

const SELF = 6, SINGLE = 5;
// Everything that can start your trip. me: classes you can cast from, with levels
// (active:false is a ritual). friends: porting classes in your group.
export function availablePorts({ spells = [], me = [], friends = [], withGroup = false, skip = [], gate = '', origin = '' }) {
    const found = new Map(), add = port => { const old = found.get(port.to); if (!old || port.cost < old.cost) found.set(port.to, port); };
    for (const spell of spells) {
        // Translocate sends someone else, so it is only good from a friend.
        if (spell.target !== SINGLE && !(withGroup && spell.target === SELF) && !skip.includes(spell.name)) for (const { cls, level, active = true } of me) if (spell.levels[cls] <= level)
            add({ to:spell.to, name:spell.name, cls, by:'you', ritual:!active, cost:(active ? 5 : 6) + spell.castMs / 20000 });
        if (spell.target !== SELF) for (const { cls, level } of friends) if (spell.levels[cls] <= level) add({ to:spell.to, name:spell.name, cls, by:'friend', cost:7 + spell.castMs / 20000 });
    }
    if (!withGroup && gate) add({ to:gate, name:'Gate', by:'you', cost:5.2 });
    // Origin is ready every 18 minutes, so a spell to the same place wins, and so does a walk just as short.
    if (!withGroup && origin) add({ to:origin, name:'Origin', by:'you', cost:10.5 });
    return [...found.values()];
}
export function stepText(leg, label = zone => zone) {
    if (leg.type === 'spell') return `${leg.port.by === 'friend' ? `Ask your ${leg.port.cls.toLowerCase()} for ${leg.port.name}` : leg.port.ritual ? `Cast the ${leg.port.name} ritual` : leg.port.name === 'Origin' ? 'Use Origin' : `Cast ${leg.port.name}`} to ${label(leg.to)}`;
    return `${{ water:'Boat or translocator to', portal:'Portal to', teleport:'Teleport to' }[leg.type] || 'Walk to'} ${label(leg.to)}`;
}
