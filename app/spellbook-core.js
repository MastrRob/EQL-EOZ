// Pure helpers for the Spells screen and rank-aware spell timers, working on
// spell records read from the game's own spells_us.txt (see desktop/game-spells.cjs).
//
// RANKS. In EverQuest Legends a spell is upgraded with motes to ranks 1–10,
// shown as a Roman numeral after its name ("Entrancing Lights III"). The rank
// math is in the game client, not the spell file. These rules were worked out
// from the client and checked against in-game spell windows by the
// eqlegends.tools project (static/spells/js/tier.js), and are written here
// from that description; DoT damage was also confirmed in game (Gasping
// Embrace 88 → 101 per tick at rank 5).
//   heal/damage   shown = trunc(v + rank × k × v): k 0.06 for harmful direct
//                 damage, 0.03 for damage over time and for heals
//   AC, attack    + roundf(rank × 0.03 × v); stats, resists, damage shield 0.02;
//                 max HP and max mana 0.10; haste (not slows) + rank points
//   mez, charm, stun, fear, pacify, lull: NPC level cap + 1 per rank
//   mana          cost − trunc((rate × rank × cost + 50) / 100), rate 2 for the
//                 "healing kind" (heals, nukes, DoTs, runes), else 4
//   duration      ticks + trunc((rate × rank × ticks + 50) / 100), rate 5 for the
//                 healing kind, else 10; none for spells that cast another on fade
//   cast          − trunc(rate × rank × ms / 100): rate 2 for harmful direct
//                 spells, else 4; recovery and recast rate 2
//   resist adjust −15 per rank (patch notes)
//   A spell whose effects the spell window cannot list (Efflorescing Heal,
//   roots) shows no effect changes at any rank.

export const MAX_RANK = 10;
export const TICK_MS = 6000;
export const PERMANENT_TICKS = 72000;
const NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const RANK_SUFFIX = /\s+(X|IX|VIII|VII|VI|V|IV|III|II|I)$/;
export const CLASS_LIST = ['Bard', 'Beastlord', 'Berserker', 'Cleric', 'Druid', 'Enchanter', 'Magician', 'Monk', 'Necromancer', 'Paladin', 'Ranger', 'Rogue', 'Shadow Knight', 'Shaman', 'Warrior', 'Wizard'];
const ABBREVIATIONS = { BRD:'Bard', BST:'Beastlord', BER:'Berserker', CLR:'Cleric', DRU:'Druid', ENC:'Enchanter', MAG:'Magician', MNK:'Monk', NEC:'Necromancer',
    PAL:'Paladin', RNG:'Ranger', ROG:'Rogue', SHD:'Shadow Knight', SK:'Shadow Knight', SHM:'Shaman', WAR:'Warrior', WIZ:'Wizard' };
const f32 = Math.fround;

export function normalizeClass(value) {
    const raw = String(value || '').trim();
    if (ABBREVIATIONS[raw.toUpperCase()]) return ABBREVIATIONS[raw.toUpperCase()];
    const folded = raw.toLowerCase().replace(/[^a-z]/g, '');
    return CLASS_LIST.find(name => name.toLowerCase().replace(/[^a-z]/g, '') === folded) || '';
}
export function clampRank(rank) { const value = Math.round(Number(rank) || 0); return Math.max(0, Math.min(MAX_RANK, value)); }
export function rankedName(name, rank) { const value = clampRank(rank); return value ? `${name} ${NUMERALS[value]}` : String(name || ''); }
export function splitRank(name) {
    const text = String(name || '').trim();
    const match = RANK_SUFFIX.exec(text);
    return match ? { base:text.slice(0, match.index).trim(), rank:NUMERALS.indexOf(match[1]) } : { base:text, rank:0 };
}

// ---- record helpers -------------------------------------------------------
const slotsOf = spell => (Array.isArray(spell?.slots) ? spell.slots : []).map(([slot, spa, base1, base2, calc, max]) => ({ slot, spa, base1, base2, calc, max }));
export const isBeneficial = spell => spell?.beneficial !== undefined ? spell.beneficial === true : !/debuff|detriment|damage|dot/i.test(String(spell?.type || ''));
// No duration listed means instant.
const lasting = spell => (Number(spell?.durationFormula) || 0) !== 0 || Number(spell?.durationTicks) > 0;
const HEALING_SPAS = new Set([0, 55, 79, 100, 147, 334, 524]);
const HEALING_TOO = new Set([40, 232]);
const CAST_HEALING_SPAS = new Set([0, 55, 100, 147, 524]);
const HARMFUL_SPAS = new Set([19, 27, 63]);
const CAST_ON_FADE = 289;

