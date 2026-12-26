// "Gear for every level": what to wear at each level, from 1 up to where you are now, for any class mix.
// Very few items have a level limit, so what changes on the way up is which mobs you can kill and how much
// each stat is worth. Stats are turned into rough points (1 point = 1 hit point) with the classic formulas:
// Stamina, Wisdom and Intelligence give more per point at higher levels. It only lists things.
import { itemKey } from './gear-comparison.js';
import { itemMatchesClasses } from './item-browse.js';

const HP_PER_LEVEL = { WAR:25, PAL:23, SHD:23, RNG:20, MNK:19, BRD:18, ROG:18, BST:19, BER:21, CLR:15, DRU:15, SHM:15, NEC:12, WIZ:12, MAG:12, ENC:12 };
const WISDOM = ['CLR','DRU','SHM','PAL','RNG','BST'], INTELLECT = ['NEC','WIZ','MAG','ENC','SHD','BRD'], MELEE = ['WAR','PAL','SHD','RNG','MNK','ROG','BRD','BST','BER'];
const DUAL_WIELD = { MNK:1, WAR:13, ROG:13, RNG:17, BRD:17, BST:17 };
export const FOCUSES = { even:'A bit of everything', tank:'Staying alive', melee:'Melee damage', caster:'Casting' };
const WEIGHTS = {
    even:{ ac:4, mana:.5, body:1, haste:.6, weapon:300, resist:.3 }, tank:{ ac:7, mana:.15, body:.6, haste:.4, weapon:180, resist:.5 },
    melee:{ ac:2.5, mana:.1, body:2, haste:1.4, weapon:600, resist:.2 }, caster:{ ac:1.5, mana:1.2, body:.1, haste:0, weapon:0, resist:.3 }
};
export const PATH_SLOTS = [['head','Head','HEAD'],['face','Face','FACE'],['ear','Ears','EAR',2],['neck','Neck','NECK'],['shoulders','Shoulders','SHOULDERS'],['arms','Arms','ARMS'],['back','Back','BACK'],['wrist','Wrists','WRIST',2],
    ['hands','Hands','HANDS'],['chest','Chest','CHEST'],['waist','Waist','WAIST'],['legs','Legs','LEGS'],['feet','Feet','FEET'],['finger','Fingers','FINGER',2],['primary','Primary','PRIMARY'],['secondary','Secondary','SECONDARY'],['range','Range','RANGE']]
    .map(([id, label, kind, count = 1]) => ({ id, label, kind, count }));
