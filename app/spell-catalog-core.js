// Spell catalog parsing for automatic buff/debuff timers. Pure functions:
// they turn EQL wiki {{Spellpage}} wikitext into small records and look up
// the log messages Legends prints when a spell lands or wears off.

const TICK_MS = 6000;
const MAX_FIELD = 300;
const UNITS = [
    [/^(?:s|sec|secs|second|seconds)$/i, 1000], [/^(?:m|min|mins|minute|minutes)$/i, 60000],
    [/^(?:h|hr|hrs|hour|hours)$/i, 3600000], [/^(?:t|tick|ticks)$/i, TICK_MS]
];
// Log text placeholders the wiki uses for the target's name.
const PLACEHOLDER = /^(?:someone|player|soandso|target|%t|\[target\])\b\s*/i;

const clean = value => String(value ?? '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]+>/g, '').replace(/'{2,}/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD);
export const foldMessage = value => clean(value).toLowerCase().replace(/[.!]+$/, '').trim();

function unitMs(unit) { for (const [pattern, ms] of UNITS) if (pattern.test(unit)) return ms; return 0; }
// Adds every "number unit" pair: "2 Min 30 Sec", "1m 36s", "6 ticks".
function amount(text) {
    let total = 0;
    for (const match of String(text).matchAll(/(\d+(?:\.\d+)?)\s*([a-z]+)/gi)) {
        const ms = unitMs(match[2]);
        if (ms) total += Number(match[1]) * ms;
    }
    return Math.round(total);
}

// "11 Min" · "36 minutes" · "6 ticks" · "1.3 minutes @L1 to 19 minutes @L60"
export function parseDuration(raw) {
    const text = clean(raw);
    if (!text || /^(?:instant|none|n\/a|0)$/i.test(text) || /permanent|until (?:cancel|death|zoned?)/i.test(text)) return null;
    const range = /(\d+(?:\.\d+)?\s*[a-z]+)\s*@\s*L?(\d+)\s*(?:to|-|–)\s*(\d+(?:\.\d+)?\s*[a-z]+)\s*@\s*L?(\d+)/i.exec(text);
    if (range) {
        const minMs = amount(range[1]), maxMs = amount(range[3]);
        if (minMs > 0 && maxMs > 0) return { text, minMs, maxMs, minLevel:Number(range[2]), maxLevel:Number(range[4]) };
    }
    const fixed = amount(text);
    return fixed > 0 ? { text, minMs:fixed, maxMs:fixed, minLevel:0, maxLevel:0 } : null;
}

// Duration for a caster level; unknown level uses the longest value.
export function durationAt(duration, level = 0) {
    if (!duration) return 0;
    const { minMs, maxMs, minLevel, maxLevel } = duration;
    if (!level || !minLevel || !maxLevel || maxLevel <= minLevel) return maxMs;
    if (level <= minLevel) return minMs;
    if (level >= maxLevel) return maxMs;
    return Math.round(minMs + (maxMs - minMs) * (level - minLevel) / (maxLevel - minLevel));
}

