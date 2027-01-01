// Spell sets (gem loadouts): read the sets saved in game, review them, and
// suggest new ones. Saving one to the game is desktop/spell-set-writer.cjs.
//
// Modeled on the eqlegends.tools Spellgem Loadout Builder (static/spells/js/
// loadout.js, roles.js, core.js selectAutoFill), written here from its
// description: buffs are scored with rough per-point weights so the best of
// each line goes in first, and a buff that cannot be on together with one
// already picked is left out. Single-target buffs reach the whole group in
// EverQuest Legends, so a group version only wins when it gives more.
import { classBook, slotAt, lineKey, isBeneficial, rankedName } from './spellbook-core.js';

export const DEFAULT_GEMS = 8;
export const MAX_GEMS = 14;

// ---- saved sets in <Character>_<server>_LO1.ini ------------------------------
export function parseSpellSets(lines = []) {
    const sets = new Map();
    for (const line of Array.isArray(lines) ? lines : []) {
        const match = /^SpellLoadout(\d+)\.(inuse|name|slot(\d+))=(.*)$/i.exec(String(line).trim());
        if (!match) continue;
        const number = Number(match[1]);
        if (number < 1 || number > 60) continue;
        const set = sets.get(number) || { number, name:'', inUse:null, slots:[] };
        if (/^inuse$/i.test(match[2])) set.inUse = match[4].trim() === '1';
        else if (/^name$/i.test(match[2])) set.name = match[4].trim().slice(0, 60);
        else { const slot = Number(match[3]); if (slot >= 1 && slot <= MAX_GEMS) set.slots[slot - 1] = Number.parseInt(match[4], 10) > 0 ? Number.parseInt(match[4], 10) : 0; }
        sets.set(number, set);
    }
    return [...sets.values()].filter(set => set.inUse !== false && set.slots.some(Boolean)).map(set => ({ ...set, name:set.name || `Set ${set.number}`,
        slots:Array.from({ length:MAX_GEMS }, (_, index) => set.slots[index] || 0) })).sort((a, b) => a.number - b.number);
}
// The gem count the player uses: the highest gem any saved set fills.
export function gemCount(sets = []) {
    let high = 0;
    for (const set of sets) set.slots.forEach((id, index) => { if (id && index + 1 > high) high = index + 1; });
    return high || DEFAULT_GEMS;
}

// ---- roles ----------------------------------------------------------------------
const slotsOf = spell => Array.isArray(spell?.slots) ? spell.slots : [];
const spasOf = spell => new Set(slotsOf(spell).map(slot => slot[1]));
const lasting = spell => (Number(spell?.durationFormula) || 0) !== 0 || Number(spell?.durationTicks) > 0;
const GROUP_TARGETS = new Set([3, 40, 41, 43]);
// The site's data names the target instead of numbering it.
const targetIs = (spell, number, name) => spell?.targetType == null ? name.test(String(spell?.target || '')) : number.has(Number(spell.targetType));
export const isGroupTarget = spell => targetIs(spell, GROUP_TARGETS, /group/i);
export const isSelfOnly = spell => targetIs(spell, new Set([6]), /^self$/i);
export const isPetTarget = spell => targetIs(spell, new Set([14]), /^(?:your )?pet\b/i);
// Works on one kind of mob only (animals, undead, summoned, plants, giants, dragons), or only outdoors.
export const isPicky = spell => targetIs(spell, new Set([9, 10, 11, 16, 17, 18]), /animal|undead|summoned|plant|giant|dragon/i) || /\bonly (?:works?|be (?:cast|used)) outdoors\b/i.test(spell?.description || '');
const isArea = spell => targetIs(spell, new Set([4, 8]), /\bAE\b/i);
const UTILITY_SPAS = new Set([3, 12, 13, 14, 25, 26, 28, 29, 52, 56, 57, 58, 65, 66, 67, 73, 74, 75, 76, 83, 87, 88, 89, 93, 104, 145, 314, 315, 437, 438]);

