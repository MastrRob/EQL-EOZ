import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { autoImportPrefs, exportsDue, exportsMark, exportsNote } from '../app/auto-import.js';
import { characterStatPreparationMarkup } from '../app/capture-workspace.js';
import { parseScreenRead, screenReadRefinementRegions } from '../app/screen-read-parser.js';
const now = 1_800_000_000_000, at = ago => ({ at:now - ago + .7 }), loaded = (inventory, achievements) => ({ inventoryExport:{ file:{ modifiedAt:now - inventory } }, achievementExport:{ file:{ modifiedAt:now - achievements } } });
const due = (inventory, achievements, snapshot, more) => exportsDue({ found:{ inventory:inventory === null ? null : at(inventory), achievements:achievements === null ? null : at(achievements) }, snapshot, now, ...more });
assert.equal(due(9000, 9000, loaded(9000, 9000)), false, 'the files already loaded are left alone, fractions of a millisecond included');
assert.equal(due(9000, 50000, loaded(60000, 50000)), true, 'a new inventory alone is enough');
assert.equal(due(60000, 9000, loaded(60000, 50000)), true, 'so is a new achievements list alone');
assert.equal(due(9000, null, loaded(60000, 50000)), false, 'both files are needed');
assert.equal(due(1000, 50000, loaded(60000, 50000)), false, 'a file still being written waits');
assert.equal(due(9000, 9000, {}), true, 'a character with nothing loaded gets its first import');
assert.equal(due(9000, 9000, {}, { clearedAt:now - 5000 }), false, 'an inventory cleared by hand stays cleared');
assert.equal(due(9000, 9000, {}, { clearedAt:now - 20000 }), true, 'until a newer export');
assert.notEqual(exportsMark('a', { inventory:at(1), achievements:at(2) }), exportsMark('b', { inventory:at(1), achievements:at(2) }));
assert.deepEqual(autoImportPrefs('nonsense'), { off:false, quiet:false, cleared:{} }); assert.equal(autoImportPrefs('{"off":true}').off, true);
assert.equal(exportsNote({ snapshot:{} }), ''); assert.match(exportsNote({ snapshot:loaded(9000, 9000) }), /outputfile inventory/); assert.doesNotMatch(exportsNote({ snapshot:loaded(9000, 9000), off:true }), /outputfile/);
// Loading by itself never opens a file window.
const { locate } = createRequire(import.meta.url)('../desktop/character-import-files.cjs'), folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'auto-import-')));
let opened = 0; const electron = { dialog:{ showOpenDialog:async () => { opened++; return { canceled:true }; } } }, ask = more => locate({ electron, config:{ eqRootPath:folder }, metadata:{ name:'Tester', server:'server' }, kind:'inventory', isCurrent:() => true, ...more });
await assert.rejects(ask({ automatic:true }), error => error.code === 'missing-file'); assert.equal(opened, 0);
await assert.rejects(ask({}), error => error.code === 'cancelled'); assert.equal(opened, 1);
await fs.writeFile(path.join(folder, 'Tester_server-Inventory.txt'), 'x'); assert.equal(await ask({ automatic:true }), path.join(folder, 'Tester_server-Inventory.txt')); await fs.rm(folder, { recursive:true });

