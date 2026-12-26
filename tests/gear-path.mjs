// Gear for every level. Every item and mob here is made up.
import assert from 'node:assert/strict';
import { PETS, gearChoices, gearPath, itemLimits, petClasses, petRules, petSlots, petsFor, mobLevels, pathBySlot, shoppingList, shortStats, statPoints, whereFrom } from '../app/gear-path.js';
const item = (name, slots, stats, sources = [], extra = {}) => ({ name, slots, classes:['ALL'], stats, displayLines:['MAGIC ITEM'], dropSources:sources.map(([mob, zone, level, raid]) => ({ name:mob, zone, level, raidInstance:raid === true })), ...extra });
const run = (items, { owned, classes = ['WAR'], tier = 0, ...options } = {}) => { const made = gearChoices({ items, owned, classes, tier, scale:(entry, at) => ({ ...entry.stats, ...(at ? { HP:(entry.stats.HP || 0) + at } : {}) }), sourceLevel:source => source.level, isRaid:source => source.raidInstance }); return { ...made, levels:gearPath(made.choices, { classes, ...options }) }; };
const at = (levels, level, slot) => (levels[level - 1].set[slot] || []).map(row => row.choice.name);

// On the way up you get a piece at its mob's level, and keep it until something clearly better comes.
const caps = [item('Test Cap', ['HEAD'], { HP:10 }, [['a rat', 'Test Hills', 3]]), item('Barely Better Cap', ['HEAD'], { HP:11 }, [['a bat', 'Test Hills', 6]]), item('Good Cap', ['HEAD'], { HP:40 }, [['an ogre', 'Test Keep', 20]]), item('Raid Cap', ['HEAD'], { HP:90 }, [['a dragon', 'Test Lair', 30, true]]), item('Quest Cap', ['HEAD'], { HP:99 })];
const climb = run(caps); assert.deepEqual([1, 3, 6, 19, 20, 55].map(level => at(climb.levels, level, 'head')[0]), [undefined, 'Test Cap', 'Test Cap', 'Test Cap', 'Good Cap', 'Good Cap']);
assert.equal(climb.counts.noSource, 1); assert.equal(at(run(caps, { raids:true }).levels, 30, 'head')[0], 'Raid Cap'); assert.equal(at(run(caps, { above:3 }).levels, 17, 'head')[0], 'Good Cap');
assert.deepEqual(pathBySlot(climb.levels).find(slot => slot.id === 'head').runs.map(row => [row.from, row.to]), [[3, 19], [20, 55]]);
// Before a reset, anything your level can kill is worn from level 1.
const now = run(caps, { getAt:25 }); assert.equal(at(now.levels, 1, 'head')[0], 'Good Cap'); assert.deepEqual(shoppingList(now.levels, { getAt:25 }).map(zone => [zone.zone, zone.rows[0].choice.name, zone.rows[0].first, zone.rows[0].last]), [['Test Keep', 'Good Cap', 1, 55]]);

// Level limits: on the item it cannot be worn, on its effect it can.
assert.deepEqual(itemLimits({ displayLines:['Required level of 46.'] }), { limit:46, effect:0 }); assert.deepEqual(itemLimits({ displayLines:['Effect: Test Flame (Combat, Req Level 45)'] }), { limit:0, effect:45 }); assert.deepEqual(itemLimits({ displayLines:['Recommended level of 10.'] }), { limit:0, effect:0 }); assert.deepEqual(itemLimits({ details:[{ label:'Effect', value:'Test Bolt (Combat) at Level 30' }] }), { limit:0, effect:30 });
const late = run([item('Late Cap', ['HEAD'], { HP:80 }, [['a rat', 'Test Hills', 1]], { displayLines:['Required level of 46.'] }), caps[0]], { getAt:55 }); assert.equal(at(late.levels, 45, 'head')[0], 'Test Cap'); assert.equal(at(late.levels, 46, 'head')[0], 'Late Cap');

// Stamina grows with level, so a stat piece overtakes a flat one.
assert(statPoints({ STA:10 }, 50, ['WAR']) > 4 * statPoints({ STA:10 }, 10, ['WAR'])); assert.equal(Math.round(statPoints({ WIS:10 }, 55, ['WAR'])), 0); assert(statPoints({ WIS:10 }, 55, ['CLR'], 'caster') > 80);
assert(statPoints({ AC:18, DEX:-35, AGI:-35 }, 1, ['WAR']) < 0);
const cross = run([item('Flat Belt', ['WAIST'], { HP:20 }, [['a rat', 'Test Hills', 1]]), item('Stamina Belt', ['WAIST'], { STA:10 }, [['a rat', 'Test Hills', 1]])]); assert.equal(at(cross.levels, 5, 'waist')[0], 'Flat Belt'); assert.equal(at(cross.levels, 55, 'waist')[0], 'Stamina Belt');