// Some items are on the wiki twice, once with a ' and once with a `.
const oneName = key => String(key).replace(/[`’´]/g, "'");
const lines = item => (item?.displayLines || []).map(String);
const dualFrom = classes => Math.min(...classes.map(code => DUAL_WIELD[code] || Infinity));

// Level limits, as far as the wiki lists them. "limit" stops you wearing it; "effect" is when its effect starts.
export function itemLimits(item) {
    let limit = 0, effect = 0;
    for (const line of lines(item)) {
        const inEffect = /effect\s*:/i.test(line), need = /\breq(?:uired|\.)?\s*level(?:\s+of)?\s*:?\s*(\d+)/i.exec(line), at = /\bat level\s+(\d+)/i.exec(line);
        if (need && !inEffect) limit = Math.max(limit, Number(need[1])); else if (need || at && inEffect) effect = Math.max(effect, Number((need || at)[1]));
    }
    for (const detail of item?.details || []) { const at = /effect/i.test(detail?.label || '') && /\b(?:at|req(?:uired)?) level:?\s+(\d+)/i.exec(String(detail.value || '')); if (at) effect = Math.max(effect, Number(at[1])); }
    return { limit, effect };
}
export function statPoints(stats, level, classes, focus = 'even') {
    const weigh = WEIGHTS[focus] || WEIGHTS.even, value = key => Number.isFinite(stats[key]) ? stats[key] : 0, body = Math.max(12, ...classes.map(code => HP_PER_LEVEL[code] || 12)) * level / 300;
    const wise = classes.some(code => WISDOM.includes(code)), smart = classes.some(code => INTELLECT.includes(code)), fights = classes.some(code => MELEE.includes(code)), mana = wise || smart ? weigh.mana : 0, share = wise && smart ? .5 : 1, perPoint = 80 * level / 425;
    // A penalty hurts at any level, whatever you play for.
    const gain = key => Math.max(0, value(key)), loss = (Math.min(0, value('STR')) + Math.min(0, value('DEX')) + Math.min(0, value('AGI'))) * (fights ? 1.5 : .8);
    const grown = .3 + .7 * Math.min(1, level / 50), brawn = fights ? weigh.body : weigh.body * .2;
    return value('HP') + value('STA') * body + value('AC') * weigh.ac + mana * (value('MP') + (wise ? value('WIS') * perPoint * share : 0) + (smart ? value('INT') * perPoint * share : 0))
        + brawn * grown * (gain('STR') * 1.2 + gain('DEX') * .5 + gain('AGI') * .5) + loss + ['SV_MAGIC','SV_FIRE','SV_COLD','SV_POISON','SV_DISEASE'].reduce((sum, key) => sum + value(key), 0) * weigh.resist
        + value('HP_REGEN') * 10 + value('MANA_REGEN') * 20 * mana;
}
export const hastePoints = (stats, level, classes, focus = 'even') => classes.some(code => MELEE.includes(code)) && stats.HASTE > 0 ? stats.HASTE * (WEIGHTS[focus] || WEIGHTS.even).haste * (.3 + level / 50) : 0;
export function weaponPoints(stats, level, classes, focus = 'even') {
    if (!(stats.DMG > 0 && stats.DELAY > 0) || !classes.some(code => MELEE.includes(code))) return 0;
    const bonus = level >= 28 ? (level - 25) / 6 : 0; // the main hand's damage bonus favors fast weapons later on
    return (stats.DMG + bonus) / stats.DELAY * (WEIGHTS[focus] || WEIGHTS.even).weapon * (.6 + .4 * Math.min(1, level / 50));
}

// The wiki has a few mobs at a level far below the rest of their zone (a level 4 herald in Chardok). Those
// count as the low end of the zone, so nobody is sent there at level 4.
export function mobLevels(npcs, { keyOf, zoneOf, isRaid = () => false }) {
    const zones = new Map(), levels = new Map(), raid = new Map();
    for (const npc of npcs || []) { const level = Number(npc.avgLevel) || 0, zone = zoneOf(npc.zone), key = `${keyOf(npc.name)}|${zone}`; raid.set(key, raid.get(key) !== false && isRaid(npc)); if (!level) continue; if (!zones.has(zone)) zones.set(zone, []); zones.get(zone).push(level); levels.set(key, Math.min(level, levels.get(key) ?? Infinity)); }
    const low = new Map([...zones].map(([zone, list]) => [zone, list.length < 8 ? 0 : list.sort((a, b) => a - b)[Math.floor(list.length * .15)]]));
    const levelOf = source => { const zone = zoneOf(source.zone), level = levels.get(`${keyOf(source.name)}|${zone}`) || 0, floor = low.get(zone) || 0; return level && level < floor - 10 ? floor : level; };
    // Some raid bosses' drops are listed as normal ones. A mob the wiki only knows as a raid mob is one.
    levelOf.raidOnly = source => raid.get(`${keyOf(source.name)}|${zoneOf(source.zone)}`) === true;
    return levelOf;
}

// Everything you could wear, each with the ways to get it. sourceLevel(source) is the mob's level, 0 when unknown.
export function gearChoices({ items, owned = new Map(), classes, allowed = () => true, scale, tier = 0, sourceLevel, isRaid = () => false, zoneName = value => value }) {
    const choices = [], counts = { noSource:0 }, mineBy = new Map(), listed = new Set();
    for (const [key, entry] of owned) { const same = oneName(key); mineBy.set(same, [...(mineBy.get(same) || []), ...(entry.copies || [])]); }
    if (!classes.length) return { choices, counts };
    for (const item of items || []) {
        if (!item?.slots?.length || !item.classes?.length || !itemMatchesClasses(item, classes) || lines(item).some(line => /^\s*Race:\s*NONE/i.test(line))) continue;
        const slots = PATH_SLOTS.filter(slot => item.slots.includes(slot.kind)); if (!slots.length) continue;
        const text = lines(item).join(' '), base = { item, name:item.name, key:itemKey(item.name), same:oneName(itemKey(item.name)), slots:slots.map(slot => slot.id), lore:/\bLORE\b/i.test(text), twoHand:lines(item).some(line => /^\s*Skill:\s*(?:2H|Two.Hand|2.Hand)/i.test(line)), hasEffect:/effect\s*:/i.test(text) || (item.details || []).some(row => /effect/i.test(row?.label || '')), ...itemLimits(item) };
        const mine = mineBy.get(base.same) || [], again = listed.has(base.same), best = [...mine].sort((a, b) => (Number(b.tier) || 0) - (Number(a.tier) || 0));
        listed.add(base.same);
        if (!again) best.slice(0, 2).forEach((copy, nth) => { const at = Number(copy.tier) || 0; choices.push({ ...base, id:`${base.key}#${nth}`, owned:copy, tier:at, stats:scale(item, at), sources:[] }); });
        if (!allowed(item)) continue;
        const sources = [];
        for (const source of item.dropSources || []) { const level = sourceLevel(source); const zone = source.zone && zoneName(source.zone), raid = isRaid(source), same = other => other.zone === zone && other.raid === raid && oneName(other.name).toLowerCase() === oneName(source.name).toLowerCase(); if (level > 0 && zone && !sources.some(same)) sources.push({ name:source.name, zone, level:Math.round(level), raid }); }
        if (!sources.length) { if (!mine.length) counts.noSource++; continue; }
        // A better copy than your own is still worth listing, but the same or lower is not.
        if (mine.length && (Number(best[0].tier) || 0) >= tier) continue;
        sources.sort((a, b) => a.level - b.level || a.zone.localeCompare(b.zone));
        choices.push({ ...base, id:`${base.key}@`, owned:null, tier, stats:scale(item, tier), sources });
    }
    return { choices, counts };
}

