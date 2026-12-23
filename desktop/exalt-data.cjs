'use strict';
// What the exaltation planner needs from the game's files: every effect found on an item in the
// data pack, and the spells you cast. Read-only; the effects are kept until the game or the pack changes.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { parseSlots, FILES } = require('./game-spells.cjs');
const clean = name => String(name || '').replace(/\s*\(.*$/, '').replace(/\s+at Level.*$/i, '').trim().toLowerCase();
function effectNames(items) {
    const names = new Set();
    for (const item of Array.isArray(items) ? items : []) {
        for (const detail of item.details || []) if (/effect/i.test(detail?.label || '')) names.add(clean(detail.value));
        for (const line of item.displayLines || []) { const match = /^(?:[A-Za-z]+ )?Effect:\s*(.+)$/i.exec(String(line)); if (match) names.add(clean(match[1])); }
    }
    names.delete(''); return names;
}
class ExaltData {
    constructor() { this.key = ''; this.effects = null; this.reading = null; }
    // pack: { revision, load } hands over the wiki catalog, wherever the app keeps it.
    async read(root, pack) {
        const files = [path.join(root, FILES.spells), path.join(root, FILES.db)], stats = await Promise.all(files.map(file => fs.promises.stat(file))), key = stats.map((stat, index) => `${files[index]}|${stat.size}|${stat.mtimeMs}`).concat(pack.revision).join('\n');
        if (this.key === key) return this.effects;
        this.reading ||= this.build(files, pack).then(effects => { this.effects = effects; this.key = key; return effects; }).finally(() => { this.reading = null; });
        return this.reading;
    }
    async build([spells, texts], pack) {
        const names = effectNames((await pack.load())?.items), effects = {}, wanted = new Map();
        const lines = file => readline.createInterface({ input:fs.createReadStream(file, { encoding:'latin1', highWaterMark:1 << 20 }), crlfDelay:Infinity });
        for await (const line of lines(spells)) {
            const first = line.indexOf('^'), name = line.slice(first + 1, line.indexOf('^', first + 1)).toLowerCase();
            if (!names.has(name)) continue;
            const p = line.split('^'); if (p.length < 100 || effects[name]) continue;
            effects[name] = { slots:parseSlots(p[p.length - 1]), text:'' }; if (Number(p[86])) wanted.set(p[86], [...(wanted.get(p[86]) || []), name]);
        }
        for await (const line of lines(texts)) { const p = line.split('^'); if (p[1] === '6') for (const name of wanted.get(p[0]) || []) effects[name].text = String(p[2] || '').slice(0, 300); }
        return effects;
    }
}
// The spells you cast that a focus could help: not travel, and only ones a class can learn.
function castSpells(book, usage) {
    const byName = new Map(); for (const spell of Object.values(book?.spells || {})) { const key = spell.name.toLowerCase(); if (!byName.has(key)) byName.set(key, spell); }
    return Object.values(usage || {}).map(cast => ({ cast, spell:byName.get(cast.name.toLowerCase()) })).filter(({ spell }) => spell && !spell.slots.some(slot => [26, 82, 83, 88, 104].includes(slot[1])))
        .sort((a, b) => b.cast.count - a.cast.count).slice(0, 80).map(({ cast, spell }) => ({ id:spell.id, name:spell.name, count:cast.count, levels:spell.levels, slots:spell.slots, beneficial:spell.beneficial, ticks:spell.durationTicks, castMs:spell.castMs, target:spell.targetType, resist:spell.resist, mana:spell.manaNum }));
}
module.exports = { ExaltData, castSpells, effectNames };
