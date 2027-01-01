// Live mobs: dots, scale, names and pairing, on pictures drawn here. Every mob, wall
// and settings line is made up.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { LiveMobs, colorClass, unpackRuns, findRing, findArrow, findDots, mapScale, fitMap, floorLines, mapFrame, realDots, readList, readHover, nearestName, pairByDistance } from '../app/live-mobs.js';
import { LIST, MAP } from '../app/live-mobs-letters.js';
import { liveMobName, drawLiveMob } from '../app/map-overlay.js';
import { mountLivePosition, MobNote } from '../app/live-position.js';
const require = createRequire(import.meta.url);
const { MobReader, gameWindows, MOB_SCRIPT } = require('../desktop/mob-reader.cjs');

const RED = 1, YELLOW = 2, WHITE = 3, BLUE = 4, CYAN = 5, GREEN = 6, DARK = 10;
const blank = (width, height) => ({ width, height, cells:new Uint8Array(width * height) });
const put = (image, x, y, value) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < image.width && y < image.height) image.cells[y * image.width + x] = value; };
const diamond = (image, x, y, color) => ['..#..', '.###.', '#####', '#####', '.###.', '..#..'].forEach((row, dy) => [...row].forEach((cell, dx) => { if (cell === '#') put(image, x + dx - 2, y + dy - 2, color); }));
const write = (image, font, text, x, y, color) => { for (const character of text) { if (character === ' ') { x += 3; continue; } const rows = font[character], width = rows[0].length - (font === LIST ? 1 : 2); rows.forEach((row, dy) => [...row].forEach((value, dx) => { if (Number(value) > 4) put(image, x + dx, y + dy - 1, color); })); x += width; } };

// ---- colors, runs
assert.deepEqual([[220,0,0],[220,220,0],[220,220,220],[0,64,220],[0,220,220],[0,200,0],[128,128,128],[0,0,0],[16,16,16],[200,130,60]].map(rgb => colorClass(...rgb)), [1, 2, 3, 4, 5, 6, 7, 10, 0, 9]);
assert.deepEqual([...unpackRuns(4, 2, [0, 2, 5, 1, 1, 2]).cells], [0, 0, 0, 5, 5, 1, 1, 1]); assert.equal(unpackRuns(4, 2, [0, 2]), null);

// ---- a made-up zone: walls, you, and mobs at known places
const walls = []; let seed = 11; const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
for (let i = 0; i < 60; i++) { const x = random() * 1400 - 700, y = random() * 1400 - 700, across = random() > .5; walls.push([x, y, 0, x + (across ? 60 + random() * 200 : 0), y + (across ? 0 : 60 + random() * 200), 0, 0, 0, 0]); }
const me = { x:40, y:-25 };
const mobs = [['a test rat', CYAN, 60, 40], ['a test guard', WHITE, -120, 30], ['Old Tester', YELLOW, 150, -170], ['a test rat', CYAN, -260, -90], ['a sample bat', RED, 300, 60], ['a test guard', WHITE, 210, 330], ['a sample bat', RED, -330, 260], ['Lady Sample', BLUE, 420, -260]].map(([name, color, x, y]) => ({ name, color, x, y, far:Math.hypot(x - me.x, y - me.y) })).sort((a, b) => a.far - b.far);
function picture({ units = 3.1, size = 440, reach = 640, middle = { x:221, y:217 }, hover = null, hidden = [] } = {}) {
    const image = blank(size, size), at = (x, y) => [middle.x + (x - me.x) / units, middle.y + (y - me.y) / units];
    for (const wall of walls) { const steps = 400; for (let i = 0; i <= steps; i++) put(image, ...at(wall[0] + (wall[3] - wall[0]) * i / steps, wall[1] + (wall[4] - wall[1]) * i / steps), DARK); }
    for (let i = 0; i < 6000; i++) { const a = i / 6000 * Math.PI * 2; put(image, middle.x + Math.cos(a) * reach / units, middle.y + Math.sin(a) * reach / units, GREEN); }
    for (const mob of mobs) if (!hidden.includes(mob)) { const [x, y] = at(mob.x, mob.y); diamond(image, Math.round(x), Math.round(y), mob.color); }
    for (let y = -8; y <= 8; y++) for (let x = -5; x <= 9 - Math.abs(y); x++) put(image, middle.x + x, middle.y + y, YELLOW);
    if (hover) { const [x, y] = at(hover.x, hover.y); write(image, MAP, hover.name, Math.round(x) - 15, Math.round(y) + 12, hover.color); return { image, cursor:{ x:Math.round(x) + 1, y:Math.round(y) } }; }
    return { image, cursor:null };
}
const list = (names = mobs) => { const image = blank(203, 15 * 24 + 6); names.forEach((mob, i) => write(image, LIST, mob.name, 6, 7 + i * 15, mob.color)); return image; };

