'use strict';
// Reads EverQuest Legends' own spell files from the game folder (read-only):
//   spells_us.txt                 every spell: levels, mana, times, duration, effects
//   spells_us_str.txt             the text the game prints when a spell lands or fades
//   dbstr_us.txt (type 6)         spell descriptions
//   Resources/SpellStackingGroups.txt  which spells replace which
// The parsed result is cached in the app's data folder and rebuilt only when
// one of those files changes (after a game patch).

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

const SCHEMA = 6;
// Field positions in spells_us.txt (EverQuest Legends client, 191 fields).
const F = { id:0, name:1, range:4, cast:8, recovery:9, reuse:10, formula:11, ticks:12, mana:14, reagent:15, reagentCount:19, carried:23, beneficial:28, resist:29, target:30, skill:32,
    classes:36, icon:76, resistAdj:79, desc:86, slots:-1 };
const CLASS_NAMES = ['Warrior', 'Cleric', 'Paladin', 'Ranger', 'Shadow Knight', 'Druid', 'Monk', 'Bard', 'Rogue', 'Shaman', 'Necromancer', 'Wizard', 'Magician', 'Enchanter', 'Beastlord', 'Berserker'];
const FILES = { spells:'spells_us.txt', strings:'spells_us_str.txt', db:'dbstr_us.txt', stacking:path.join('Resources', 'SpellStackingGroups.txt') };
// Teleport effects: port, evacuate to a zone, translocate. The game shows four of them under older names.
const PORT_EFFECTS = new Set([83, 88, 104]);
const PORT_NAMES = { 1736:'Wind of the North', 1737:'Wind of the South', 1738:"Tishan's Relocation", 1739:"Markar's Relocation" };
const PERMANENT_FORMULA = 50;
const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const text = (value, limit) => String(value ?? '').slice(0, limit);

async function eachLine(file, onLine) {
    const stream = fs.createReadStream(file, { encoding:'latin1' });
    const lines = readline.createInterface({ input:stream, crlfDelay:Infinity });
    for await (const line of lines) onLine(line);
}

// "1|79|-113|0|100|113$2|4|-5|0|101|30" → [[1,79,-113,0,100,113],[2,4,-5,0,101,30]]
function parseSlots(value) {
    return String(value || '').split('$').map(part => part.split('|').map(Number)).filter(slot => slot.length >= 6 && slot.every(Number.isFinite)).slice(0, 16).map(slot => slot.slice(0, 6));
}

// Up to four reagents and how many of each. One that is also in the carried list (or only there) is needed in your bags but not used up.
function parseReagents(p) {
    const ids = at => [0, 1, 2, 3].map(index => num(p[at + index])), carried = ids(F.carried).filter(id => id > 0), counts = ids(F.reagentCount);
    const reagents = ids(F.reagent).map((id, index) => [id, Math.max(1, counts[index])]).filter(([id]) => id > 0 && !carried.includes(id));
    return { ...(reagents.length ? { reagents } : {}), ...(carried.length ? { carried:[...new Set(carried)] } : {}) };
}

function parseSpellLine(line) {
    const p = line.split('^');
    if (p.length < 60 || !/^\d+$/.test(p[0])) return null;
    const levels = {};
    CLASS_NAMES.forEach((name, index) => { const level = num(p[F.classes + index]); if (level > 0 && level < 254) levels[name] = level; });
    return {
        zone:/^[A-Za-z][a-z0-9_]{1,30}$/.test(p[3]) ? p[3].toLowerCase() : '',
        id:num(p[F.id]), name:text(p[F.name], 120), rangeUnits:num(p[F.range]), castMs:num(p[F.cast]), recoveryMs:num(p[F.recovery]), reuseMs:num(p[F.reuse]),
        durationFormula:num(p[F.formula]), durationTicks:num(p[F.ticks]), manaNum:num(p[F.mana]), beneficial:p[F.beneficial] === '1',
        resist:num(p[F.resist]), targetType:num(p[F.target]), skillId:num(p[F.skill]), icon:num(p[F.icon]), resistAdj:num(p[F.resistAdj]), descId:num(p[F.desc]),
        levels, ...parseReagents(p), slots:parseSlots(p[p.length - 1])
    };
}

// Duration % per rank, as app/spellbook-core.js durationRatePct: 0 for spells
// that cast another on fade, 5 for the "healing kind", else 10.
function durationRate(spell) {
    if (spell.slots.some(slot => slot[1] === 289)) return 0;
    for (const slot of spell.slots) {
        if ([0, 55, 79, 100, 147, 334, 524].includes(slot[1])) return spell.beneficial && slot[2] < 0 ? 10 : 5;
        if (slot[1] === 40 || slot[1] === 232) return 5;
    }
    return 10;
}

