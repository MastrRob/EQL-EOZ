// Travel routes, the zone search, port spells and the log reader. Every log and spell line here is made up.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { LINKS, ZONES, availablePorts, findRoute, stepText } from '../app/travel-routes.js';
import { PLACES, searchZones } from '../app/travel-view.js';
import { exitLeadsTo } from '../app/map-exits.js';
const require = createRequire(import.meta.url), { TravelLog } = require('../desktop/travel-log.cjs'), { GameSpellStore } = require('../desktop/game-spells.cjs');
assert.deepEqual(ZONES.filter(zone => !PLACES[zone]), [], 'every zone is on the map'); assert.deepEqual(Object.keys(PLACES).filter(zone => !ZONES.includes(zone)), []);
for (const zone of ZONES) assert(findRoute('Cabilis', zone), `${zone} can be reached`);
const spots = Object.entries(PLACES); spots.forEach(([a, [x, y]], i) => spots.slice(i + 1).forEach(([b, [u, v]]) => assert(Math.hypot(x - u, y - v) >= 33, `${a} and ${b} do not sit on each other`)));
assert(!LINKS.some(([a, b]) => a === 'Thurgadin' || b === 'Thurgadin'), 'Velious is not open');
const names = legs => legs.map(leg => leg.to);
assert.deepEqual(names(findRoute('Cabilis', 'Chardok')), ['Lake of Ill Omen', 'Frontier Mountains', 'Burning Wood', 'Chardok']); assert.deepEqual(findRoute('Cabilis', 'Cabilis'), []); assert.equal(findRoute('Nowhere', 'Cabilis'), null);
assert(names(findRoute('Halas', 'Cabilis')).length > 4, 'a one-way portal is not taken backwards');
const spells = [{ name:'Ring of Test', to:'The Feerrott', target:6, castMs:7000, levels:{ Druid:22 } }, { name:'Circle of Test', to:'The Feerrott', target:3, castMs:16000, levels:{ Druid:32 } }, { name:'Translocate: Test', to:'Nektulos Forest', target:5, castMs:10000, levels:{ Wizard:41 } }];
const route = options => findRoute('Cabilis', 'Oggok', availablePorts({ spells, ...options })), druid = [{ cls:'Druid', level:55 }];
assert.equal(stepText(route({ me:druid })[0]), 'Cast Ring of Test to The Feerrott'); assert.equal(stepText(route({ me:druid, withGroup:true })[0]), 'Cast Circle of Test to The Feerrott'); assert.equal(stepText(route({ me:druid, skip:['Ring of Test'] })[0]), 'Cast Circle of Test to The Feerrott');
assert.equal(route({ me:[{ cls:'Druid', level:10 }] })[0].type, 'land', 'too low for it'); assert.equal(stepText(route({ me:[{ cls:'Druid', level:30, active:false }] })[0]), 'Cast the Ring of Test ritual to The Feerrott'); assert.equal(stepText(route({ friends:[{ cls:'Druid', level:60 }] })[0]), 'Ask your druid for Circle of Test to The Feerrott');
assert.equal(availablePorts({ spells, me:[{ cls:'Wizard', level:60 }] }).length, 0, 'Translocate sends someone else'); assert.equal(availablePorts({ spells, friends:[{ cls:'Wizard', level:60 }] }).length, 1);
assert.equal(stepText(findRoute('Cabilis', 'Chardok', availablePorts({ gate:'Burning Wood', origin:'Cabilis' }))[0]), 'Cast Gate to Burning Wood'); assert.equal(availablePorts({ gate:'Burning Wood', withGroup:true }).length, 0);
// A zone far above you is worth going around, unless it is where you are going or the only way.
const gated = availablePorts({ gate:'Burning Wood' }), danger = zone => zone === 'Burning Wood' ? 30 : 0;
assert.deepEqual(names(findRoute('Dalnir', 'Mines of Nurga', gated)), ['Burning Wood', 'Frontier Mountains', 'Mines of Nurga']); assert.deepEqual(names(findRoute('Dalnir', 'Mines of Nurga', gated, danger)), ['Warsliks Woods', 'Lake of Ill Omen', 'Frontier Mountains', 'Mines of Nurga']);
assert.deepEqual(names(findRoute('Dalnir', 'Burning Wood', gated, danger)), ['Burning Wood']); assert(names(findRoute('Cabilis', 'Chardok', [], danger)).includes('Burning Wood'));
assert.equal(findRoute('Dalnir', 'Mines of Nurga', availablePorts({ origin:'Cabilis' }))[0].type, 'land', 'Origin is not spent on a walk just as short');
assert.equal(searchZones('kc')[0], "Karnor's Castle"); assert.equal(searchZones('burning woods')[0], 'Burning Wood'); assert.equal(searchZones("the overthere")[0], 'The Overthere'); assert.deepEqual(searchZones('zzz'), []);
assert(exitLeadsTo('The Burning Woods', ['Burning Wood', 'Burning Woods'])); assert(exitLeadsTo("Nagafen's Lair (SolB)", ["Nagafen's Lair (Sol B)"])); assert(exitLeadsTo('The City of Guk', ['Upper Guk'])); assert(!exitLeadsTo('Chardok', ['Burning Wood']));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'travel-')), log = path.join(dir, 'eqlog_Tester_test.txt');
const at = (time, text) => `[Mon Jan 05 10:${time} 2026] ${text}`;
fs.writeFileSync(log, [at('00:00', 'You have gained a level! Welcome to level 41!'), at('00:01', 'You have entered The Overthere.'), at('00:30', 'You feel yourself bind to the area.'), at('01:00', 'You begin casting Origin.'), at('01:20', 'You have entered Cabilis.'), at('02:00', 'You begin casting Ring of Test.'), at('02:05', 'Your spell is interrupted.'),
    at('03:00', 'You begin casting Gate.'), at('03:09', 'You have entered an area where levitation effects do not function.'), at('03:10', 'You have entered Chardok 2 (Adaptive).'), at('04:00', 'You begin casting Origin.'), at('09:00', 'You have entered The Burning Woods.')].join('\r\n'));