export function roleOf(spell) {
    const spas = spasOf(spell), beneficial = isBeneficial(spell);
    const hp = slotsOf(spell).find(slot => [0, 79, 100, 147].includes(slot[1]));
    if ([33, 71, 106, 108].some(spa => spas.has(spa))) return 'pet';
    // The game marks Lull, Calm and Pacify as helpful spells, so look for them first.
    if (lasting(spell) && [18, 30].some(spa => spas.has(spa)) && !spas.has(31) && !spas.has(22)) return 'lull';
    if (!beneficial) {
        if (spas.has(22)) return 'charm';
        if (spas.has(31)) return 'mez';
        if (slotsOf(spell).some(slot => slot[1] === 11 && slot[2] < 100)) return 'slow';
        if (spas.has(21)) return 'stun';
        if (spas.has(99)) return 'root';
        if (spas.has(23)) return 'fear';
        if (lasting(spell) && slotsOf(spell).some(slot => slot[1] === 0 && slot[2] < 0)) return 'dot';
        if (hp && hp[2] < 0) return 'nuke';
        if (slotsOf(spell).some(slot => slot[1] === 3 && slot[2] < 0)) return 'snare';
        return 'debuff';
    }
    if ([35, 36, 116].some(spa => slotsOf(spell).some(slot => slot[1] === spa && slot[2] < 0))) return 'cure';
    // A lasting HP or AC buff that also heals once when it lands (Skin like Rock) is still a buff.
    const armor = lasting(spell) && slotsOf(spell).some(slot => [1, 69].includes(slot[1]) && slot[2] > 0);
    if (!armor && hp && hp[2] > 0 && (Number(spell.category) === 42 || !lasting(spell) || hp[1] === 79 || hp[1] === 147)) return 'heal';
    if (lasting(spell) && buffValue(spell).points > 0) return 'buff';
    if (hp && hp[2] > 0) return 'heal';
    return [...spas].every(spa => UTILITY_SPAS.has(spa) || spa === 254 || spa === 10) ? 'utility' : (lasting(spell) ? 'buff' : 'utility');
}

// ---- buff value ------------------------------------------------------------------
// What each point of an effect is worth when buffs compete (eqlegends.tools'
// weights, "rough on purpose"): only used to order buffs.
const WEIGHT = { 69:0.1, 1:0.5, 11:2, 98:2, 119:2, 15:6, 0:1.5, 59:1.5, 55:0.1, 161:0.1, 162:0.1, 163:0.1, 2:0.5,
    4:0.33, 5:0.33, 6:0.33, 7:0.33, 8:0.33, 9:0.33, 46:0.15, 47:0.15, 48:0.15, 49:0.15, 50:0.15, 97:0.1, 189:3, 168:1, 169:1, 184:1, 185:1, 186:1 };
const FLAT = { 85:20, 323:15 };
const LABEL = { 69:'HP', 1:'AC', 11:'haste', 98:'haste', 119:'haste', 15:'mana/tick', 0:'HP/tick', 59:'damage shield', 55:'rune', 2:'ATK', 4:'STR', 5:'DEX', 6:'AGI',
    7:'STA', 8:'INT', 9:'WIS', 46:'fire resist', 47:'cold resist', 48:'poison resist', 49:'disease resist', 50:'magic resist', 85:'proc', 97:'mana', 189:'endurance/tick',
    161:'spell absorb', 162:'melee absorb', 163:'hits blocked', 168:'melee mitigation', 169:'crit chance', 184:'hit chance', 185:'damage', 186:'minimum damage', 323:'defensive proc' };
const HASTE = new Set([11, 98, 119]);

export function buffValue(spell, level = 60, { skipHaste = false, rank = 0 } = {}) {
    let points = 0;
    const parts = [];
    for (const [slot, spa, base1, base2, calc, max] of slotsOf(spell)) {
        if (FLAT[spa]) { points += FLAT[spa]; parts.push(LABEL[spa]); continue; }
        const weight = WEIGHT[spa];
        if (!weight || (skipHaste && HASTE.has(spa))) continue;
        let value = slotAt({ slot, spa, base1, base2, calc, max }, spell, { level, rank });
        if (HASTE.has(spa)) value -= 100;
        if (spa === 59) value = Math.abs(value);
        if (value <= 0) continue;
        points += value * weight;
        parts.push(`+${value}${HASTE.has(spa) || [169, 184, 185].includes(spa) ? '%' : ''} ${LABEL[spa]}`);
    }
    if (isPetTarget(spell)) points /= 2;
    return { points, text:(isPetTarget(spell) ? 'pet: ' : '') + parts.join(', ') };
}

// Two buffs that cannot both be on: the same line or stacking group, or the
// same effect in the same slot (the classic EverQuest stacking rule).
const FILLER = new Set([10, 254, 148, 149]);
export function buffsConflict(a, b) {
    if (!a || !b || a.id === b.id) return false;
    if (isPetTarget(a) !== isPetTarget(b)) return false;
    if (a.stackGroup && a.stackGroup === b.stackGroup) return true;
    if (lineKey(a) === lineKey(b)) return true;
    const bySlot = new Map(slotsOf(a).filter(slot => !FILLER.has(slot[1])).map(slot => [slot[0], slot[1]]));
    return slotsOf(b).some(slot => !FILLER.has(slot[1]) && bySlot.get(slot[0]) === slot[1]);
}

