// Collections and class quests on the Goals screen. Every name in the log lines is made up.
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { CLASS_NAMES, className, inventoryPlaces, pageClasses, pagesDone, parseCollections, pieceState, pieceTargets } from '../app/collections.js';
import { SKY_TESTS, skyTest } from '../app/sky-tests.js';
import { CLASS_QUESTS, questsFor } from '../app/class-quests.js';
import { EPICS } from '../app/epic-steps.js';
import { goalKey, mountGoals, questProgress, readExports } from '../app/goals.js';
const { LogJournal, readLoot } = createRequire(import.meta.url)('../desktop/log-journal.cjs');

const raw = { chapters:'#ID^BOOK_ID^TITLE^\r\n1^1^Test Armor Chapter^1^9^\r\n2^1^The Plane of Sky^2^9^\r\n', pages:'#ID^C^T^\r\n1^1^Sample Armor^0^9^\r\n2^2^Warrior^0^9^\r\n3^1^Empty Page^0^9^\r\n', places:'#ID^S^P^L^\r\n1^11^1^1^^\r\n2^10^1^0^^\r\n3^12^2^0^^\r\n4^13^2^1^^\r\n', items:'#SLOT^ITEM^G^NAME^M^\r\n10^1^1^Sample Boots^1^\r\n11^2^1^Sample Gloves^1^\r\n12^3^1^Azure Ruby Ring^1^\r\n13^4^1^Dagas^1^\r\n' };
const chapters = parseCollections(raw); assert.deepEqual(chapters.map(chapter => [chapter.title, chapter.pages.map(page => [page.title, page.items.map(item => item.name)])]), [['Test Armor Chapter', [['Sample Armor', ['Sample Boots', 'Sample Gloves']]]], ['The Plane of Sky', [['Warrior', ['Azure Ruby Ring', 'Dagas']]]]]); assert.deepEqual(parseCollections(null), []); assert.deepEqual(parseCollections({ chapters:'x' }), []);
const items = { 'Sample Boots':{ classes:['MNK'], dropSources:[{ name:'a test bat', zone:'Test Keep' }, { name:'A Test Bat', zone:'Test Keep' }] }, 'Sample Gloves':{ classes:['MNK'], dropSources:[{ name:'Old Sample', zone:'Test Keep' }] }, 'Djinni War Blade':{ dropSources:[{ name:'Sample Sister', zone:'Plane of Sky' }] }, 'Gem of Invigoration':{ dropSources:[{ name:'a test drake', zone:'Plane of Sky' }] } }, lookup = name => items[name] || null;
const [armor] = chapters[0].pages, [sky] = chapters[1].pages; assert.deepEqual(pageClasses(armor, lookup), ['Monk']); assert.deepEqual(pageClasses(sky, lookup), ['Warrior']); assert.deepEqual(pageClasses({ title:'Wrath Armor', items:[] }, lookup), ['Berserker']); assert.deepEqual(pageClasses({ title:'Other', items:[{ name:'x' }] }, lookup), []);
// What you have: in, owned, missing; your own tick wins both ways.
const facts = { stored:new Set(['sample boots']), places:new Map([['sample gloves', 'bank']]) }; assert.equal(pieceState(armor.items[0], armor, facts), 'in'); assert.equal(pieceState(armor.items[1], armor, facts), 'have'); assert.equal(pieceState(sky.items[1], sky, facts), 'missing');
assert.equal(pieceState(armor.items[0], armor, { ...facts, manual:{ 10:false } }), 'missing'); assert.equal(pieceState(armor.items[1], armor, { ...facts, manual:{ 11:true } }), 'in');
const exported = done => readExports({ achievements:{ at:1, text:`Test Era: Collections\n${done ? 'C' : 'I'}\tCollections: Sample Armor\nI\t\tComplete Sample Armor\nI\tCollections: Class Epic Weapons\nC\t\tComplete Warrior Epic\n` } });
assert.equal(pieceState(armor.items[1], armor, { ...facts, done:pagesDone(exported(true)) }), 'in'); assert.equal(pieceState(armor.items[1], armor, { ...facts, done:pagesDone(exported(false)) }), 'have');
const epicPage = { title:'Warrior', items:[] }, epicPiece = { slot:'9', name:'Test Blade' }; assert.equal(pieceState(epicPiece, epicPage, { done:pagesDone(exported(false)) }, { title:'Class Epic Weapons' }), 'in'); assert.equal(pieceState(sky.items[1], sky, { done:pagesDone(exported(false)) }, chapters[1]), 'missing', 'an epic does not finish the Sky page of that class');
assert.deepEqual([...inventoryPlaces('Location\tName\nWrist\tSample Ring\nBank3-Slot1\tSample Ring\nGeneral 2\tTest Bag\nSharedBank1\tTest Orb\nNeck\tEmpty\n')], [['sample ring', 'bank'], ['test bag', 'bags'], ['test orb', 'shared bank']]);
assert.deepEqual(pieceTargets(armor.items[0], armor, lookup).map(row => row.name), ['a test bat']); assert.deepEqual(pieceTargets(sky.items[1], sky, lookup, new Set(['djinni war blade'])).map(row => [row.name, row.gives]), [['a test drake', 'Gem of Invigoration']]);