// What a spell does, from its effects (SPA numbers), so every class's spells are
// recognized without a list of names. Same rules as roleOf in app/spell-sets.js
// for harmful spells; beneficial ones are split into what the overlays show.
const MELEE = new Set(['Warrior', 'Monk', 'Rogue', 'Berserker']);
const classesOf = spell => CLASS_NAMES.filter(name => spell.levels[name] <= MAX_CLASS_LEVEL);
const MAX_CLASS_LEVEL = 65;
function classMask(spell) { return CLASS_NAMES.reduce((mask, name, index) => spell.levels[name] <= MAX_CLASS_LEVEL ? mask | (1 << index) : mask, 0); }
function spellKind(spell) {
    const spas = new Set(spell.slots.map(slot => slot[1]));
    const lasting = spell.durationFormula !== 0 || spell.durationTicks > 0;
    const hp = spell.slots.find(slot => [0, 79, 100, 147].includes(slot[1]));
    const classes = classesOf(spell);
    // Disciplines cost no mana and have no cast time; only fighters' are timed here.
    if (/ Discipline$/.test(spell.name) || (classes.length && classes.every(name => MELEE.has(name)) && spell.beneficial && lasting && !spell.manaNum && !spell.castMs && spell.reuseMs >= 60000)) return 'discipline';
    if ([33, 71, 106, 108].some(spa => spas.has(spa))) return 'pet';
    if (!spell.beneficial) {
        if (spas.has(22)) return 'charm';
        if (spas.has(31)) return 'mez';
        if (spell.slots.some(slot => slot[1] === 11 && slot[2] < 100)) return 'slow';
        if (spas.has(21)) return 'stun';
        if (spas.has(99)) return 'root';
        if (spas.has(23)) return 'fear';
        if (spas.has(18) || spas.has(30)) return 'lull';
        if (lasting && spell.slots.some(slot => slot[1] === 0 && slot[2] < 0)) return 'dot';
        if (spell.slots.some(slot => slot[1] === 3 && slot[2] < 0)) return 'snare';
        return 'debuff';
    }
    // Songs only last two or three ticks: a list of their own, not the buff list.
    if (classes.length === 1 && classes[0] === 'Bard') return 'song';
    // A heal over time is short; a long hit point regeneration is a buff.
    if (hp && hp[2] > 0 && spell.durationTicks > 0 && spell.durationTicks <= 10) return 'heal';
    return 'buff';
}

function stamp(stats) { return stats.map(item => item ? `${item.size}:${Math.round(item.mtimeMs)}` : '-').join('|'); }

class GameSpellStore {
    constructor({ getRoot, cacheFile, warn = console.warn }) {
        Object.assign(this, { getRoot, cacheFile, warn });
        this.data = null; this.loading = null; this.lastError = '';
    }

    async fileStats(root) {
        return Promise.all(Object.values(FILES).map(name => fsp.stat(path.join(root, name)).catch(() => null)));
    }

    async status() {
        const data = await this.get().catch(() => null);
        return { available:Boolean(data), root:this.getRoot() || '', spells:data ? data.count : 0, timed:data ? data.catalog.length : 0, error:this.lastError, builtAt:data?.builtAt || 0 };
    }

    // Parsed data, rebuilt when the game files change.
    get() {
        if (this.loading) return this.loading;
        this.loading = (async () => {
            const root = this.getRoot();
            if (!root) throw new Error('The game folder is not set.');
            const stats = await this.fileStats(root);
            if (!stats[0] || !stats[1]) throw new Error('spells_us.txt was not found in the game folder.');
            const key = stamp(stats);
            if (this.data?.key === key) return this.data;
            try {
                const saved = JSON.parse((await gunzip(await fsp.readFile(this.cacheFile))).toString('utf8'));
                if (saved?.schemaVersion === SCHEMA && saved.key === key) { this.data = saved; return saved; }
            } catch { /* Build it. */ }
            const built = await this.build(root, key);
            this.data = built; this.lastError = '';
            try {
                const temp = `${this.cacheFile}.${process.pid}.tmp`;
                await fsp.writeFile(temp, await gzip(Buffer.from(JSON.stringify(built))));
                await fsp.rename(temp, this.cacheFile);
            } catch (error) { this.warn(`Could not cache game spell data: ${error.message}`); }
            return built;
        })().catch(error => { this.lastError = text(error?.message || error, 300); throw error; }).finally(() => { this.loading = null; });
        return this.loading;
    }