// Pairs, your own copies, and one of each new drop.
const ring = item('Test Ring', ['FINGER'], { HP:30 }, [['a rat', 'Test Hills', 1]]), weak = item('Weak Ring', ['FINGER'], { HP:5 }, [['a rat', 'Test Hills', 1]]);
assert.deepEqual(at(run([ring, weak]).levels, 5, 'finger'), ['Test Ring', 'Weak Ring']);
const mine = new Map([['test ring', { copies:[{ tier:2 }, { tier:0 }] }]]), own = run([ring, weak], { owned:mine }); assert.deepEqual(at(own.levels, 5, 'finger'), ['Test Ring', 'Test Ring']); assert.equal(own.levels[4].set.finger[0].choice.tier, 2); assert.equal(shoppingList(own.levels, {}).length, 0);
assert.deepEqual(at(run([{ ...ring, displayLines:['MAGIC ITEM LORE ITEM'] }, weak], { owned:mine }).levels, 5, 'finger'), ['Test Ring', 'Weak Ring']); assert.deepEqual(at(run([ring, weak], { owned:mine, useOwned:false }).levels, 5, 'finger'), ['Weak Ring']);
assert.equal(run([ring], { owned:mine, tier:4 }).choices.filter(choice => !choice.owned).length, 1);

const twice = run([item("Test's Ring", ['FINGER'], { HP:30 }, [['a rat', 'Test Hills', 1]]), item('Test`s Ring', ['FINGER'], { HP:30 }, [['a rat', 'Test Hills', 1]])]); assert.equal(at(twice.levels, 5, 'finger').length, 1);

// Weapons: two hands leave the off hand empty; casters pick by stats; an off-hand weapon waits for dual wield.
const near = [['a rat', 'Test Hills', 1]], sword = item('Test Sword', ['PRIMARY', 'SECONDARY'], { DMG:8, DELAY:24 }, near), axe = item('Test Axe', ['PRIMARY'], { DMG:40, DELAY:40 }, near, { displayLines:['Skill: 2H Slashing'] }), wand = item('Test Wand', ['PRIMARY'], { INT:9 }, near), dagger = item('Test Dagger', ['PRIMARY', 'SECONDARY'], { DMG:7, DELAY:24 }, near);
const big = run([sword, axe]); assert.deepEqual(at(big.levels, 30, 'primary'), ['Test Axe']); assert.deepEqual(at(big.levels, 30, 'secondary'), []); assert.deepEqual(at(run([sword, wand], { classes:['ENC'] }).levels, 30, 'primary'), ['Test Wand']);
const pair = run([sword, dagger]); assert.deepEqual(at(pair.levels, 5, 'secondary'), []); assert.deepEqual(at(pair.levels, 20, 'secondary'), ['Test Dagger']);
// Only one haste piece counts.
const hasty = run([item('Fast Belt', ['WAIST'], { HASTE:20 }, near), item('Plain Belt', ['WAIST'], { HP:2 }, near), item('Fast Gloves', ['HANDS'], { HASTE:21 }, near), item('Plain Gloves', ['HANDS'], { HP:12 }, near)], { focus:'melee' }); assert.deepEqual([at(hasty.levels, 50, 'waist')[0], at(hasty.levels, 50, 'hands')[0]], ['Fast Belt', 'Plain Gloves']);

