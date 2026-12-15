import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { durationTicksAt, spellAt, splitRank, rankedName, classBook, levelView, normalizeClass, healingKind, formatMs, effectValue, fillDescription, targetName, skillName } from '../app/spellbook-core.js';
import { spellRow, spellDetail, statusLine, historyList, spellCategory } from '../app/spellbook-view.js';
import { SpellTracker } from '../app/spell-tracker.js';
import { parseSpellPage } from '../app/spell-catalog-core.js';
const require = createRequire(import.meta.url);
const { SpellBookStore, diffBooks, compactSpell } = require('../desktop/spell-book.cjs');

// --- Ranks, levels and formulas (synthetic records in game-file shape) -------
{
    assert.deepEqual(splitRank('Glow Lights III'), { base:'Glow Lights', rank:3 });
    assert.deepEqual(splitRank('Calm'), { base:'Calm', rank:0 });
    assert.equal(rankedName('Calm', 10), 'Calm X');
    assert.equal(durationTicksAt(10, 205, 50), 160, 'level*3+10 capped');
    assert.equal(durationTicksAt(10, 205, 70), 205, 'cap');
    assert.equal(durationTicksAt(1, 8, 47), 8);
    assert.equal(durationTicksAt(0, 0, 50), 0, 'instant');
    assert.equal(effectValue({ base1:-39, calc:102, max:91 }, 49), -88, 'base + level, capped');
    assert.equal(effectValue({ base1:-39, calc:102, max:91 }, 60), -91);
    assert.equal(effectValue({ base1:-5, calc:101, max:30 }, 49), -29);
    // A made-up choke spell shaped like the game file: nuke slot 79, stat slots, DoT slot 0.
    const choke = { id:900, name:'Throat Grip', beneficial:false, durationFormula:1, durationTicks:8, manaNum:150, castMs:3000, recoveryMs:1500, reuseMs:1500,
        slots:[[1, 79, -113, 0, 100, 113], [2, 4, -5, 0, 101, 30], [3, 0, -39, 0, 102, 91]], targetType:5, skillId:5, resist:1,
        description:'Hits for #1 then @3 every six seconds for %z.' };
    const r0 = spellAt(choke, { level:49, rank:0 }), r5 = spellAt(choke, { level:49, rank:5 });
    assert.deepEqual(r0.effects, ['Damage: 113', 'STR: -29', 'Damage: 88 per tick']);
    assert.deepEqual(r5.effects, ['Damage: 146', 'STR: -32', 'Damage: 101 per tick'], 'nuke +6%/rank, DoT +3%/rank truncated (88 → 101 measured in game), stats +2% rounded');
    assert.deepEqual(spellAt(choke, { level:50, rank:6 }).effects[2], 'Damage: 105 per tick', 'rank 6 at level 50');
    assert.equal(r5.mana, 135, 'healing kind: mana -2%/rank');
    assert.equal(r5.ticks, 10, 'healing kind: duration +5%/rank: 8 + trunc((5*5*8+50)/100)');
    assert.equal(r5.castMs, 2400, 'has a DoT slot: cast -4%/rank (eqlegends.tools shows 2.4s for this shape)');
    assert.equal(spellAt({ ...choke, durationFormula:0, durationTicks:0, slots:[[1, 79, -113, 0, 100, 113]] }, { rank:5 }).castMs, 2700, 'pure nuke: cast -2%/rank');
    assert.equal(spellAt(choke, { level:49, rank:2 }).ticks, 9);
    assert.equal(fillDescription(choke, { level:49, durationText:'48s' }), 'Hits for 113 then 88 every six seconds for 48s.');
    const charm = { id:901, name:'Mind Leash', beneficial:false, durationFormula:10, durationTicks:205, manaNum:250, castMs:5000, recoveryMs:1500, reuseMs:2000, slots:[[1, 22, 16, 0, 100, 51]] };
    assert.deepEqual(spellAt(charm, { level:50, rank:10 }).effects, ['Charm (up to level 61)'], 'level cap +1 per rank');
    assert.equal(spellAt(charm, { level:50, rank:0 }).durationMs, 960000);
    assert.equal(spellAt(charm, { level:50, rank:3 }).ticks, 160 + Math.trunc((10 * 3 * 160 + 50) / 100), '+10%/rank ticks');
    assert.equal(spellAt(charm, { level:50, rank:3 }).castMs, 5000 - Math.trunc(4 * 3 * 5000 / 100));
    assert.equal(spellAt(charm, { rank:2 }).resistAdj, -30);
    const heal = { id:902, name:'Mend', beneficial:true, durationFormula:0, durationTicks:0, manaNum:100, slots:[[1, 0, 250, 0, 100, 250]] };
    assert.deepEqual(spellAt(heal, { rank:10 }).effects, ['Heal: 324'], 'heal +3%/rank, float truncates (250 → 324 at X)');
    const shield = { id:903, name:'Ward', beneficial:true, durationFormula:50, slots:[[1, 69, 100, 0, 100, 100], [2, 1, 60, 0, 100, 60], [3, 11, 130, 0, 100, 130]] };
    assert.deepEqual(spellAt(shield, { rank:5 }).effects, ['Max HP: +150', 'AC: +69', 'Haste: 35%'], 'max HP +10%, AC +3%, haste +1 point per rank');
    assert.equal(spellAt(shield).permanent, true);
    const blossom = { id:904, name:'Bloom', beneficial:true, durationFormula:12, durationTicks:4, manaNum:240, slots:[[1, 100, 150, 0, 103, 150], [2, 289, 1, 0, 100, 0], [3, 537, 1, 0, 100, 0]] };
    const b6 = spellAt(blossom, { level:50, rank:6 });
    assert.equal(b6.durationMs, 24000, 'casts another on fade: duration fixed');
    assert.equal(b6.effects[0], 'Heal: 150 per tick', 'window cannot list effect 537: no ranked numbers');
    assert.equal(b6.effectsRanked, false);
    assert.equal(healingKind(choke), true); assert.equal(healingKind(charm), false);
    assert.equal(formatMs(960000), '16m'); assert.equal(formatMs(7800), '8s');
    assert.equal(normalizeClass('ENC'), 'Enchanter'); assert.equal(normalizeClass('shadow knight'), 'Shadow Knight');
    assert.equal(targetName(choke), 'Single'); assert.equal(skillName(choke), 'Alteration');
}

