// Live position, crits, map marks and the Gear screen. Every log line and strip
// here is made up.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { parseCrit, CritTracker, renderCrits } from '../app/crit-tracker.js';
import { slotUpgrades, spareGear, findOwned, describePlace } from '../app/gear-helper.js';
import { addTrailPoint, killedAgo } from '../app/map-overlay.js';
import { loggedLocationToWorld, worldToClientMap } from '../app/coordinate-system.js';
const require = createRequire(import.meta.url);
const { PositionReader, readPosition, parseStrip, POSITION_SCRIPT } = require('../desktop/position-reader.cjs');
const { GLYPHS } = require('../desktop/position-glyphs.cjs');

// ---- a strip drawn with the same letters the game uses
function draw(parts, { width = 640, height = 72, noise = [] } = {}) {
    const row = Math.ceil(width / 8), bytes = Buffer.alloc(row * height), lit = (x, y) => { if (x >= 0 && x < width && y >= 0 && y < height) bytes[y * row + (x >> 3)] |= 128 >> (x & 7); };
    for (const { text, x, y } of parts) {
        let at = x;
        for (const character of text) {
            if (character === '-') { for (let i = 0; i < 3; i++) lit(at + i, y + 6); at += 5; continue; }
            const rows = GLYPHS[character]; rows.forEach((line, dy) => [...line].forEach((cell, dx) => { if (cell === '#') lit(at + dx, y + dy); })); at += rows[0].length + 2;
        }
    }
    for (const [x, y] of noise) lit(x, y);
    return `${width}\t${height}\t${bytes.toString('base64')}`;
}
const beside = (x, y, z, left = 200, top = 9) => [['X', left], [String(x), left + 16], ['Y', left + 76], [String(y), left + 92], ['Z', left + 152], [String(z), left + 168]].map(([text, at]) => ({ text, x:at, y:top }));
const at = strip => { const found = readPosition(parseStrip(strip)); return found && [found.x, found.y, found.z]; };
assert.deepEqual(at(draw(beside(-89, 928, 104))), [-89, 928, 104]);
assert.deepEqual(at(draw(beside(1234, -5678, -90))), [1234, -5678, -90]);
assert.deepEqual(at(draw(beside(0, 7, 3))), [0, 7, 3]);
for (let n = 0; n < 60; n++) { const v = [n * 97 - 2900, 4000 - n * 131, n * 13 - 380]; assert.deepEqual(at(draw(beside(...v))), v, `reads ${v}`); }
assert.deepEqual(at(draw([['X', 27], ['Y', 45], ['Z', 63]].flatMap(([text, y], i) => [{ text, x:12, y:y - 20 }, { text:['-87', '936', '104'][i], x:30, y:y - 20 }]))), [-87, 936, 104], 'numbers under each other read too');
assert.equal(at(draw([{ text:'X', x:50, y:9 }, { text:'12', x:66, y:9 }])), null, 'a lone X is not a position');
assert.equal(at(draw([])), null); assert.equal(parseStrip('junk'), null); assert.equal(parseStrip('640\t72\tAAAA'), null);
assert.deepEqual(at(draw(beside(-89, 928, 104), { noise:[[10, 10], [500, 40], [203, 30]] })), [-89, 928, 104], 'stray bright dots do not matter');

