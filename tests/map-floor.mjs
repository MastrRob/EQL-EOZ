// Following the ground on the map. The little maps here are made up.
import assert from 'node:assert/strict';
import { floorGrid, followFloor, lightLine, lineOnFloor, onFloorAmount } from '../app/map-floor.js';
import { colorClass } from '../app/live-mobs.js';
const room = (x, y, z, w = 100, h = 100) => [[x, y, z, x + w, y, z, 0, 0, 0], [x + w, y, z, x + w, y + h, z, 0, 0, 0], [x + w, y + h, z, x, y + h, z, 0, 0, 0], [x, y + h, z, x, y, z, 0, 0, 0]];
const hall = (x1, x2, y, z1, z2) => [[x1, y, z1, x2, y, z2, 0, 0, 0], [x1, y + 20, z1, x2, y + 20, z2, 0, 0, 0]];
// Two rooms 24 units apart in height, one on top of the other: a flat slice of 25 shows both.
const low = room(0, 0, 0), high = room(10, 10, 24), stacked = [...low, ...high], grid = floorGrid(stacked);
const shown = (floor, lines) => lines.map(line => Math.round(lineOnFloor(floor, line) * 100) / 100);
let floor = followFloor(grid, { x:5, y:50, z:3 }); assert.deepEqual(shown(floor, low), [1, 1, 1, 1]); assert.deepEqual(shown(floor, high), [0, 0, 0, 0]); assert.equal(floor.feet, 0);
floor = followFloor(grid, { x:15, y:50, z:27 }); assert.deepEqual(shown(floor, high), [1, 1, 1, 1]); assert(shown(floor, low).every(amount => amount === 0));
// A long slope: the far end is 200 units lower and still yours, because the hall leads there.
const slope = [...room(0, 0, 0), ...hall(100, 700, 40, 0, -200), ...room(700, 0, -200)]; floor = followFloor(floorGrid(slope), { x:50, y:5, z:3 }); assert(shown(floor, slope).every(amount => amount === 1), 'a walkable slope stays bright');
// A room with no way to it, at another height, is not.
const lone = room(300, 400, 80); floor = followFloor(floorGrid([...slope, ...lone]), { x:50, y:5, z:3 }); assert(shown(floor, lone).every(amount => amount === 0));
assert.equal(onFloorAmount(floor, 50, 5, NaN), 1, 'an unknown height is never hidden'); assert.equal(onFloorAmount(null, 0, 0, 5), 1); assert.equal(onFloorAmount(floor, 99999, 0, 5), 1); const near = onFloorAmount(floor, 50, 5, 14); assert(near > 0 && near < 1, 'steps fade');
assert.equal(followFloor(grid, { x:9999, y:0, z:0 }), null); assert.equal(followFloor(grid, { x:5, y:5, z:NaN }), null); assert.equal(floorGrid([]), null);
// Speed: a big map must not hold up the overlay.
const big = Array.from({ length:20000 }, (_, i) => [i % 200 * 50, Math.floor(i / 200) * 100, i % 7, i % 200 * 50 + 50, Math.floor(i / 200) * 100, i % 7, 0, 0, 0]), start = Date.now(); followFloor(floorGrid(big), { x:5000, y:5000, z:3 }); assert(Date.now() - start < 3000);
// Every line color is light, and none can pass for a mob's dot.
for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) { const light = lightLine(r, g, b); assert.equal(colorClass(...light), 9, [r, g, b, light].join()); assert(Math.max(...light) >= 190); }
const water = lightLine(0, 0, 255), lava = lightLine(255, 0, 0); assert(water[2] > water[0] && lava[0] > lava[2], 'water stays blue and lava red');
console.log('Map floors and light lines passed.');