// The lists themselves.
assert.equal(SKY_TESTS.length, 96); assert.equal(new Set(SKY_TESTS.map(test => goalKey(test.reward))).size, 96); assert.equal(new Set(SKY_TESTS.map(test => test.giver)).size, 16); assert(SKY_TESTS.every(test => test.hand.length)); assert.equal(skyTest('Dagas').giver, 'Torgon Blademaster');
assert.equal(CLASS_NAMES.length, 16); assert.deepEqual(['WAR', 'shd', 'Monk'].map(className), ['Warrior', 'Shadow Knight', 'Monk']); assert.deepEqual([...CLASS_NAMES].sort(), EPICS.map(quest => quest.id).sort()); assert.equal(new Set(CLASS_QUESTS.map(quest => quest.id)).size, CLASS_QUESTS.length); for (const name of CLASS_NAMES) assert(questsFor([name], { shared:false }).length, name);
for (const quest of CLASS_QUESTS) { assert(quest.classes.every(name => CLASS_NAMES.includes(name)), quest.title); assert.match(quest.page, /^https:\/\/eqlwiki\.com\/[^ ]+$/); assert(quest.linkOnly || quest.steps.length > 2); for (const step of quest.steps) for (const used of step.uses) assert(quest.steps.some(entry => goalKey(entry.gives) === goalKey(used)), `${quest.title}: ${used}`); }
const none = readExports(null), linkOnly = CLASS_QUESTS.find(quest => quest.linkOnly && !quest.reward.length); assert.equal(questProgress(linkOnly, { exports:none }).complete, false); assert.equal(questProgress(linkOnly, { exports:none, manual:{ [`${linkOnly.id}|0`]:true } }).complete, true);
// A hand-in in the log ticks the step and what led to it.
const solvedi = CLASS_QUESTS.find(quest => quest.id === 'quest-solvedi'), half = new Set(['lionhide backpack|solvedi aldeberan']); assert.equal(questProgress(solvedi, { exports:none, offered:half }).count, 0); assert.equal(questProgress(solvedi, { exports:none, offered:new Set([...half, 'giant laceless sandal|solvedi aldeberan']) }).complete, true);

// The log.
assert.deepEqual(readLoot("You looted a Sample Boots +1 from test caller's corpse and stored it in your collections"), { item:'Sample Boots', tier:1, mob:'test caller', count:1, sold:'', made:'', stored:true });
assert.deepEqual(readLoot('You looted a Sample Gloves +1 from Test Chest and merged it in your collections to create a Sample Gloves +2'), { item:'Sample Gloves', tier:1, mob:'Test Chest', count:1, sold:'', made:'Sample Gloves +2', stored:true });
assert.equal(readLoot("You looted a Test Ring from a bat's corpse to create a Test Ring +1").made, 'Test Ring +1'); assert.equal(readLoot("You looted a Test Ring from a bat's corpse and sold it for 1 gold").sold, '1 gold');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'collections-')), file = path.join(folder, 'eqlog_Tester_sample.txt'), at = '[Mon Jan 05 10:00:00 2026] ';
fs.writeFileSync(file, ["You looted a Sample Boots +1 from test caller's corpse and stored it in your collections", 'You offered 1 Test Mantle +2 to Sample Giver.', "Someone says, 'You offered 1 Lie to Nobody.'"].map(line => at + line).join('\r\n') + '\r\n');
const log = await new LogJournal().read(file); fs.rmSync(folder, { recursive:true }); assert.deepEqual(log.stored, ['Sample Boots']); assert.deepEqual(log.offers, [{ item:'Test Mantle', to:'Sample Giver' }]); assert.equal(log.loot[0].mob, 'test caller');

// The screen.
const listeners = {}, root = { innerHTML:'', scrollTop:0, addEventListener:(type, call) => { listeners[type] = call; } }, store = new Map(), storage = { getItem:key => store.get(key) ?? null, setItem:(key, value) => store.set(key, value) };
const view = mountGoals({ root, storage, lookup, loadExports:async () => ({ collections:raw, inventory:{ at:6, text:'Location\tName\nBank1\tSample Gloves\n' } }), loadJournal:async () => ({ kills:[], loot:[], stored:['Sample Boots'], offers:[] }), getClasses:() => ['WAR'], getZone:() => 'Test Keep', setInterval:() => 1, clearInterval() {} });
view.show(); await new Promise(resolve => setTimeout(resolve, 5));
const click = dataset => { listeners.click({ target:{ closest:() => ({ dataset }), textContent:'' } }); return root.innerHTML; }, change = (dataset, checked) => listeners.change({ target:{ dataset, checked } });
let html = click({ goalTab:'collections' }); assert(html.includes('1/4') && html.includes('You already own these') && html.includes('in your bank') && html.includes('Torgon Blademaster')); assert(html.indexOf('Your classes') < html.indexOf('Test Armor Chapter'), 'your classes come first');
assert.equal(view.piece('Dagas').page, 'Warrior'); assert.equal(view.piece('Sample Boots'), null); assert.equal(view.piece('Sample Gloves'), null, 'one you own is not asked for again'); assert.equal(view.target('Sample Sister', 'Plane of Sky'), null, 'nothing is announced until you follow a page');
assert(html.includes('Other classes: 1 mobs') || !html.includes('<h2>In this zone')); change({ goalPage:'2' }, true); assert.equal(view.target('Sample Sister', 'Plane of Sky').gives, 'Djinni War Blade'); change({ goalPiece:'11' }, true); assert(root.innerHTML.includes('2/4') && !root.innerHTML.includes('You already own these'));
assert.deepEqual([view.lootedPiece('Dagas', 'You looted a Dagas from a bat')?.stored, view.lootedPiece('Dagas', 'again')], [false, null], 'said once');
change({ goalPiece:'10' }, false); assert.equal(view.piece('Sample Boots').mine, false); change({ goalOnlyMine:'' }, true); assert.equal(view.lootedPiece('Sample Boots', 'x'), null, 'only your classes');
html = click({ goalTab:'quests' }); assert(html.includes('Langseax') && html.includes('Journeyman') && !html.includes('Solvedi')); html = click({ goalQuestClass:'Druid' }); assert(html.includes('Solvedi') && !html.includes('Langseax'));
console.log('Collections and class quests passed.');