const { image } = picture(), ring = findRing(image);
assert(Math.abs(ring.x - 221) < .5 && Math.abs(ring.y - 217) < .5 && Math.abs(ring.r - 640 / 3.1) < .6, 'the circle gives your place');
const arrow = findArrow(image, ring), dots = findDots(image, arrow); assert(arrow);
assert.equal(dots.length, mobs.length); assert.deepEqual(dots.map(dot => dot.color).sort(), mobs.map(mob => mob.color).sort());
const scale = mapScale(image, ring, me, walls); assert(Math.abs(scale.units - 3.1) < .03, `scale ${scale.units}`);
assert.equal(mapScale(blank(440, 440), ring, me, walls), null, 'no walls, no guess');
// Floors above each other: the game draws only the walls near your height, the map file has them all.
{ const upstairs = []; for (let i = 0; i < 2500; i++) { const x = random() * 1600 - 800, y = random() * 1600 - 800, across = random() > .5; upstairs.push([x, y, 300, x + (across ? 180 : 0), y + (across ? 0 : 180), 300, 0, 0, 0]); } const tower = [...walls, ...upstairs];
    assert.equal(floorLines(tower, 20).length, walls.length); assert.equal(floorLines(tower, null).length, tower.length); assert.equal(mapScale(image, ring, me, tower), null, 'every floor at once does not line up');
    assert(Math.abs(fitMap(image, ring, { ...me, z:20 }, tower).units - 3.1) < .03); assert(Math.abs(fitMap(image, ring, me, walls).units - 3.1) < .03, 'no height known: all lines');
    const white = { ...image, cells:image.cells.map(cell => cell === DARK ? WHITE : cell) }; assert(Math.abs(fitMap(white, ring, me, walls).units - 3.1) < .03, 'bright walls count');
    const indoors = new LiveMobs(); indoors.consume({ map:image, list:null }, { zone:'tower', me:{ ...me, z:20 }, lines:tower }); assert.deepEqual([indoors.status, indoors.mobs.length], ['reading', mobs.length]); }
assert.equal(findRing(blank(300, 300)), null); assert.equal(findArrow(blank(300, 300)), null);
{ const near = blank(60, 60); diamond(near, 30, 30, RED); diamond(near, 33, 31, RED); diamond(near, 20, 30, WHITE); for (let x = 5; x < 55; x++) put(near, x, 50, WHITE); assert.equal(findDots(near).length, 3, 'dots that touch are two dots, and a white line is none'); }

// Combat text beside the map: outside the circle, or past the window's black frame, is no mob.
{ const noisy = picture().image; for (let y = 0; y < noisy.height; y++) for (const x of [14, 15]) put(noisy, x, y, DARK); for (let y = 380; y < 420; y++) for (let x = 0; x < 13; x++) put(noisy, x, y, WHITE); for (let x = 60; x < 72; x++) for (let y = 415; y < 430; y++) put(noisy, x, y, RED);
    const found = findDots(noisy, arrow); assert(found.length > mobs.length); assert.equal(realDots(found, noisy, ring).length, mobs.length); assert.equal(mapFrame(noisy).left, 15); assert(realDots(found, noisy, null).every(dot => dot.x > 15)); assert.equal(realDots(dots, image, ring).length, mobs.length);
    const quiet = new LiveMobs(); quiet.consume({ map:noisy, list:null }, { zone:'test', me, lines:walls, names:[] }); assert.equal(quiet.mobs.length, mobs.length); }

// ---- names
assert.deepEqual(readList(list()).map(row => [row.name, row.color]), mobs.map(mob => [mob.name, mob.color]));
assert.deepEqual(readList(list([{ name:'Vex`il Qwyzjk', color:RED }, { name:'an xq-bat', color:GREEN }])).map(row => row.name), ['Vex`il Qwyzjk', 'an xq-bat'], 'letters not seen in samples still read');
assert.deepEqual(readList(blank(203, 300)), []);
assert.equal(nearestName('Old Testor', ['Old Tester', 'a test rat']), 'Old Tester'); assert.equal(nearestName('Nobody Here', ['Old Tester']), ''); assert.equal(nearestName('a test bat', ['a test rat', 'a test cat']), '', 'no picking between two equally close names');
const known = [...new Set(mobs.map(mob => mob.name))];
{ const target = mobs.find(mob => mob.name === 'Lady Sample'), shown = picture({ hover:target }), found = findDots(shown.image, findArrow(shown.image, ring)); assert.equal(readHover(shown.image, found, shown.cursor, known)?.name, 'Lady Sample'); assert.equal(readHover(shown.image, found, shown.cursor, [...known, 'Lady sample'])?.name, 'Lady Sample', 'other capitals are not a rival'); assert.equal(readHover(shown.image, found, { x:5, y:5 }, known), null); assert.equal(readHover(shown.image, found, null, known), null); }

