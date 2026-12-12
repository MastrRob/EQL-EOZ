// Pure helpers for the Spells screen and rank-aware spell timers.
//
// Ranks: in EverQuest Legends a spell is upgraded with motes to ranks 1–10,
// shown as a Roman numeral after the name ("Entrancing Lights III"). The
// per-rank rules below were worked out from the game client by the
// eqlegends.tools project (static/spells/js/tier.js); they are written here
// from that description:
//   duration +10%/rank (+5% for the "healing kind": heals, nukes, DoTs, runes)
//   mana -4%/rank (-2% healing kind); cast -4%/rank (-2% for harmful direct
//   spells such as nukes); recovery and reuse -2%/rank each.
// Durations by caster level follow the classic EQ buff duration formulas.
//
// Damage: measured in game, not in the client rules above. Gasping Embrace's
// DoT went from 88 to 101 per tick at rank 5, which is exactly
// 88 + round(5 × 3% × 88). So damage effects get +3% per rank. Heals are not
// measured yet and are left unchanged.
export const DAMAGE_RANK_STEP = 0.03;
export function rankDamage(value, rank) { const v = Number(value) || 0, r = clampRank(rank); return v + Math.round(r * DAMAGE_RANK_STEP * v); }
// "Damage: 86 to 89 per tick" → "Damage: 99 to 102 per tick" at rank 5.
// Other effects follow the client's rules: AC and attack +3%/rank; stats,
// resists and damage shields +2%; max HP and mana +10%; haste +1 point/rank.
const EFFECT_STEPS = [[/^\s*damage\b(?! shield)/i, DAMAGE_RANK_STEP], [/^\s*(?:ac|attack|atk)\b/i, 0.03],
    [/^\s*(?:str|sta|agi|dex|wis|int|cha|strength|stamina|agility|dexterity|wisdom|intelligence|charisma)\b|resist|damage shield/i, 0.02],
    [/^\s*max (?:hp|mana|hit points)\b/i, 0.10]];
export function rankEffectLine(line, rank) {
    const text = String(line || ''), r = clampRank(rank);
    if (!r) return text;
    if (/^\s*(?:melee )?haste\b/i.test(text) && !/-/.test(text)) return text.replace(/\d+/g, number => String(Number(number) + r));
    const step = EFFECT_STEPS.find(([pattern]) => pattern.test(text))?.[1];
    if (!step) return text;
    return text.replace(/\d+/g, number => String(Number(number) + Math.round(r * step * Number(number))));
}

export const MAX_RANK = 10;
export const TICK_MS = 6000;
export const PERMANENT_TICKS = 72000;
const NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const RANK_SUFFIX = /\s+(X|IX|VIII|VII|VI|V|IV|III|II|I)$/;
export const CLASS_LIST = ['Bard', 'Beastlord', 'Berserker', 'Cleric', 'Druid', 'Enchanter', 'Magician', 'Monk', 'Necromancer', 'Paladin', 'Ranger', 'Rogue', 'Shadow Knight', 'Shaman', 'Warrior', 'Wizard'];
const ABBREVIATIONS = { BRD:'Bard', BST:'Beastlord', BER:'Berserker', CLR:'Cleric', DRU:'Druid', ENC:'Enchanter', MAG:'Magician', MNK:'Monk', NEC:'Necromancer',
    PAL:'Paladin', RNG:'Ranger', ROG:'Rogue', SHD:'Shadow Knight', SK:'Shadow Knight', SHM:'Shaman', WAR:'Warrior', WIZ:'Wizard' };

export function normalizeClass(value) {
    const raw = String(value || '').trim();
    if (ABBREVIATIONS[raw.toUpperCase()]) return ABBREVIATIONS[raw.toUpperCase()];
    const folded = raw.toLowerCase().replace(/[^a-z]/g, '');
    return CLASS_LIST.find(name => name.toLowerCase().replace(/[^a-z]/g, '') === folded) || '';
}

export function clampRank(rank) { const value = Math.round(Number(rank) || 0); return Math.max(0, Math.min(MAX_RANK, value)); }
export function rankedName(name, rank) { const value = clampRank(rank); return value ? `${name} ${NUMERALS[value]}` : String(name || ''); }
// "Entrancing Lights III" → { base:'Entrancing Lights', rank:3 }
export function splitRank(name) {
    const text = String(name || '').trim();
    const match = RANK_SUFFIX.exec(text);
    return match ? { base:text.slice(0, match.index).trim(), rank:NUMERALS.indexOf(match[1]) } : { base:text, rank:0 };
}