// ---- the reader: off by default, one odd reading is ignored, stays quiet when covered
let time = 1000; const seen = [], states = [];
const child = () => Object.assign(new EventEmitter(), { stdout:Object.assign(new EventEmitter(), { setEncoding() {} }), stderr:new EventEmitter(), killed:false, kill() { this.killed = true; } });
let running = null, launched = null;
const reader = new PositionReader({ platform:'win32', spawn:(file, args) => { launched = [file, args]; return running = child(); }, onPosition:value => seen.push(value), onState:value => states.push(value.status), now:() => time });
assert.equal(launched, null); assert.equal(reader.getState().enabled, false);
reader.start(); assert.equal(launched[0], 'powershell.exe');
const say = line => running.stdout.emit('data', `${line}\r\n`);
say(draw(beside(10, 20, 3))); assert.deepEqual(seen.at(-1), { x:10, y:20, z:3, at:1000 });
say(draw(beside(9999, 20, 3))); assert.equal(seen.length, 1, 'one far reading waits for a second');
say(draw(beside(12, 21, 3))); assert.equal(seen.at(-1).x, 12);
say(draw(beside(900, 20, 3))); say(draw(beside(903, 21, 3))); assert.equal(seen.at(-1).x, 903, 'a real teleport is accepted once it repeats');
time += 2000; say('same'); assert.equal(seen.at(-1).at, 3000, 'standing still keeps the position fresh');
time += 6000; say(draw([])); assert.equal(states.at(-1), 'not-found'); say(draw(beside(905, 21, 3))); assert.equal(states.at(-1), 'reading');
say('none'); assert.equal(states.at(-1), 'no-game');
reader.stop(); assert.equal(running.killed, true); assert.equal(states.at(-1), 'off');
assert.equal(new PositionReader({ platform:'linux' }).start(), false);
assert(!/ReadProcessMemory|OpenProcess|SendInput|keybd_event|mouse_event|PostMessage|SendMessage|Save\(/.test(POSITION_SCRIPT), 'only looks at the screen');
// Shown X, Y, Z are the three numbers /loc prints, in the same order.
assert.deepEqual(worldToClientMap(loggedLocationToWorld(-84, 955, 104)), { x:-955, y:84, z:104 });

// ---- crits
assert.deepEqual(parseCrit('You slash a training dummy for 1,312 points of damage. (Critical)'), { kind:'melee', what:'Slash', who:'a training dummy', amount:1312, special:'' });
assert.equal(parseCrit('You frenzy on a training dummy for 50 points of damage. (Riposte Critical)').what, 'Frenzy'); assert.equal(parseCrit('You slash a training dummy for 640 points of damage. (Finishing Blow)').special, 'Finishing blow');
assert.deepEqual(parseCrit('You hit a training dummy for 270 points of magic damage by Test Bolt. (Critical)'), { kind:'spell', what:'Test Bolt', who:'a training dummy', amount:270, special:'' });
assert.equal(parseCrit('a training dummy has taken 244 damage from your Test Rot. (Critical)').kind, 'dot');
assert.equal(parseCrit('You healed Tester over time for 334 (500) hit points by Test Mending. (Critical)').amount, 334);
for (const line of ['You slash a training dummy for 12 points of damage.', 'You slash a training dummy for 12 points of damage. (Riposte)', 'Someone slashes a training dummy for 99 points of damage. (Critical)', "Someone says, 'You slash me for 5 points of damage. (Critical)'"]) assert.equal(parseCrit(line), null, line);
const crits = new CritTracker({ now:() => 5000, keep:3 });
for (const line of ['You slash a dummy for 100 points of damage. (Critical)', 'You slash a dummy for 300 points of damage. (Critical)', 'You healed Tester for 900 hit points by Test Mending. (Critical)', 'You slash a dummy for 200 points of damage. (Critical)']) crits.consume(`[Mon Jan 01 00:00:00 2026] ${line}`, 5000);
assert.equal(crits.snapshot().bestHit, 300); assert.equal(crits.snapshot().bestHeal, 900); assert.equal(crits.snapshot().recent.length, 3); assert.equal(crits.snapshot().recent[0].amount, 200);
assert(renderCrits(crits.snapshot(), { now:5000 }).includes('is-heal')); assert(renderCrits({ recent:[{ kind:'spell', what:'<b>', who:'"', amount:5, at:1 }] }).includes('&lt;b&gt;')); assert(renderCrits(null).includes('show here'));
crits.reset(); assert.equal(crits.snapshot().count, 0);

// ---- gear screen
assert.equal(describePlace({ location:'General 5-Slot2' }), 'Bag 5, slot 2'); assert.equal(describePlace({ location:'SharedBank3' }), 'Shared bank 3'); assert.equal(describePlace({ location:'chest', group:'equipment' }), 'Worn');
const copy = (name, location, group, tier = 0) => ({ name, location, group, tier, count:1 });
const owned = new Map([['test helm', { name:'Test Helm', copies:[copy('Test Helm', 'General 2-Slot1', 'inventory')] }], ['test ring', { name:'Test Ring', copies:[copy('Test Ring', 'finger1', 'equipment'), copy('Test Ring', 'Bank4-Slot10', 'bank', 3)] }], ['odd bone', { name:'Odd Bone', copies:[copy('Odd Bone', 'General 1-Slot1', 'inventory')] }], ['test robe', { name:'Test Robe', copies:[copy('Test Robe', 'General 3', 'inventory')] }], ['test charm', { name:'Test Charm', copies:[copy('Test Charm', 'General 4', 'inventory')] }]]);
assert.deepEqual(findOwned(owned, 'ring').map(row => row.place), ['Bank 4, slot 10', 'Worn']); assert.equal(findOwned(owned, 'zzz').length, 0);
const gear = { 'test helm':{ name:'Test Helm', slots:['HEAD'], classes:['WAR'] }, 'test ring':{ name:'Test Ring', slots:['FINGER'], classes:['WAR'] }, 'odd bone':{ name:'Odd Bone', slots:[], classes:[] }, 'test robe':{ name:'Test Robe', slots:['CHEST'], classes:['WIZ'] }, 'test charm':{ name:'Test Charm', slots:['NECK'], classes:['WAR'] } };
const worse = { gain:null, loss:{ key:'AC', change:-3 }, review:false, locked:false, items:[{ name:'Better Helm' }] };
const spare = spareGear(owned, { lookup:name => gear[name.toLowerCase()], usable:item => item.classes.includes('WAR'), compare:item => item.name === 'Test Charm' ? [{ ...worse, review:true }] : [worse], keep:key => key === 'nothing' });
assert.deepEqual(spare.worse.map(row => row.name), ['Test Helm', 'Test Ring'], 'bags first; worn copies, unclear effects and non-gear are left out'); assert.equal(spare.worse[0].versus, 'Better Helm'); assert.deepEqual(spare.otherClass.map(row => row.name), ['Test Robe']);
assert.equal(spareGear(owned, { lookup:name => gear[name.toLowerCase()], usable:() => true, compare:() => [worse], keep:() => true }).worse.length, 0, 'saved items never show');
const head = { id:'head', label:'Head' }, better = (change, rank = 3, loss = null) => [{ slot:head, rank, gain:{ key:'AC', change }, loss, review:false, locked:false }];
const slots = slotUpgrades([{ item:{ name:'Far Helm', value:9 }, npc:'A', zone:'Next', near:false }, { item:{ name:'Near Helm', value:5 }, npc:'B', zone:'Here', near:true }, { item:{ name:'Near Helm', value:5 }, npc:'C', zone:'Here', near:true }, { item:{ name:'Mixed Helm', value:20, mixed:true }, npc:'D', zone:'Here', near:true }], item => item.mixed ? better(20, 2, { key:'HP', change:-4 }) : better(item.value));
assert.deepEqual(slots[0].items.map(item => item.name), ['Near Helm', 'Far Helm', 'Mixed Helm'], 'clean upgrades first, then nearest'); assert.equal(slots[0].items[0].sources.length, 2); assert.equal(slots[0].clean, 2);

// ---- map marks
assert.equal(killedAgo(0, 1000), ''); assert.equal(killedAgo(1000, 1500), 'just killed'); assert.equal(killedAgo(1000, 1000 + 5 * 60000), 'killed 5m ago'); assert.equal(killedAgo(1000, 1000 + 61 * 60000), '');
const trail = []; for (const x of [0, 2, 9, 20, 5000]) addTrailPoint(trail, { x, y:0, z:0 }); assert.deepEqual(trail.map(point => [point.x, point.start]), [[0, true], [9, false], [20, false], [5000, true]], 'steps are thinned and a teleport starts a new line');
console.log('Live position from the compass text, crits, Gear screen and map marks passed.');