// ---- reagents --------------------------------------------------------------------
// Each rank gives a 10% chance to keep the reagent (player-reported), so rank 10 never uses it. A spell that
// always uses one counts for half when spells are compared.
const REAGENT_NAMES = { 13080:'Tiny Dagger', 10307:'Fire Beetle Eye', 13073:'Bone Chips', 10015:'Malachite', 13068:'Bat Wing', 13076:'Fish Scales', 13070:'Snake Scales', 10026:"Cat's Eye Agate", 10019:'Bloodstone',
    10020:'Jasper', 10028:'Peridot', 10029:'Emerald', 10024:'Pearl' };
const reagentList = list => list.map(([id, count = 1]) => `${count > 1 ? `${count} ` : ''}${REAGENT_NAMES[id] || 'reagent'}`).join(' and ');
export const reagentChance = (spell, rank = 0) => spell?.reagents?.length ? Math.max(0, 1 - Math.max(0, Number(rank) || 0) / 10) : 0;
export const reagentWeight = (spell, rank = 0) => 1 - reagentChance(spell, rank) / 2;
export function reagentNote(spell, rank = 0) {
    const notes = [], chance = Math.round(reagentChance(spell, rank) * 100);
    if (spell?.reagents?.length) { const name = reagentList(spell.reagents); notes.push(chance >= 100 ? `Uses up: ${name}` : chance > 0 ? `Uses up: ${name}, about ${chance}% of casts at rank ${rank}` : `Rank ${rank}: no longer uses up its ${name}`); }
    if (spell?.carried?.length) notes.push(`Needs in your bags, not used up: ${reagentList(spell.carried.map(id => [id]))}`);
    return notes.join('. ');
}

// ---- candidates ------------------------------------------------------------------
// Every spell of the classes up to `level`, best of each line, with its role.
// `exclude`: spell ids the player marked as not in their spell book.
export function candidates(book, classes = [], level = 60, { exclude = new Set() } = {}) {
    const best = new Map();
    for (const cls of classes) {
        for (const item of classBook(book, cls)) {
            if (item.level > level || exclude.has(item.spell.id)) continue;
            const key = `${cls}|${lineKey(item.spell)}`;
            const held = best.get(key);
            if (!held || item.level > held.level) best.set(key, { ...item, cls });
        }
    }
    return [...best.values()].map(item => ({ ...item, role:roleOf(item.spell) }));
}

function pickBuffs(pool, limit, level, { self = false, ranks = new Map() } = {}) {
    const rankOf = spell => ranks.get(spell.id) || 0;
    const lines = new Map();
    for (const item of pool) {
        if (item.role !== 'buff' || isSelfOnly(item.spell) !== self) continue;
        const value = buffValue(item.spell, level, { rank:rankOf(item.spell) });
        if (value.points <= 0) continue;
        value.points *= reagentWeight(item.spell, rankOf(item.spell));
        const key = lineKey(item.spell), held = lines.get(key);
        const better = !held || value.points > held.value.points || (value.points === held.value.points &&
            (isGroupTarget(held.spell) && !isGroupTarget(item.spell) || item.level > held.level));
        if (better) lines.set(key, { ...item, value });
    }
    const picks = [], skipped = [];
    // Only the strongest haste counts, so a second haste buff is worth only its other effects.
    const hasHaste = spell => slotsOf(spell).some(slot => HASTE.has(slot[1]) && slot[2] > 100);
    let queue = [...lines.values()];
    while (queue.length) {
        // Your haste and your pet's haste are separate.
        const hasteTaken = spell => picks.some(pick => hasHaste(pick.spell) && isPetTarget(pick.spell) === isPetTarget(spell));
        queue.forEach(item => { item.score = hasHaste(item.spell) && hasteTaken(item.spell) ? buffValue(item.spell, level, { skipHaste:true, rank:rankOf(item.spell) }).points * reagentWeight(item.spell, rankOf(item.spell)) : item.value.points; });
        queue.sort((a, b) => b.score - a.score);
        const item = queue.shift();
        if (item.score <= 0) { skipped.push({ ...item, why:'only adds haste, and a faster haste is already in' }); continue; }
        const clash = picks.find(pick => buffsConflict(pick.spell, item.spell));
        if (clash) { skipped.push({ ...item, why:`can't be on with ${clash.spell.name}` }); continue; }
        if (picks.length >= limit) { skipped.push({ ...item, why:'no gem left' }); continue; }
        const hasteNote = hasHaste(item.spell) && hasteTaken(item.spell) ? ' (its haste does not add to the faster one)' : '';
        picks.push({ ...item, why:(item.value.text || 'buff') + hasteNote });
    }
    return { picks, skipped };
}