export function healingKind(spell) {
    const beneficial = isBeneficial(spell);
    for (const slot of slotsOf(spell)) {
        if (HEALING_SPAS.has(slot.spa)) return !(beneficial && slot.base1 < 0);
        if (HEALING_TOO.has(slot.spa)) return true;
    }
    return false;
}
export function castRatePct(spell) {
    const spas = slotsOf(spell).map(slot => slot.spa);
    if (isBeneficial(spell) && !spas.some(spa => HARMFUL_SPAS.has(spa))) return 4;
    let heals = false, once = false;
    for (const spa of spas) { if (heals || CAST_HEALING_SPAS.has(spa)) heals = true; if (once || heals || spa === 79) once = true; }
    return !once || (heals && lasting(spell)) ? 4 : 2;
}
export const manaRatePct = spell => healingKind(spell) ? 2 : 4;
export const durationRatePct = spell => slotsOf(spell).some(slot => slot.spa === CAST_ON_FADE) ? 0 : healingKind(spell) ? 5 : 10;
export function manaAt(mana, rank, rate = 4) { const base = Number(mana) || 0; return base ? base - Math.trunc((rate * clampRank(rank) * base + 50) / 100) : 0; }
export function ticksAtRank(ticks, rank, rate = 10) { const base = Number(ticks) || 0; return base ? base + Math.trunc((rate * clampRank(rank) * base + 50) / 100) : 0; }
export function msAt(ms, rank, rate) { const base = Number(ms) || 0; return base ? base - Math.trunc((rate * clampRank(rank) * base) / 100) : 0; }

// Classic EQ buff duration formulas: ticks at a caster level, capped by the
// spell's own tick value. 0 = instant; PERMANENT_TICKS = until removed.
export function durationTicksAt(formula, ticks, level = 60) {
    const cap = Math.max(0, Number(ticks) || 0), lvl = Math.max(1, Number(level) || 1);
    const capped = value => cap ? Math.max(1, Math.min(value, cap)) : Math.max(1, value);
    switch (Number(formula) || 0) {
        case 0: return 0;
        case 1: case 6: return capped(Math.ceil(lvl / 2));
        case 2: return capped(Math.ceil(lvl / 5 * 3));
        case 3: return capped(lvl * 30);
        case 4: return capped(50);
        case 5: return capped(2);
        case 7: return capped(lvl);
        case 8: return capped(lvl + 10);
        case 9: return capped(lvl * 2 + 10);
        case 10: return capped(lvl * 3 + 10);
        case 50: return PERMANENT_TICKS;
        case 3600: return cap || 3600;
        default: return cap;
    }
}

// Duration in ms for a cast at a caster level and rank (0 = instant/permanent).
export function durationMsAt(spell, { level = 60, rank = 0 } = {}) {
    const base = durationTicksAt(spell?.durationFormula, spell?.durationTicks, level);
    if (!base || base >= PERMANENT_TICKS) return 0;
    return ticksAtRank(base, rank, durationRatePct(spell)) * TICK_MS;
}

// ---- effect values ----------------------------------------------------------
// Classic EQ effect formulas: the value at a caster level, capped by max.
export function effectValue({ base1, calc, max }, level = 60) {
    const base = Math.abs(Number(base1) || 0), lvl = Math.max(1, Number(level) || 1), sign = Number(base1) < 0 ? -1 : 1;
    const c = Number(calc) || 0;
    const steps = { 101:Math.floor(lvl / 2), 102:lvl, 103:lvl * 2, 104:lvl * 3, 105:lvl * 4, 109:Math.floor(lvl / 4), 110:Math.floor(lvl / 6),
        111:6 * Math.max(0, lvl - 16), 112:8 * Math.max(0, lvl - 24), 113:10 * Math.max(0, lvl - 34), 114:15 * Math.max(0, lvl - 44),
        115:7 * Math.max(0, lvl - 15), 116:10 * Math.max(0, lvl - 24), 117:13 * Math.max(0, lvl - 34), 118:20 * Math.max(0, lvl - 44),
        119:Math.floor(lvl / 8), 121:Math.floor(lvl / 3) };
    let value = c > 0 && c < 100 ? base + lvl * c : base + (steps[c] || 0);
    const cap = Math.abs(Number(max) || 0);
    if (cap && value > cap) value = cap;
    return sign * value;
}