// ---- names and dots together
assert.deepEqual(pairByDistance([{ color:1 }, { color:2 }, { color:1 }], [{ color:1 }, { color:1 }]).sort(), [[0, 0], [2, 1]], 'a hidden dot does not shift the rest');
let time = 1000; const live = new LiveMobs({ now:() => time }), context = { zone:'test', me, lines:walls, names:known, spots:[{ name:'Old Tester', x:155, y:-168 }] };
live.consume({ map:picture().image, list:list() }, context);
assert.equal(live.status, 'reading'); assert.equal(live.mobs.length, mobs.length);
for (const mob of mobs) { const found = live.mobs.find(entry => Math.hypot(entry.x - mob.x, entry.y - mob.y) < 5); assert.equal(found?.name, mob.name); }
assert.equal(live.mobs.find(mob => mob.name === 'Old Tester').firm, true); assert.equal(live.onTrack('old tester'), true); assert.equal(live.onTrack('Someone Else'), false); assert(Math.abs(live.reach - 640) < 8);
// A mob keeps its name when the tracking window closes and it walks.
time += 900; mobs[0].x += 14; const walker = live.mobs.find(mob => mob.far === Math.min(...live.mobs.map(entry => entry.far))).id;
live.consume({ map:picture().image, list:null }, context); assert.equal(live.mobs.find(mob => mob.id === walker).name, mobs[0].name);
time += 9000; live.consume({ map:picture().image, list:null }, context); assert.equal(live.onTrack('Old Tester'), null, 'with the window closed Zomm does not say who is down'); assert.equal(live.listReading(), false);
live.consume({ map:picture().image, list:list() }, context); time += 9000; live.consume({ map:picture().image, list:'same' }, context); assert.equal(live.listReading(), true, 'an unchanged list is still a list');
// Hovering beats the guess.
const pair = mobs.filter(mob => mob.name === 'a test rat'), odd = { ...pair[1], name:'a sample bat' };
{ const shown = picture({ hover:odd }); live.consume({ map:shown.image, list:'same', cursor:shown.cursor }, context); const found = live.mobs.find(mob => Math.hypot(mob.x - odd.x, mob.y - odd.y) < 6); assert.equal(found.name, 'a sample bat'); assert.equal(found.sure, true); time += 500; live.consume({ map:picture().image, list:list() }, context); assert.equal(live.mobs.find(mob => mob.id === found.id).name, 'a sample bat'); }
// A zone without map lines still works once your range has been measured.
time += 500; live.consume({ map:picture({ units:4 }).image, list:null }, { ...context, zone:'unmapped', lines:[] }); assert.equal(live.status, 'reading'); assert(Math.abs(live.scale.units - 4) < .08); assert.equal(live.onTrack('Old Tester'), null, 'a new zone starts empty');
assert.equal(new LiveMobs().consume({ map:picture().image }, { ...context, lines:[] }).status, 'no-scale'); assert.equal(new LiveMobs().consume({ map:blank(300, 300) }, context).status, 'no-map'); assert.equal(new LiveMobs().consume({ map:picture().image }, { ...context, me:null }).status, 'no-position'); assert.equal(new LiveMobs().consume({}, context).status, 'no-map');

// ---- where the two windows are
const ini = '[Main]\nUISkin=Zomm\n[zomm]\nMapViewWnd=9\n[MapViewWnd]\nXRef=left\nYRef=top\nXPos=0%\nYPos=0%\nWidth=610\nHeight=578\n[MapViewWnd_9]\nShow=1\nXRef=right\nYRef=top\nXPos=0.000000%\nYPos=0.000000%\nWidth=460\nHeight=458\n[TrackingWnd]\nXRef=right\nYRef=center\nXPos=0.5%\nYPos=10%\nWidth=200\nHeight=900\n', view = { width:2000, height:2000 };
assert.deepEqual(gameWindows(ini, view), { map:[1540, 0, 460, 458], list:[1790, 700, 200, 710], shown:true, tooBig:false });
assert.deepEqual(gameWindows(ini.replace('MapViewWnd=9', 'MapViewWnd=0'), view).map, [0, 0, 610, 578]); assert.equal(gameWindows('', view).map, null); assert.equal(gameWindows(ini.replace('Width=460', 'Width=1400'), view).tooBig, true);

