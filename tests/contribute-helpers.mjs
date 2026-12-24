// Contribute helpers: only adding to the wiki, plain reasons, blanks filled from this PC, Check all.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { addOnlyMessage, lostByEdit } from '../app/add-only.js';
import { autofillFields, mobLevel, scrollFacts, scrollStatLines } from '../app/contribution-autofill.js';
import { checkAllSummary, checkNote, coveredByReports, createCheckAll, troubleText } from '../app/contribution-check-all.js';
import { createContributionQueue } from '../app/contribution-queue.js';
const require = createRequire(import.meta.url), { WikiClient } = require('../desktop/wiki-client.cjs'), { ContributionGapVerifier } = require('../desktop/contribution-gap-verifier.cjs'), { LogJournal } = require('../desktop/log-journal.cjs');

// Adding is fine, filling in a "?" is fine, everything else is refused.
const page = '{{Namedmobpage\n| zone = ?\n| level = 45\n| known_loot = <ul>\n<li>{{:Test Shovel}}</li>\n</ul>\n| common_loot = ?\n}}\n[[Category:Test Vale]]\n';
for (const next of [page, page.replace('zone = ?', 'zone = [[Test Vale]]'), page.replace('</ul>', '<li>{{:Test Pick}}</li>\n</ul>'), page.replace('common_loot = ?', 'common_loot = <ul>\n<li>x</li>\n</ul>'), page + '[[Category:EoZ]]\n']) assert.equal(lostByEdit(page, next), '');
for (const next of ['', page.replace('45', '46'), page.replace('<li>{{:Test Shovel}}</li>\n', ''), page.replace('[[Category:Test Vale]]\n', ''), page.replace('zone = ?', 'zone = [[A]]').replace('Test Shovel', 'Test Pick')]) assert(lostByEdit(page, next));
assert(lostByEdit('Is it real? Yes', 'Is it real Yes'), 'a question mark in a sentence is not a blank');
assert.equal(lostByEdit('| notes = <ul><li>None</li></ul>\n}}', '| notes = <ul>\n<li>{{:X}}</li>\n</ul>\n}}'), '');
const session = { fetch:async () => Response.json({}) }, strict = new WikiClient({ session, addOnly:true }), usual = new WikiClient({ session });
await strict.assertOnlyAdds('T', page, page + 'more', 'replace-reviewed'); await strict.assertOnlyAdds('T', '', 'new page', 'create');
await assert.rejects(strict.assertOnlyAdds('T', page, page.replace('45', '46'), 'replace-reviewed'), error => error.code === 'add-only' && error.message === addOnlyMessage('T').slice(0, error.message.length));
await assert.rejects(strict.assertOnlyAdds('T', undefined, page, 'replace-reviewed'), { code:'add-only' }, 'an unknown old text is never overwritten'); await usual.assertOnlyAdds('T', page, '', 'replace-reviewed');
// A saved plan that drops text stops before anything is sent.
let sent = 0; const guarded = new WikiClient({ session:{ fetch:async () => { sent++; return Response.json({}); } }, addOnly:true }); await guarded.load(); sent = 0;
const plan = { id:'p', blockers:[], pages:[{ id:'1', title:'T', operation:'replace-reviewed', status:'pending', beforeText:page, afterText:page.replace('45', '46') }] }; plan.reviewDigest = guarded.digest(plan); guarded.plans.set('p', plan);
await assert.rejects(guarded.submitPlan({ planId:'p', reviewDigest:plan.reviewDigest }), { code:'add-only' }); assert.equal(sent, 0);