const EFFECT_K = new Map([[1, 0.03], [2, 0.03], [416, 0.03], [4, 0.02], [5, 0.02], [6, 0.02], [7, 0.02], [8, 0.02], [9, 0.02], [10, 0.02],
    [46, 0.02], [47, 0.02], [48, 0.02], [49, 0.02], [50, 0.02], [59, 0.02], [69, 0.1], [97, 0.1]].map(([spa, k]) => [spa, f32(k)]));
const HP_SPAS = new Set([0, 79, 100, 334]);
const LEVEL_CAP_SPAS = new Set([18, 21, 22, 23, 30, 31]);
// Effects the in-game spell window can list; one it cannot means no ranked numbers.
const WINDOW_SPAS = new Set([0, 1, 416, 4, 5, 6, 7, 8, 9, 10, 2, 11, 79, 46, 47, 48, 49, 50, 59, 69, 97, 100, 101, 334, 147, 524, 35, 116, 36, 15, 417, 358,
    189, 55, 457, 374, 475, 85, 419, 201, 427, 429, 3, 12, 29, 28, 13, 66, 57, 14, 58, 21, 289, 32, 148, 149, 44]);
export const windowListsEffects = spell => slotsOf(spell).every(slot => slot.spa === 254 || WINDOW_SPAS.has(slot.spa));
const harmful = spell => !isBeneficial(spell) || slotsOf(spell).some(slot => HARMFUL_SPAS.has(slot.spa));
export function hpRate(slot, spell) {
    if (!HP_SPAS.has(slot.spa)) return 0;
    if (slot.base1 < 0) { if (!harmful(spell)) return 0; return lasting(spell) && slot.spa !== 79 ? f32(0.03) : f32(0.06); }
    return slot.base1 > 0 && isBeneficial(spell) ? f32(0.03) : 0;
}
export function hpAt(value, rank, k) { const mag = Math.abs(Number(value) || 0), r = clampRank(rank); return !r || !k ? mag : Math.trunc(f32(f32(f32(r) * k) * mag) + mag); }

// A slot's magnitude at a caster level and rank (sign kept).
export function slotAt(slot, spell, { level = 60, rank = 0 } = {}) {
    const value = effectValue(slot, level), r = clampRank(rank);
    if (!r || !windowListsEffects(spell)) return value;
    const sign = value < 0 ? -1 : 1, mag = Math.abs(value);
    if (HP_SPAS.has(slot.spa)) return sign * hpAt(mag, r, hpRate(slot, spell));
    if (slot.spa === 11) return slot.base1 > 100 ? value + r : value;
    const k = EFFECT_K.get(slot.spa);
    return k ? sign * (mag + Math.round(f32(f32(f32(r) * k) * mag))) : value;
}
export function levelCapAt(slot, rank) { const max = Number(slot.max) || 0; return LEVEL_CAP_SPAS.has(slot.spa) && max > 0 && max < 254 ? max + clampRank(rank) : max; }

const STAT = { 1:'AC', 2:'Attack', 4:'STR', 5:'DEX', 6:'AGI', 7:'STA', 8:'INT', 9:'WIS', 10:'CHA', 15:'Mana', 24:'Endurance', 46:'Fire resist', 47:'Cold resist', 48:'Poison resist',
    49:'Disease resist', 50:'Magic resist', 69:'Max HP', 97:'Max mana', 111:'All resists', 35:'Disease counter', 36:'Poison counter', 116:'Curse counter', 120:'Healing received %', 3:'Movement speed %' };
const SIMPLE = { 12:'Invisibility', 13:'See invisible', 14:'Water breathing', 20:'Blind', 26:'Gate', 27:'Dispel magic', 28:'Invisible to undead', 29:'Invisible to animals', 40:'Invulnerability',
    42:'Shadow step', 57:'Levitate', 58:'Illusion', 61:'Identify', 63:'Memory blur', 64:'Spin stun', 65:'Infravision', 66:'Ultravision', 73:'Bind sight', 74:'Feign death', 75:'Voice graft',
    76:'Sentinel', 77:'Locate corpse', 81:'Resurrect', 82:'Summon player', 83:'Teleport', 85:'Adds a weapon proc', 87:'Magnification', 88:'Evacuate', 89:'Change height', 91:'Summon corpse',
    99:'Root', 101:'Complete heal', 104:'Translocate', 33:'Summons a pet', 71:'Summons a pet', 106:'Summons a pet', 108:'Summons a familiar', 113:'Summons a mount', 32:'Summons an item',
    25:'Bind affinity', 41:'Destroy', 148:'Stacking: blocks', 149:'Stacking: overwrites', 289:'Casts another spell when it fades' };
