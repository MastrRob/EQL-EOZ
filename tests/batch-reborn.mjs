import assert from 'node:assert/strict';
import { Cooldowns } from '../app/cooldowns.js';
import { SpellTracker } from '../app/spell-tracker.js';
import { combatSections } from '../app/combat-sections.js';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { countLogged, CLASSES, RACES, CLASS_REWARDS, RACE_REWARDS, cleanReborn, climb, markDone, pace, penalty, rebornAction, rebornHtml } from '../app/reincarnation.js';
import { needText, overlayNeeds, zoneNeeds } from '../app/zone-needs.js';
import { sighted } from '../app/fight-sighting.js';
import { exportsAge, exportsStale } from '../app/auto-import.js';
import { mountGoals } from '../app/goals.js';
import { renderIntel } from '../app/overlay.js';

// ---- cooldowns
const T = 1_800_000_000_000; let saved = null; const cool = new Cooldowns({ onLearn:value => { saved = value; } }), left = (at, name) => cool.snapshot(at).find(row => row.name === name)?.readyInMs;
cool.consume('[x] You activate Quick Buff.', T); assert.equal(left(T + 60000, 'Quick Buff'), 540000);
cool.consume('You can use the ability Quick Buff again in 7 minute(s) 0 seconds.', T + 60000); assert.equal(left(T + 60000, 'Quick Buff'), 420000, 'the game’s own answer wins'); assert.equal(saved['quick buff'], 480000, 'and teaches the real length');
cool.consume('You activate Quick Buff.', T + 600000); assert.equal(left(T + 600000, 'Quick Buff'), 480000);
cool.consume('You can use the ability Mana Burn again in 1 hour(s) 2 minute(s) 3 seconds.', T); assert.equal(left(T, 'Mana Burn'), 3723000, 'known even when the use was never seen');
cool.consume('You activate Thrash.', T); cool.consume('You activate Rune of Acceleration.', T + 30000); const shared = cool.snapshot(T + 30000).filter(row => /^Reincarnation/.test(row.name)); assert.equal(shared.length, 1, 'reincarnation abilities share a timer'); assert.equal(shared[0].readyInMs, 120000);
assert.equal(cool.consume('You activate Something Unknown.', T), false); assert.equal(new Cooldowns().consume(`You activate Mend ${'Com' + 'panion'}.`, T), true);
const spell = () => ({ castMs:1500, reuseMs:12000 });
cool.consume('You begin casting Bright Lights III.', T, spell); assert.equal(left(T, 'Bright Lights III'), 13500); cool.consume('Your Bright Lights III spell is interrupted.', T + 500, spell); assert.equal(left(T + 500, 'Bright Lights III'), undefined, 'an interrupted cast has no recast');
cool.consume('You begin casting Quick Zap.', T, () => ({ castMs:1000, reuseMs:2000 })); assert.equal(left(T, 'Quick Zap'), undefined, 'short recasts are not worth a row');
assert.deepEqual(cool.justReady(T + 600000 + 480500), ['Quick Buff']); assert.deepEqual(cool.justReady(T + 600000 + 481000), []);
const store = new Map(), storage = { getItem:key => store.get(key) ?? null, setItem:(key, value) => store.set(key, value) };
const tracker = new SpellTracker({ now:() => T, storage }); tracker.setBook({ spells:{ 1:{ name:'Bright Lights', beneficial:false, castMs:1500, reuseMs:20000, slots:[] } } });
tracker.consume('[x] You begin casting Bright Lights II.', T); tracker.consume('[x] You activate Origin.', T);
const rows = () => combatSections({ spells:tracker.snapshot(T) }).sections.find(section => section.id === 'cooldowns')?.rows || [];
assert.deepEqual(rows().map(row => [row.name, row.value]), [['Bright Lights II', '~0:21'], ['Origin', '18:00']], 'rank 2 shortens the recast by 4%');
tracker.setSettings({ overlayCooldowns:false }); assert.equal(rows().length, 0);

