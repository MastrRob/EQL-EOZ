// The log journal, watch list, respawn times and the Journal screen. Every line is made up.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { MobWatch, Respawns, readClock, clock, dueText, baseZone } from '../app/mob-watch.js';
import { lootRows, dropRates, moteRates, factionRows, ago, mountJournal } from '../app/journal-view.js';
const require = createRequire(import.meta.url), { LogJournal, readLoot, baseZone:nativeZone } = require('../desktop/log-journal.cjs');

assert.deepEqual(readLoot("--You have looted a Test Ring from a sample bat's corpse.--"), { item:'Test Ring', tier:0, mob:'a sample bat', count:1, sold:'', made:'' });
assert.deepEqual(readLoot("You looted a Test Cap +1 from Old Tester's corpse and sold it for 3 platinum and 2 gold."), { item:'Test Cap', tier:1, mob:'Old Tester', count:1, sold:'3 platinum and 2 gold', made:'' });
assert.equal(readLoot("You looted an Odd Eye from a test rat's corpse to create an Odd Eye +1").made, 'Odd Eye +1'); assert.equal(readLoot("You looted an Odd Eye from a test rat's corpse to create an Odd Eye +1.").made, 'Odd Eye +1');
assert.equal(readLoot('--You have looted 7 Test Silk from Reward Chest.--').count, 7); assert.equal(readLoot('You looted nothing'), null);
for (const zone of [baseZone, nativeZone]) { assert.equal(zone('The Test Ruins 4 (Refined)'), 'The Test Ruins'); assert.equal(zone("Sample's Lair - Solo 1 (Awakened)"), "Sample's Lair"); assert.equal(zone('The Test Ruins'), 'The Test Ruins'); }

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-')), file = path.join(folder, 'eqlog_Tester_sample.txt'); let second = 0;
const line = text => { const at = new Date(2026, 0, 5, 10, 0, second += 5), stamp = `${'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[at.getDay()]} Jan ${String(at.getDate()).padStart(2, '0')} ${[at.getHours(), at.getMinutes(), at.getSeconds()].map(n => String(n).padStart(2, '0')).join(':')} 2026`; return `[${stamp}] ${text}\r\n`; }, same = (...texts) => { const first = line(texts[0]), stamp = first.slice(0, 26); return first + texts.slice(1).map(text => `${stamp} ${text}\r\n`).join(''); };
let body = line('You have entered The Test Ruins 2 (Refined).') + line('You have entered an area where levitation effects do not function.');
for (let i = 0; i < 5; i++) body += same('Your faction standing with Test Guild has been adjusted by -10.', 'Your faction standing with Sample Order has been adjusted by 4.', 'You gain experience! (0.1%)', "--You have looted a Mote of Test Potential from a sample bat's corpse.--", 'You have slain a sample bat!');
body += same('You gain experience! (0.1%)', 'Old Tester has been slain by Tester`s pet!') + line('Someone Else has been slain by a stranger!') + same('A test rat has been slain by a sample bat!', 'You gain experience! (0.1%)') + line("Someone tells you, 'Your faction standing with Test Guild has been adjusted by 500.'") + line('Your faction standing with Sample Order could not possibly get any better.');
fs.writeFileSync(file, body + '[Mon Jan 05 10:30:00 2026] You have slain a half');
const log = new LogJournal(); let data = await log.read(file);
const kill = name => data.kills.find(row => row.name === name)?.count;
assert.equal(kill('a sample bat'), 5); assert.equal(kill('Old Tester'), 1, 'your pet’s kill paid you'); assert.equal(kill('a test rat'), 1); assert.equal(kill('Someone Else'), undefined, 'a stranger’s kill is not yours'); assert.equal(data.kills[0].zone, 'The Test Ruins');
assert.equal(data.factions.find(row => row.name === 'Test Guild').points, -50); assert.deepEqual(data.factions.find(row => row.name === 'Test Guild').by, [{ name:'a sample bat', zone:'The Test Ruins', points:-10, kills:5 }]); assert.equal(data.factions.find(row => row.name === 'Sample Order').capped, 'max');
fs.appendFileSync(file, ' written line!\r\n' + line("--You have looted a Test Ring from Old Tester's corpse.--")); data = await log.read(file); assert.equal(kill('a half written line'), 1, 'a line caught halfway is read once it is whole'); assert.equal(kill('a sample bat'), 5, 'nothing is counted twice'); assert.equal(data.recent.at(-1).item, 'Test Ring');
fs.writeFileSync(file, line('You have slain a test guard!')); data = await log.read(file); assert.equal(data.kills.length, 1, 'a cleared log starts over'); fs.writeFileSync(file, body); data = await log.read(file); fs.rmSync(folder, { recursive:true });