const signed = value => (value > 0 ? '+' : '') + value;

// Readable lines for every effect slot at a level and rank.
export function effectLines(spell, { level = 60, rank = 0 } = {}) {
    const spellLasting = lasting(spell);
    return slotsOf(spell).filter(slot => slot.spa !== 254 && !(slot.spa === 10 && !slot.base1)).map(slot => {
        const v = slotAt(slot, spell, { level, rank }), cap = levelCapAt(slot, rank);
        switch (slot.spa) {
            case 0: case 79: case 100: case 334: {
                const tick = slot.spa !== 79 && spellLasting ? ' per tick' : '';
                return v < 0 ? `Damage: ${Math.abs(v)}${tick}` : `Heal: ${v}${tick}`;
            }
            case 11: return slot.base1 >= 100 ? `Haste: ${v - 100}%` : `Slow: ${100 - Math.abs(v)}%`;
            case 18: return `Pacify (up to level ${cap})`;
            case 21: return `Stun ${(Math.abs(slot.base1) / 1000).toFixed(1)}s (up to level ${cap})`;
            case 22: return `Charm (up to level ${cap})`;
            case 23: return `Fear (up to level ${cap})`;
            case 30: return `Lull (up to level ${cap})`;
            case 31: return `Mesmerize (up to level ${cap})`;
            case 55: return `Absorbs ${Math.abs(v)} damage`;
            case 59: return `Damage shield: ${Math.abs(v)}`;
            case 147: return `Heal: ${Math.abs(slot.base1)}% (up to ${Math.abs(slot.max) || '—'})`;
            case 92: return `Hate: ${signed(v)}`;
            case 19: return `Faction: ${signed(v)}`;
            case 86: return `Reaction radius: ${v}`;
            default:
                if (STAT[slot.spa]) return `${STAT[slot.spa]}: ${signed(v)}`;
                if (SIMPLE[slot.spa]) return SIMPLE[slot.spa];
                return `Effect ${slot.spa}: ${v}`;
        }
    });
}

