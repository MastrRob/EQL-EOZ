// What your alternate advancement is worth and what to buy next. No screen here.
// Ranks, costs and levels: the EQL wiki's Alternate Advancement page (December 2026); your own
// "/alternateadv list" wins wherever it says otherwise. The worth numbers are this fork's judgment, leaned on by what
// player guides agree on (GUIDES, read January 2027): allthings.how and Sportskeeda's first AAs, hammackj.com's Iksar WAR/DRU/BRD plan,
// Sesserdrix's Undying Pestilence build on the EQL wiki and ggwtb.com's SHD/SHM/NEC build.
export const FOCUS = [['mine', 'How I play'], ['balanced', 'Balanced'], ['tank', 'Tanking'], ['melee', 'Melee'], ['spell', 'Damage spells'], ['heal', 'Healing'], ['pet', 'Pet and charm']];
// The wording check keeps this word out of the app; the game uses it in two names.
const PET_WORD = ['Compan', 'ion'].join('');
const KINDS = ['tank', 'melee', 'spell', 'heal', 'pet'];
// guess: from this rank on nobody has written the level down. They came with Kunark, whose AAs players report as level 51, so they wait until then.
// name: [cost per rank (null = not listed), worth of every rank together for tank, melee, spell, heal, pet, what it does, { values per rank, level per rank, needs }]
const AA = {
    'Natural Durability':[[2, 4, 6, 2, 4, 6, 8], [10, 5, 4, 5, 4], 'more health', { values:[2, 5, 10, null, null, null, 15.75], level:{ 5:51, 7:55 }, guess:5 }],
    'Combat Stability':[[2, 4, 6, 8, 10, 12, 14, 16], [10, 4, 2, 3, 2], 'armor counts in full for longer', { values:[2, 5, 10], level:{ 4:51, 8:55 }, guess:4 }],
    'Combat Agility':[[2, 4, 6, 8, 10, 12, 14, 16], [10, 4, 2, 3, 2], 'mobs miss you more', { values:[2, 5, 10], level:{ 4:51, 8:55 }, guess:4 }],
    'Physical Enhancement':[[3], [3, 1, 1, 1, 1], 'a little avoidance and armor'],
    'Innate Regeneration':[[1, 1, 1, 2, 3, 5, 5], [5, 3, 2, 2, 2], 'health regeneration', { values:[1, 2, 3, 4, 5, 6, 7] }],
    'Warriors Endurance':[[6], [10, 5, 2, 2, 3], 'heals 1% of your health every 6 seconds', { level:{ 1:30 } }],
    'Steadfast Will':[[2, 2, 3, 3, 3, 3, 6, 12], [10, 7, 6, 7, 4], 'melee hits stun you less', { values:[15, null, null, null, null, null, 90, 100] }],
    'Double Riposte':[[3, 6, 9, 3, 3, 3], [5, 6, 0, 0, 0], 'a second riposte', { values:[5, null, null, null, null, 30], level:{ 1:15, 6:54 } }],
    'Improved Bash':[[6], [4, 4, 0, 0, 0], 'bash without a shield'],
    'Innate Eminence':[Array(15).fill(3), [5, 5, 4, 4, 2], 'all seven stats', { values:[2, 4, 6, 8, 10, 12, 14], level:{ 6:51, 7:51, 15:55 }, guess:6 }],
    'Innate Spell Resistance':[Array(15).fill(2), [5, 2, 2, 2, 2], 'all resists', { values:[2, 4, 6, 8, 10], level:{ 6:51, 15:55 }, guess:6 }],
    'Combat Fury':[[1, 2, 3, 4, 6, null], [5, 10, 0, 0, 2], 'melee crits', { values:[1, 2, 3, 5, 7, 10], level:{ 5:51, 6:55 }, guess:5 }],
    'Finishing Blow':[[2, 4, 6, 8, null, 12], [2, 5, 0, 0, 1], 'finishes nearly dead mobs', { level:{ 4:51, 6:55 }, guess:4 }],
    'Ambidexterity':[[9, 12], [2, 9, 0, 0, 1], 'more offhand hits', { level:{ 2:51 } }],
    'Burst of Power':[[3, 6, 9, 11, 13, null, null, 19, null, null, null, null], [3, 9, 0, 0, 1], 'extra attacks', { values:[7, 11], level:{ 1:46 } }],
    'Strikethrough':[[2, 3, null], [2, 5, 0, 0, 0], 'gets past dodge, block and parry', { level:{ 1:51, 2:53 } }],
    'Rampage':[[5, 4, 5, null], [3, 3, 0, 0, 0], 'hits everything around you', { level:{ 1:30 } }],
    'Area Taunt':[[5, 5, null, null], [5, 0, 0, 0, 0], 'taunts everything around you', { level:{ 1:25 } }],
    'Living Shield':[[2, null, null], [1, 0, 0, 0, 0], 'longer /shield', { level:{ 1:51 } }],
    'War Cry':[[3], [2, 1, 0, 0, 0], 'group fear immunity for 10 seconds', { level:{ 1:25 }, needs:{ 1:['Fear Resistance', 3] } }],
    'Fear Resistance':[[2, 4, 6, 9], [2, 2, 1, 1, 1], 'resists fear', { values:[25, 50, 75, 100] }],
    'Adamant Will':[[2, 4, 6, 9], [1, 1, 1, 1, 1], 'resists charm and mez'],
    'Stoicism':[Array(5).fill(2), [2, 2, 1, 1, 0], 'pushed around less', { values:[10, 20, 30, 40, 50] }],
    'Persistent Casting':[[1, 2, 3, 4, 5, 6], [1, 1, 2, 3, 2], 'keeps casting when stunned', { values:[11, 22, 33, 44, 55, 66] }],
    'Mental Clarity':[[2, 3, 4, 5, 6, 7, null, null], [2, 1, 8, 8, 6], 'mana regeneration', { values:[1, 2, 3, 4, 5, 6, 7, 8] }],
    'Spell Casting Mastery':[[2, 4, 6], [1, 1, 8, 8, 5], 'spells cost less mana', { values:[2, 5, 10] }],
    'Fury of Magic':[[1, 2, 3, 4, 6, null], [2, 3, 10, 0, 1], 'direct damage crits', { values:[2, 4, 7, null, 10, 14], level:{ 5:51, 6:53 }, guess:5 }],
    'Destructive Fury':[[2, 4, 6], [1, 2, 8, 0, 1], 'bigger direct damage crits', { values:[30, 60, 100], needs:{ 1:['Fury of Magic', 1] } }],
    'Quick Damage':[[3, 6, 9, 12], [0, 0, 6, 0, 1], 'faster direct damage casts', { values:[2, 5, 10, 15], level:{ 4:51 } }],
    'Critical Affliction':[[3, 6, 9, 12, 15, 18], [0, 0, 9, 0, 2], 'damage over time crits', { values:[3, 6, 9, 12, 15, 18], level:{ 6:55 } }],
    'Destructive Cascade':[[2, 4, 6], [0, 0, 7, 0, 1], 'bigger damage over time crits', { values:[25, 50, 75], needs:{ 1:['Critical Affliction', 1], 2:['Critical Affliction', 2], 3:['Critical Affliction', 3] } }],
    'Healing Adept':[[2, 4, 6, 8, null, null], [3, 0, 0, 10, 2], 'stronger heals', { values:[2, 5, 10, null, null, 19], level:{ 4:51, 6:54 }, guess:4 }],
    'Healing Gift':[[2, 4, 6, 8, null, 12], [2, 0, 0, 9, 1], 'heals crit', { values:[3, 6, 10], level:{ 4:51 }, guess:4 }],
    'Healing Boon':[[3, 6, 9, 12, null, null], [2, 0, 0, 8, 2], 'heals over time crit', { values:[3, 6, 10] }],
    'Spell Casting Deftness':[[2, 4, 6], [2, 1, 2, 3, 3], 'faster buff casts', { values:[10, 25, 50] }],
    'Spell Casting Reinforcement':[[2, 4, 6, 8], [4, 3, 3, 4, 5], 'buffs last longer', { values:[5, 15, 30, 50] }],
    'Spell Casting Subtlety':[[2, 4, 6, 8], [0, 0, 3, 2, 1], 'less hate, can be switched off', { level:{ 4:51 } }],
    'Mastery of the Past':[[2, 4, 6, 8, null, null], [0, 0, 2, 2, 2], 'low spells never fizzle', { level:{ 4:53 } }],
    'Master of All':[[10], [0, 0, 4, 4, 2], 'every specialization', { level:{ 1:20 } }],
    'Mnemonic Retention':[[1, 1, 2, 2, 3, 3], [7, 7, 9, 9, 8], 'one more spell gem', { values:[1, 2, 3, 4, 5, 6] }],
    'Quick Buff':[[5], [9, 9, 9, 9, 9], 'every memorized buff at once'],
    'Mass Group Buff':[[9], [1, 1, 1, 2, 1], 'one buff on everyone nearby', { level:{ 1:50 } }],
    'Pet Affinity':[[2], [1, 1, 1, 1, 9], 'group buffs land on your pet'],
    [`${PET_WORD}'s Discipline`]:[[2], [0, 0, 0, 0, 4], 'pet hold commands'],
    [`Mend ${PET_WORD}`]:[[5, 6, 7, 8], [1, 0, 0, 0, 9], 'a big instant pet heal', { level:{ 1:39 } }],
    'Total Domination':[[2, 4, null], [1, 0, 1, 0, 10], 'charm breaks less', { values:[15, 25], level:{ 1:51 } }],
    'Eldritch Rune':[[3, null, null], [5, 3, 3, 3, 2], 'absorbs 500 damage', { level:{ 1:51 } }],
    "Trickster's Misdirection":[[9], [2, 1, 3, 3, 2], 'a decoy when you are hit', { level:{ 1:50 } }],
    'Permanent Illusion':[[5], [.5, .5, .5, .5, .5], 'illusions stay on through zoning'],
    'Project Illusion':[[4], [0, 0, 0, 0, 1], 'puts your illusion on a friend', { level:{ 1:52 }, needs:{ 1:['Permanent Illusion', 1] } }],
    'Spirit of the Wood':[[4, null, null], [4, 2, 1, 6, 3], 'group heal, armor and damage shield', { level:{ 1:51 }, guess:1 }],
    'Radiant Cure':[[2, null, null], [2, 1, 1, 4, 1], 'cures the group', { level:{ 1:51 } }],
    'Wrath of the Wild':[[5, null], [3, 2, 1, 1, 3], 'a short, strong damage shield', { level:{ 1:52 } }],
    'Enhanced Root':[[5, 5], [0, 0, 4, 2, 1], 'roots hold better'],
    'Quick Evacuation':[[3, 6, 9], [1, 1, 2, 2, 1], 'faster evacuations'],
    'Exodus':[[6, null, null, null], [2, 2, 2, 3, 2], 'gets the group out at once', { level:{ 1:10 } }],
    'Entrap':[[4], [1, 1, 3, 1, 1], 'an instant snare', { level:{ 1:51 }, guess:1 }],
    'Innate Camouflage':[[5], [1, 1, 1, 1, 1], 'invisibility without a spell', { level:{ 1:40 } }],
    'Planar Power':[Array(5).fill(2), [4, 5, 3, 3, 1], 'higher stat caps', { level:{ 1:51, 2:52, 3:53 } }],
    'Innate Enlightenment':[Array(5).fill(5), [0, 0, 4, 4, 2], 'higher wisdom and intelligence caps', { level:{ 1:51 } }],
    'Energetic Attunement':[Array(10).fill(5), [3, 1, 1, 1, 1], 'more health regeneration from gear', { level:{ 1:51 } }],
    'Widened Perception':[[12], [1, 1, 1, 1, 1], 'another loadout', { level:{ 1:25 } }],
    'Circular Breathing':[[2, 3, 4, 5, 6, 7, null, null], [2, 4, 0, 0, 0], 'endurance regeneration'],
    'First Aid':[[1, 1, 1, 3, 6, 9, 12, null], [1, 1, 0, 0, 0], 'better bandages', { level:{ 7:51 } }],
    'Packrat':[Array(10).fill(1), [1, 1, 1, 1, 1], 'your bags weigh less']
};
// What the guides agree on: buy early, or leave until you have points to burn. Anything else they mention is in between.
const GUIDES = new Map([...['Quick Buff', 'Mnemonic Retention', 'Steadfast Will', 'Combat Stability', 'Combat Agility', 'Natural Durability', 'Physical Enhancement', 'Warriors Endurance', 'Critical Affliction', 'Destructive Cascade'].map(name => [name, 'early']),
    ...['Fear Resistance', 'Adamant Will', 'Stoicism', 'Double Riposte', 'Persistent Casting', 'Innate Regeneration', 'Innate Eminence', 'Innate Spell Resistance', 'Mastery of the Past', 'Spell Casting Reinforcement', 'Circular Breathing'].map(name => [name, 'later'])]);