// --- Spell lines and the level view ----------------------------------------
const book = {
    gate:{ maxLevel:55 },
    classes:{ Enchanter:[[1, 2], [2, 13], [3, 30], [4, 14]], Druid:[[4, 9]] },
    spells:{
        1:{ id:1, name:'Doze', line:'31|mez', durationTicks:4, durationFormula:12, type:'Debuff', effects:['Mesmerize (up to level 55)'] },
        2:{ id:2, name:'Slumber', line:'31|mez', durationTicks:6, durationFormula:12, type:'Debuff', effects:['Mesmerize (up to level 60)'] },
        3:{ id:3, name:'Deep Slumber', line:'31|mez', durationTicks:8, durationFormula:12, type:'Debuff', effects:['Mesmerize (up to level 65)'] },
        4:{ id:4, name:'Breeze <b>', line:'15|regen', durationTicks:100, durationFormula:12, type:'Buff', effects:['Mana Regen: +1'], description:'Cool <i>air</i>.' }
    }
};
{
    const entries = classBook(book, 'Enchanter');
    const slumber = entries.find(item => item.spell.name === 'Slumber');
    assert.equal(slumber.previous.spell.name, 'Doze'); assert.equal(slumber.next.spell.name, 'Deep Slumber');
    const view = levelView(entries, 13);
    assert.deepEqual(view.unlocks.map(item => item.spell.name), ['Slumber']);
    assert.deepEqual(view.upcoming.map(item => item.spell.name), ['Breeze <b>']);
    assert.deepEqual(view.current.map(item => item.spell.name), ['Slumber']);
    assert.deepEqual(view.outdated.map(item => item.spell.name), ['Doze'], 'Doze is replaced by Slumber at 13');
    assert.equal(spellCategory(book.spells[1]), 'cc'); assert.equal(spellCategory(book.spells[4]), 'buff');
    const row = spellRow(slumber, { level:13, rank:2, cls:'Enchanter', showClass:true });
    assert.match(row, /Slumber II/); assert.match(row, /replaces Doze \(2\)/); assert.match(row, /→ Deep Slumber at 30/);
    const breeze = classBook(book, 'Enchanter').find(item => item.spell.id === 4);
    const detail = spellDetail(breeze, { level:20, rank:0, cls:'Enchanter', wiki:{ castOnYou:'You feel a <breeze>.', castOnOther:'feels a breeze.', wearsOff:'' },
        learned:{ you:['You feel a cool breeze.'], off:[], durationMs:700000 }, classesFor:[['Enchanter', 14], ['Druid', 9]] });
    assert(detail.includes('Breeze &lt;b&gt;') && detail.includes('Cool &lt;i&gt;air&lt;/i&gt;.') && !detail.includes('<i>'), 'Escaped');
    assert.match(detail, /Enchanter 14 · Druid 9/);
    assert.match(detail, /You feel a &lt;breeze&gt;\./); assert.match(detail, /None in the game files/); assert.match(detail, /Seen in your log: “You feel a cool breeze\.”/);
    assert.match(detail, /Longest seen<\/th><td>11m 40s/);
    assert.match(statusLine({ count:4, classCount:2, checkedAt:0, bytes:82000 }, 86400000 * 3), /4 spells for 2 classes · checked 3 days ago · 80 KB on disk/);
    assert.match(historyList([{ at:0, added:['A<'], changed:[], removed:['B'] }]), /Added 1<\/span> A&lt;[\s\S]*Removed 1/);
}