// The Zomm skin: Stats and Resists side by side, numbers on a strip and three bars.
const word = (text, x, y, more = {}) => ({ text, confidence:95, bbox:{ x0:x, y0:y, x1:x + text.length * 6, y1:y + 9 }, ...more });
const names = ['Strength', 'Stamina', 'Intelligence', 'Wisdom', 'Agility', 'Dexterity', 'Charisma'], resists = ['Magic', 'Fire', 'Cold', 'Disease', 'Poison', 'Void'], strip = ['AC', 'Evasion', 'Attack', 'Accuracy', 'Haste', 'HP', 'Mana', 'Weight'];
const scene = (dx = 0) => [...names.map((name, row) => word(name, 9 + dx, 1000 + row * 16)), ...resists.map((name, row) => word(`SV.${name}`, 180 + dx, 1000 + row * 16)), ...strip.map((name, i) => word(name, 1000 + i * 126 - name.length * 3, 1190)), word('55', 455, 740), word('WAR/DRU/ENC', 475, 740), word('100', 870, 785), word('100]', 870, 805)];
const columns = (values, column, x, cap) => values.map((value, row) => word(`${value}/${cap}`, x, 1000 + row * 16, { column }));
const read = (more = {}) => ({ owner:'character', sessionId:'s', text:'x', confidence:60, words:more.words || scene(), refinements:[{ role:'character-stats', words:more.attributes || columns([185, 129, 147, 128, 137, 131, 130], 'zomm-attributes', 91, 510) }, { role:'character-stats', words:[...columns([147, 105, 94, 15, 15, 61], 'zomm-resists', 262, 1000), ...[435, 475, 363, 688, 122, 22, 32].map((value, i) => word(String(value), 991 + i * 126, 1205, { column:'zomm-strip' })), word('5319/5319', 455, 762, { column:'zomm-bars' }), word('4337/4337', 455, 785, { column:'zomm-bars' }), word('3558/3558', 455, 804, { column:'zomm-bars' })] }] });
const values = more => Object.fromEntries(parseScreenRead(read(more)).flatMap(entry => entry.fields.map(field => [field.key, field.value])));
const passes = screenReadRefinementRegions({ owner:'character', words:scene() }); assert.deepEqual(passes.map(pass => pass.tiles.map(tile => tile.column)), [['zomm-attributes', 'zomm-resists'], ['zomm-strip', 'zomm-bars']]);
assert.deepEqual(values(), { str:185, sta:129, int:147, wis:128, agi:137, dex:131, cha:130, resistMagic:147, resistFire:105, resistCold:94, resistDisease:15, resistPoison:15, resistCorruption:61, acMitigation:435, acEvasion:475, attackOffense:363, attackAccuracy:688, haste:122, hpRegen:22, manaRegen:32, hpCurrent:5319, hpMaximum:5319, manaCurrent:4337, manaMaximum:4337, enduranceCurrent:3558, enduranceMaximum:3558 });
assert.equal(parseScreenRead(read())[0].input.uiLayout, 'zomm');
const wrong = columns([185, 129, 147, 128, 137, 131, 130], 'zomm-attributes', 91, 510); wrong[1] = { ...wrong[1], text:'129/310' }; wrong[2] = { ...wrong[2], confidence:30 }; wrong[3] = { ...wrong[3], text:'1287510' };
const partial = values({ attributes:wrong }); assert.equal(partial.str, 185); for (const key of ['sta', 'int', 'wis']) assert.ok(!(key in partial), `${key} was misread and stays unknown`);
assert.deepEqual(screenReadRefinementRegions({ owner:'character', words:[...scene(), ...scene(1200)] }), [], 'two games in one picture are never mixed');
assert.deepEqual(screenReadRefinementRegions({ owner:'character', words:scene().filter(entry => !entry.text.startsWith('SV')) }), [], 'attributes alone are not this skin');
// Your own class line was unreadable and a target with the same kind of bars stood beside: your bars are still the ones read.
const placed = scene().filter(entry => !['55', 'WAR/DRU/ENC', '100', '100]'].includes(entry.text)), rival = [word('55', 903, 740), word('SHD', 923, 740), word('100', 1318, 785), word('100', 1318, 805)];
const beside = read({ words:[...placed, ...rival] }); beside.refinements[1].words.push(word('99/99', 903, 762, { column:'zomm-bars' }));
const own = Object.fromEntries(parseScreenRead(beside).flatMap(entry => entry.fields.map(field => [field.key, field.value]))); assert.equal(own.hpMaximum, 5319); assert.equal(own.manaMaximum, 4337);
assert.match(characterStatPreparationMarkup('zomm'), /Equipment tab/);
// Item pages with a colon in their name are ordinary pages; other namespaces and wikis are not.
const { isMainNamespaceTitle } = await import('../app/character-item-card.js');
for (const title of ['Petamorph Wand: Murderbee', 'Spell: Clarity', 'Cloth Cap']) assert.ok(isMainNamespaceTitle(title), title);
for (const title of ['Template:Bad', 'user talk: Someone', 'User_talk:Someone', 'File : x.png', ':Cloth Cap', 'en:Cap', 'wikipedia:Cap', 'Cap:', '[[Cap]]', 'Cap#x', '']) assert.ok(!isMainNamespaceTitle(title), title);
// An instance is the same zone, whatever the game adds to its name.
const { resolveZoneRecord, loggedZoneName } = await import('../app/zone-identity.js'), zones = [{ name:"Nagafen's Lair (Sol B)", aliases:['soldungb'] }, { name:'Plane of Hate' }, { name:"Karnor's Castle" }, { name:'Old Sebilis' }, { name:'Chardok' }];
for (const [text, name] of [["Nagafen's Lair - Solo 1 (Awakened)", "Nagafen's Lair (Sol B)"], ['The Plane of Hate - Solo', 'Plane of Hate'], ["Karnor's Castle +5", "Karnor's Castle"], ['Chardok - Group +3', 'Chardok'], ['The Ruins of Sebilis 4 (Refined)', 'Old Sebilis']]) assert.equal(resolveZoneRecord(zones, text)?.name, name, text);
assert.equal(loggedZoneName(zones, "Nagafen's Lair - Solo 1 (Awakened)"), "Nagafen's Lair (Sol B)"); assert.equal(resolveZoneRecord(zones, 'Somewhere - Solo'), null);
console.log('Automatic exports and Zomm skin stats passed.');