// A level 4 mob in a level 50 zone counts as the low end of that zone. All 16 classes get a set.
const zone = Array.from({ length:20 }, (_, index) => ({ name:`guard ${index}`, zone:'Test Fort', avgLevel:45 + index % 8 })), level = mobLevels([...zone, { name:'a herald', zone:'Test Fort', avgLevel:4 }, { name:'a rat', zone:'Test Hills', avgLevel:2 }], { keyOf:value => value, zoneOf:value => value });
assert(level({ name:'a herald', zone:'Test Fort' }) >= 45); assert.equal(level({ name:'a rat', zone:'Test Hills' }), 2); assert.equal(level({ name:'nobody', zone:'Test Hills' }), 0);
const bosses = mobLevels([{ name:'boss', zone:'Lair', avgLevel:55, raid:true }, { name:'both', zone:'Lair', avgLevel:50, raid:true }, { name:'both', zone:'Lair', avgLevel:50 }], { keyOf:value => value, zoneOf:value => value, isRaid:npc => npc.raid === true }); assert.deepEqual(['boss', 'both', 'nobody'].map(name => bosses.raidOnly({ name, zone:'Lair' })), [true, false, false]);
for (const code of ['WAR','CLR','PAL','RNG','SHD','DRU','MNK','BRD','ROG','SHM','NEC','WIZ','MAG','ENC','BST','BER']) for (const focus of ['even', 'tank', 'melee', 'caster']) assert.equal(at(run(caps, { classes:[code], focus }).levels, 30, 'head')[0], 'Good Cap', code);
assert.equal(run(caps, { classes:[] }).choices.length, 0); assert.equal(at(run([{ ...ring, classes:['WAR'] }], { classes:['ENC'] }).levels, 5, 'finger').length, 0);
assert.equal(shortStats({ stats:{ DMG:8, DELAY:24, HP:5 } }), '8/24, 5 HP'); assert.deepEqual(whereFrom({ sources:[{ level:9, zone:'x' }] }, { level:5 }).length, 1);
// Pets: slots by class, what they can wear, only the best few pieces, and a fixed swing speed.
assert.deepEqual([['WAR'], ['WAR', 'DRU', 'ENC'], ['MAG', 'BST', 'NEC'], ['SHD']].map(petSlots), [4, 6, 12, 4]); assert.deepEqual(petsFor(['WAR']).map(pet => pet.id), ['charm']); assert.equal(petsFor(['MAG']).length, 5);
assert.deepEqual(petClasses(['DRU', 'ENC'], PETS[0]), ['DRU', 'ENC', 'WAR', 'PAL']); assert(PETS.every(pet => petClasses([], pet).includes('WAR')));
const petItems = [...['HEAD', 'ARMS', 'LEGS', 'FEET', 'HANDS', 'CHEST'].map((slot, index) => item(`Piece ${index}`, [slot], { AC:5 + index }, near)), item('Fast Stick', ['PRIMARY'], { DMG:6, DELAY:20 }, near), item('Slow Stick', ['PRIMARY'], { DMG:14, DELAY:40 }, near), item('Pet Cloak', ['BACK'], { HASTE:30 }, near), { ...item('Knight Helm', ['HEAD'], { AC:90 }, near), classes:['PAL'] }];
const petRun = (options = {}, extra = {}) => { const { choices } = gearChoices({ items:petItems, classes:petClasses(['WAR'], extra.pet), scale:entry => entry.stats, sourceLevel:source => source.level, ...extra }); return gearPath(choices, { classes:['WAR'], rules:petRules(['WAR'], options) })[19].set; };
const petSet = petRun(), petNames = Object.values(petSet).flat().map(row => row.choice.name); assert.equal(petNames.length, 4); assert.equal(petSet.primary[0].choice.name, 'Slow Stick', 'ratio decides, not speed'); assert(petNames.includes('Pet Cloak') && petNames.includes('Piece 5')); assert(!Object.values(petRun({ haste:false })).flat().some(row => row.choice.name === 'Pet Cloak'));
assert.equal(petRun({}, { pet:PETS[0] }).head[0].choice.name, 'Knight Helm', 'a knightly pet wears what you cannot'); assert(!petNames.includes('Knight Helm'));
const twoHand = petRules(['WAR']); assert(twoHand.weapon({ DMG:20, DELAY:40 }, 20, { twoHand:true }) > twoHand.weapon({ DMG:20, DELAY:40 }, 20, {}));
// What you wear is not offered to the pet, and locked zones can be left out.
const spare = gearChoices({ items:[ring], owned:new Map([['test ring', { copies:[{ tier:3, group:'equipment' }, { tier:1, group:'bank' }] }]]), classes:['WAR'], scale:entry => entry.stats, sourceLevel:() => 0, useCopy:copy => copy.group !== 'equipment' }); assert.deepEqual(spare.choices.map(choice => choice.tier), [1]);
const shut = gearChoices({ items:caps, classes:['WAR'], scale:entry => entry.stats, sourceLevel:source => source.level, canEnter:zone => zone !== 'Test Keep' }); assert(!shut.choices.some(choice => choice.name === 'Good Cap')); assert.equal(shut.counts.noSource, 1, 'a locked drop is not a missing one');

console.log('Gear path tests passed');