// --- Rank-aware live timers -------------------------------------------------
{
    const page = `{{Spellpage|\n| spellname = Doze\n| spell_type = Detrimental\n| duration = 24 seconds\n| msg_cast_on_you = You doze.\n| msg_cast_on_other = Someone dozes off.\n| msg_wears_off = You wake.\n}}`;
    let now = 0;
    const tracker = new SpellTracker({ now:() => now }); tracker.setCatalog([parseSpellPage(page)]); tracker.setBook(book);
    tracker.consume('You begin casting Doze III.', now); tracker.consume('a gnoll dozes off.', now += 2000);
    const mez = tracker.snapshot(now).mine[0];
    assert.equal(mez.durationMs, Math.round(24000 * 1.3), 'Rank III mez lasts 30% longer');
}

// --- Store: download once, skip unchanged versions, record changes ----------
{
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eoz-book-'));
    let version = 1, calls = 0, druidLevel = 9;
    const items = cls => cls === 'warrior' ? [] : cls === 'druid' ? [{ id:4, name:'Breeze', level:druidLevel, cls:'Druid', color:'#fff', mana:'10', manaNum:10, effectsMeta:[{}], line:'15' }]
        : cls === 'enchanter' ? [{ id:1, name:'Doze', level:2, line:'31' }, { id:99, name:'Hidden', level:3 }] : [];
    const fetchImpl = async url => {
        calls += 1; const u = new URL(url);
        if (u.pathname === '/api/v1/gate/') return new Response(JSON.stringify({ maxLevel:55, hideIds:[99] }));
        assert.equal(u.origin, 'https://eqlegends.tools');
        return new Response(JSON.stringify({ items:items(u.searchParams.get('class')), data_version:{ spells:version, 'class-lists':1 } }));
    };
    const store = new SpellBookStore({ filePath:path.join(dir, 'book.json.gz'), fetchImpl, pause:0, now:() => 1000 });
    await store.refresh();
    const data = await store.get();
    assert.equal(data.count, 2, 'Each spell stored once; hidden ids skipped');
    assert.deepEqual(data.classes.Druid, [[4, 9]]); assert.deepEqual(data.classes['Shadow Knight'], []);
    assert(!('color' in data.spells[4]) && !('effectsMeta' in data.spells[4]) && data.spells[4].manaNum === 10, 'Display-only fields dropped');
    const raw = zlib.gunzipSync(await fs.readFile(path.join(dir, 'book.json.gz'))).toString();
    assert(JSON.parse(raw).spells[1].name === 'Doze', 'Saved gzipped');
    const before = calls; await store.refresh();
    assert.equal(calls - before, 1, 'Same data version: one small check, no download');
    version = 2; druidLevel = 10; await store.refresh();
    const after = await new SpellBookStore({ filePath:path.join(dir, 'book.json.gz'), fetchImpl, pause:0 }).status();
    assert.deepEqual(after.history[0].changed, ['Breeze (Druid level)'], 'Level change recorded');
    await fs.rm(dir, { recursive:true, force:true });
    assert.deepEqual(diffBooks({ spells:{ 1:{ name:'A' } }, classes:{} }, { spells:{ 2:{ name:'B' } }, classes:{} }), { added:['B'], changed:[], removed:['A'] });
    assert.equal(compactSpell({ id:'5', name:'x'.repeat(300) }).name.length, 120);
}