const ROLE_WHY = { pet:'your pet', nuke:'direct damage', dot:'damage over time', slow:'slows the mob', debuff:'weakens the mob', heal:'heal', cure:'cure', mez:'crowd control',
    charm:'charm', stun:'stun', root:'root', snare:'snare', fear:'fear', lull:'calms a mob for pulling', buff:'buff', utility:'utility' };
// Newest first (one that uses up a reagent counts as an older one), but a spell for one kind of mob waits behind those that work on any.
function take(pool, used, role, count = Infinity, fits = () => true) {
    const list = pool.filter(item => item.role === role && !used.has(item.spell.id) && fits(item)).sort((a, b) => isPicky(a.spell) - isPicky(b.spell) || b.level * (b.weight ?? 1) - a.level * (a.weight ?? 1) || b.level - a.level || a.spell.name.localeCompare(b.spell.name));
    const out = [];
    for (const item of list) { if (out.length >= count) break; used.add(item.spell.id); out.push({ ...item, why:ROLE_WHY[role] }); }
    return out;
}

export const SET_KINDS = [['buffs', 'Buffs'], ['self', 'Self buffs'], ['damage', 'Damage'], ['crowd', 'Crowd control'], ['balanced', 'Balanced']];

// A suggested set: { picks:[{ spell, cls, level, why }], skipped }.
// `exclude`: ids not in the player's spell book; `ranks`: id → the rank they have.
export function buildSet(book, { classes = [], level = 60, gems = DEFAULT_GEMS, kind = 'buffs', exclude = new Set(), ranks = new Map() } = {}) {
    const limit = Math.max(1, Math.min(MAX_GEMS, Number(gems) || DEFAULT_GEMS));
    const pool = candidates(book, classes, level, { exclude }).map(item => ({ ...item, weight:item.role === 'pet' ? 1 : reagentWeight(item.spell, ranks.get(item.spell.id) || 0) })); // one reagent per pet is no reason to take a weaker pet
    if (kind === 'buffs' || kind === 'self') return pickBuffs(pool, limit, level, { self:kind === 'self', ranks });
    const used = new Set();
    let picks;
    if (kind === 'damage') picks = [...take(pool, used, 'pet', 1), ...take(pool, used, 'nuke'), ...take(pool, used, 'dot'), ...take(pool, used, 'slow', 1),
        ...take(pool, used, 'debuff'), ...take(pool, used, 'heal', 1), ...take(pool, used, 'utility')];
    else if (kind === 'crowd') picks = [...take(pool, used, 'mez', 3), ...take(pool, used, 'lull', 1), ...take(pool, used, 'charm', 1), ...take(pool, used, 'slow', 1), ...take(pool, used, 'debuff', 2),
        ...take(pool, used, 'stun', 1), ...take(pool, used, 'root', 1), ...take(pool, used, 'heal', 1), ...take(pool, used, 'dot', 2), ...take(pool, used, 'nuke', 1)];
    else {
        // Balanced: something for every job your classes can do. Control comes out of the share for nukes and buffs.
        const any = item => !isPicky(item.spell), current = item => any(item) && item.level * 2 >= level;
        const start = [...take(pool, used, 'heal', Math.max(1, Math.ceil(limit * 0.2))), ...take(pool, used, 'pet', 1)];
        const control = [...take(pool, used, 'mez', 1, item => any(item) && !isArea(item.spell)), ...take(pool, used, 'lull', 1, any), ...take(pool, used, 'slow', 1, any)];
        if (limit >= 10 || !control.some(item => item.role === 'mez')) control.push(...take(pool, used, 'mez', 1, item => any(item) && isArea(item.spell)));
        const share = part => Math.max(1, Math.ceil(limit * part) - Math.floor(control.length / 2));
        picks = [...start, ...control, ...take(pool, used, 'nuke', share(0.3), current),
            ...pickBuffs(pool.filter(item => !used.has(item.spell.id)), share(0.25), level, { ranks }).picks.map(item => { used.add(item.spell.id); return item; }),
            ...take(pool, used, 'dot', 2), ...take(pool, used, 'cure', 1), ...take(pool, used, 'debuff', 1), ...take(pool, used, 'root', 1), ...take(pool, used, 'nuke'), ...take(pool, used, 'heal')];
    }
    return { picks:picks.slice(0, limit), skipped:picks.slice(limit).map(item => ({ ...item, why:'no gem left' })) };
}

