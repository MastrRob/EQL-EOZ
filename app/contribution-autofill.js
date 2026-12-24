// Fills blanks on a Contribute draft from what this PC already knows: the game's own spell file for
// scrolls, and the levels your log showed when you conned a mob. Never touches a value that is there.
const CODES = { Warrior:'WAR', Cleric:'CLR', Paladin:'PAL', Ranger:'RNG', 'Shadow Knight':'SHD', Shadowknight:'SHD', Druid:'DRU', Monk:'MNK', Bard:'BRD', Rogue:'ROG', Shaman:'SHM', Necromancer:'NEC', Wizard:'WIZ', Magician:'MAG', Enchanter:'ENC', Beastlord:'BST', Berserker:'BER' };
const SKILLS = { 4:'Abjuration', 5:'Alteration', 12:'Brass Instruments', 14:'Conjuration', 18:'Divination', 24:'Evocation', 41:'Singing', 49:'Stringed Instruments', 54:'Wind Instruments', 70:'Percussion Instruments' };
const key = value => String(value || '').toLowerCase().replace(/[`\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
const blank = field => field === undefined || field.edited !== true && field.confirmed !== true && (Array.isArray(field.value) ? !field.value.length : field.value === '' || field.value === null || field.value === undefined);

export function scrollSpell(name) { const match = /^(?:Spell|Song): ?(.+)$/i.exec(String(name || '').trim()); return match ? match[1].trim() : ''; }

// What the spell file says about a scroll. Versions of the spell that disagree leave that part out.
export function scrollFacts(name, spells, maxLevel = 60) {
    const wanted = key(scrollSpell(name)); if (!wanted) return null;
    const found = Object.values(spells || {}).filter(spell => key(spell.name) === wanted).map(spell => ({ ...spell,
        classes:Object.entries(spell.levels || {}).filter(([, level]) => level > 0 && level <= maxLevel).map(([title]) => CODES[title]).filter(Boolean) })).filter(spell => spell.classes.length);
    if (!found.length) return null;
    const same = read => { const values = new Set(found.map(read)); return values.size === 1 ? [...values][0] : undefined; };
    const classes = same(spell => spell.classes.join(' '));
    return { spell:found[0].name, skill:SKILLS[same(spell => spell.skillId)] || '', mana:same(spell => spell.manaNum) || 0, classes:classes ? classes.split(' ') : [] };
}
export function scrollStatLines(facts) {
    return facts ? [facts.skill && `Skill: ${facts.skill}`, facts.mana > 0 && `Mana Cost: ${facts.mana}`, `Effect: ${facts.spell}`, facts.classes.length && `Class: ${facts.classes.join(' ')}`].filter(Boolean) : [];
}

// The consider line starts with the mob's name, then one of these.
const CON = new Set(['-', '--', 'scowls', 'glares', 'glowers', 'looks', 'judges', 'kindly', 'warmly', 'regards', 'is', 'considers', 'threatens']);
export function mobLevel(name, rows, zone = '') {
    const wanted = key(name); if (!wanted) return null;
    const hits = (rows || []).filter(row => { const text = key(row.text); return text.startsWith(`${wanted} `) && CON.has(text.slice(wanted.length + 1).split(' ')[0]); });
    const here = zone ? hits.filter(row => key(row.zone) === key(zone)) : [], use = here.length ? here : zone ? [] : hits;
    if (!use.length) return null;
    const min = Math.min(...use.map(row => row.min)), max = Math.max(...use.map(row => row.max));
    return min === max ? min : `${min} - ${max}`;
}

// The fields to add to this draft, or null when there is nothing to fill.
export function autofillFields(candidate, facts) {
    const fields = candidate?.fields || {}, patch = {}, put = (name, value) => { if (blank(fields[name])) patch[name] = { value, confirmed:false, source:'this-pc' }; };
    if (candidate?.kind === 'item' && facts?.scroll) {
        const lines = scrollStatLines(facts.scroll); if (lines.length) put('statLines', lines);
        if (facts.scroll.classes.length) put('classes', facts.scroll.classes);
    }
    if (candidate?.kind === 'npc' && facts?.level) put('level', facts.level);
    return Object.keys(patch).length ? patch : null;
}
