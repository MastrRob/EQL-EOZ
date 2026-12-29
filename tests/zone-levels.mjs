import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { XpWatch, fit, rangeText, resultsNear, suggestZones, tallies, zoneLevels, DUNGEONS, CITIES, RAIDS } from '../app/zone-levels.js';
import { levelGuideHtml, paceText, tierText } from '../app/level-guide.js';
import { ZONES } from '../app/travel-routes.js';
const require = createRequire(import.meta.url), { LogJournal } = require('../desktop/log-journal.cjs'), { checkedValues, PREFERENCE_KEYS } = require('../desktop/profile-preferences.cjs');

for (const name of [...DUNGEONS, ...CITIES, ...RAIDS]) assert.ok(ZONES.includes(name), `${name} is on the travel map`);
const mobs = (zone, levels, extra = {}) => levels.map(level => ({ name:`mob ${level}`, zone, levelMin:level, levelMax:level, class:'Warrior', ...extra })), run = (a, b) => Array.from({ length:b - a + 1 }, (_, index) => a + index);
const levels = zoneLevels([...mobs('Befallen', run(8, 25)), ...mobs('Dalnir', run(26, 40)), ...mobs('Field of Bone', [...run(1, 14), 50, 50, 50]), ...mobs('Field of Bone', Array(20).fill(50), { class:"''Merchant''" }), ...mobs('East Cabilis', run(1, 9)), ...mobs('Plane of Fear', run(1, 9), { raid:true }), ...mobs('Najena', [10, 11])], { zoneOf:name => name, isRaid:npc => npc.raid === true });
assert.equal(rangeText(levels.get('Befallen')), '9–24'); assert.equal(levels.get('Field of Bone').high, 13, 'a few level 50 wanderers do not stretch a newbie zone'); assert.equal(levels.get('Field of Bone').top, 50);
assert.ok(levels.has('Cabilis'), 'merged zones share a range'); assert.equal(levels.has('Plane of Fear'), false, 'raid mobs are left out'); assert.equal(levels.has('Najena'), false, 'two mobs say nothing');
assert.deepEqual([10, 17, 24, 40].map(level => fit(levels.get('Befallen'), level)), ['right', 'right', 'right', 'easy']); assert.deepEqual([10, 21, 30].map(level => fit(levels.get('Dalnir'), level)), ['high', 'tough', 'right']); assert.equal(fit(null, 10), ''); assert.equal(fit(levels.get('Dalnir'), 0), '');
const zones = ZONES.map(name => ({ name, label:name, info:levels.get(name) || null, steps:3, stars:0, lock:null }));
assert.deepEqual(suggestZones(zones, 9).map(zone => zone.name), ['Befallen', 'Field of Bone'], 'cities are never suggested'); assert.deepEqual(suggestZones(zones, 21, 'tough').map(zone => zone.name), ['Dalnir']);

// ---- your own results, from a made-up log
const T = Date.parse('Mon Dec 28 12:00:00 2026'), names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], two = value => String(value).padStart(2, '0');
const line = (minute, text) => { const at = new Date(T + minute * 60000); return `[${names[at.getDay()]} Dec ${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())} 2026] ${text}\r\n`; };
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zomm-level-')), 'eqlog_Tester_nowhere.txt'), gain = value => `You gain experience! (${value}%)`;
fs.writeFileSync(file, [line(0, '[19 WAR/DRU/ENC] Somebody (Iksar)  ZONE: X (x)'), line(0, 'You have entered Befallen.'), line(1, gain(5)), line(2, '[17 WAR/DRU/ENC] Tester (Iksar)  ZONE: Befallen (befallen)'),
    ...run(3, 12).map(minute => line(minute, gain(2))), line(13, 'You have gained a level! Welcome to level 18!'), line(14, 'You have entered The Crypt of Dalnir 4 (Refined).'), line(14, 'You have entered an area where levitation effects do not function.'),
    ...run(15, 19).map(minute => line(minute, gain('6.5'))), line(20, 'You have been slain by a test golem!'), line(21, 'You have entered Cabilis.'), line(29, 'You have entered The Crypt of Dalnir 4 (Refined).'), line(30, gain('6.5')), line(90, gain('6.5')), line(91, "Someone tells you, 'You gain experience! (99%)'")].join(''));