// ---- reincarnation
assert.equal(CLASSES.length, 16); assert.equal(RACES.length, 16);
for (const reward of [...Object.values(CLASS_REWARDS), ...Object.values(RACE_REWARDS)]) { assert.ok(reward[0].includes('#')); assert.equal(reward[1].length, 3); }
assert.deepEqual(penalty({ n:2, top:50 }), { percent:20, through:50 }); assert.equal(penalty({ n:45, top:55 }).percent, 300, 'the penalty stops at 300%'); assert.equal(penalty(undefined).percent, 0);
let mine = cleanReborn({ classes:{ Warrior:{ n:2, top:50 }, Nobody:{ n:4 }, Druid:{ n:-3 } }, plan:['Warrior', 'Druid', 'Bard'], race:'Iksar' }); assert.deepEqual(Object.keys(mine.classes), ['Warrior']);
let plan = climb(mine); assert.equal(plan[0].gain.rank, 3); assert.match(plan[0].gain.ability, /^Thrash/); assert.equal(pace(plan, 50), 20); assert.equal(pace(plan, 55), 0, 'levels above the last reincarnation cost nothing extra');
mine = markDone(mine); assert.deepEqual(mine.classes.Warrior, { n:3, top:55 }); assert.deepEqual(mine.races.Iksar, { n:1, top:55 }); assert.equal(climb(mine)[0].gain, null);
const me = { classes:['Warrior', 'Druid', 'Enchanter'], race:'Iksar' };
assert.deepEqual(rebornAction(null, { rebornPick:'class|Bard' }, '', me).plan, ['Druid', 'Enchanter', 'Bard'], 'a fourth class replaces the first'); assert.equal(rebornAction(null, { goalTab:'keys' }), null);
assert.equal(rebornAction(null, { rebornDone:'' }, '', me).classes.Enchanter.n, 1); assert.equal(rebornAction({ classes:{ Bard:{ n:1 } } }, { rebornCount:'class|Bard|-1' }).classes.Bard, undefined);
assert.match(rebornHtml(null, { ...me, canGear:true }), /Rank 1: 2% less melee damage taken/); assert.match(rebornHtml(null, me), /No extra XP at any level/); assert.doesNotMatch(rebornHtml(null, { classes:[], race:'<b>' }), /<b><\/b>|undefined|NaN/);

// Counted from the log: one second, one line for the race and each class.
const D = Date.UTC(2027, 0, 3), event = (at, race, ...classes) => ({ at, race, classes });
let logged = countLogged(null, [event(D, 'Iksar', 'Warrior', 'Druid', 'Enchanter')]); assert.deepEqual(logged.classes.Druid, { n:1, top:55 }); assert.deepEqual(logged.races.Iksar, { n:1, top:55 }); assert.equal(countLogged(logged, [event(D, 'Iksar', 'Warrior')]), null, 'never counted twice');
assert.equal(countLogged(logged, [event(D, 'Iksar', 'Warrior'), event(D + 1e6, 'Troll', 'Warrior', 'Bard', 'Monk')]).classes.Warrior.n, 2);
assert.equal(countLogged({ classes:{ Druid:{ n:1 } } }, [event(D, 'Iksar', 'Druid')]).classes.Druid.n, 1, 'one already typed in is not added again'); assert.equal(countLogged(null, [event(Date.UTC(2026, 10, 20), 'Ogre', 'Bard')]).classes.Bard.top, 50, 'before Kunark it was level 50');
const pressed = { ...logged, classes:{ ...logged.classes, Druid:{ n:2, top:55 } }, doneAt:D + 2e6 }; assert.equal(countLogged(pressed, [event(D + 1e6, 'Iksar', 'Druid')]).classes.Druid.n, 2, 'the button and the log are one');
assert.equal(countLogged(null, []), null);
const typed = countLogged({ classes:{ Bard:{ n:2 } } }, [], D); assert.equal(countLogged(typed, [event(D + 5000, 'Ogre', 'Bard')]).classes.Bard.n, 3, 'a new one adds to what was typed in');
{
    const { LogJournal } = createRequire(import.meta.url)('../desktop/log-journal.cjs'), { TravelLog } = createRequire(import.meta.url)('../desktop/travel-log.cjs'), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'reborn-')), file = path.join(folder, 'eqlog_Tester_sample.txt');
    const lines = ['You have gained a level! Welcome to level 55!', ...['Race Reincarnation: Dark Elf', 'Class Reincarnation: Shadow Knight', 'Class Reincarnation: Bard'].map(name => `You have gained the ability "${name}" at a cost of 0 ability points.`)]; fs.writeFileSync(file, lines.map(line => `[Sun Jan 03 10:00:00 2027] ${line}\r\n`).join(''));
    const found = (await new LogJournal().read(file)).reborn; assert.equal(found.length, 1); assert.deepEqual([found[0].race, found[0].classes], ['Dark Elf', ['Shadow Knight', 'Bard']]); assert.equal((await new TravelLog().read(file)).level, 1, 'the level goes back to 1'); fs.rmSync(folder, { recursive:true });
    const { EQLogParser } = await import('../app/parser.js'), parser = new EQLogParser({}); for (const line of lines) parser.parse(`[Sun Jan 03 10:00:00 2027] ${line}`); assert.equal(parser.level, 1);
}