// Each kind of failure keeps its own reason.
const pack = { items:[], npcs:[], zones:[], wikiEntities:{}, meta:{} }, ask = { kind:'item', name:'Test Relic', reasons:['missing-page'], relations:[] };
const why = async (fetchImpl, extra = {}) => { const codes = [], verifier = new ContributionGapVerifier({ getPack:async () => pack, fetchImpl, onTrouble:code => codes.push(code), ...extra }); const result = await verifier.check(ask, { allowNetwork:true }); verifier.dispose(); return { ...result, codes }; };
const fail = (code, more = {}) => async () => { throw Object.assign(Error('x'), { code, ...more }); };
for (const [fetchImpl, code] of [[fail('login'), 'login'], [fail('wiki-sync'), 'sync'], [fail('wiki-sync', { proof:'invalid' }), 'clock'], [fail('wiki-sync', { proof:'none' }), 'unsigned'], [fail('wiki-sync', { proof:'ip-changed' }), 'address'], [fail('ECONNRESET'), 'network'],
    [async () => new Response('', { status:403 }), 'refused'], [async () => new Response('', { status:500 }), 'wiki-error'], [async () => new Response('', { status:429, headers:{ 'retry-after':'90' } }), 'rate-limit'],
    [async () => Response.json({ warnings:{}, query:{ pages:[{}] } }), 'warnings'], [async () => Response.json({ query:{} }), 'bad-answer']]) {
    const result = await why(fetchImpl); assert.equal(result.state, 'unknown', code); assert.equal(result.trouble?.code, code); assert(result.codes.includes(code)); assert(troubleText(result).length > 15);
}
assert((await why(async () => new Response('', { status:429, headers:{ 'retry-after':'90' } }))).trouble.retryAfterMs > 80000);
assert.equal((await why(() => new Promise(() => {}), { timeoutMs:30 })).trouble.code, 'timeout');
assert.equal((await new ContributionGapVerifier({ getPack:async () => { throw Error('x'); } }).check(ask, { allowNetwork:true })).trouble.code, 'catalog');
// A turned-down signature is tried once more over the signed-in connection.
const missing = async () => Response.json({ query:{ pages:[{ ns:0, title:'Test Relic', missing:true }] } }), over = []; const second = await why(fail('wiki-sync', { proof:'ip-changed' }), { signedInFetch:async (url, options) => { over.push(options); return missing(); } });
assert.equal(second.state, 'missing'); assert.equal(over.length, 1); assert.equal(over[0].credentials, 'include'); assert.equal(over[0].method, 'GET'); assert.equal(Object.hasOwn(over[0], 'useSessionCookies'), false);

// Blanks from the spell file and the log.
const spells = { 1:{ name:'Test Bolt', skillId:24, manaNum:60, levels:{ Magician:51, Wizard:254 } }, 2:{ name:"Tester's Gift", skillId:5, manaNum:10, levels:{ Cleric:9, Druid:12 } }, 3:{ name:"Tester's Gift", skillId:5, manaNum:20, levels:{ Cleric:9, Druid:12 } }, 4:{ name:'Test Bolt', skillId:98, manaNum:0, levels:{} } };
assert.deepEqual(scrollStatLines(scrollFacts('Spell: Test Bolt', spells)), ['Skill: Evocation', 'Mana Cost: 60', 'Effect: Test Bolt', 'Class: MAG']);
assert.deepEqual(scrollStatLines(scrollFacts('Spell: Tester`s Gift', spells)), ['Skill: Alteration', "Effect: Tester's Gift", 'Class: CLR DRU'], 'versions that disagree leave the mana out'); assert.equal(scrollFacts('Test Bolt', spells), null); assert.equal(scrollFacts('Spell: Nothing', spells), null);
const rows = [{ text:'A test hunter scowls at you, ready to attack -- what would you like your tombstone to say?', zone:'Test Vale', min:44, max:46 }, { text:'a test hunter captain judges you amiably', zone:'Test Vale', min:60, max:60 }, { text:'Test Lord - a rare creature - scowls at you', zone:'Test Vale', min:55, max:55 }];
assert.equal(mobLevel('a test hunter', rows, 'Test Vale'), '44 - 46'); assert.equal(mobLevel('Test Lord', rows, 'Test Vale'), 55); assert.equal(mobLevel('a test', rows), null); assert.equal(mobLevel('a test hunter', rows, 'Elsewhere'), null);
const journal = new LogJournal(); for (const line of ['[Wed Dec 23 20:00:00 2026] You have entered Test Vale.', '[Wed Dec 23 20:00:05 2026] A test hunter scowls at you, ready to attack -- looks kind of risky. (Lvl: 44)', '[Wed Dec 23 20:00:09 2026] A test hunter scowls at you, ready to attack -- looks kind of risky. (Lvl: 46)', "[Wed Dec 23 20:00:10 2026] Someone says, 'a test hunter scowls (Lvl: 99)'"]) journal.line(line);
assert.equal(mobLevel('a test hunter', journal.levels(), 'Test Vale'), '44 - 46');
assert.deepEqual(Object.keys(autofillFields({ kind:'item', fields:{ statLines:{ value:[] } } }, { scroll:scrollFacts('Spell: Test Bolt', spells) })), ['statLines', 'classes']);
assert.equal(autofillFields({ kind:'npc', fields:{ level:{ value:50 } } }, { level:44 }), null, 'a value that is there stays'); assert.equal(autofillFields({ kind:'npc', fields:{ level:{ value:'', edited:true } } }, { level:44 }), null, 'a blank you made stays blank'); assert.equal(autofillFields({ kind:'npc', fields:{} }, { level:null }), null);