// Description text with the game's placeholders filled: #n = slot n's base,
// @n = its value at the level and rank, %z = duration.
export function fillDescription(spell, { level = 60, rank = 0, durationText = '' } = {}) {
    const slots = slotsOf(spell);
    const bySlot = n => slots.find(slot => slot.slot === Number(n));
    return String(spell?.description || '')
        .replace(/#(\d+)/g, (m, n) => { const s = bySlot(n); return s ? String(Math.abs(Number(s.base1) || 0)) : m; })
        .replace(/@(\d+)/g, (m, n) => { const s = bySlot(n); if (!s) return m; return LEVEL_CAP_SPAS.has(s.spa) ? String(levelCapAt(s, rank)) : String(Math.abs(slotAt(s, spell, { level, rank }))); })
        .replace(/%z/g, durationText || 'its duration');
}

// Everything that changes with caster level and rank, ready to display.
export function spellAt(spell, { level = 60, rank = 0 } = {}) {
    const r = clampRank(rank), healing = healingKind(spell);
    const baseTicks = durationTicksAt(spell.durationFormula, spell.durationTicks, level);
    const permanent = baseTicks >= PERMANENT_TICKS || /permanent/i.test(String(spell.duration || ''));
    const ticks = permanent || !baseTicks ? 0 : ticksAtRank(baseTicks, r, durationRatePct(spell));
    return {
        name:rankedName(spell.name, r), rank:r, healing, permanent, instant:!permanent && !ticks, ticks, durationMs:ticks * TICK_MS,
        effects:Array.isArray(spell.slots) && spell.slots.length ? effectLines(spell, { level, rank:r }) : (spell.effects || []),
        mana:manaAt(spell.manaNum, r, manaRatePct(spell)), castMs:msAt(spell.castMs, r, castRatePct(spell)),
        recoveryMs:msAt(spell.recoveryMs, r, 2), reuseMs:msAt(spell.reuseMs, r, 2),
        resistAdj:(Number(spell.resistAdj) || 0) - 15 * r, effectsRanked:windowListsEffects(spell),
        manaRate:manaRatePct(spell), durationRate:durationRatePct(spell)
    };
}

export function formatMs(ms) {
    const value = Math.round((Number(ms) || 0) / 1000);
    if (value < 60) return `${value}s`;
    const h = Math.floor(value / 3600), m = Math.floor(value % 3600 / 60), s = value % 60;
    return h ? `${h}h ${m}m` : s ? `${m}m ${s}s` : `${m}m`;
}

const TARGETS = { 1:'Line of sight', 3:'Group', 4:'Point blank AE', 5:'Single', 6:'Self', 8:'Targeted AE', 9:'Animal', 10:'Undead', 11:'Summoned', 13:'Lifetap', 14:'Pet',
    15:'Corpse', 16:'Plant', 17:'Giant', 18:'Dragon', 20:'Targeted AE lifetap', 24:'Undead AE', 25:'Summoned AE', 36:'Area', 40:'AE (friendly)', 41:'Group', 42:'Directional AE',
    43:'Group and pets', 44:'Beam', 45:'Ring', 46:'Target of target', 47:"Pet's owner", 50:'Targeted AE (no pets)', 51:'Single (friendly or self)' };
export const targetName = spell => spell?.target || TARGETS[spell?.targetType] || (spell?.targetType ? `Target type ${spell.targetType}` : '—');
const SKILLS = { 4:'Abjuration', 5:'Alteration', 14:'Conjuration', 18:'Divination', 24:'Evocation', 12:'Brass instruments', 41:'Singing', 49:'Stringed instruments', 54:'Wind instruments', 70:'Percussion instruments' };
export const skillName = spell => spell?.skill || SKILLS[spell?.skillId] || '';

// A spell line key: the game's stacking group when it has one, otherwise the
// spell's main effects, target and whether it helps or harms.
const TRAVEL_SPAS = new Set([83, 88, 104]);
export function lineKey(spell) {
    // A port to one place never replaces a port to another, nor one illusion the next.
    if (/^Illusion:/.test(spell.name || '') || slotsOf(spell).some(slot => TRAVEL_SPAS.has(slot.spa))) return `own|${spell.name}`;
    // The game's stacking groups hold instant and lasting spells together (a heal and a regeneration buff); neither replaces the other.
    if (spell.stackGroup) return `g${spell.stackGroup}${lasting(spell) ? '' : 'i'}`;
    if (spell.line && !Array.isArray(spell.slots)) return spell.line;
    const spas = [...new Set(slotsOf(spell).map(slot => slot.spa).filter(spa => ![10, 254, 148, 149].includes(spa)))].sort((a, b) => a - b).slice(0, 4).join(',');
    return `${spas}|${isBeneficial(spell) ? 1 : 0}|${spell.targetType ?? spell.target ?? ''}|${lasting(spell) ? 'd' : 'i'}`;
}

// Per class: every spell with its level, plus the spell it upgrades from and
// the one that later replaces it (same line, ordered by level).
export function classBook(book, cls) {
    const list = (book?.classes?.[cls] || []).map(([id, level]) => ({ spell:book.spells[id], level })).filter(item => item.spell);
    const lines = new Map();
    for (const item of list) { const key = lineKey(item.spell); if (!lines.has(key)) lines.set(key, []); lines.get(key).push(item); }
    for (const members of lines.values()) {
        members.sort((a, b) => a.level - b.level || (a.spell.stackRank || 0) - (b.spell.stackRank || 0) || a.spell.name.localeCompare(b.spell.name));
        members.forEach((item, index) => { item.previous = members[index - 1] || null; item.next = members[index + 1] || null; item.line = members; });
    }
    return list.sort((a, b) => a.level - b.level || a.spell.name.localeCompare(b.spell.name));
}

export function levelView(entries, level, ahead = 5) {
    const have = entries.filter(item => item.level <= level);
    return {
        unlocks:entries.filter(item => item.level === level),
        upcoming:entries.filter(item => item.level > level && item.level <= level + ahead),
        current:have.filter(item => !item.next || item.next.level > level),
        outdated:have.filter(item => item.next && item.next.level <= level)
    };
}