assert.deepEqual(await new TravelLog().read(log), { bind:'Chardok', origin:'Cabilis', level:41, cast:['Origin', 'Ring of Test', 'Gate'] });
const spell = (id, name, zone, target, levels, slots) => { const f = Array(192).fill('0'); f[0] = id; f[1] = name; f[3] = zone; f[8] = '7000'; f[30] = target; for (let i = 36; i < 52; i++) f[i] = '255'; for (const [index, level] of levels) f[36 + index] = level; f[191] = slots; return f.join('^'); };
fs.writeFileSync(path.join(dir, 'spells_us.txt'), [spell(1, 'Ring of Test', 'feerrott', 6, [[5, 22]], '1|83|1|0|100|0'), spell(2, 'Lesser Test', 'same', 41, [[5, 18]], '1|88|-1|0|100|0'), spell(3, 'Test Pet', 'PCPetTest', 6, [[12, 5]], '1|33|1|0|100|0'), spell(4, 'Far Test', 'nedaria', 6, [[11, 200]], '1|83|1|0|100|0'), spell(1736, 'Circle of Skies', 'skyfire', 3, [[5, 39]], '1|88|1|0|100|0'), spell(36, 'Gate', '', 6, [[13, 4]], '1|26|1|0|100|0')].join('\n'));
fs.writeFileSync(path.join(dir, 'spells_us_str.txt'), '');
const built = await new GameSpellStore({ getRoot:() => dir, cacheFile:path.join(dir, 'cache.gz') }).get();
assert.deepEqual(built.ports, [{ name:'Ring of Test', zone:'feerrott', target:6, castMs:7000, levels:{ Druid:22 } }, { name:'Wind of the North', zone:'skyfire', target:3, castMs:7000, levels:{ Druid:39 } }]); assert.deepEqual(built.gate, { Enchanter:4 });
fs.rmSync(dir, { recursive:true });
console.log('Travel routes, search, ports and the log reader passed.');