// The set for one level. `before` is what you wore a level ago: a new piece has to be clearly better to replace it.
function bestSet(choices, level, { classes, focus, reach, raids, useOwned, has, before }) {
    const usable = [], dual = level >= dualFrom(classes);
    for (const choice of choices) {
        if (choice.limit > level) continue;
        const sources = choice.owned ? [] : choice.sources.filter(source => source.level <= reach && (raids || !source.raid));
        if (choice.owned ? !useOwned : !sources.length && !has.has(choice.id)) continue;
        const points = statPoints(choice.stats, level, classes, focus), weapon = weaponPoints(choice.stats, level, classes, focus), haste = hastePoints(choice.stats, level, classes, focus);
        if (points + weapon + haste > 0) usable.push({ choice, points, weapon, haste });
    }
    const chosen = {}, taken = new Set();
    const worth = (row, slot, withHaste) => row.points + (slot.id === 'primary' ? row.weapon : slot.id === 'secondary' && dual ? row.weapon * .45 : 0) + (withHaste ? row.haste : 0);
    const fits = (row, slot) => row.choice.slots.includes(slot.id) && !(row.choice.twoHand && slot.id !== 'primary') && !(slot.id === 'secondary' && !dual && row.weapon > 0 && row.points <= 0);
    const pick = (slot, count, hasteFor, test = () => true) => {
        const old = new Set((before?.[slot.id] || []).map(row => row.choice.id)), rows = [];
        for (const row of usable) if (fits(row, slot) && test(row)) { const score = worth(row, slot, hasteFor === row); if (score > 0) rows.push({ ...row, score, rank:old.has(row.choice.id) ? score * 1.08 + 2 : score }); }
        rows.sort((a, b) => b.rank - a.rank || Number(Boolean(b.choice.owned)) - Number(Boolean(a.choice.owned)) || a.choice.name.localeCompare(b.choice.name));
        const out = [];
        for (const row of rows) { if (out.length >= count) break; const again = taken.has(row.choice.same) || out.some(other => other.choice.same === row.choice.same); if (row.choice.owned ? taken.has(row.choice.id) || again && row.choice.lore : again) continue; out.push(row); }
        return out;
    };
    // Only the best haste counts, so try each hasted piece as the one that carries it and keep the best total.
    const build = hasteFor => {
        const set = {}; taken.clear(); let total = 0;
        for (const slot of PATH_SLOTS) {
            if (slot.id === 'primary' || slot.id === 'secondary') continue;
            const rows = pick(slot, slot.count, hasteFor); if (rows.length) set[slot.id] = rows;
            for (const row of rows) { taken.add(row.choice.id); taken.add(row.choice.same); total += row.score; }
        }
        const primary = PATH_SLOTS.find(slot => slot.id === 'primary'), off = PATH_SLOTS.find(slot => slot.id === 'secondary');
        const one = pick(primary, 1, hasteFor, row => !row.choice.twoHand); for (const row of one) { taken.add(row.choice.id); taken.add(row.choice.same); }
        const second = pick(off, 1, hasteFor), two = pick(primary, 1, hasteFor, row => row.choice.twoHand), sum = rows => rows.reduce((all, row) => all + row.rank, 0);
        if (two.length && sum(two) > sum(one) + sum(second)) set.primary = two; else { if (one.length) set.primary = one; if (second.length) set.secondary = second; }
        for (const id of ['primary', 'secondary']) for (const row of set[id] || []) total += row.score;
        return { set, total, worn:!hasteFor || Object.values(set).flat().some(row => row.choice === hasteFor.choice) };
    };
    let best = build(null);
    const hasted = usable.filter(row => row.haste > 0).sort((a, b) => b.haste + b.points - a.haste - a.points), tried = new Set();
    for (const row of hasted) { const place = row.choice.slots.join(); if ([...tried].filter(old => old === place).length || tried.size > 12) continue; tried.add(place); const next = build(row); if (next.worn && next.total > best.total) best = next; }
    for (const slot of PATH_SLOTS) for (const row of best.set[slot.id] || []) chosen[slot.id] = best.set[slot.id];
    return chosen;
}
// One set for each level from `from` to `to`. With `getAt`, everything is fetched by a character of that level
// first (before a reset); without it, you only get what mobs up to your level then (plus `above`) drop.
export function gearPath(choices, { classes, from = 1, to = 55, focus = 'even', above = 0, getAt = 0, raids = false, useOwned = true } = {}) {
    const levels = []; let before = null; const has = new Set();
    for (let level = from; level <= to; level++) {
        const set = bestSet(choices, level, { classes, focus, reach:(getAt || level) + above, raids, useOwned, has, before });
        for (const rows of Object.values(set)) for (const row of rows) has.add(row.choice.id);
        levels.push({ level, set }); before = set;
    }
    return levels;
}
const reachable = (choice, { level, above = 0, getAt = 0, raids = false }) => choice.sources.filter(source => source.level <= (getAt || level) + above && (raids || !source.raid));
export const whereFrom = (choice, options) => { const list = reachable(choice, options); return list.length ? list : choice.sources.filter(source => options.raids || !source.raid).slice(0, 1); };
// The same thing slot by slot: [{ from, to, rows }] for as long as the pick stays the same.
export function pathBySlot(levels) {
    return PATH_SLOTS.map(slot => {
        const runs = [];
        for (const { level, set } of levels) { const rows = set[slot.id] || [], key = rows.map(row => row.choice.id).sort().join('|'), last = runs.at(-1); if (last && last.key === key) last.to = level; else runs.push({ key, from:level, to:level, rows }); }
        return { ...slot, runs:runs.filter(run => run.rows.length) };
    }).filter(slot => slot.runs.length);
}
// What to go and get, grouped by zone, with the levels each piece is worn. Pieces with two homes go where more of the list is.
export function shoppingList(levels, options) {
    const wanted = new Map();
    for (const { level, set } of levels) for (const [slot, rows] of Object.entries(set)) for (const { choice } of rows) {
        if (choice.owned) continue;
        if (!wanted.has(choice.id)) wanted.set(choice.id, { choice, slot, first:level, last:level, sources:whereFrom(choice, { ...options, level }) }); else wanted.get(choice.id).last = level;
    }
    const left = new Set(wanted.values()), zones = [];
    while (left.size) {
        const tally = new Map(); for (const want of left) for (const zone of new Set(want.sources.map(source => source.zone))) tally.set(zone, (tally.get(zone) || 0) + 1);
        const [zone] = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || []; if (!zone) break;
        const rows = [...left].filter(want => want.sources.some(source => source.zone === zone)); for (const row of rows) left.delete(row);
        zones.push({ zone, rows:rows.map(row => ({ ...row, sources:row.sources.filter(source => source.zone === zone) })).sort((a, b) => a.first - b.first) });
    }
    return zones;
}
const SHOWN = [['AC','AC'],['HP','HP'],['MP','mana'],['STA','STA'],['STR','STR'],['DEX','DEX'],['AGI','AGI'],['WIS','WIS'],['INT','INT'],['HASTE','% haste']];
export function shortStats(choice, limit = 5) {
    const out = choice.stats.DMG > 0 && choice.stats.DELAY > 0 ? [`${choice.stats.DMG}/${choice.stats.DELAY}${choice.twoHand ? ' two-hand' : ''}`] : [];
    for (const [key, label] of SHOWN) if (Number.isFinite(choice.stats[key]) && choice.stats[key] !== 0 && out.length < limit) out.push(key === 'HASTE' ? `${choice.stats[key]}% haste` : `${choice.stats[key]} ${label}`);
    return out.join(', ');
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export const GEAR_PATH_KEY = 'eye-of-zomm-gear-path-v1';
const CLASS_CODES = Object.keys(HP_PER_LEVEL).sort();
const clean = saved => ({ classes:Array.isArray(saved?.classes) ? saved.classes.filter(code => CLASS_CODES.includes(code)).slice(0, 3) : [], focus:FOCUSES[saved?.focus] ? saved.focus : 'even', get:saved?.get === 'climb' ? 'climb' : 'now', above:[0, 3, 5].includes(saved?.above) ? saved.above : 0,
    raids:saved?.raids === true, own:saved?.own !== false, tier:Number.isInteger(saved?.tier) && saved.tier >= 0 && saved.tier <= 11 ? saved.tier : 0, level:Number.isInteger(saved?.level) && saved.level >= 1 && saved.level <= 60 ? saved.level : 1 });

export function mountGearPath({ root, storage, getData, place = () => 'yours', itemAttrs = (name, extra) => `class="${extra}"`, openItem, openNpc, onStar } = {}) {
    if (!root) return { show() {}, render() {} };
    let saved = clean(null), visible = false, signature = '', result = null, open = new Set(), waiting = 0;
    try { saved = clean(JSON.parse(storage?.getItem(GEAR_PATH_KEY) || 'null')); } catch { /* a bad saved value starts fresh */ }
    const save = () => { try { storage?.setItem(GEAR_PATH_KEY, JSON.stringify(saved)); } catch { /* only the choices are lost */ } };
    const tag = tier => tier ? ` +${tier}` : '';
    function work(data) {
        const classes = saved.classes.length ? saved.classes : data.classes, to = Math.max(55, data.level || 0), getAt = saved.get === 'now' ? data.level || to : 0, options = { classes, focus:saved.focus, above:saved.get === 'now' ? 0 : saved.above, getAt, raids:saved.raids, useOwned:saved.own, to };
        const { choices, counts } = gearChoices({ ...data, classes, tier:saved.tier }), levels = gearPath(choices, options);
        return { classes, to, options, counts, levels, mine:saved.own && data.owned?.size ? gearPath(choices.filter(choice => choice.owned), options) : null, slots:pathBySlot(levels), zones:shoppingList(levels, options) };
    }
    const itemHtml = (choice, stars) => `${choice.owned || !onStar || !stars ? '' : `<button type="button" class="path-star" data-path-star="${esc(choice.key)}" aria-pressed="${stars.has(choice.key)}" title="Save it, so Zomm points it out when its mob is up">${stars.has(choice.key) ? '★' : '☆'}</button> `}<button type="button" data-path-item="${esc(choice.name)}" ${itemAttrs(choice.name, 'gear-name')}>${esc(choice.name)}${tag(choice.tier)}</button>`;
    const sourceHtml = (choice, level) => {
        if (choice.owned) return `<span class="path-mine">You have it: ${esc(place(choice.owned))}</span>`;
        const list = whereFrom(choice, { ...result.options, level });
        return list.slice(0, 2).map(source => `<button type="button" data-path-npc="${esc(source.name)}" data-path-raid="${source.raid}">${esc(source.name)}</button> <small>level ${source.level}, ${esc(source.zone)}${source.raid ? ', raid' : ''}</small>`).join('<br>') + (list.length > 2 ? ` <small>and ${list.length - 2} more</small>` : '');
    };
    const notes = (choice, level) => [choice.limit ? `needs level ${choice.limit}` : '', choice.effect > level ? `effect starts at level ${choice.effect}` : choice.hasEffect ? 'has an effect, not counted' : ''].filter(Boolean).join(', ');
    function levelHtml(stars) {
        const { levels, mine, to } = result, level = Math.min(saved.level, to), { set } = levels[level - 1], own = mine?.[level - 1].set;
        const rows = PATH_SLOTS.map(slot => {
            const picks = set[slot.id] || []; if (!picks.length) return `<tr><th scope="row">${slot.label}</th><td colspan="3"><span class="gear-note">${slot.id === 'secondary' && set.primary?.[0]?.choice.twoHand ? 'Empty: the weapon above takes both hands' : 'Nothing listed yet'}</span></td></tr>`;
            const spare = (own?.[slot.id] || []).filter(row => !picks.some(pick => pick.choice.id === row.choice.id));
            return picks.map((row, nth) => { const note = notes(row.choice, level), old = !row.choice.owned && spare.length ? spare.pop() : null;
                return `<tr${row.choice.owned ? '' : ' class="is-new"'}>${nth ? '' : `<th scope="row" rowspan="${picks.length}">${slot.label}</th>`}<td>${itemHtml(row.choice, stars)}${note ? `<small>${esc(note)}</small>` : ''}</td><td>${esc(shortStats(row.choice))}${old ? `<small>over your ${esc(old.choice.name)}${tag(old.choice.tier)}: ${esc(shortStats(old.choice))}</small>` : ''}</td><td>${sourceHtml(row.choice, level)}</td></tr>`; }).join('');
        }).join('');
        return `<table class="path-table"><thead><tr><th>Slot</th><th>Wear at level ${level}</th><th>Stats</th><th>Where</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
    const span = (a, b) => a === b ? `Level ${a}` : `Levels ${a} to ${b}`;
    function render(force = false) {
        if (!visible) return;
        const data = getData(), next = JSON.stringify([data.signature, saved.classes, saved.focus, saved.get, saved.above, saved.raids, saved.own, saved.tier]);
        if (!data.ready) { root.innerHTML = `<h2>Gear for every level</h2><p class="gear-note">${esc(data.message)}</p>`; signature = ''; return; }
        const classes = saved.classes.length ? saved.classes : data.classes;
        if (next !== signature || !result) {
            if (classes.length) {
                if (!waiting) { if (!result) root.innerHTML = '<h2>Gear for every level</h2><p class="gear-note">Working out every level…</p>'; else root.classList.add('is-working'); waiting = setTimeout(() => { waiting = 0; if (!visible) return; signature = next; result = work(getData()); root.classList.remove('is-working'); render(true); }, 30); }
                return;
            }
            signature = next; result = null;
        } else if (!force) return;
        const active = document.activeElement, focus = root.contains(active) ? active.dataset.pathFocus : '', stars = data.stars;
        const option = (value, label, now) => `<option value="${value}"${String(now) === String(value) ? ' selected' : ''}>${label}</option>`, level = Math.min(saved.level, result?.to || 55);
        const fetched = result?.zones.reduce((sum, zone) => sum + zone.rows.length, 0) || 0;
        root.innerHTML = `<div class="gear-head"><h2>Gear for every level</h2></div>
            <p class="gear-note">The best piece for each slot at every level, for the climb after a reincarnation. Very few items list a level limit, so what counts is what you can get and what each stat is worth at that level.</p>
            <div class="goal-classes" role="group" aria-label="Classes">${CLASS_CODES.map(code => `<button type="button" data-path-class="${code}" data-path-focus="c-${code}" aria-pressed="${classes.includes(code)}">${code}</button>`).join('')}${saved.classes.length && data.classes.length ? '<button type="button" data-path-current data-path-focus="current">Use my current classes</button>' : ''}</div>
            <div class="path-controls">
                <label>Get gear <select data-path-set="get" data-path-focus="get">${option('now', `before I reset (mobs up to level ${data.level || 55})`, saved.get)}${option('climb', 'on the way up', saved.get)}</select></label>
                ${saved.get === 'climb' ? `<label>From mobs <select data-path-set="above" data-path-focus="above">${option(0, 'up to my level', saved.above)}${option(3, 'up to 3 levels above me', saved.above)}${option(5, 'up to 5 levels above me', saved.above)}</select></label>` : ''}
                <label>Pick for <select data-path-set="focus" data-path-focus="focus">${Object.entries(FOCUSES).map(([id, label]) => option(id, label, saved.focus)).join('')}</select></label>
                <label>Drops at <select data-path-set="tier" data-path-focus="tier">${Array.from({ length:12 }, (_, value) => option(value, value ? `+${value}` : 'base', saved.tier)).join('')}</select></label>
                <label><input type="checkbox" data-path-check="own" data-path-focus="own"${saved.own ? ' checked' : ''}> Count gear I own</label>
                <label><input type="checkbox" data-path-check="raids" data-path-focus="raids"${saved.raids ? ' checked' : ''}> Include raid drops</label>
            </div>
            ${!result ? '<p class="gear-note">Pick up to three classes above.</p>' : `
            <div class="path-level"><button type="button" data-path-step="-1" data-path-focus="down" aria-label="One level down"${level <= 1 ? ' disabled' : ''}>−</button><label>Level <b>${level}</b> <input type="range" min="1" max="${result.to}" value="${level}" data-path-level data-path-focus="level" aria-label="Level"></label><button type="button" data-path-step="1" data-path-focus="up" aria-label="One level up"${level >= result.to ? ' disabled' : ''}>+</button></div>
            <div data-path-body>${levelHtml(stars)}</div>
            <details data-path-open="zones"${open.has('zones') ? ' open' : ''}><summary>What to get, by zone (${fetched})</summary>${result.zones.map(zone => `<div class="gear-slot"><h3>${esc(zone.zone)}</h3><ul class="gear-list path-list">${zone.rows.map(row => `<li><span>${itemHtml(row.choice, stars)}</span><span>${span(row.first, row.last)}</span><span>${row.sources.slice(0, 2).map(source => `<button type="button" data-path-npc="${esc(source.name)}" data-path-raid="${source.raid}">${esc(source.name)}</button> <small>level ${source.level}</small>`).join(', ')}</span></li>`).join('')}</ul></div>`).join('') || '<p class="gear-note">Nothing: what you own is as good or better at every level.</p>'}</details>
            <details data-path-open="slots"${open.has('slots') ? ' open' : ''}><summary>The whole climb, slot by slot</summary>${result.slots.map(slot => `<div class="gear-slot"><h3>${slot.label}</h3><ul class="gear-list path-list">${slot.runs.map(run => `<li><span>${span(run.from, run.to)}</span><span>${run.rows.map(row => itemHtml(row.choice, null)).join('<br>')}</span><span>${run.rows.map(row => sourceHtml(row.choice, run.from).split('<br>')[0]).join('<br>')}</span></li>`).join('')}</ul></div>`).join('')}</details>
            <p class="gear-note">Picks use rough points, not exact game math, and leave out effects, focuses and procs. ${result.counts.noSource.toLocaleString('en-US')} pieces your classes can use are left out because the wiki lists no mob for them, or not its level. Most of those are quest rewards, crafted or vendor gear. A missing level limit means the wiki doesn’t list one, so check the item in game. ${saved.own ? (data.owned?.size ? `Your own gear counts from level 1, as of the inventory you imported ${data.imported}. If that is old, type /outputfile inventory in game and import it again (Character → Import files). No official note says what happens to gear in a reincarnation, so ask first, or turn off “Count gear I own”.` : 'Import your inventory (Character → Import files) to have your own gear counted.') : ''}</p>`}`;
        if (focus) root.querySelector(`[data-path-focus="${CSS.escape(focus)}"]`)?.focus();
    }
    const change = patch => { saved = clean({ ...saved, ...patch }); save(); render(true); };
    root.addEventListener('input', event => { if (event.target.dataset.pathLevel === undefined || !result) return; saved.level = Number(event.target.value); event.target.closest('label').querySelector('b').textContent = saved.level; root.querySelector('[data-path-body]').innerHTML = levelHtml(getData().stars); });
    root.addEventListener('change', event => {
        const field = event.target.dataset;
        if (field.pathLevel !== undefined) change({ level:Number(event.target.value) });
        else if (field.pathSet) change({ [field.pathSet]:['above', 'tier'].includes(field.pathSet) ? Number(event.target.value) : event.target.value });
        else if (field.pathCheck) change({ [field.pathCheck]:event.target.checked });
    });
    root.addEventListener('toggle', event => { const name = event.target.dataset?.pathOpen; if (name) event.target.open ? open.add(name) : open.delete(name); }, true);
    root.addEventListener('click', event => {
        const at = key => event.target.closest?.(`[data-path-${key}]`), star = at('star'), item = at('item'), npc = at('npc'), code = at('class'), step = at('step');
        if (star) { onStar?.(star.dataset.pathStar); render(true); } else if (item) openItem?.(item.dataset.pathItem); else if (npc) openNpc?.(npc.dataset.pathNpc, npc.dataset.pathRaid === 'true');
        else if (step) change({ level:Math.max(1, Math.min(result?.to || 55, saved.level + Number(step.dataset.pathStep))) });
        else if (at('current')) change({ classes:[] });
        else if (code) { const now = saved.classes.length ? saved.classes : getData().classes, id = code.dataset.pathClass; change({ classes:now.includes(id) ? now.filter(value => value !== id) : [...now, id].slice(-3) }); }
    });
    return { show() { visible = true; render(true); }, hide() { visible = false; }, render };
}