// --- Game spell files (synthetic files in the game's format) -----------------
{
    const { GameSpellStore } = require('../desktop/game-spells.cjs');
    const { gameCatalogSpells } = await import('../app/spell-catalog-core.js');
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'eoz-game-'));
    await fs.mkdir(path.join(root, 'Resources'));
    const line = (id, name, { formula = 0, ticks = 0, mana = 10, beneficial = 0, levels = {}, slots = '', desc = 0 }) => {
        const f = new Array(191).fill('0'); f[0] = String(id); f[1] = name; f[3] = ''; f[4] = '200'; f[8] = '3000'; f[9] = '1500'; f[10] = '1500';
        f[11] = String(formula); f[12] = String(ticks); f[14] = String(mana); f[28] = String(beneficial); f[29] = '1'; f[30] = '5'; f[32] = '5';
        for (let i = 0; i < 16; i += 1) f[36 + i] = '255';
        for (const [index, level] of Object.entries(levels)) f[36 + Number(index)] = String(level);
        f[86] = String(desc); f[190] = slots; return f.join('^');
    };
    await fs.writeFile(path.join(root, 'spells_us.txt'), [
        line(1, 'Throat Grip', { formula:1, ticks:8, mana:150, levels:{ 13:47 }, slots:'1|79|-113|0|100|113$2|0|-39|0|102|91', desc:1 }),
        line(2, 'Mob Chill', { formula:12, ticks:20 }),
        line(3, 'Frost Jab', { slots:'1|0|-50|0|100|50' }),
        line(4, 'Mob Chill', { formula:12, ticks:20 })
    ].join('\r\n') + '\r\n');
    await fs.writeFile(path.join(root, 'spells_us_str.txt'), '#SPELLINDEX^CASTERMETXT^CASTEROTHERTXT^CASTEDMETXT^CASTEDOTHERTXT^SPELLGONE^\r\n' +
        '1^^^You choke.^ begins to choke.^You can breathe again.^\r\n2^^^You feel a chill.^ shivers.^The chill fades.^\r\n3^^^You feel a chill.^^^\r\n4^^^You feel a chill.^ shivers.^The chill fades.^\r\n');
    await fs.writeFile(path.join(root, 'dbstr_us.txt'), '1^6^Chokes for #1 then @2 for %z.^0^\r\n1^5^Not a description^0^\r\n');
    await fs.writeFile(path.join(root, 'Resources', 'SpellStackingGroups.txt'), '#SPELL_ID^SPELL_STACKING_GROUP^STACKING_RANK^SPELL_STACKING_TYPE^\r\n1^77^2^1^\r\n');
    const store = new GameSpellStore({ getRoot:() => root, cacheFile:path.join(root, 'cache.json.gz') });
    const data = await store.get();
    const grip = data.spells[1];
    assert.deepEqual(grip.levels, { Enchanter:47 }); assert.equal(grip.manaNum, 150); assert.equal(grip.durationFormula, 1);
    assert.deepEqual(grip.slots[1], [2, 0, -39, 0, 102, 91]);
    assert.equal(grip.castOnOther, 'begins to choke.'); assert.equal(grip.wearsOff, 'You can breathe again.');
    assert.equal(grip.description, 'Chokes for #1 then @2 for %z.'); assert.equal(grip.stackGroup, 77);
    assert.equal(data.count, 1, 'Only spells a class can learn are kept whole');
    assert.equal(data.catalog.length, 2, 'Timer catalog: duplicate mob spells merged, instant spells left out');
    assert.deepEqual(data.instantYou, ['You feel a chill.']);
    assert.equal(data.catalog.find(entry => entry.n === 'Throat Grip').r, 5, 'DoT: +5% duration per rank');
    const again = await new GameSpellStore({ getRoot:() => root, cacheFile:path.join(root, 'cache.json.gz') }).get();
    assert.equal(again.builtAt, data.builtAt, 'Unchanged files: cached copy reused');

    let now = 0;
    const tracker = new SpellTracker({ now:() => now }); tracker.setCatalog(gameCatalogSpells(data.catalog, data.instantYou), { source:'game' });
    tracker.setSettings({ level:49 });
    assert.equal(tracker.catalogInfo.source, 'game');
    tracker.consume('You feel a chill.', now);
    assert.equal(tracker.snapshot(now).harmful.length, 0, 'An instant spell prints the same text: not trusted alone');
    tracker.consume('You begin casting Throat Grip V.', now); tracker.consume('a gnoll begins to choke.', now += 3000);
    assert.equal(tracker.snapshot(now).mine[0].durationMs, 10 * 6000, 'Game formula at your level, rank V: 8 ticks → 10');
    await fs.rm(root, { recursive:true, force:true });
}