// ---- what this zone has
const needs = zoneNeeds([{ name:'a swamp thing', kind:'hunter' }, { name:'A Swamp Thing', gives:'Mossy Ring', why:'starred gear', kind:'star' }, { name:'a swamp thing', gives:'Mossy Ring', why:'Bog page', kind:'collection' }, { name:'Old Croaker', gives:'Croaker Eye', why:'Druid epic', kind:'epic' }]);
assert.deepEqual(needs.map(row => row.name), ['Old Croaker', 'a swamp thing'], 'epics first, one row per mob'); assert.equal(needText(needs[1].gives.find(give => give.what)), 'Mossy Ring (starred gear, Bog page)');
const small = overlayNeeds(needs, name => name === 'Old Croaker'); assert.equal(small[0].up, true); assert.deepEqual(small[1].gives, ['Mossy Ring (starred gear, Bog page)']);
assert.deepEqual(overlayNeeds(zoneNeeds([{ name:'Aa', kind:'hunter' }, { name:'Bb', kind:'hunter' }]), name => name === 'Bb'), [{ name:'2 named left for Hunter', up:true, gives:['Bb, Aa'], more:0 }]);
assert.match(renderIntel({ zone:'Bog', npcs:[], needs:small }), /You need here[\s\S]*Old Croaker <small>up now/); assert.doesNotMatch(renderIntel({ zone:'Bog', npcs:[], needs:[] }), /You need here/);
const root = { innerHTML:'', scrollTop:0, addEventListener() {} };
const goals = mountGoals({ root, loadExports:async () => ({}), loadJournal:async () => null, getClasses:() => ['DRU'], getZone:() => 'Bog', watch:{ rows:[{ name:'Old Croaker', zone:'Bog', on:true }, { name:'Elsewhere', zone:'Hill', on:true }] }, starredHere:() => [{ name:'a swamp thing', gives:'Mossy Ring' }], setInterval:() => 1, clearInterval() {} });
await goals.refresh(); assert.deepEqual(goals.needsHere().map(row => row.name), ['a swamp thing', 'Old Croaker']);

// ---- a watched mob in the combat log
const seen = line => sighted(`[Sat Dec 26 10:00:00 2026] ${line}`);
assert.deepEqual(seen('Old Croaker slashes Someone for 46 points of damage.'), { names:['Old Croaker', 'Someone'], you:false });
assert.deepEqual(seen('Old Croaker tries to frenzy on YOU, but misses!'), { names:['Old Croaker'], you:true }); assert.deepEqual(seen('Old Croaker begins casting Mud.'), { names:['Old Croaker'], you:false });
assert.deepEqual(seen('Old Croaker has taken 12 damage from your Bog Rot.'), { names:['Old Croaker'], you:true });
assert.deepEqual(seen('Old Croaker - a rare creature - scowls at you, ready to attack -- looks kind of dangerous. (Lvl: 41)'), { names:['Old Croaker'], you:true });
for (const chat of ["Someone tells General:1, 'Old Croaker hits me for 46 points of damage.'", "You say, 'Old Croaker begins casting Mud.'", 'You have looted a Croaker Eye.', 'Old Croaker has been slain by Someone!']) assert.equal(seen(chat), null, chat);

// ---- when the exports were last run
const noon = new Date(2026, 11, 26, 12).getTime(), hour = 3600000;
assert.match(exportsAge({ inventory:{ at:noon - hour }, achievements:{ at:noon - 20 * hour } }, noon), /^Inventory Log last run today at .+ · Achieve Log last run yesterday at /); assert.equal(exportsAge(null), '');
assert.equal(exportsStale({ inventory:{ at:noon - hour }, achievements:{ at:noon - 20 * hour } }, noon), ''); assert.match(exportsStale({ inventory:{ at:noon - 72 * hour }, achievements:{ at:noon - hour } }, noon), /^Time to run Inventory Log again: last run 3 days ago/); assert.match(exportsStale({ inventory:{ at:noon - hour }, achievements:null }, noon), /has not been run/);
console.log('Cooldowns, reincarnation planner, zone needs, fight sightings and export reminder passed.');