// ---- reviewing a set ---------------------------------------------------------------
// For each gem: the spell, and notes: replaced by a newer spell you have, above
// your level, or a buff that cannot be on with another gem's buff.
export function reviewSet(book, slots = [], { classes = [], level = 60, exclude = new Set(), ranks = new Map() } = {}) {
    const lookup = new Map();
    for (const cls of classes) for (const item of classBook(book, cls)) if (!lookup.has(item.spell.id)) lookup.set(item.spell.id, { ...item, cls });
    const gems = slots.map((id, index) => {
        if (!id) return { gem:index + 1, empty:true, notes:[] };
        const item = lookup.get(id), spell = item?.spell || book?.spells?.[id];
        const notes = [];
        if (!spell) return { gem:index + 1, id, name:`Spell #${id}`, notes:['Not a spell for the classes picked here'] };
        if (!item) notes.push('Not a spell for the classes picked here');
        if (item && item.level > level) notes.push(`Needs level ${item.level}`);
        // The newest spell of its line you have at your level (skipping ones you marked missing).
        let newer = null;
        for (let next = item?.next; next && next.level <= level; next = next.next) if (!exclude.has(next.spell.id)) newer = next;
        if (newer) notes.push(`${newer.spell.name} (${newer.level}) replaces it`);
        return { gem:index + 1, id, name:spell.name, cls:item?.cls || '', level:item?.level || 0, spell, role:roleOf(spell), reagent:reagentNote(spell, ranks.get(id) || 0), notes, ...(newer && !slots.includes(newer.spell.id) ? { newer:{ id:newer.spell.id, name:newer.spell.name, level:newer.level } } : {}) };
    });
    const buffs = gems.filter(gem => gem.spell && gem.role === 'buff');
    for (let i = 0; i < buffs.length; i += 1) for (let j = i + 1; j < buffs.length; j += 1) {
        if (!buffsConflict(buffs[i].spell, buffs[j].spell)) continue;
        buffs[i].notes.push(`Can't be on with ${buffs[j].name} (gem ${buffs[j].gem})`);
        buffs[j].notes.push(`Can't be on with ${buffs[i].name} (gem ${buffs[i].gem})`);
    }
    return gems.map(gem => { const { spell, ...rest } = gem; return rest; });
}

// Saved sets holding spells you have outgrown, nearest to up to date first. slots: the set with those replaced.
export function oldSets(book, sets = [], { classes = [], level = 1, exclude = new Set() } = {}) {
    return sets.map(set => {
        const slots = [...set.slots], swaps = [];
        for (const gem of reviewSet(book, set.slots, { classes, level, exclude })) if (gem.newer && !slots.includes(gem.newer.id)) { slots[gem.gem - 1] = gem.newer.id; swaps.push({ gem:gem.gem, from:gem.name, to:gem.newer.name, level:gem.newer.level }); }
        return { number:set.number, name:set.name, slots, swaps };
    }).filter(set => set.swaps.length).sort((a, b) => a.swaps.length - b.swaps.length || a.name.localeCompare(b.name));
}

// Adding a spell by hand: it replaces a gem holding an older spell of the same
// line, otherwise it goes in the first empty gem. Returns the new slots.
export function addToGems(slots = [], spell, { gems = DEFAULT_GEMS } = {}) {
    const next = Array.from({ length:MAX_GEMS }, (_, index) => slots[index] || null);
    if (!spell || next.some(item => item?.id === spell.id)) return next;
    const sameLine = next.findIndex((item, index) => index < gems && item && lineKey(item) === lineKey(spell));
    const empty = next.findIndex((item, index) => index < gems && !item);
    const at = sameLine >= 0 ? sameLine : empty;
    if (at >= 0) next[at] = spell;
    return next;
}

// Moving a gem: onto an empty gem it just goes there; onto another spell it takes that place and the ones between move over by one.
export function moveGem(slots = [], from, to, gems = DEFAULT_GEMS) {
    const next = Array.from({ length:MAX_GEMS }, (_, index) => slots[index] || 0), inside = gem => Number.isInteger(gem) && gem >= 1 && gem <= Math.min(gems, MAX_GEMS);
    if (!inside(from) || !inside(to) || from === to || !next[from - 1]) return next;
    if (!next[to - 1]) { next[to - 1] = next[from - 1]; next[from - 1] = 0; return next; }
    const [id] = next.splice(from - 1, 1); next.splice(to - 1, 0, id);
    return next;
}

// The name the game file takes: letters, numbers and spaces, 24 at most.
export const setName = value => String(value || '').replace(/[^A-Za-z0-9 '_-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim();

export const gemLabel = (spell, rank = 0) => rankedName(spell?.name || '', rank);
