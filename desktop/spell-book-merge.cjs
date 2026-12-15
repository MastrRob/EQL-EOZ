'use strict';
// eqlegends.tools' class lists can lag an expansion. Above the highest level
// it lists for a class, add the spells the EQL wiki lists for that class (open
// eras only, untagged pages too), using the game file's record for each.
// Wiki names with typos simply find no game spell and are skipped.

const OPEN_ERAS = new Set(['', 'classic', 'kunark']);
const SPELL_LEVEL_CAP = 60;

function addWikiSpells({ classes, spells, gameSpells, wikiPages, openEras = OPEN_ERAS, levelCap = SPELL_LEVEL_CAP }) {
    const byName = new Map();
    for (const spell of Object.values(gameSpells || {})) {
        const key = String(spell.name || '').toLowerCase();
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push(spell);
    }
    let added = 0;
    for (const page of Array.isArray(wikiPages) ? wikiPages : []) {
        if (!openEras.has(String(page?.era || '')) || !Array.isArray(page.classes)) continue;
        for (const { className, level } of page.classes) {
            const list = classes[className];
            if (!list || !(level > 0) || level > levelCap) continue;
            const top = list.reduce((high, [, at]) => Math.max(high, at), 0);
            if (level <= top) continue;
            const matches = byName.get(String(page.name || '').toLowerCase()) || [];
            const spell = matches.find(item => item.levels?.[className] === level) || matches.find(item => item.levels?.[className]) || null;
            if (!spell || list.some(([id]) => id === spell.id)) continue;
            list.push([spell.id, level]);
            spells[spell.id] = { ...spell, fromWiki:true, era:page.era || '' };
            added += 1;
        }
    }
    for (const list of Object.values(classes)) list.sort((a, b) => a[1] - b[1]);
    return added;
}

module.exports = { addWikiSpells, OPEN_ERAS, SPELL_LEVEL_CAP };