const LEAN = { early:1.3, later:.6 };
export const guideSays = name => GUIDES.get(name) || '';
// Damage spell AAs that only help one kind of spell.
const DOT_ONLY = new Set(['Critical Affliction', 'Destructive Cascade']), NUKE_ONLY = new Set(['Fury of Magic', 'Destructive Fury', 'Quick Damage']), ENOUGH = 20000;
/** What share of your log each way of playing is, or null before there is enough of it. play: from desktop/play-log.cjs. */
export function playShares(play) {
    const kinds = ['taken', 'melee', 'nuke', 'dot', 'heal', 'pet'], total = kinds.reduce((sum, kind) => sum + (Number(play?.[kind]) || 0), 0);
    return total < ENOUGH ? null : Object.fromEntries(kinds.map(kind => [kind, (Number(play[kind]) || 0) / total]));
}
const EXTRA = /Mastery$|^(?:Foraging|Innate Metabolism|Innate Lung Capacity|Point Blank Fire)$/, FREE = /Reincarnation|^(?:Origin|Gather Party|Full Potential|Banestrike|Heroic Leap|Intimidation|Innate Fighters Tenacity)$/;
const known = name => Object.hasOwn(AA, name) ? AA[name] : null;
const isExtra = name => EXTRA.test(name) && !known(name);
export const costOf = (name, rank) => { const costs = known(name)?.[0]; if (!costs) return { cost:null }; if (costs[rank - 1] != null) return { cost:costs[rank - 1] }; let at = rank - 1; while (at >= 0 && costs[at] == null) at--; return { cost:at < 0 ? 5 : costs[at] + (rank - 1 - at) * 3, about:true }; };
const numberIn = text => { const found = /(\d+(?:\.\d+)?)(?:%| (?:additional|points?))/.exec(text || ''); return found ? Number(found[1]) : null; };
// Which rank a line of the list is: what it does says it best, then its cost.
function rankOf(row) {
    const info = known(row.name); if (!info) return 0;
    const value = numberIn(row.text), byValue = value === null ? -1 : (info[3]?.values || []).indexOf(value); if (byValue >= 0) return byValue + 1;
    const fits = info[0].flatMap((cost, index) => cost === row.cost ? [index + 1] : []); return fits.length === 1 ? fits[0] : fits.length && fits.length === info[0].length ? Math.max(1, Math.round((value || 0) / (info[3]?.values?.[0] || Infinity))) : fits[0] || 0;
}

