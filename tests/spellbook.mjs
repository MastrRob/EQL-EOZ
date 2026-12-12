import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { rankEffectLine, rankDamage, durationTicksAt, spellAt, splitRank, rankedName, classBook, levelView, normalizeClass, healingKind, rankDurationFactor, formatMs } from '../app/spellbook-core.js';
import { spellRow, spellDetail, statusLine, historyList, spellCategory } from '../app/spellbook-view.js';
import { SpellTracker } from '../app/spell-tracker.js';
import { parseSpellPage } from '../app/spell-catalog-core.js';
const require = createRequire(import.meta.url);
const { SpellBookStore, diffBooks, compactSpell } = require('../desktop/spell-book.cjs');

// --- Ranks, levels and formulas (synthetic spells) --------------------------
{
    assert.deepEqual(splitRank('Glow Lights III'), { base:'Glow Lights', rank:3 });
    assert.deepEqual(splitRank('Calm'), { base:'Calm', rank:0 });
    assert.equal(rankedName('Calm', 10), 'Calm X');
    assert.equal(durationTicksAt(10, 205, 50), 160, 'level*3+10 capped');
    assert.equal(durationTicksAt(10, 205, 70), 205, 'cap');
    assert.equal(durationTicksAt(9, 20, 3), 16);
    assert.equal(durationTicksAt(0, 0, 50), 0, 'instant');
    const charm = { name:'Mind Leash', durationTicks:205, durationFormula:10, manaNum:250, castMs:5000, recoveryMs:1500, reuseMs:2000, type:'Debuff', slots:[[1, 22, 16, 0, 100, 51]] };
    const at0 = spellAt(charm, { level:50, rank:0 }), at3 = spellAt(charm, { level:50, rank:3 });
    assert.equal(at0.durationMs, 960000);
    assert.equal(at3.durationMs, Math.round(960000 * 1.3), '+10% per rank');
    assert.equal(at3.mana, Math.round(250 * 0.88), '-4% mana per rank');
    assert.equal(at3.reuseMs, Math.round(2000 * 0.94), '-2% recast per rank');
    const dot = { name:'Sting Cloud', durationTicks:10, durationFormula:11, type:'Debuff', slots:[[1, 0, -50, 0, 100, 0]] };
    assert.equal(healingKind(dot), true, 'DoTs are the healing kind');
    assert.equal(spellAt(dot, { level:50, rank:2 }).durationMs, Math.round(60000 * 1.1), '+5% per rank for DoTs');
    assert.equal(healingKind({ type:'Buff', slots:[[1, 0, -20, 0, 100, 0]] }), false, 'beneficial spell with negative HP slot is not');
    assert.equal(rankDurationFactor(10), 2);
    assert.equal(spellAt({ name:'Ward', durationFormula:50, durationTicks:0, type:'Buff', duration:'Permanent' }).permanent, true);
    assert.equal(rankDamage(88, 5), 101, 'Measured in game: 88 → 101 per tick at rank 5');
    assert.equal(rankEffectLine('Damage: 86 to 89 per tick', 5), 'Damage: 99 to 102 per tick');
    assert.equal(rankEffectLine('Heal: 600', 5), 'Heal: 600', 'Heals unchanged until measured');
    assert.deepEqual(spellAt({ name:'Choke', effects:['Damage: 88 per tick', 'STR: -28', 'Max HP: +100', 'AC: +15', 'Haste: 30%', 'Mesmerize (up to level 55)'], type:'Debuff' }, { rank:5 }).effects,
        ['Damage: 101 per tick', 'STR: -31', 'Max HP: +150', 'AC: +17', 'Haste: 35%', 'Mesmerize (up to level 55)'], 'Client effect rules per rank');
    assert.equal(formatMs(960000), '16m'); assert.equal(formatMs(7800), '8s');
    assert.equal(normalizeClass('ENC'), 'Enchanter'); assert.equal(normalizeClass('shadow knight'), 'Shadow Knight');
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
    assert.match(detail, /You feel a &lt;breeze&gt;\./); assert.match(detail, /Not on the wiki/); assert.match(detail, /Seen in your log: “You feel a cool breeze\.”/);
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

// Fork settings survive local port changes (1.0.23 preferences file).
{
    const { checkedValues } = require('../desktop/profile-preferences.cjs');
    const values = { 'eye-of-zomm-spell-timers-v1':'{"enabled":true}', 'eye-of-zomm-spell-learned-v1':'{"doze":30000}', 'eye-of-zomm-spell-messages-v1':'{"you":{},"off":{}}', 'eye-of-zomm-spellbook-view-v1':'{"level":20}' };
    assert.deepEqual(checkedValues(values), values, 'Spell settings are saved in the preferences file');
}

console.log('Spell book: rank rules, level formulas, spell lines, level view, escaping, rank-aware timers and the cached download passed.');
