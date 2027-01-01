import assert from 'node:assert/strict';
import { parseSpellSets, gemCount, roleOf, buffValue, buffsConflict, buildSet, reviewSet, oldSets, addToGems, moveGem, reagentNote, isSelfOnly, isPetTarget, isPicky } from '../app/spell-sets.js';
import { levelUpSpells, levelUpNote, oldSetsText, oldSetsHtml, setsPanel } from '../app/spell-sets-view.js';

// Synthetic spells in the game-file shape: slots are [slot, spa, base1, base2, calc, max].
const sp = (id, name, extra) => ({ id, name, beneficial:true, durationFormula:3, durationTicks:270, targetType:5, slots:[], ...extra });
const spells = {
    1:sp(1, 'Quick Feet', { slots:[[1, 11, 130, 0, 100, 130]] }),                  // 30% haste
    2:sp(2, 'Quicker Feet', { slots:[[1, 11, 150, 0, 100, 150]] }),                // same line, better
    3:sp(3, 'Wild Haste', { slots:[[2, 11, 160, 0, 100, 160], [3, 4, 20, 0, 100, 20]], stackGroup:9 }), // other slot: both land, one haste counts
    4:sp(4, 'Bark <Skin>', { slots:[[1, 1, 40, 0, 100, 40]] }),                    // AC in slot 1: clashes with haste slot 1? different spa: no
    5:sp(5, 'Iron Bark', { slots:[[1, 1, 80, 0, 100, 80]] }),
    6:sp(6, 'Mind Calm', { slots:[[1, 15, 5, 0, 100, 5]] }),
    7:sp(7, 'Choke', { beneficial:false, durationFormula:1, durationTicks:8, slots:[[1, 79, -100, 0, 100, 100], [2, 0, -20, 0, 100, 20]] }),
    8:sp(8, 'Spark', { beneficial:false, durationFormula:0, durationTicks:0, slots:[[1, 0, -60, 0, 100, 60]] }),
    9:sp(9, 'Doze', { beneficial:false, slots:[[1, 31, 1, 0, 100, 55]] }),
    10:sp(10, 'Slumber', { beneficial:false, slots:[[1, 31, 1, 0, 100, 60]] }),
    11:sp(11, 'Mend', { durationFormula:0, durationTicks:0, slots:[[1, 0, 200, 0, 100, 200]] }),
    12:sp(12, 'Shimmer', { targetType:6, slots:[[1, 69, 100, 0, 100, 100]] }),
    13:sp(13, 'Pet Rage', { targetType:14, slots:[[1, 11, 150, 0, 100, 150]] }),
    14:sp(14, 'Call Wolf', { durationFormula:0, durationTicks:0, slots:[[1, 33, 1, 0, 100, 0]] })
};
const book = { spells, classes:{
    Druid:[[1, 5], [4, 8], [3, 20], [5, 30], [8, 2], [11, 10], [13, 12], [14, 4]],
    Enchanter:[[2, 25], [6, 10], [7, 20], [9, 2], [10, 13], [12, 15]]
} };

// Saved sets from the character file.
const sets = parseSpellSets(['SpellLoadout1.inuse=1', 'SpellLoadout1.name=Buffs', 'SpellLoadout1.slot1=1', 'SpellLoadout1.slot3=4', 'SpellLoadout1.slot10=-1',
    'SpellLoadout2.inuse=1', 'SpellLoadout3.slot12=9', 'junk=1']);
assert.equal(sets.length, 2, 'Sets with no spells are skipped');
assert.deepEqual(sets[0].slots.slice(0, 4), [1, 0, 4, 0]); assert.equal(sets[1].name, 'Set 3');
assert.equal(gemCount(sets), 12, 'Gem count: the highest gem any set fills'); assert.equal(gemCount([]), 8);

// Roles and values.
assert.equal(roleOf(spells[7]), 'dot', 'Nuke + DoT counts as a DoT'); assert.equal(roleOf(spells[8]), 'nuke');
assert.equal(roleOf(spells[9]), 'mez'); assert.equal(roleOf(spells[11]), 'heal'); assert.equal(roleOf(spells[14]), 'pet'); assert.equal(roleOf(spells[1]), 'buff');
assert.deepEqual(buffValue(spells[3], 50), { points:60 * 2 + 20 * 0.33, text:'+60% haste, +20 STR' });
assert.equal(buffValue(spells[13]).points, 50, 'Pet buffs count half');
assert.equal(buffsConflict(spells[1], spells[2]), true, 'Same effect in the same slot');
assert.equal(buffsConflict(spells[1], spells[3]), false, 'Different slots stack');
assert.equal(buffsConflict(spells[1], spells[13]), false, 'Pet buff and your buff never meet');
assert.equal(buffsConflict(spells[4], spells[5]), true);