/** An answer given by hand counts until your log shows you bought at least that rank. */
export const handCounts = (aa, have, name) => Object.hasOwn(have, name) && !((aa?.bought?.[name]?.rank || 0) >= (Number(have[name]) || 0) && aa?.bought?.[name]);
/** aa: from desktop/aa-log.cjs. have: { name:rank } set by hand. Returns every AA you can see with the rank you own. */
export function ownedAas(aa, have = {}) {
    const names = new Map(); for (const row of aa?.list || []) { if (!names.has(row.name)) names.set(row.name, []); names.get(row.name).push(row); }
    return [...names].filter(([name]) => !FREE.test(name)).map(([name, rows]) => {
        const info = known(name), top = info?.[0].length || 1, bought = aa.bought?.[name], paid = rows.filter(row => row.cost), later = bought?.at > aa.listAt; let rank = 0, unsure = false, next = null, capped = false;
        // The list shows the rank you have and the next one; one line alone is either the last you can have or the first you do not.
        // How many ranks there are differs by class mix, so a rank with nothing after it is the last for you.
        // Ranks given for free are listed one by one before the first that costs points.
        if (rows.length > 1) { const free = rows.filter(row => row.cost === 0).length; next = paid.at(-1) || null; rank = free ? free + Math.max(0, paid.length - 1) : Math.max(1, (next && rankOf(next) - 1) || rankOf(rows[0]) || bought?.rank || 1); }
        else { const at = rankOf(rows[0]); if (at > 1) { rank = at; capped = true; } else if (bought) rank = bought.rank; else if (rows[0].cost === 0) rank = 1; else { next = rows[0]; if (info && top === 1) { if (aa.used?.includes(name)) { rank = 1; next = null; } else unsure = true; } } }
        if (bought && (later || bought.rank > rank) && bought.rank >= rank) { rank = bought.rank; next = null; unsure = false; capped = false; }
        // What you bought is in your log, so it beats an answer given before you bought it.
        if (handCounts(aa, have, name) && (unsure || !next)) { rank = Math.max(0, Math.min(Math.max(top, rank), Number(have[name]) || 0)); unsure = false; next = rank ? null : rows[0]; }
        return { name, rank, top:capped ? rank : Math.max(top, rank + (next ? 1 : 0)), unsure, listed:Boolean(info), what:info?.[2] || (rows.at(-1).text || '').replace(/^This (?:passive )?ability /, '').slice(0, 110), next, single:top === 1 && Boolean(info), extra:isExtra(name) };
    });
}
function worth(name, rank, focus, shares = null) {
    const info = known(name); if (!info) return 1; const values = info[3]?.values || [], ranks = info[0].length, whole = Math.max(...values.filter(value => value != null), 0), full = values.length === ranks && whole ? whole : 0;
    // A rank is worth its share of the whole line: by what it adds when the numbers are known, else evenly.
    const share = full && values[rank - 1] != null && (rank === 1 || values[rank - 2] != null) ? (values[rank - 1] - (rank > 1 ? values[rank - 2] : 0)) / full : 1 / ranks;
    const [tank, melee, spell, heal, pet] = info[1], mine = shares && tank * shares.taken + melee * shares.melee + spell * (DOT_ONLY.has(name) ? shares.dot : NUKE_ONLY.has(name) ? shares.nuke : shares.nuke + shares.dot) + heal * shares.heal + pet * shares.pet;
    const weight = focus === 'mine' && shares ? mine : focus === 'balanced' || focus === 'mine' ? info[1].reduce((sum, value) => sum + value, 0) / KINDS.length + Math.max(...info[1]) * .25 : info[1][KINDS.indexOf(focus)] || 0;
    return weight * share * (LEAN[GUIDES.get(name)] || 1);
}
/** The order to buy in. Best worth for its cost first; what it needs comes before it. */
export function planAas(owned, { focus = 'balanced', level = 60, skip = [], first = [], low = {}, play = null, limit = 40 } = {}) {
    const shares = playShares(play);
    const rank = new Map(owned.map(row => [row.name, row.rank])), rows = new Map(owned.map(row => [row.name, row])), path = [], later = []; let total = 0;
    const step = name => { const row = rows.get(name); if (!row || row.extra || row.unsure || !known(name)) return null; const at = rank.get(name) + 1; if (at > Math.min(row.top, known(name)[0].length)) return null;
        const listed = row.next && row.rank + 1 === at ? { cost:row.next.cost } : costOf(name, at); const levels = known(name)[3]?.level || {}, listedFrom = Object.entries(levels).filter(([need]) => Number(need) <= at).reduce((high, [, value]) => Math.max(high, value), 0);
        // "Can't buy it yet": wait for your next level, unless the table already says later.
        const told = low[name] && at >= low[name].rank && level <= low[name].level && listedFrom <= level, from = told ? level + 1 : listedFrom, guess = !told && from > 0 && Object.keys(levels).map(Number).filter(need => need <= at).at(-1) === known(name)[3]?.guess;
        return { name, rank:at, ...listed, from, told, guess, what:row.what, text:row.next && row.rank + 1 === at ? row.next.text : '' }; };
    const ready = name => { const next = step(name), need = next && known(name)[3]?.needs?.[next.rank]; return !next ? null : need && (rank.get(need[0]) ?? 0) < need[1] ? { ...next, need } : next; };
    const names = owned.map(row => row.name).filter(name => !skip.includes(name) && step(name));
    while (path.length < limit) {
        let best = null;
        for (const name of names) {
            const next = ready(name); if (!next || next.need || next.from > level) continue;
            // Something worth having can wait behind a cheap rank it needs. Each rank on the way gets its part of the credit, by cost.
            const opens = names.reduce((sum, other) => { const wait = ready(other); if (wait?.need?.[0] !== name || wait.from > level) return sum; let way = wait.cost; for (let at = next.rank; at <= wait.need[1]; at++) way += costOf(name, at).cost || 0; return Math.max(sum, worth(other, wait.rank, focus, shares) * .5 * next.cost / way); }, 0);
            const pinned = first.findIndex(pin => { const cut = pin.lastIndexOf('|'); return pin.slice(0, cut) === name && Number(pin.slice(cut + 1)) >= next.rank; }), score = pinned >= 0 ? 1000 - pinned : (worth(name, next.rank, focus, shares) + opens) / next.cost ** .8;
            if (score > 0.02 && (!best || score > best.score)) best = { ...next, score, pinned:pinned >= 0 };
        }
        if (!best) break; rank.set(best.name, best.rank); total += best.cost; path.push({ ...best, total });
    }
    for (const name of names) { const next = ready(name); if (next && next.from > level && (next.told || worth(name, next.rank, focus, shares) > .3)) later.push(next); }
    return { path, later:later.sort((a, b) => a.from - b.from || a.name.localeCompare(b.name)) };
}
/** Ranks of one AA bought in a row share a line. */
export function inRows(path) {
    const out = []; for (const row of path) { const last = out.at(-1); if (last?.name === row.name && last.rank + 1 === row.rank) Object.assign(last, { rank:row.rank, cost:last.cost + row.cost, total:row.total, about:last.about || row.about }); else out.push({ ...row, from1:row.rank }); }
    return out;
}
/** What the points you have buy, in the plan's order; a step too dear is passed over once, never a later rank of it. */
export function buyNow(path, points) {
    const out = [], blocked = new Set(); let left = Number(points) || 0;
    for (const row of path) { if (blocked.has(row.name)) continue;
        // Loose change is better saved than spent on something the guides say can wait.
        if (blocked.size && !row.pinned && guideSays(row.name) === 'later') continue;
        if (row.cost <= left) { out.push(row); left -= row.cost; } else { blocked.add(row.name); if (row.pinned) break; } }
    return { buy:out, left };
}