// --- Casts from the log ---------------------------------------------------------
{
    const { SpellUsage } = require('../desktop/spell-usage.cjs');
    const { usageLine } = await import('../app/spellbook-view.js');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eoz-usage-'));
    const file = path.join(dir, 'eqlog_Tester_test.txt');
    await fs.writeFile(file, ['[Thu Dec 10 09:00:00 2026] You begin casting Glow Lights.', '[Thu Dec 10 09:05:00 2026] You begin casting Glow Lights III.',
        '[Thu Dec 10 09:06:00 2026] Someone begins casting Glow Lights.', '[Thu Dec 10 09:07:00 2026] You begin casting Calm.', 'garbage'].join('\r\n') + '\r\n');
    const usage = new SpellUsage();
    let result = await usage.read(file);
    assert.equal(result.spells['glow lights'].count, 2); assert.equal(result.spells['glow lights'].rank, 3, 'Highest rank seen');
    assert.equal(result.spells.calm.count, 1); assert.equal(Object.keys(result.spells).length, 2, 'Other players casting do not count');
    await fs.appendFile(file, '[Thu Dec 10 09:08:00 2026] You begin casting Calm II.\r\n');
    result = await usage.read(file);
    assert.equal(result.spells.calm.count, 2, 'Second read only adds new lines'); assert.equal(result.spells.calm.rank, 2);
    await fs.rm(dir, { recursive:true, force:true });
    const at = Date.parse('2026-12-12T12:00:00Z');
    assert.equal(usageLine({ count:183, last:at - 86400000, rank:5 }, at), 'cast 183× · yesterday · rank V');
    assert.equal(usageLine(null), '');
    const entries = classBook(book, 'Enchanter');
    const row = spellRow(entries[0], { level:13, rank:0, cls:'Enchanter', usage:{ count:3, last:at, rank:0 }, now:at });
    assert.match(row, /cast 3× · today/);
    assert.match(spellRow(entries[0], { level:13, rank:0, cls:'Enchanter', missing:true }), /is-missing[\s\S]*not in your spell book/);
}

