// Exit names on the overlay map. Every map label here is made up.
import assert from 'node:assert/strict';
import { resolveZoneRecord } from '../app/zone-identity.js';
import { selectMapFamily } from '../app/map-overlay-data.js';
import { drawExits, edgeExits, exitBoxes, exitName, mapExits, placeExits } from '../app/map-exits.js';
assert.equal(exitName('to_The_Test_Woods'), 'The Test Woods'); assert.equal(exitName('To Test Keep'), 'Test Keep'); assert.equal(exitName('Portal_to_Test_Island_2_(key)'), 'Test Island 2 (key)'); assert.equal(exitName('Teleporter_to_Hub'), 'Hub');
for (const label of ['Tom_the_Baker', 'Path_to_nowhere_much', 'back_to_entrance', 'Bank', 'to_', '', null]) assert.equal(exitName(label), '', String(label));
const exits = mapExits([{ label:'to_Alpha', x:1, y:2, z:200 }, { label:'Bank', x:0, y:0, z:0 }]); assert.deepEqual(exits, [{ name:'Alpha', x:1, y:2, z:200 }]);
const options = { width:400, height:300, measure:text => text.length * 6, line:11, floor:0, tolerance:25 }, at = (name, x, y, z = 0) => ({ name, z, screen:{ x, y } });
const placed = placeExits([at('Alpha', 200, 150, 200), at('Beta', 205, 152, -90), at('Gamma', 398, 298), at('Alpha', 210, 150, 200), at('Gone', 900, 10)], options);
assert.deepEqual(placed.map(exit => exit.text), ['Alpha ▲', 'Beta ▼', 'Gamma'], 'other floors stay, doubles merge, out of view waits');
for (const { box } of placed) assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= 400 && box.y + box.height <= 300);
const crowd = placeExits(Array.from({ length:5 }, (_, i) => at(`Door ${i}`, 200 + i * 3, 150)), options); assert.equal(crowd.length, 5);
crowd.forEach((a, i) => crowd.slice(i + 1).forEach(b => assert(a.box.x + a.box.width <= b.box.x || b.box.x + b.box.width <= a.box.x || a.box.y + a.box.height <= b.box.y || b.box.y + b.box.height <= a.box.y, 'names never overlap')));
assert.equal(exitBoxes(placed).length, 6);
const written = [], context = new Proxy({}, { get:(target, key) => key in target ? target[key] : (...args) => { if (key === 'fillText') written.push(args[0]); }, set:(target, key, value) => { target[key] = value; return true; } });
drawExits(context, placed, '11px sans-serif'); assert.deepEqual(written, ['Alpha ▲', 'Beta ▼', 'Gamma']);
// Out of view: an arrow on the edge with the distance, the way to go first, none for a zone already in view.
const far = [at('North', 200, -400), at('East', 1200, 150), at('East', 900, 150), at('Seen', 100, 100), at('Seen', 100, -900), { ...at('Way', -900, 140), next:true }], edge = edgeExits(far, { ...options, player:{ x:200, y:150 }, scale:.5 });
assert.deepEqual(edge.map(exit => exit.text), ['Way 2200', 'North 1100', 'East 1400']); for (const { tip, box } of edge) assert(tip.x >= 0 && tip.x <= 400 && tip.y >= 0 && tip.y <= 300 && box.x >= 0 && box.x + box.width <= 400 && box.y >= 0 && box.y + box.height <= 300);
assert(Math.abs(edge[1].angle + Math.PI / 2) < 1e-9); assert.equal(edgeExits([at('North', 200, -400)], options)[0].text, 'North', 'no distance without a position'); assert.equal(edgeExits(Array.from({ length:30 }, (_, i) => at(`Z${i}`, 900 + i, i * 10)), options).length <= 8, true); drawExits(context, edge, '11px sans-serif'); assert(written.includes('Way 2200'));
// The game's full zone names find their zones, and the one Cabilis finds the redrawn map.
const zones = ['Upper Guk', 'Lower Guk', 'Cazic Thule', 'The Hole', 'Paineel', 'East Karana', 'West Karana', 'North Karana', 'South Karana', 'Greater Faydark', 'Howling Stones (Charasis)', 'Runnyeye Citadel', 'Qeynos Aqueducts', 'Kerra Island', 'Warsliks Woods', 'Cabilis'].map(name => ({ name }));
for (const [game, name] of [['The City of Guk', 'Upper Guk'], ['The Ruins of Old Guk 4 (Refined)', 'Lower Guk'], ['The Temple of Cazic-Thule', 'Cazic Thule'], ['The Ruins of Old Paineel', 'The Hole'], ['Paineel', 'Paineel'], ['The Eastern Plains of Karana', 'East Karana'], ['The Greater Faydark', 'Greater Faydark'], ['The Howling Stones', 'Howling Stones (Charasis)'], ["Warslik's Woods", 'Warsliks Woods']]) assert.equal(resolveZoneRecord(zones, game)?.name, name, game);
assert.equal(selectMapFamily([{ path:'maps/cabeast.txt', size:1 }, { path:'maps/cabwest.txt', size:1 }], { name:'Cabilis' }).layers[0].path, 'maps/cabeast.txt');
console.log('Exit names on the map passed.');