// Classic EQ buff duration formulas: ticks at a caster level, capped by the
// spell's own tick value. 0 = instant; PERMANENT_TICKS = until removed.
export function durationTicksAt(formula, ticks, level = 60) {
    const cap = Math.max(0, Number(ticks) || 0), lvl = Math.max(1, Number(level) || 1);
    const capped = value => cap ? Math.max(1, Math.min(value, cap)) : Math.max(1, value);
    switch (Number(formula) || 0) {
        case 0: return 0;
        case 1: return capped(Math.ceil(lvl / 2));
        case 2: return capped(Math.ceil(lvl / 5 * 3));
        case 3: return capped(lvl * 30);
        case 4: return capped(50);
        case 5: return capped(2);
        case 6: return capped(Math.ceil(lvl / 2));
        case 7: return capped(lvl);
        case 8: return capped(lvl + 10);
        case 9: return capped(lvl * 2 + 10);
        case 10: return capped(lvl * 3 + 10);
        case 50: return PERMANENT_TICKS;
        case 3600: return cap || 3600;
        default: return cap;
    }
}

const HP_SPAS = new Set([0, 79, 100, 55]);
const BENEFICIAL = spell => !/debuff|detriment/i.test(String(spell?.type || ''));
// The client's "healing kind": the first slot that heals, harms HP, runes or
// HoTs decides; a beneficial spell whose HP slot is negative is not.
export function healingKind(spell) {
    const slot = (spell?.slots || []).find(item => HP_SPAS.has(Number(item?.[1])));
    if (!slot) return false;
    return !(BENEFICIAL(spell) && Number(slot[2]) < 0);
}
function harmfulDirect(spell) {
    const slot = (spell?.slots || []).find(item => HP_SPAS.has(Number(item?.[1])));
    return Boolean(slot && Number(slot[2]) < 0 && !Number(spell.durationTicks) && !BENEFICIAL(spell));
}

// Duration multiplier for a rank (used by the live timers too).
export function rankDurationFactor(rank, healing = false) { return 1 + clampRank(rank) * (healing ? 0.05 : 0.10); }

// Everything that changes with caster level and rank, ready to display.
export function spellAt(spell, { level = 60, rank = 0 } = {}) {
    const r = clampRank(rank), healing = healingKind(spell);
    const baseTicks = durationTicksAt(spell.durationFormula, spell.durationTicks, level);
    const permanent = baseTicks >= PERMANENT_TICKS || /permanent/i.test(String(spell.duration || ''));
    const durationMs = permanent || !baseTicks ? 0 : Math.round(baseTicks * TICK_MS * rankDurationFactor(r, healing));
    const pct = (value, step) => Math.max(0, Math.round((Number(value) || 0) * (1 - step * r)));
    return {
        effects:(spell.effects || []).map(line => rankEffectLine(line, r)),
        name:rankedName(spell.name, r), rank:r, healing, permanent, instant:!permanent && !baseTicks, durationMs,
        mana:pct(spell.manaNum, healing ? 0.02 : 0.04), castMs:pct(spell.castMs, harmfulDirect(spell) ? 0.02 : 0.04),
        recoveryMs:pct(spell.recoveryMs, 0.02), reuseMs:pct(spell.reuseMs, 0.02)
    };
}

export function formatMs(ms) {
    const value = Math.round((Number(ms) || 0) / 1000);
    if (value < 60) return `${value}s`;
    const h = Math.floor(value / 3600), m = Math.floor(value % 3600 / 60), s = value % 60;
    return h ? `${h}h ${m}m` : s ? `${m}m ${s}s` : `${m}m`;
}

// Per class: every spell with its level, plus the spell it upgrades from and
// the one that later replaces it (same spell line, ordered by level).
export function classBook(book, cls) {
    const list = (book?.classes?.[cls] || []).map(([id, level]) => ({ spell:book.spells[id], level })).filter(item => item.spell);
    const lines = new Map();
    for (const item of list) { const key = item.spell.line || `#${item.spell.id}`; if (!lines.has(key)) lines.set(key, []); lines.get(key).push(item); }
    for (const members of lines.values()) {
        members.sort((a, b) => a.level - b.level || a.spell.name.localeCompare(b.spell.name));
        members.forEach((item, index) => { item.previous = members[index - 1] || null; item.next = members[index + 1] || null; item.line = members; });
    }
    return list.sort((a, b) => a.level - b.level || a.spell.name.localeCompare(b.spell.name));
}

// Spells the player has at a level, what unlocks exactly then, what comes
// next, and which known spells are already outdated by a newer one.
export function levelView(entries, level, ahead = 5) {
    const have = entries.filter(item => item.level <= level);
    return {
        unlocks:entries.filter(item => item.level === level),
        upcoming:entries.filter(item => item.level > level && item.level <= level + ahead),
        current:have.filter(item => !item.next || item.next.level > level),
        outdated:have.filter(item => item.next && item.next.level <= level)
    };
}

export function bookIndexByName(book) {
    const map = new Map();
    for (const spell of Object.values(book?.spells || {})) if (spell?.name) map.set(spell.name.toLowerCase(), spell);
    return map;
}