// --- Same landing text, different spells: nearby lines decide -----------------
{
    const { gameCatalogSpells } = await import('../app/spell-catalog-core.js');
    const msg = { y:'You feel a shortness of breath.', o:'begins to choke.', w:'You can breathe again.' };
    const catalog = [{ i:195, n:'Throat Grip', b:0, f:1, t:8, p:1, r:5, ...msg }, { i:898, n:'Choking', b:0, f:12, t:5, p:0, r:5, ...msg }, { i:1703, n:'Strangle', b:0, f:12, t:9, p:0, r:5, ...msg }];
    let now = 0;
    const fresh = () => { const t = new SpellTracker({ now:() => now }); t.setCatalog(gameCatalogSpells(catalog), { source:'game' }); return t; };
    let t = fresh();
    t.consume('a thunder spirit hit you for 16 points of magic damage by Strangle.', now); t.consume('You feel a shortness of breath.', now += 200);
    assert.deepEqual([t.snapshot(now).harmful[0].name, t.snapshot(now).harmful[0].durationMs, t.snapshot(now).harmful[0].ambiguous], ['Strangle', 54000, false], 'The damage line names it');
    t = fresh(); t.consume('You feel a shortness of breath.', now += 1000);
    assert.equal(t.snapshot(now).harmful[0].name, 'Choking', 'No clue: a mob spell, not a player spell, is the guess');
    assert.equal(t.snapshot(now).harmful[0].ambiguous, true);
    t.consume('You have taken 10 damage from Strangle by a thunder spirit.', now += 6000);
    const fixed = t.snapshot(now).harmful;
    assert.deepEqual([fixed.length, fixed[0].name, fixed[0].durationMs, fixed[0].ambiguous], [1, 'Strangle', 54000, false], 'A later tick relabels it with the right duration');
    t.consume('You can breathe again.', now += 1000);
    assert.equal(t.snapshot(now).harmful.length, 0);
    t = fresh(); t.consume('You resist a thunder spirit\'s Choking!', now += 1000); t.consume('You feel a shortness of breath.', now += 3000);
    assert.equal(t.snapshot(now).harmful[0].name, 'Choking');
}

// --- Newer spells from the wiki above eqlegends.tools' lists -----------------
{
    const { addWikiSpells } = require('../desktop/spell-book-merge.cjs');
    const { parseSpellPage } = await import('../app/spell-catalog-core.js');
    const page = (name, classes, era) => parseSpellPage(`${era ? `{{${era} Era}}\n` : ''}{{Spellpage|\n| spellname = ${name}\n| classes = ${classes}\n| duration = 6 ticks\n}}`, name);
    assert.equal(page('Calm Mind', '* [[Enchanter]] - Level 53', 'Kunark').era, 'kunark');
    assert.equal(page('Calm Mind', '* [[Enchanter]] - Level 53', '').era, '');
    const game = { 10:{ id:10, name:'Calm Mind', levels:{ Enchanter:53 } }, 11:{ id:11, name:'Frost Ward', levels:{ Enchanter:55 } }, 12:{ id:12, name:'Old Glow', levels:{ Enchanter:40 } },
        13:{ id:13, name:'Ice Age', levels:{ Enchanter:56 } } };
    const classes = { Enchanter:[[12, 40], [5, 51]] }, spells = { 12:game[12] };
    const added = addWikiSpells({ classes, spells, gameSpells:game, wikiPages:[
        page('Calm Mind', '* [[Enchanter]] - Level 53', 'Kunark'), page('Frost Ward', '* [[Enchanter]] - Level 55', ''), page('Old Glow', '* [[Enchanter]] - Level 40', 'Classic'),
        page('Ice Age', '* [[Enchanter]] - Level 56', 'Velious'), page('Frost Wrad', '* [[Enchanter]] - Level 55', 'Kunark'), page('Calm Mind', '* [[Druid]] - Level 53', 'Kunark')] });
    assert.equal(added, 2, 'Kunark and untagged pages above the listed levels; Velious, typos, lower levels and other classes are not');
    assert.deepEqual(classes.Enchanter, [[12, 40], [5, 51], [10, 53], [11, 55]]);
    assert.equal(spells[10].fromWiki, true); assert.equal(spells[10].era, 'kunark');
}

// Fork settings survive local port changes (1.0.23 preferences file).
{
    const { checkedValues } = require('../desktop/profile-preferences.cjs');
    const values = { 'eye-of-zomm-spell-timers-v1':'{"enabled":true}', 'eye-of-zomm-spell-learned-v1':'{"doze":30000}', 'eye-of-zomm-spell-messages-v1':'{"you":{},"off":{}}', 'eye-of-zomm-spellbook-view-v1':'{"level":20}' };
    assert.deepEqual(checkedValues(values), values, 'Spell settings are saved in the preferences file');
}

console.log('Spell book: rank rules, level formulas, spell lines, level view, escaping, rank-aware timers and the cached download passed.');