// Check all: waits when told to, stops when it cannot go on, and can be stopped.
const answers = { a:[{ state:'covered' }], b:[{ state:'unknown', trouble:{ code:'too-many', retryAfterMs:20000 } }, { state:'missing' }], c:[{ state:'unknown', trouble:{ code:'layout', title:'Test Page' } }] }, waits = [], notes = {};
let slept = 0; const all = createCheckAll({ check:async id => answers[id].shift(), onNote:(id, result) => { notes[id] = checkNote(result); }, onProgress:tally => { if (tally.waiting) waits.push(checkAllSummary(tally)); }, sleep:async ms => { slept += ms; } });
const tally = await all.start([{ id:'a' }, { id:'b' }, { id:'z', needsChoice:true }, { id:'c' }]);
assert.deepEqual([tally.covered, tally.missing, tally.unsure, tally.choice, tally.done, tally.stopped], [1, 1, 1, 1, 4, '']); assert.equal(slept, 20000); assert.match(waits[0], /^Checking 2 of 4/); assert.match(notes.b, /missing/); assert.match(notes.c, /Test Page/); assert.match(notes.z, /Normal zone or Raid/); assert.match(checkAllSummary(tally), /^Done\. 1 already/); assert.equal(all.running, false);
let asked = 0; const out = await createCheckAll({ check:async () => { asked++; return { state:'unknown', trouble:{ code:'login' } }; }, sleep:async () => {} }).start([{ id:1 }, { id:2 }, { id:3 }]); assert.equal(asked, 1); assert.match(checkAllSummary(out), /^Stopped: Log in/);
asked = 0; await createCheckAll({ check:async () => { asked++; return { state:'unknown', trouble:{ code:'network' } }; }, sleep:async () => {} }).start([1, 2, 3, 4, 5].map(id => ({ id }))); assert.equal(asked, 3, 'three failures in a row end it');
const halted = createCheckAll({ check:async () => { halted.stop(); return { state:'covered' }; }, sleep:async () => {} }), end = await halted.start([{ id:1 }, { id:2 }]); assert.equal(end.stopped, 'stopped'); assert.equal(end.done, 0);
const drop = { kind:'item', reasons:['missing-source'], sources:[{}], fields:{} }; assert.equal(coveredByReports(drop), true); for (const change of [{ kind:'npc' }, { manual:true }, { reasons:['missing-source', 'missing-page'] }, { reasons:[] }, { sources:[{ edited:true }] }, { playerText:'x' }, { planId:'p' }]) assert.equal(coveredByReports({ ...drop, ...change }), false);

// The same mob on visit after visit no longer fills an entry, and a full one says its own name.
const warnings = [], queue = createContributionQueue({ storage:null, getPack:() => ({ items:[], npcs:[], zones:[], meta:{ wikiEntitiesComplete:true } }), onWarning:message => warnings.push(message) });
const see = (npc, visit) => queue.add({ kind:'item', name:'Test Hide', zone:'Test Vale', relations:[{ type:'drop-source', name:npc, item:'Test Hide', zone:'Test Vale', instance:'unknown', evidence:'explicit-corpse' }], evidence:{ id:`e${npc}${visit}`, kind:'game-log', capturedAt:new Date(1e12 + visit).toISOString(), input:{ event:'loot', visitId:String(visit).padStart(32, '0') }, evidence:{ text:'x' } } });
for (let visit = 0; visit < 130; visit++) see(`a test beast ${visit % 4}`, visit);
const entry = queue.snapshot().find(row => row.kind === 'item'); assert(entry.sources.length < 100); assert.equal(new Set(entry.sources.map(source => source.npc)).size, 4); assert.deepEqual(warnings, []);
for (let index = 0; index < 110; index++) see(`a test wolf ${index}`, 500); assert.equal(warnings.length, 1); assert.match(warnings[0], /Test Hide/); assert.equal(queue.storageStatus().paused, false, 'one full entry does not hold up the others');
console.log('Contribute helpers passed.');