// Suggested buff set at level 30.
const buffs = buildSet(book, { classes:['Druid', 'Enchanter'], level:30, gems:4, kind:'buffs' });
assert.deepEqual(buffs.picks.map(p => p.spell.name), ['Wild Haste', 'Pet Rage', 'Iron Bark', 'Mind Calm'], 'Best of each line, strongest first');
assert.match(buffs.skipped.map(s => `${s.spell.name}: ${s.why}`).join('|'), /Quicker Feet: only adds haste/, 'A second haste adds nothing');
assert(!buffs.picks.some(p => p.spell.name === 'Bark <Skin>'), 'Older rank of a line left out');
assert.deepEqual(buildSet(book, { classes:['Enchanter'], level:30, kind:'self' }).picks.map(p => p.spell.name), ['Shimmer']);
const damage = buildSet(book, { classes:['Druid', 'Enchanter'], level:30, gems:3, kind:'damage' });
assert.deepEqual(damage.picks.map(p => p.spell.name), ['Call Wolf', 'Spark', 'Choke'], 'Pet, nukes, DoTs');
assert.deepEqual(buildSet(book, { classes:['Enchanter'], level:30, gems:2, kind:'crowd' }).picks.map(p => p.spell.name), ['Slumber', 'Choke'], 'Best mez (older rank left out), then a DoT');