    async build(root, key) {
        const messages = new Map();
        await eachLine(path.join(root, FILES.strings), line => {
            const p = line.split('^');
            if (p.length < 6 || !/^\d+$/.test(p[0])) return;
            const you = text(p[3].trim(), 200), other = text(p[4], 200), off = text(p[5].trim(), 200);
            if (you || other.trim() || off) messages.set(Number(p[0]), { castOnYou:you, castOnOther:other.replace(/^\s+/, ''), wearsOff:off });
        });
        const stacking = new Map();
        await eachLine(path.join(root, FILES.stacking), line => {
            const p = line.split('^');
            if (/^\d+$/.test(p[0])) stacking.set(Number(p[0]), { group:num(p[1]), rank:num(p[2]), type:num(p[3]) });
        }).catch(() => {});
        // Player spells (any class can learn them) are kept whole; every spell
        // with a duration and a message goes into the timer catalog.
        const ports = [], gate = {};
        const player = {}, classNames = new Map(), catalog = [], catalogIndex = new Map(), descIds = new Set(), instantYou = new Set();
        await eachLine(path.join(root, FILES.spells), line => {
            const spell = parseSpellLine(line);
            if (!spell) return;
            const learned = Object.fromEntries(Object.entries(spell.levels).filter(([, level]) => level <= MAX_CLASS_LEVEL));
            if (spell.name === 'Gate' && Object.keys(learned).length) Object.assign(gate, learned);
            if (spell.zone && spell.zone !== 'same' && spell.zone !== 'bind' && Object.keys(learned).length && spell.slots.some(slot => PORT_EFFECTS.has(slot[1])))
                ports.push({ name:PORT_NAMES[spell.id] || spell.name, zone:spell.zone, target:spell.targetType, castMs:spell.castMs, levels:learned });
            delete spell.zone;
            const msg = messages.get(spell.id);
            const lasting = spell.durationFormula === PERMANENT_FORMULA || spell.durationTicks > 0;
            const isPlayer = Object.keys(spell.levels).length > 0;
            const mask = isPlayer ? classMask(spell) : 0;
            if (mask) classNames.set(spell.name, (classNames.get(spell.name) || 0) | mask);
            if (isPlayer) {
                const stack = stacking.get(spell.id);
                player[spell.id] = { ...spell, ...(msg || {}), ...(stack ? { stackGroup:stack.group, stackRank:stack.rank } : {}) };
                if (spell.descId) descIds.add(spell.descId);
            }
            // Messages instant spells also print ("You feel your skin freeze."), so a
            // landing line alone cannot prove a lasting effect.
            if (!lasting && msg?.castOnYou) instantYou.add(msg.castOnYou);
            if (lasting && msg && (msg.castOnYou || msg.castOnOther || msg.wearsOff)) {
                // Compact: i id, n name, b beneficial, f formula, t ticks, y/o/w messages,
                // p player spell, r duration % per rank (see app/spellbook-core.js),
                // k what it does (spellKind), c classes as bits, u reuse seconds (disciplines).
                const entry = { i:spell.id, n:spell.name, b:spell.beneficial ? 1 : 0, f:spell.durationFormula, t:spell.durationTicks,
                    y:msg.castOnYou, o:msg.castOnOther, w:msg.wearsOff, p:isPlayer ? 1 : 0, r:durationRate(spell), k:spellKind(spell) };
                if (mask) entry.c = mask;
                if (entry.k === 'discipline') entry.u = Math.round(spell.reuseMs / 1000);
                const key = [entry.n, entry.y, entry.o, entry.w, entry.f, entry.t, entry.b, entry.k].join('|');
                const seen = catalogIndex.get(key);
                if (seen === undefined) { catalogIndex.set(key, catalog.length); catalog.push(entry); }
                else if (entry.p && !catalog[seen].p) catalog[seen] = entry;
            }
        });
        const descriptions = {};
        await eachLine(path.join(root, FILES.db), line => {
            const first = line.indexOf('^'), second = line.indexOf('^', first + 1);
            if (first < 1 || second < 0 || line.slice(first + 1, second) !== '6') return;
            const id = Number(line.slice(0, first));
            if (descIds.has(id)) descriptions[id] = text(line.slice(second + 1).replace(/\^[^^]*\^?$/, ''), 1000);
        }).catch(() => {});
        for (const spell of Object.values(player)) { if (descriptions[spell.descId]) spell.description = descriptions[spell.descId]; delete spell.descId; }
        return { schemaVersion:SCHEMA, key, builtAt:Date.now(), count:Object.keys(player).length, ports, gate, spells:player, catalog, instantYou:[...instantYou], classNames:[...classNames] };
    }
}

module.exports = { GameSpellStore, parseSpellLine, parseSlots, parseReagents, spellKind, classMask, CLASS_NAMES, FILES };
