import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { parseSpellSets, setName } from '../app/spell-sets.js'; import { setsPanel } from '../app/spell-sets-view.js';
const { SpellSetWriter, withSet, gameRunning } = createRequire(import.meta.url)('../desktop/spell-set-writer.cjs');
const slots = (...ids) => Array.from({ length:14 }, (_, index) => ids[index] || 0), body = (number, name, ...ids) => [`SpellLoadout${number}.name=${name}`, ...slots(...ids).map((id, index) => `SpellLoadout${number}.slot${index + 1}=${id || -1}`)];
// The game's own layout: set 1 after its flag, the rest at the end, and a deleted set's old lines left behind.
const flags = Array.from({ length:58 }, (_, index) => `SpellLoadout${index + 3}.inuse=0`);
const text = ['[Defaults]', 'Name=\xe9t\xe9', '[SpellLoadouts]', 'SpellLoadout1.inuse=1', ...body(1, 'Buffs', 10, 11), 'SpellLoadout2.inuse=1', ...flags, ...body(2, 'Damage', 20, 21, 22), ...body(3, 'Old one', 30), '[Socials]', 'Page1=/say SpellLoadout1.name=no', ''].join('\r\n');
const sets = value => parseSpellSets(value.split(/\r?\n/)), others = (value, number) => value.split('\r\n').filter(line => !line.startsWith(`SpellLoadout${number}.`));
assert.deepEqual(sets(text).map(set => set.name), ['Buffs', 'Damage'], 'a deleted set is not shown as saved');

const added = withSet(text, { name:'Level 21 Buffs', slots:[5, 6, 0, 7] }); assert.equal(added.number, 3, 'the first free place');
assert.deepEqual(sets(added.text).map(set => [set.name, set.slots.slice(0, 5)]), [['Buffs', [10, 11, 0, 0, 0]], ['Damage', [20, 21, 22, 0, 0]], ['Level 21 Buffs', [5, 6, 0, 7, 0]]]);
assert.deepEqual(others(added.text, 3), others(text, 3), 'every other line is untouched'); assert.ok(added.text.includes('SpellLoadout3.slot3=-1\r\n')); assert.equal(added.text.match(/SpellLoadout3\./g).length, 16); assert.ok(!/[^\r]\n/.test(added.text));
const next = withSet(added.text, { name:'Another', slots:[9] }); assert.equal(next.number, 4); assert.ok(next.text.indexOf('SpellLoadout4.name=Another') < next.text.indexOf('[Socials]')); assert.deepEqual(others(next.text, 4), others(added.text, 4));
const changed = withSet(text, { number:2, name:'Damage', slots:[40], was:{ name:'Damage', slots:slots(20, 21, 22) } }); assert.deepEqual(sets(changed.text)[1].slots.slice(0, 3), [40, 0, 0]); assert.deepEqual(others(changed.text, 2), others(text, 2));
const refused = (change, why, from = text) => assert.throws(() => withSet(from, change), error => error.expected && why.test(error.message));
refused({ number:2, name:'Damage', slots:[40], was:{ name:'Damage', slots:slots(20) } }, /changed in game/); refused({ number:9, name:'X', slots:[1] }, /no longer saved/); refused({ name:'buffs', slots:[1] }, /already have/); refused({ name:'x\r\n[Evil]', slots:[1] }, /Give the set a name/); refused({ name:'a=b', slots:[1] }, /name/); refused({ name:'x'.repeat(25), slots:[1] }, /name/);
refused({ name:'X', slots:[] }, /at least one/); refused({ name:'X', slots:['1\r\n'] }, /does not know/); refused({ name:'X', slots:[-4] }, /does not know/); refused({ name:'X', slots:[1] }, /Save any set in game once/, '[Defaults]\r\nA=1'); refused({ name:'X', slots:[1] }, /All the spell set places/, text.replace(/inuse=0/g, 'inuse=1'));

// ---- on disk: closed game only, backup, undo
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zomm-sets-')), file = path.join(directory, 'Tester_nowhere_LO1.ini'), backupDir = path.join(directory, 'backups'); fs.writeFileSync(file, text, 'latin1');
let open = true, clock = 0; const writer = new SpellSetWriter({ backupDir, running:async () => open, now:() => Date.UTC(2026, 0, 1) + clock++ * 1000 }), disk = () => fs.readFileSync(file, 'latin1');
await assert.rejects(writer.save(file, { name:'New', slots:[1] }), /still open/); assert.equal(disk(), text); assert.equal(fs.existsSync(backupDir), false); open = false;
const saved = await writer.save(file, { name:'New', slots:[1, 2] }); assert.equal(sets(disk())[2].name, 'New'); assert.equal(fs.readFileSync(path.join(backupDir, saved.backup), 'latin1'), text, 'the backup is the file as it was'); assert.equal(await writer.canUndo(file), 'New');
assert.deepEqual(fs.readdirSync(directory).sort(), ['Tester_nowhere_LO1.ini', 'backups'], 'nothing left in the game folder');
open = true; await assert.rejects(writer.undo(file), /still open/); open = false; await writer.undo(file); assert.equal(disk(), text); assert.equal(await writer.canUndo(file), ''); await assert.rejects(writer.undo(file), /nothing to undo/);
await writer.save(file, { name:'New', slots:[1] }); fs.appendFileSync(file, 'More=1\r\n'); assert.equal(await writer.canUndo(file), ''); await assert.rejects(writer.undo(file), /changed this file since/);
const again = sets(disk())[2]; assert.equal((await writer.save(file, { number:3, name:'New', slots:[1], was:again })).same, true);
for (let id = 2; id < 30; id++) await writer.save(file, { number:3, name:'New', slots:[id] }); assert.equal(fs.readdirSync(backupDir).filter(name => name.endsWith('.ini')).length, 20);
await assert.rejects(writer.save(path.join(directory, 'missing.ini'), { name:'X', slots:[1] }), /not found/);
const asked = []; const answer = output => (exe, args, options, done) => { asked.push(exe); done(null, output); };
assert.equal(await gameRunning({ platform:'win32', run:answer('"eqgame.exe","41","Console","1","9 K"') }), true); assert.equal(await gameRunning({ platform:'win32', run:answer('INFO: No tasks are running which match the specified criteria.') }), false); assert.match(asked[0], /tasklist\.exe$/);
await assert.rejects(gameRunning({ platform:'win32', run:(exe, args, options, done) => done(new Error('no')) }), /could not tell/);

assert.equal(setName('Level 21 <b>Crowd control</b> set'), 'Level 21 bCrowd controlb'); const panel = extra => setsPanel({ sets:sets(text), gems:4, editor:[{ gem:1, id:5, name:'A', notes:[] }], saving:{ to:0, name:'Level 21 Buffs', undo:'', ...extra } });
assert.match(panel(), /data-sb-save>Save as a new set</); assert.match(panel({ to:2 }), />Update Damage</); assert.match(panel({ to:2, sure:true }), />Yes, replace Damage</); assert.match(panel({ undo:'New' }), /Undo New/); assert.match(panel(), /Close the game first/);
console.log('Spell set saving: new and changed sets, other lines untouched, closed game only, backups and undo passed.');