// Reviewing a saved set.
const review = reviewSet(book, [1, 9, 4, 5, 0, 99], { classes:['Druid', 'Enchanter'], level:20 });
assert.deepEqual(review[1].notes, ['Slumber (13) replaces it']);
assert.deepEqual(review[3].notes.filter(n => /Needs/.test(n)), ['Needs level 30']);
assert(review[2].notes.some(n => /Can't be on with Iron Bark \(gem 4\)/.test(n)));
assert.equal(review[4].empty, true); assert.match(review[5].name, /Spell #99/);

// Adding by hand replaces the same line.
let slots = addToGems([], spells[9], { gems:3 });
slots = addToGems(slots, spells[1], { gems:3 }); slots = addToGems(slots, spells[10], { gems:3 });
assert.deepEqual(slots.slice(0, 3).map(s => s?.name || null), ['Slumber', 'Quick Feet', null]);

// Saved sets a level has outdated: what changes, and the set with it changed. A set that already has the newer spell is left alone.
{ const saved = [{ number:3, name:'Crowd <1>', slots:[9, 0, 1] }, { number:4, name:'Both', slots:[9, 10] }, { number:5, name:'Fine', slots:[10] }], who = { classes:['Druid', 'Enchanter'], level:13 }, old = oldSets(book, saved, who);
    assert.deepEqual(old.map(set => [set.number, set.slots, set.swaps]), [[3, [10, 0, 1], [{ gem:1, from:'Doze', to:'Slumber', level:13 }]]]); assert.deepEqual(saved[0].slots, [9, 0, 1]); assert.deepEqual(oldSets(book, saved, { ...who, level:12 }), []); assert.deepEqual(oldSets(book, saved, { ...who, exclude:new Set([10]) }), []);
    assert.equal(oldSetsText(old, 13), '1 spell in Crowd <1> has an upgrade. See Spells'); assert.equal(oldSetsText(old, 14), '', 'only on the level that did it');
    const note = levelUpNote({ level:13 }, book, ['Enchanter'], old); assert.match(note, /data-sb-renew="3"[\s\S]*Slumber for Doze/); assert(!note.includes('Crowd <1>')); assert.equal(oldSetsHtml([]), ''); }
{ const ports = { spells:{ 1:{ id:1, name:'Port: Testville', goodEffect:1, slots:[[1, 83, 1, 0, 100, 0]] }, 2:{ id:2, name:'Port: Sampleton', goodEffect:1, slots:[[1, 83, 2, 0, 100, 0]] } }, classes:{ Druid:[[1, 5], [2, 10]] } }; assert.deepEqual(oldSets(ports, [{ number:1, name:'A', slots:[1] }], { classes:['Druid'], level:20 }), [], 'ports to other places are not upgrades'); }
// The game stacks a heal and a regeneration buff in one group, but neither replaces the other.
{ const group = { stackGroup:7, goodEffect:1, beneficial:true }, mixed = { spells:{ 1:{ ...group, id:1, name:'Test Heal', stackRank:1, slots:[[1, 0, 100, 0, 100, 0]] }, 2:{ ...group, id:2, name:'Test Regrowth', stackRank:2, durationFormula:10, durationTicks:200, slots:[[1, 0, 5, 0, 100, 0]] }, 3:{ ...group, id:3, name:'Test Mending', stackRank:3, slots:[[1, 0, 300, 0, 100, 0]] } }, classes:{ Druid:[[1, 5], [2, 10], [3, 20]] } };
    assert.deepEqual(oldSets(mixed, [{ number:1, name:'A', slots:[1, 2] }], { classes:['Druid'], level:19 }), []); assert.deepEqual(oldSets(mixed, [{ number:1, name:'A', slots:[1, 2] }], { classes:['Druid'], level:20 })[0].slots, [3, 2]); }
// Level-up note and panel.
assert.deepEqual(levelUpSpells(book, ['Enchanter'], 13), { upgrades:[{ cls:'Enchanter', name:'Slumber', id:10, replaces:'Doze', replacesLevel:2 }], fresh:[] });
assert.match(levelUpNote({ level:8 }, book, ['Druid', 'Enchanter']), /Level 8!.*0 upgrades, 1 new spell[\s\S]*Bark &lt;Skin&gt;/);
assert.match(levelUpNote({ level:9 }, book, ['Druid']), /No new spells/);
const panel = setsPanel({ sets, gems:4, editor:review, kind:'', skipped:[{ spell:{ name:'<x>' }, why:'no gem left' }], level:20, classes:['Druid'] });
assert(panel.includes('&lt;x&gt;') && !panel.includes('<x>'), 'Escaped');
assert.match(panel, /Save spell set/); assert(!panel.includes('data-sb-save-name'), 'no save box without the desktop part');
// Spells you don't have are skipped; the older one in the line is used instead.
assert.deepEqual(buildSet(book, { classes:['Enchanter'], level:30, gems:2, kind:'crowd', exclude:new Set([10]) }).picks.map(p => p.spell.name), ['Doze', 'Choke']);
assert.deepEqual(reviewSet(book, [9], { classes:['Enchanter'], level:20, exclude:new Set([10]) })[0].notes, [], 'No upgrade note for a spell you do not have');
// Your rank raises a buff's value (AC +3% per rank).
assert(buffValue(spells[5], 30, { rank:10 }).points > buffValue(spells[5], 30).points);

assert.equal(roleOf({ id:90, name:'Skin like Test', targetType:5, goodEffect:1, beneficial:true, durationFormula:11, durationTicks:270, slots:[[1, 1, 25, 0, 100, 0], [2, 69, 60, 0, 100, 0], [3, 79, 60, 0, 100, 0]] }), 'buff', 'a buff that also heals once is still a buff');
// The site's own data has no duration formula on instant spells and names its targets.
const siteHeal = { id:91, name:'Test Heal', beneficial:true, type:'Heal', durationTicks:0, target:'Single (Friendly or Self)', slots:[[1, 0, 95, 0, 100, 0]] }; assert.equal(roleOf(siteHeal), 'heal');
assert.deepEqual([{ target:'Self' }, { target:'Pet' }, { target:'Single (Friendly or Self)' }].map(spell => [isSelfOnly(spell), isPetTarget(spell)]), [[true, false], [false, true], [false, false]]);
// Balanced covers control too. The game marks calming spells as helpful; they are still not buffs.
const jobs = { spells:{ ...spells, 20:sp(20, 'Hush', { durationFormula:8, durationTicks:7, slots:[[1, 30, 5, 0, 100, 50], [2, 86, 5, 0, 100, 50], [3, 18, 0, 0, 100, 0]] }), 21:sp(21, 'Field Peace', { description:'Calms a creature. It only works outdoors.', slots:[[1, 30, 15, 0, 100, 65]] }),
    22:sp(22, 'Drag Down', { beneficial:false, slots:[[1, 11, 70, 0, 100, 70]] }), 23:sp(23, 'Crowd Nap', { beneficial:false, targetType:4, slots:[[1, 31, 1, 0, 100, 55], [2, 3, 0, 0, 100, 0]] }), 24:sp(24, 'Banish Construct', { beneficial:false, durationFormula:0, durationTicks:0, targetType:11, slots:[[1, 0, -200, 0, 100, 200]] }),
    25:sp(25, 'Big Spark', { beneficial:false, durationFormula:0, durationTicks:0, slots:[[1, 0, -120, 0, 100, 120]] }) },
    classes:{ Enchanter:[...book.classes.Enchanter, [20, 18], [22, 20], [23, 22]], Druid:[...book.classes.Druid, [21, 29], [24, 30], [25, 28]] } };
const names = (classes, gems, kind = 'balanced') => buildSet(jobs, { classes, level:30, gems, kind }).picks.map(pick => pick.spell.name);
assert.equal(roleOf(jobs.spells[20]), 'lull'); assert.equal(roleOf({ ...jobs.spells[20], beneficial:undefined }), 'lull', 'the site data too');
const eight = names(['Druid', 'Enchanter'], 8); for (const name of ['Mend', 'Call Wolf', 'Slumber', 'Hush', 'Drag Down', 'Big Spark']) assert(eight.includes(name), `${name} in ${eight}`);
assert(!eight.includes('Crowd Nap') && !eight.includes('Field Peace') && !eight.includes('Banish Construct')); assert(names(['Druid', 'Enchanter'], 14).includes('Crowd Nap'), 'room for an area mez too');
assert(names(['Druid'], 8).includes('Big Spark')); assert(isPicky({ targetType:5, description:'Calls lightning. This spell can only be cast outdoors.' })); assert(!isPicky({ targetType:5, description:'Blends you in with your outdoor surroundings.' })); assert(names(['Druid', 'Enchanter'], 14, 'crowd').includes('Hush'));
// A spell that uses up a reagent counts for less, until its rank keeps the reagent.
const cost = { spells:{ 1:sp(1, 'Costly Calm', { reagents:[[10019, 1]], slots:[[1, 15, 9, 0, 100, 9]] }), 2:sp(2, 'Free Strength', { slots:[[2, 2, 80, 0, 100, 80]] }),
    3:sp(3, 'Old Nap', { beneficial:false, slots:[[1, 31, 1, 0, 100, 55]] }), 4:sp(4, 'Costly Nap', { beneficial:false, reagents:[[13080, 1]], slots:[[1, 31, 1, 0, 100, 55], [2, 3, 0, 0, 100, 0]] }), 6:sp(6, 'Weak Pet', { durationFormula:0, durationTicks:0, slots:[[1, 71, 1, 0, 100, 0]] }), 5:sp(5, 'Costly Pet', { reagents:[[13080, 1]], durationFormula:0, durationTicks:0, slots:[[1, 33, 1, 0, 100, 0]] }) },
    classes:{ Enchanter:[[1, 10], [2, 10], [3, 20], [4, 29], [5, 29], [6, 20]] } };
const first = (kind, ranks) => buildSet(cost, { classes:['Enchanter'], level:30, gems:8, kind, ranks }).picks.map(pick => pick.spell.name);
assert.equal(first('buffs')[0], 'Free Strength'); assert.equal(first('buffs', new Map([[1, 10]]))[0], 'Costly Calm', 'rank 10 never uses it');
assert.equal(first('crowd')[0], 'Old Nap'); assert.equal(first('crowd', new Map([[4, 10]]))[0], 'Costly Nap'); assert.equal(first('crowd', new Map([[4, 6]]))[0], 'Costly Nap', 'partway there counts partway');
assert(first('balanced').includes('Costly Pet'), 'pets are left out of it'); assert(!first('balanced').includes('Weak Pet'));
assert.equal(reagentNote(cost.spells[4]), 'Uses up: Tiny Dagger'); assert.match(reagentNote(cost.spells[4], 4), /about 60% of casts at rank 4/); assert.match(reagentNote(cost.spells[4], 10), /no longer uses up/); assert.equal(reagentNote({ carried:[10307] }), 'Needs in your bags, not used up: Fire Beetle Eye'); assert.equal(reagentNote(cost.spells[3]), '');
assert.equal(reviewSet(cost, [4], { classes:['Enchanter'], level:30 })[0].reagent, 'Uses up: Tiny Dagger');
const { createRequire } = await import('node:module'), { parseReagents } = createRequire(import.meta.url)('../desktop/game-spells.cjs');
const line = values => { const p = Array(60).fill('-1'); for (const [at, value] of Object.entries(values)) p[at] = String(value); return parseReagents(p); };
assert.deepEqual(line({ 15:13080, 19:1 }), { reagents:[[13080, 1]] }); assert.deepEqual(line({ 15:10024, 16:16965, 19:5, 20:5 }), { reagents:[[10024, 5], [16965, 5]] }); assert.deepEqual(line({ 23:10307 }), { carried:[10307] }); assert.deepEqual(line({ 15:10307, 23:10307 }), { carried:[10307] }); assert.deepEqual(line({}), {});
// Dragging a gem to another place.
const order = (slots, from, to, gems = 8) => moveGem(slots, from, to, gems).slice(0, 5).join();
assert.equal(order([1, 2, 3, 4], 4, 1), '4,1,2,3,0'); assert.equal(order([1, 2, 3, 4], 1, 3), '2,3,1,4,0'); assert.equal(order([1, 2, 0, 4], 1, 3), '0,2,1,4,0', 'an empty gem just takes it');
assert.equal(order([1, 2], 3, 1), '1,2,0,0,0', 'nothing to move'); assert.equal(order([1, 2, 3], 1, 3, 2), '1,2,3,0,0', 'not past your last gem'); assert.equal(moveGem([1], 1, 1).length, 14);
console.log('Spell sets: saved-set reading, roles, buff values, stacking, suggested sets, review, gem editing and the level-up note passed.');