assert.equal(lootRows(data).length, 5); assert.equal(lootRows(data, 'bat mote').length, 5); assert.equal(lootRows(data, 'zebra').length, 0); assert.equal(lootRows(data, '', { motes:true, limit:2 }).length, 2);
assert.equal(dropRates(data)[0].rate, 1); assert.equal(dropRates({ kills:[{ name:'a rat', zone:'Z', count:2 }], loot:[{ item:'Cap', mob:'a rat', zone:'Z', count:1, last:1 }] }).length, 0, 'two kills say little'); assert.equal(dropRates({ kills:[{ name:'a rat', zone:'Z', count:2 }], loot:[{ item:'Cap', mob:'a rat', zone:'Z', count:1, last:1 }] }, 'cap')[0].rate, .5);
assert.equal(moteRates(data).total, 5); assert.equal(moteRates({ ...data, activeMs:7200000 }).perHour, 2.5); assert.equal(factionRows(data, 'guild')[0].share, -.025); assert.equal(ago(0), ''); assert.equal(ago(1000, 1000 + 3 * 3600000), '3h ago');

// ---- watch list
const store = new Map(), storage = { getItem:key => store.get(key) ?? null, setItem:(key, value) => store.set(key, value) }, watch = new MobWatch({ storage });
assert.equal(watch.add('Old Tester', 'Test Ruins'), true); assert.equal(watch.add('old tester', 'Test Ruins'), false); assert.equal(watch.add('ab'), false); assert.equal(watch.add('herald'), true);
assert.equal(watch.match('old tester', 'Test Ruins').name, 'Old Tester'); assert.equal(watch.match('Old Tester', 'Elsewhere'), null); assert.equal(watch.match('Herald Sample', 'Elsewhere').name, 'herald'); assert.equal(watch.match('', 'x'), null);
watch.toggle(1, false); assert.equal(new MobWatch({ storage }).match('Herald Sample', 'x'), null, 'choices are kept'); watch.toggle(1, true);

// ---- respawn times
let time = 1e9; const camp = new Respawns({ storage, now:() => time }), look = (...names) => camp.look(new Set(names), 'Test Ruins'), wait = (seconds, ...names) => { for (let i = 0; i < seconds; i++) { time += 1000; look(...names); } };
look('old tester'); camp.killed('Old Tester', 'Test Ruins 3 (Refined)'); look('old tester'); assert.equal(camp.due('Old Tester', 'Test Ruins'), null, 'the corpse’s last look is not a respawn'); wait(400, 'a test rat'); look('old tester');
assert.equal(camp.get('Old Tester', 'Test Ruins').seconds, 400); camp.killed('Old Tester', 'Test Ruins'); time += 100000; assert.equal(dueText(camp.due('Old Tester', 'Test Ruins')), 'back in ~5:00'); time += 301000; assert.equal(dueText(camp.due('Old Tester', 'Test Ruins')), 'due now');
look(); time += 200000; look('old tester'); assert.equal(camp.get('Old Tester', 'Test Ruins').seconds, 400, 'a wait you did not watch teaches nothing'); assert.equal(camp.due('Old Tester', 'Test Ruins'), null, 'it is back');
camp.setManual('Old Tester', 'Test Ruins', 1320); camp.killed('Old Tester', 'Test Ruins'); assert.equal(dueText(camp.due('Old Tester', 'Test Ruins')), 'back in 22:00'); assert.equal(new Respawns({ storage, now:() => time }).due('Old Tester', 'Test Ruins').manual, true); camp.setManual('Old Tester', 'Test Ruins', 0); assert.equal(camp.due('Old Tester', 'Test Ruins').seconds, 400);
assert.deepEqual(['6:40', '22m', '1h 10m', '1:10:00', '22', 'soon', ''].map(readClock), [400, 1320, 4200, 4200, 1320, 0, 0]); assert.equal(clock(3725000), '1:02:05'); assert.equal(dueText(null), '');

// ---- the screen
{ const listeners = {}, root = { innerHTML:'', contains:() => false, querySelector:() => null, addEventListener:(type, callback) => { listeners[type] = callback; } }; globalThis.document ||= { activeElement:null };
    const view = mountJournal({ root, load:async () => data, isNamed:name => /^[A-Z]/.test(name) && !/^A /.test(name), watch, respawns:camp, getZone:() => 'Test Ruins', zoneMobs:() => ['Old Tester'], setInterval:() => 1, clearInterval() {}, now:() => time });
    view.show(); await new Promise(resolve => setImmediate(resolve)); assert(root.innerHTML.includes('Mote of Test Potential')); const go = tab => { listeners.click({ target:{ closest:() => ({ dataset:{ journalTab:tab } }) } }); return root.innerHTML; };
    assert(go('rates').includes('100%')); assert(go('factions').includes('Lowers: a sample bat -10')); assert(go('named').includes('Old Tester')); const shown = go('watch'); assert(shown.includes('herald') && shown.includes('6:40') && shown.includes('learned')); view.hide(); }
// The log and settings routes look the log up themselves; a stray `config` there fails every request.
{ const source = fs.readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8'), routes = source.slice(source.indexOf('async function requestHandler'), source.indexOf('async function syncPositionReader')); assert(!/resolveLogPath\(config\)|\(config\./.test(routes)); }
console.log('Journal, watch list and respawn times passed.');