// ---- the reader: off until started, follows moved windows, stops cleanly
const children = [], looks = [], states = [], timers = []; let settings = ini;
const reader = new MobReader({ platform:'win32', spawn:(file, args) => { const child = Object.assign(new EventEmitter(), { stdout:Object.assign(new EventEmitter(), { setEncoding() {} }), stderr:new EventEmitter(), script:Buffer.from(args.at(-1), 'base64').toString('utf16le'), kill() { this.killed = true; } }); children.push(child); return child; },
    getSource:async () => ({ root:'C:\\Game', character:'Tester', server:'sample' }), find:async () => ({ file:'x.ini' }), readFile:async file => /eqclient/.test(file) ? 'TrackSortType=DISTANCE\n' : settings, onLook:value => looks.push(value), onState:value => states.push(value.status), setTimeout:callback => { timers.push(callback); return { unref() {} }; }, clearTimeout() {} });
const settle = () => new Promise(resolve => setImmediate(resolve)); assert.equal(children.length, 0); reader.start(); await settle();
children[0].stdout.emit('data', 'size\t2000\t2000\r\n'); await settle(); await settle();
assert.equal(children[0].killed, true); assert(children.at(-1).script.includes('@(1540,0,460,458), @(1790,700,200,710)'));
children.at(-1).stdout.emit('data', 'look\t12,-3\t460,458,AAAA\t200,710,AAAA\r\n'); assert.equal(states.at(-1), 'reading'); assert.deepEqual(looks.at(-1).cursor, { x:12, y:-3 }); assert.equal(looks.at(-1).list.height, 710); assert.equal(looks.at(-1).sorted, true);
children.at(-1).stdout.emit('data', 'look\t-\t460,458,AAAA\t=\r\n'); assert.equal(looks.at(-1).list, undefined); children.at(-1).stdout.emit('data', 'look\t-\t-\t-\r\n'); assert.equal(looks.at(-1).map, null); assert.equal(looks.at(-1).list, null);
const before = children.length; settings = ini.replace('Width=460', 'Width=300'); await timers.at(-1)(); await settle(); assert.equal(children.length, before + 1, 'a resized map is followed'); assert(children.at(-1).script.includes('@(1700,0,300,458)'));
children.at(-1).stdout.emit('data', 'none\r\n'); assert.equal(states.at(-1), 'no-game'); reader.stop(); assert.equal(children.at(-1).killed, true); assert.equal(states.at(-1), 'off'); assert.equal(new MobReader({ platform:'linux' }).start(), false);
assert(!/ReadProcessMemory|OpenProcess|SendInput|keybd_event|mouse_event|SetCursorPos|PostMessage|SendMessage|Save\(/.test(MOB_SCRIPT), 'only looks at the screen');

// ---- drawing and Settings
assert.equal(liveMobName({ name:'Old Tester', sure:true }), 'Old Tester'); assert.equal(liveMobName({ name:'a test rat' }), 'a test rat?'); assert.equal(liveMobName({ name:'' }), '');
{ let arcs = 0; drawLiveMob({ save() {}, restore() {}, beginPath() {}, arc() { arcs++; }, fill() {}, stroke() {} }, { screen:{ x:1, y:1 }, color:'red', named:true }); assert.equal(arcs, 2, 'named mobs get a ring'); }
// On the map: only trouble, and only once it lasts.
{ const note = new MobNote(); assert.equal(note.look('no-map', 0), ''); assert.equal(note.look('no-map', 7000), ''); assert.match(note.look('no-map', 8000), /^No mob dots: can’t see the game’s map/); assert.equal(note.look('no-scale', 9000), ''); assert.match(note.look('no-scale', 17000), /line up/); for (const fine of ['reading', 'looking', 'no-game', 'off', '']) { note.look(fine, 20000); assert.equal(note.look(fine, 90000), ''); } }
{ const node = () => Object.assign(new EventTarget(), { checked:false, disabled:false, textContent:'' }), parts = { '[data-live-position-toggle]':node(), '[data-live-position-state]':node(), '[data-live-mobs-toggle]':node(), '[data-live-mobs-under]':node(), '[data-live-mobs-state]':node() }, asked = [];
    const stop = mountLivePosition({ root:{ querySelector:name => parts[name] }, readMobs:() => ({ status:'reading', dots:3, names:0 }), api:{ getState:async () => ({ supported:true, enabled:true, status:'reading', wanted:true, mobs:{ status:'reading', wanted:true, underMap:true } }), setMobs:async value => { asked.push(value); return { supported:true, wanted:true, mobs:{ wanted:value, status:'off' } }; } } });
    await settle(); assert.equal(parts['[data-live-mobs-toggle]'].checked, true); assert(parts['[data-live-mobs-state]'].textContent.includes('Reading 3 mobs')); parts['[data-live-mobs-toggle]'].checked = false; parts['[data-live-mobs-toggle]'].dispatchEvent(new Event('change')); await settle(); assert.deepEqual(asked, [false]); assert.equal(parts['[data-live-mobs-state]'].textContent, ''); stop(); }
console.log('Live mobs from the game map and tracking window passed.');