function templateFields(wikitext) {
    const text = String(wikitext || '');
    // Pages use {{Spellpage|…}} or the newer {{Spellpagesmart|…}}.
    const start = text.search(/\{\{\s*Spellpage(?:smart)?\s*\|/i);
    if (start === -1) return null;
    const fields = {};
    // Fields are "| name = value" lines; values end at the next field or template close.
    const body = text.slice(start).replace(/^\{\{\s*Spellpage(?:smart)?\s*/i, '');
    for (const match of body.matchAll(/\|\s*([a-z_]+)\s*=([\s\S]*?)(?=\n\s*\||\|\s*[a-z_]+\s*=|\n?\s*\}\}|$)/gi)) {
        const key = match[1].toLowerCase();
        if (!(key in fields)) fields[key] = match[2];
    }
    return fields;
}

export function parseClasses(raw) {
    const result = [];
    for (const match of String(raw || '').matchAll(/\[\[([A-Za-z ]+?)\]\]\s*-\s*Level\s*(\d+)/g)) result.push({ className:match[1].trim(), level:Number(match[2]) });
    return result.slice(0, 20);
}

export function parseSpellPage(wikitext, title = '') {
    const fields = templateFields(wikitext);
    if (!fields) return null;
    const name = clean(fields.spellname || title).slice(0, 120);
    if (!name) return null;
    const type = clean(fields.spell_type);
    const castOnOther = clean(fields.msg_cast_on_other).replace(PLACEHOLDER, '');
    return {
        name, title:clean(title || name).slice(0, 160),
        harmful:/detriment/i.test(type), type:type.slice(0, 40),
        duration:parseDuration(fields.duration),
        // "Permanent"/"until cancelled" buffs still have a wear-off line; they
        // are shown as "on" until it arrives, and the real time is learned.
        open:/permanent|until (?:cancel|death|zoned?)/i.test(clean(fields.duration)),
        castOnYou:clean(fields.msg_cast_on_you), castOnOther, wearsOff:clean(fields.msg_wears_off),
        // The wiki tags each spell's expansion ({{Kunark Era}}); untagged is ''.
        era:((/\{\{\s*([A-Za-z ]+?)\s+Era\s*\}\}/i.exec(String(wikitext || '')) || [])[1] || '').trim().toLowerCase(),
        classes:parseClasses(fields.classes), npcOnly:/cast by .*NPCs? only|npc only/i.test(String(fields.classes || ''))
    };
}

// Lookup tables keyed by folded message text. Several spells can share a
// message; callers receive every candidate and resolve ambiguity themselves.
export function buildSpellIndex(spells = []) {
    const byYou = new Map(), byOther = new Map(), byWearOff = new Map(), byName = new Map(), bySquash = new Map();
    // Messages that instant spells (nukes, heals) also use: "You feel your skin
    // freeze." is both a frost nuke and a lasting debuff, so it proves nothing.
    const instantYou = new Map();
    const add = (map, key, spell) => { if (!key || key.length < 6) return; const list = map.get(key) || []; if (list.length < 24) list.push(spell); map.set(key, list); };
    for (const spell of spells) {
        if (!spell?.name) continue;
        if (!spell.duration && !spell.open) { const key = foldMessage(spell.castOnYou); if (key && !instantYou.has(key)) instantYou.set(key, spell.name); continue; }
        // First wins: callers list the likeliest version of a name first.
        if (!byName.has(spell.name.toLowerCase())) byName.set(spell.name.toLowerCase(), spell);
        if (!bySquash.has(squashName(spell.name))) bySquash.set(squashName(spell.name), spell);
        add(byYou, foldMessage(spell.castOnYou), spell);
        add(byOther, foldMessage(spell.castOnOther), spell);
        add(byWearOff, foldMessage(spell.wearsOff), spell);
    }
    // Longest "other" suffixes first so "is engulfed in a swarm" wins over shorter matches.
    const otherSuffixes = [...byOther.keys()].sort((a, b) => b.length - a.length);
    return { byYou, byOther, byWearOff, byName, bySquash, instantYou, otherSuffixes, size:byName.size };
}

// The game's own spell files (desktop/game-spells.cjs) as tracker spells.
// Player spells first, then by id, so the likeliest spell leads each message.
export function gameCatalogSpells(list = [], instantMessages = []) {
    const spells = (Array.isArray(list) ? list : []).filter(entry => entry && entry.n).map(entry => ({
        id:Number(entry.i) || 0, name:String(entry.n).slice(0, 120), title:String(entry.n).slice(0, 120), harmful:!entry.b, player:Boolean(entry.p),
        kind:String(entry.k || '').slice(0, 16), classes:Number(entry.c) || 0, reuseSeconds:Math.max(0, Number(entry.u) || 0),
        type:entry.b ? 'Beneficial' : 'Detrimental', open:Number(entry.f) === 50,
        duration:Number(entry.f) === 50 ? null : { formula:Number(entry.f) || 0, ticks:Number(entry.t) || 0, rate:Number.isFinite(Number(entry.r)) ? Number(entry.r) : 10 },
        castOnYou:String(entry.y || '').slice(0, 200), castOnOther:String(entry.o || '').slice(0, 200), wearsOff:String(entry.w || '').slice(0, 200)
    })).sort((a, b) => (b.player - a.player) || a.id - b.id);
    // Instant spells only contribute their landing text, for the guard above.
    const instants = (Array.isArray(instantMessages) ? instantMessages : []).slice(0, 50000).map(message => ({ name:'(instant)', castOnYou:String(message).slice(0, 200) }));
    return [...spells, ...instants];
}

// Word similarity for the wiki-vs-game wording drift ("resistant from fire"
// vs "resistant to fire"). Compares 5-letter word stems, ignoring filler.
const FILLER = new Set(['you', 'your', 'the', 'a', 'an', 'to', 'from', 'of', 'and', 'is', 'are', 'by', 'with', 'in', 'into', 'on', 'feel',
    // Wear-off verbs carry no information about which spell ended.
    'fades', 'fade', 'leaves', 'returns', 'return', 'normal', 'departs', 'depart', 'falls', 'fall', 'away', 'focus', 'come', 'wears', 'wear', 'off', 'no', 'longer']);
export function stems(value) { return new Set(foldMessage(value).split(/[^a-z']+/).filter(word => word && !FILLER.has(word)).map(word => word.slice(0, 5))); }
export function similarity(left, right) {
    const a = stems(left), b = stems(right);
    if (!a.size || !b.size) return 0;
    let shared = 0; for (const word of a) if (b.has(word)) shared += 1;
    return shared / Math.max(a.size, b.size);
}

// "IceBoneFrostBurst" on the wiki vs "Ice Bone Frost Burst" in the log.
export function squashName(name) { return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

export const SPELL_RANK = /\s+(?:I{1,3}|IV|V|VI{0,3}|IX|X|Rk\.?\s*I{1,3})$/i;
export function baseSpellName(name) { return String(name || '').replace(SPELL_RANK, '').trim(); }
