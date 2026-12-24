// The game's Collections window, from its own list (Resources\Collection*.txt). Which pieces you have comes
// from your log ("stored it in your collections"), your achievements export, and your own ticks: the
// inventory export does not include collection slots.
import { goalKey } from './goal-key.js';
import { skyTest } from './sky-tests.js';

const rows = text => String(text || '').split(/\r?\n/).filter(line => line && line[0] !== '#').map(line => line.split('^'));
const CODES = { WAR:'Warrior', CLR:'Cleric', PAL:'Paladin', RNG:'Ranger', SHD:'Shadow Knight', DRU:'Druid', MNK:'Monk', BRD:'Bard', ROG:'Rogue', SHM:'Shaman', NEC:'Necromancer', WIZ:'Wizard', MAG:'Magician', ENC:'Enchanter', BST:'Beastlord', BER:'Berserker' };
export const CLASS_NAMES = Object.values(CODES);
// /who and the class picker give "WAR"; the Goals lists use "Warrior".
export const className = value => CODES[String(value || '').toUpperCase()] || String(value || '');
// Pages whose items the wiki data does not cover yet.
const PAGE_CLASS = { "wild lord's armor":'Beastlord', 'wrath armor':'Berserker' };

export function parseCollections(raw) {
    if (!raw?.pages || !raw?.items || !raw?.places || !raw?.chapters) return [];
    const items = new Map(rows(raw.items).map(row => [row[0], row[3]])), pages = new Map(rows(raw.pages).map(row => [row[0], { id:row[0], chapter:row[1], title:row[2], items:[] }]));
    for (const [, slot, page, at] of rows(raw.places)) { const name = items.get(slot); if (name) pages.get(page)?.items.push({ slot, name, at:Number(at) || 0 }); }
    for (const page of pages.values()) page.items.sort((a, b) => a.at - b.at);
    return rows(raw.chapters).map(row => ({ id:row[0], title:row[2], pages:[...pages.values()].filter(page => page.chapter === row[0] && page.items.length) })).filter(chapter => chapter.pages.length);
}
// A page belongs to the classes that can use every piece of it; Sky and epic pages are named after theirs.
export function pageClasses(page, lookup) {
    if (CLASS_NAMES.includes(page.title)) return [page.title];
    const fixed = PAGE_CLASS[goalKey(page.title)]; if (fixed) return [fixed];
    const known = page.items.map(item => lookup(item.name)?.classes).filter(list => list?.length);
    if (!known.length) return [];
    if (known.some(list => list.includes('ALL'))) return CLASS_NAMES;
    // Some pages are one set shared by several classes, so any class with a piece on it counts.
    return [...new Set(known.flat())].map(code => CODES[code]).filter(Boolean);
}
export function pagesDone(exports) {
    const done = new Set();
    for (const entry of exports?.list || []) { if (!entry.name.startsWith('Collections: ')) continue; if (entry.completed) done.add(goalKey(entry.name.slice(13))); for (const goal of entry.objectives) if (goal.completed && goal.text.startsWith('Complete ')) done.add(goalKey(goal.text.slice(9))); }
    return done;
}
// "in": in your collections. "have": you own it, but nothing says it went in. "missing": neither.
export function pieceState(item, page, { done = new Set(), stored = new Set(), places = new Map(), looted = new Set(), manual = {} }, chapter = null) {
    const key = goalKey(item.name), mark = manual[item.slot];
    if (mark === true) return 'in';
    // The achievement for a class page is called "Bard Epic"; a whole chapter can be done too.
    if (mark !== false && (stored.has(key) || done.has(goalKey(page.title)) && !CLASS_NAMES.includes(page.title) || chapter && (done.has(goalKey(chapter.title)) || /Epic/.test(chapter.title) && done.has(goalKey(`${page.title} Epic`))))) return 'in';
    return places.has(key) || looted.has(key) ? 'have' : 'missing';
}
// Where each piece in the inventory export is: worn, in a bag or in the bank.
export function inventoryPlaces(text) {
    const places = new Map();
    for (const line of String(text || '').split(/\r?\n/).slice(1)) { const [spot, name] = line.split('\t'); if (!name || name === 'Empty') continue; const key = goalKey(name), where = /^SharedBank/.test(spot) ? 'shared bank' : /^Bank/.test(spot) ? 'bank' : /^General/.test(spot) ? 'bags' : 'worn'; if (!places.has(key) || places.get(key) === 'worn') places.set(key, where); }
    return places;
}
export function pieceDrops(item, lookup) {
    const seen = new Set(), list = [];
    for (const source of lookup(item.name)?.dropSources || []) { if (!source.name || !source.zone) continue; const key = `${goalKey(source.name)}|${goalKey(source.zone)}`; if (!seen.has(key)) { seen.add(key); list.push({ name:source.name, zone:source.zone }); } }
    return list;
}
// The mobs to kill for a piece: its own droppers, or the droppers of what its Sky test asks for.
export function pieceTargets(item, page, lookup, owned = new Set()) {
    const own = pieceDrops(item, lookup).map(drop => ({ ...drop, gives:item.name })); if (own.length) return own;
    return (skyTest(item.name)?.hand || []).filter(name => !owned.has(goalKey(name))).flatMap(name => pieceDrops({ name }, lookup).map(drop => ({ ...drop, gives:name })));
}