const journal = new LogJournal(); let { leveling } = await journal.read(file); const row = (zone, level) => leveling.rows.find(entry => entry.zone === zone && entry.level === level);
assert.equal(leveling.level, 18, 'someone else’s /who line does not count'); assert.deepEqual({ ...row('Befallen', 17), last:0 }, { life:0, zone:'Befallen', tier:'', level:17, xp:20, kills:10, ms:660000, deaths:0, last:0 });
assert.deepEqual({ ...row('The Crypt of Dalnir', 18), last:0 }, { life:0, zone:'The Crypt of Dalnir', tier:'4 Refined', level:18, xp:45.5, kills:7, ms:960000, deaths:1, last:0 }, 'the run back counts against the place that killed you; an hour away does not');
assert.equal(row('Cabilis', 18), undefined);
fs.appendFileSync(file, line(100, 'You have gained the ability "Class Reincarnation: Warrior" at a cost of 0 ability points.') + line(100, 'You have gained the ability "Class Reincarnation: Druid" at a cost of 0 ability points.') + line(101, gain(40)) + line(102, 'You have gained a level! Welcome to level 17!') + line(103, 'You have entered Befallen.') + run(104, 110).map(minute => line(minute, gain(3))).join(''));
({ leveling } = await journal.read(file)); assert.equal(leveling.life, 1); assert.equal(leveling.level, 17);
const { now, before } = resultsNear(leveling, 17); assert.deepEqual(now.map(entry => [entry.zone, entry.kills, Math.round(entry.perHour)]), [['Befallen', 7, 180]]); assert.deepEqual(before.map(entry => [entry.zone, entry.tier, entry.before]), [['The Crypt of Dalnir', '4 Refined', true]]);
assert.equal(tallies([{ life:0, zone:'A', tier:'', level:5, xp:9, kills:2, ms:60000, deaths:0, last:1 }])[0].perHour, 0, 'two kills are not a rate'); assert.equal(paceText({ perHour:216.4, perKill:6.43, deaths:1 }), '216% an hour, 6.4% a kill, 1 death'); assert.equal(tierText('4 Refined'), 'Refined (4)');

// ---- the tab
const idOf = name => name === 'The Crypt of Dalnir' ? 'Dalnir' : name, html = extra => levelGuideHtml({ level:20, mine:20, zones, leveling, here:'Befallen', idOf, ...extra });
assert.match(html({ level:21 }), /Before you reincarnated, Refined \(4\), level 18: 171% an hour, 6\.5% a kill, 1 death/); assert.match(html(), /<b>Befallen<\/b> <span class="gear-place">dungeon · you are here/); assert.match(html({ level:9 }), /data-level-mine>Back to mine \(20\)/); assert.match(html({ level:0, mine:0 }), /Type \/who in game/); assert.match(html({ zones:zones.map(zone => ({ ...zone, info:null })) }), /Waiting for the wiki/);
const locked = zones.map(zone => zone.name === 'Dalnir' ? { ...zone, lock:{ say:'Test Key', have:false, soft:false } } : zone); assert.match(html({ level:30, zones:locked }), /You need a key first[\s\S]*you need Test Key/);
assert.ok(!html({ zones:zones.map(zone => ({ ...zone, label:'<b>x' })) }).includes('<b><b>x'));

// ---- the note when XP falls off
const watch = new XpWatch(), feed = (from, count, value, place = { zone:'Befallen', level:17, info:levels.get('Befallen') }) => { const said = []; for (let i = 0; i < count; i++) { const note = watch.gain(value, place, T + (from + i) * 60000); if (note) said.push(note); } return said; };
assert.deepEqual(feed(0, 30, 5), [], 'a steady pace says nothing'); const slow = feed(30, 40, 1); assert.equal(slow.length, 1, 'once a sitting'); assert.equal(slow[0].kind, 'slow'); assert.ok(slow[0].now < 120 && slow[0].best > 290);
assert.deepEqual(feed(2000, 30, 1), [], 'a new day starts fresh'); assert.deepEqual(feed(2030, 20, .1, { zone:'Elsewhere', level:17 }), [], 'and so does a new zone');
const done = { zone:'Befallen', level:30, info:levels.get('Befallen') }; feed(3000, 20, 5, done); assert.equal(feed(3020, 20, 3, done)[0].kind, 'outgrown');

// ---- everything the app saves is a shape the settings file takes
const { Immunities } = await import('../app/immunity.js');
assert.ok(PREFERENCE_KEYS.includes('eye-of-zomm-immune-v1')); assert.ok(checkedValues({ 'eye-of-zomm-immune-v1':JSON.stringify(new Immunities().list()) }));
console.log('Zone levels: ranges, fit, your own results, the Goals tab, the XP note and settings shape passed.');
