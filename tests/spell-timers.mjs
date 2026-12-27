import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseSpellPage, parseDuration, durationAt, buildSpellIndex, baseSpellName } from '../app/spell-catalog-core.js';
import { SpellTracker, normalizeSpellSettings } from '../app/spell-tracker.js';
import { SessionStats, coinValue } from '../app/session-stats.js';
import { effectRow, effectList, statsList } from '../app/alert-board.js';
import { catalogLine } from '../app/spell-timer-settings.js';
import { FightTracker } from '../app/fight-tracker.js';
import { renderCombatSections, renderClassBar, petTotals, sideOf } from '../app/overlay.js';
import { readFileSync } from 'node:fs';
import { renderLogCheck } from '../app/timer-settings.js';
import { createOverlaySession } from '../app/overlay-session.js';

const require = createRequire(import.meta.url);
const { SpellCatalogStore } = require('../desktop/spell-catalog.cjs');
const { boardSnapshot } = require('../desktop/alert-board-host.cjs');

// Made-up spells in the wiki's Spellpage format (never real log text).
const page = (name, type, duration, you, other, off, extra = '') => `{{Classic Era}}{{Spellpage|\n| spellname = ${name}\n| classes = * [[Enchanter]] - Level 18${extra}\n| spell_type = ${type}\n| duration = ${duration}\n| msg_cast_on_you = ${you}\n| msg_cast_on_other = ${other}\n| msg_wears_off = ${off}\n}}\n{{SpellSlotRow | 1 | Example }}`;
const pages = [
    page('Test Slow', 'Detrimental', '2 Min 30 Sec', 'You slow down.', 'Someone  slows down.', 'Your speed returns.'),
    page('Test Mez', 'Detrimental', '6 seconds', 'You are dazzled.', 'Player gawks at the test lights.', 'The test lights fade.'),
    page('Test Root', 'Detrimental', '1m 36s', 'Your feet stick fast.', "Someone 's feet stick fast. ", 'Your feet come loose.'),
    page('Test Haste', 'Beneficial', '16 Min', 'You feel much quicker.', 'Someone  feels much quicker.', 'Your quickness fades.'),
    page('Other Haste', 'Beneficial', '27 minutes', 'You feel much quicker.', 'Someone  feels much quicker.', 'Your quickness fades.'),
    page('Test Wolf', 'Movement Buff', '1.3 minutes @L1 to 19 minutes @L60', 'You feel a test wolf.', 'Someone has a test aura.', 'The test wolf leaves you.'),
    page('Test Charm', 'Detrimental', '16 Min', '', '', ''),
];
const spells = pages.map(text => parseSpellPage(text));

// --- Catalog parsing ------------------------------------------------------------
assert.equal(spells[0].name, 'Test Slow'); assert.equal(spells[0].harmful, true); assert.equal(spells[0].duration.maxMs, 150000);
assert.equal(spells[0].castOnOther, 'slows down.', 'The target placeholder is removed');
assert.equal(spells[0].wearsOff, 'Your speed returns.', 'Fields stop at the template end');
assert.deepEqual(spells[0].classes, [{ className:'Enchanter', level:18 }]);
assert.equal(spells[2].castOnOther, "'s feet stick fast.", 'Possessive messages keep the apostrophe');
assert.equal(spells[2].duration.maxMs, 96000);
assert.equal(spells[5].harmful, false, 'Non-detrimental types count as beneficial');
assert.equal(durationAt(spells[5].duration, 30), Math.round(78000 + (1140000 - 78000) * 29 / 59));
assert.equal(durationAt(spells[5].duration, 0), 1140000, 'Unknown caster level uses the longest duration');
assert.equal(parseDuration('6 ticks').maxMs, 36000); assert.equal(parseDuration('Instant'), null); assert.equal(parseDuration('Permanent'), null);
assert.equal(parseSpellPage('no template', 'x'), null);
assert.equal(baseSpellName('Entrancing Lights III'), 'Entrancing Lights');
const index = buildSpellIndex(spells);
assert.equal(index.byYou.get('you feel much quicker').length, 2, 'Shared messages keep every candidate');

// --- Tracker ---------------------------------------------------------------------
const memory = new Map();
const storage = { getItem:key => memory.get(key) ?? null, setItem:(key, value) => memory.set(key, value) };
let clock = 1_000_000;
const tracker = () => { const t = new SpellTracker({ now:() => clock, storage }); t.setCatalog(spells, { fetchedAt:5 }); return t; };
const say = (t, line) => t.consume(`[Thu Dec 10 10:00:00 2026] ${line}`, clock);
{
    const t = tracker(); t.setSettings({ level:48 });
    // Harmful on you, announced once.
    assert.equal(say(t, 'You slow down.'), true);
    let snap = t.snapshot();
    assert.equal(snap.harmful[0].name, 'Test Slow'); assert.equal(snap.harmful[0].estimated, true, 'Cast by someone else = estimate');
    assert.deepEqual(t.drainCues().map(cue => [cue.text, cue.priority]), [['Test Slow on you', 'high']]);
    clock += 10000; say(t, 'Your speed returns.');
    assert.equal(t.snapshot().harmful.length, 0, 'The wear-off line ends it');
    // A buff you cast yourself resolves a shared message and is not an estimate.
    say(t, 'You begin casting Other Haste.'); clock += 3000; say(t, 'You feel much quicker.');
    snap = t.snapshot();
    assert.equal(snap.buffs[0].name, 'Other Haste'); assert.equal(snap.buffs[0].ambiguous, false); assert.equal(snap.buffs[0].estimated, false);
    // Someone else's cast of a shared message is marked ambiguous and refreshes one slot.
    clock += 20000; t.clear(); say(t, 'You feel much quicker.'); say(t, 'You feel much quicker.');
    snap = t.snapshot(); assert.equal(snap.buffs.length, 1); assert.equal(snap.buffs[0].ambiguous, true);
    // Buff reminder fires once, near the end.
    t.clear(); say(t, 'You feel a test wolf.'); t.drainCues();
    clock += 1140000 - 59000; t.snapshot();
    assert.deepEqual(t.drainCues().map(cue => cue.text), ['Test Wolf fading']);
    clock += 1000; t.snapshot(); assert.equal(t.drainCues().length, 0);
    // Death clears your effects.
    say(t, 'You feel much quicker.'); say(t, 'You have been slain by a test mob!');
    assert.equal(t.snapshot().buffs.length, 0);
}
{
    // Your spells on mobs: target from the "cast on other" text.
    const t = tracker(); t.setSettings({ level:48 });
    say(t, 'You begin casting Test Slow.'); clock += 2500; say(t, 'a test mob slows down.');
    say(t, 'You begin casting Test Root.'); clock += 1000; say(t, "a test rat's feet stick fast.");
    say(t, 'You begin casting Test Mez III.'); clock += 1000; say(t, 'a test mob gawks at the test lights.'); say(t, 'a test rat gawks at the test lights.');
    let mine = t.snapshot().mine;
    assert.deepEqual(mine.map(effect => `${effect.name} → ${effect.target}`).sort(), ['Test Mez III → a test mob', 'Test Mez III → a test rat', 'Test Root → a test rat', 'Test Slow → a test mob']);
    assert.equal(say(t, 'Someone else slows down.'), true, 'Another target of the same recent cast is tracked too');
    clock += 1000; say(t, 'Your Test Slow spell has worn off of a test mob.');
    assert(!t.snapshot().mine.some(effect => effect.name === 'Test Slow' && effect.target === 'a test mob'));
    // A too-short wiki duration is corrected by the real wear-off line, even after the display expired.
    clock += 12000; assert(!t.snapshot().mine.some(effect => effect.target === 'a test mob' && effect.name.startsWith('Test Mez')), 'Wiki 6 s timer expired');
    say(t, 'Your Test Mez III spell has worn off of a test mob.');
    assert(t.learned.get('test mez') >= 13000, 'Learned the real duration');
    say(t, 'You begin casting Test Mez.'); clock += 500; say(t, 'a test bat gawks at the test lights.');
    assert(t.snapshot().mine.find(effect => effect.target === 'a test bat').durationMs >= 13000, 'Learned durations are used next time');
    assert(JSON.parse(memory.get('eye-of-zomm-spell-learned-v1'))['test mez'] >= 13000, 'Learned durations persist');
    say(t, 'You have entered Test Zone.');
    assert.equal(t.snapshot().mine.length, 0, 'Zoning clears your spells on mobs');
    // Lines outside the cast window or with no catalog never match.
    clock += 60000; assert.equal(say(t, 'a test mob slows down.'), false);
    t.setSettings({ enabled:false }); assert.equal(say(t, 'You slow down.'), false, 'Disabled tracking reads nothing');
    assert.deepEqual(normalizeSpellSettings({ buffReminderSeconds:7, level:999 }), { enabled:true, announceHarmful:true, buffReminderSeconds:60, level:125, overlayHarmful:true, overlayBuffs:true, overlayMine:true, overlayCooldowns:true, announceReady:false, announceImmune:true, announceControl:true, overlayTanking:'auto' });
    assert.equal(normalizeSpellSettings({ overlayBuffs:false }).overlayBuffs, false, 'Overlay groups can be turned off');
}

// --- Wiki-vs-game wording and the second template --------------------------------
{
    const smart = parseSpellPage("{{Spellpagesmart|\n| spellname = Test Resist\n| spell_type = Resist Buff\n| duration = 1 hour 12 minutes 24 seconds\n| msg_cast_on_you = You feel resistant from frost.\n| msg_cast_on_other = Someone is resistant to frost.\n| msg_wears_off = Your resist frost fades.\n}}");
    assert.equal(smart.name, 'Test Resist', 'Spellpagesmart pages are read too');
    assert.equal(smart.duration.maxMs, (3600 + 12 * 60 + 24) * 1000, 'Hours, minutes and seconds add up');
    const memo = new Map(), store = { getItem:key => memo.get(key) ?? null, setItem:(key, value) => memo.set(key, value) };
    const t = new SpellTracker({ now:() => clock, storage:store }); t.setCatalog([...spells, smart]);
    say(t, 'You begin casting Test Resist.'); clock += 2000;
    assert.equal(say(t, 'Your Test Bracer (Exaltation) feels alive with frost.'), false, 'Item proc lines are never learned');
    assert.equal(say(t, 'You feel resistant to frost.'), true, 'Close wording after your own cast is accepted');
    assert.equal(t.snapshot().buffs[0].name, 'Test Resist');
    clock += 5000; assert.equal(say(t, 'Your frost resistance fades.'), true, 'A differently worded fade matches by its words');
    assert.equal(t.snapshot().buffs.length, 0);
    const saved = JSON.parse(memo.get('eye-of-zomm-spell-messages-v1'));
    assert.equal(saved.you['you feel resistant to frost'], 'Test Resist'); assert.equal(saved.off['your frost resistance fades'], 'Test Resist');
    // Learned wording works later without a cast, and survives a restart.
    const again = new SpellTracker({ now:() => clock, storage:store }); again.setCatalog([...spells, smart]);
    clock += 60000; assert.equal(say(again, 'You feel resistant to frost.'), true);
    assert.equal(say(again, 'Your frost resistance fades.'), true);
    // Unrelated "fades" lines with no matching effect are ignored.
    assert.equal(say(again, 'Your aura of nothing fades.'), false);
    // Without a recent cast, only wording whose every word matches is accepted;
    // partly similar lines are not guessed.
    const fresh = new SpellTracker({ now:() => clock }); fresh.setCatalog([...spells, smart]);
    assert.equal(say(fresh, 'You feel resistant to frost.'), true);
    assert.equal(say(fresh, 'You feel resistant to ice.'), false);
}

// --- Session stats -----------------------------------------------------------------
{
    let now = 0; const stats = new SessionStats({ now:() => now });
    stats.consume('[x] You have gained a level! Welcome to level 48!', now);
    for (let i = 0; i < 10; i += 1) { now += 60000; stats.consume('[x] You gain experience! (2.5%)', now); stats.consume('[x] You have slain a test mob!', now);
        stats.consume('[x] You receive 1 platinum, 2 gold, 3 silver and 4 copper from the corpse.', now); }
    stats.consume("[x] Bob tells you, 'hello <there>'", now);
    stats.consume('[x] --You have looted a Test Gem from a test mob\'s corpse.--', now);
    const snap = stats.snapshot(now);
    const hours = 540000 / 3600000; // first event at 1 min, now at 10 min
    assert.equal(snap.xpPerHour, Math.round(25 / hours * 10) / 10);
    assert.equal(snap.toLevelKnown, true); assert.equal(snap.toLevelMinutes, Math.round(75 / (25 / hours) * 60));
    assert.equal(snap.killsPerHour, Math.round(10 / hours)); assert.equal(snap.coinPerHour, Math.round(12340 / hours));
    assert.deepEqual([snap.lastTell.from, snap.lastTell.text], ['Bob', 'hello <there>']);
    assert.equal(snap.lastLoot.item, 'Test Gem');
    assert.equal(coinValue('3 gold and 5 copper'), 305);
}

// --- Board boundary and rendering --------------------------------------------------
{
    const board = boardSnapshot({ session:{ spells:{ catalog:{ count:3 }, harmful:[{ id:'1', name:'<b>', target:'You', remainingMs:5000, durationMs:9000, estimated:true, fresh:true, message:'secret' }],
        buffs:Array.from({ length:30 }, (_, i) => ({ id:`b${i}`, name:`Buff ${i}`, target:'You', remainingMs:1000 * i, durationMs:60000 })), mine:[] },
        stats:{ active:true, xpPerHour:6.8, toLevelMinutes:626, toLevelKnown:true, killsPerHour:14, coinPerHour:25974, lastTell:{ from:'Bob', text:'hi', at:4 } } } });
    assert.equal(board.onYou.buffs.length, 30, 'Lists are bounded');
    assert(!('message' in board.onYou.harmful[0]), 'Internal match text never reaches the board');
    assert.equal(board.spellsReady, true); assert.equal(board.lastTell.from, 'Bob'); assert.equal(board.stats.coinPerHour, 25974);
    const row = effectRow(board.onYou.harmful[0], 'harmful');
    assert(row.includes('&lt;b&gt;') && row.includes('fresh') && row.includes('~</span>0:05'));
    assert.match(effectList(board.onYou.buffs, 'buff', 0, 3), /\+26 more/, 'Expired rows are skipped and the rest summarized');
    assert.match(statsList(board.stats), /XP \/ hour<\/dt><dd>6.8%.*To level<\/dt><dd>10h\+.*25p/);
    assert.equal(statsList({ active:false }), '');
    const sorted = effectList([{ id:'a', name:'Long', remainingMs:900000, durationMs:960000 }, { id:'b', name:'Short', remainingMs:30000, durationMs:960000 }, { id:'c', name:'Mid', remainingMs:300000, durationMs:960000 }], 'buff');
    assert.deepEqual([...sorted.matchAll(/class="name">(\w+)</g)].map(match => match[1]), ['Short', 'Mid', 'Long'], 'Least time left is on top');
}

// --- Catalog download (fake wiki) ----------------------------------------------------
{
    const requests = [], files = new Map();
    const store = new SpellCatalogStore({ pause:0, now:() => 10 * 86400000, filePath:'/spells.json',
        readJson:async path => files.get(path) ?? null, writeJson:async (path, value) => files.set(path, value),
        request:async params => {
            requests.push(params);
            if (params.list === 'embeddedin') return params.eicontinue ? { query:{ embeddedin:[{ pageid:3 }] } } : { query:{ embeddedin:[{ pageid:1 }, { pageid:2 }] }, continue:{ eicontinue:'0|3', continue:'-||' } };
            return { query:{ pages:params.pageids.split('|').map(id => ({ pageid:Number(id), title:`Page ${id}`, revisions:[{ slots:{ main:{ content:pages[Number(id) - 1] } } }] })) } };
        } });
    assert.equal((await store.status()).stale, true);
    const status = await store.refresh();
    assert.equal(status.count, 3); assert.equal(status.stale, false);
    assert.equal(requests[0].eititle, 'Template:Spellpage'); assert.equal(requests[1].eicontinue, '0|3', 'Follows continuation');
    assert(requests.some(item => item.eititle === 'Template:Spellpagesmart'), 'Both spell templates are listed');
    assert.equal(requests.filter(item => item.prop === 'revisions').length, 1, 'Pages are fetched in batches');
    assert.equal(files.get('/spells.json').spells[0].name, 'Test Slow');
    assert(requests.every(item => !('token' in item) && !item.action?.startsWith('edit')), 'Read-only queries');
    const failing = new SpellCatalogStore({ pause:0, filePath:'/x', readJson:async () => null, writeJson:async () => {}, request:async () => ({ query:{ embeddedin:[] } }) });
    await assert.rejects(failing.refresh(), /no spell pages/);
    assert.match((await failing.status()).error, /no spell pages/);
    assert.match(catalogLine({ count:3, fetchedAt:0 }, 86400000 * 2), /3 spells from the EQL wiki · updated 2 days ago/);
    assert.match(catalogLine({ refreshing:true }), /Downloading/);
}

// --- Permanent buffs, instant-spell wording, Quick Buff (synthetic) ---------
{
    const smart = (name, type, duration, you, off) => `{{Spellpagesmart|\n| spellname = ${name}\n| spell_type = ${type}\n| duration = ${duration}\n| msg_cast_on_you = ${you}\n| msg_wears_off = ${off}\n}}`;
    const list = [
        smart('Glowhand', 'Beneficial', 'Permanent', 'Your palm begins to glow.', 'Your palm dims.'),
        smart('Frost Jab', 'Detrimental', 'Instant', 'You feel a sudden chill.', ''),
        smart('Lingering Chill', 'Detrimental', '2 minutes', 'You feel a sudden chill.', 'The chill leaves you.'),
        smart('Bark Coat', 'Beneficial', '27 minutes', 'Your skin turns to bark.', 'Your skin softens.'),
        smart('Run Fast Now', 'Beneficial', '10 minutes', 'Your feet feel light.', 'Your feet feel heavy.')
    ].map(page => parseSpellPage(page));
    assert.equal(list[0].open, true, '"Permanent" is kept as an open-ended buff');
    const index = buildSpellIndex(list);
    assert(index.byName.has('glowhand') && !index.byName.has('frost jab'), 'Instant spells are not timed');
    assert(index.instantYou.has('you feel a sudden chill'), 'Their message is remembered as unreliable');
    assert.equal(index.bySquash.get('runfastnow')?.name, 'Run Fast Now', 'Names match without spaces');

    let now = 1000;
    const tracker = new SpellTracker({ now:() => now }); tracker.setCatalog(list);
    tracker.consume('You feel a sudden chill.', now);
    assert.equal(tracker.snapshot(now).harmful.length, 0, 'A message an instant nuke also uses does not start a timer by itself');
    tracker.consume('Wiz00 begins casting Lingering Chill.', now); tracker.consume('You feel a sudden chill.', now += 500);
    assert.equal(tracker.snapshot(now).harmful[0]?.name, 'Lingering Chill', 'A matching cast makes it reliable');

    tracker.consume('You begin casting Glowhand.', now); tracker.consume('Your palm begins to glow.', now += 3000);
    const glow = tracker.snapshot(now).buffs.find(effect => effect.name === 'Glowhand');
    assert(glow?.open, 'Permanent buff shows as on');
    tracker.consume('Your palm dims.', now += 600000);
    assert(!tracker.snapshot(now).buffs.some(effect => effect.name === 'Glowhand'), 'Its wear-off line ends it');
    tracker.consume('Your palm begins to glow.', now += 1000);
    const learned = tracker.snapshot(now).buffs.find(effect => effect.name === 'Glowhand');
    assert(!learned.open && learned.durationMs >= 600000, 'The real length is learned and counts down next time');

    tracker.consume('You activate Quick Buff.', now += 1000); tracker.consume('Your skin turns to bark.', now += 2000);
    const bark = tracker.snapshot(now).buffs.find(effect => effect.name === 'Bark Coat');
    assert.equal(bark.estimated, false, 'Quick Buff landings count as your own casts');

    const missing = tracker.unrecognized(['[Thu Dec 10 09:00:00 2026] You feel woozy.', '[Thu Dec 10 09:00:01 2026] You feel woozy.', 'You feel a sudden chill.', 'You slash a gnoll for 20 points of damage.', 'Your target is too far away, get closer!']);
    assert.deepEqual(missing, [{ line:'You feel woozy.', count:2 }], 'Only unknown spell-like lines are listed, with counts');
    assert.match(renderLogCheck({ lines:5, triggers:[], spellLines:[{ line:'You feel <woozy>.', count:2 }] }), /don't recognize[\s\S]*You feel &lt;woozy&gt;\.[\s\S]*×2/);

    const html = renderCombatSections({ spells:{ enabled:true, settings:{ overlayHarmful:true, overlayBuffs:false, overlayMine:true },
        harmful:[{ name:'Lingering Chill', remainingMs:60000, durationMs:120000 }], buffs:[{ name:'Hidden', kind:'buff', remainingMs:5000, durationMs:9000 }],
        mine:[{ name:'Mesmerize', kind:'mez', target:'a <gnoll>', remainingMs:9000, durationMs:24000 }, { name:'Charm', kind:'charm', target:'a gnoll pup', remainingMs:1, durationMs:0, open:true }] } }, 0);
    assert(html.includes('Lingering Chill') && !html.includes('Hidden'), 'Groups follow their checkboxes');
    assert(html.includes('a &lt;gnoll&gt;') && /a gnoll pup <small>Charm · charm<\/small><\/span><span class="timer-value">on/.test(html), 'Escaped, permanent shows on');
    assert(html.indexOf('Mesmerize') < html.indexOf('Charm ·'), 'Least time left first');
    // DoT with no landing line starts at its first tick; kills clear timers but keep mez.
    const dots = parseSpellPage(smart('Bug Swarm', 'Detrimental', '1 minute', 'You are stung.', 'The bugs leave.'));
    const mez = parseSpellPage(smart('Entrancing Glow', 'Detrimental', '24 seconds', 'You see lights.', 'The lights fade.'));
    const resist = parseSpellPage(smart('Frost Guard', 'Resist Buff', '36 minutes', 'You feel resistant from cold.', 'Your cold resistance fades.'));
    const t2 = new SpellTracker({ now:() => now }); t2.setCatalog([dots, mez, resist]);
    t2.consume('You begin casting Bug Swarm.', now);
    t2.consume('A gnoll has taken 200 damage from your Bug Swarm.', now += 6000);
    const swarm = t2.snapshot(now).mine.find(effect => effect.name === 'Bug Swarm');
    assert(swarm && swarm.remainingMs <= 54000 && swarm.estimated === false, 'DoT timer starts from the cast');
    t2.effects.set('mine:entrancing glow:a gnoll', { key:'mine:entrancing glow:a gnoll', id:'m', group:'mine', name:'Entrancing Glow', spell:'Entrancing Glow', target:'a gnoll', startedAt:now, endsAt:now + 20000, durationMs:24000, alternatives:[] });
    t2.consume('A gnoll has been slain by Pet00!', now += 1000);
    assert.deepEqual(t2.snapshot(now).mine.map(effect => effect.name), ['Entrancing Glow'], 'DoT cleared on death; mez kept (could be a same-named add)');
    t2.consume('You feel resistant to cold.', now += 1000);
    assert.equal(t2.snapshot(now).buffs[0]?.name, 'Frost Guard', 'Same words with different glue still match');

    assert.equal(renderCombatSections({ spells:{ enabled:false, harmful:[{ name:'x', remainingMs:1 }] } }), '');
}

// --- Fight tracker: charmed pet is never the target (synthetic) -------------
{
    const fight = new FightTracker(); fight.setCharacter('Tester');
    let at = 0;
    const step = (text, event) => { at += 1000; fight.consumeText(`[x] ${text}`, at); fight.consumeEvent(event, at); };
    step('You begin casting Allure.');
    step('a gnoll pup has been charmed.');
    assert.equal(fight.petName(), 'a gnoll pup');
    step('A gnoll pup told you, \'Attacking a gnoll pup Master.\'');
    assert.equal(fight.target(at), 'a gnoll pup', 'Pet attacking a same-named mob names the mob');
    step('', { type:'combatant-damage', actor:'a gnoll pup', target:'a gnoll scout', amount:100 });
    assert.equal(fight.target(at), 'a gnoll pup', 'The pet only names the fight until you act');
    step('', { type:'damage', victim:'a gnoll archer', amount:5, kind:'damage-shield' });
    assert.equal(fight.target(at), 'a gnoll pup', 'Damage shield hits on attackers are not your target');
    step('', { type:'damage', victim:'a gnoll guard', amount:50, kind:'melee', skill:'slash' });
    assert.equal(fight.target(at), 'a gnoll guard', 'Your own target wins');
    step('', { type:'combatant-damage', actor:'a gnoll pup', target:'a gnoll scout', amount:100 });
    assert.equal(fight.target(at), 'a gnoll guard', 'The pet does not steal focus while you are hitting');
    step('', { type:'combatant-damage', actor:'a gnoll archer', target:'a gnoll pup', amount:30 });
    assert.equal(fight.snapshot(at).pet, 'a gnoll pup');
    step('You cleave a gnoll archer for 9 points of damage.', { type:'damage', victim:'a gnoll archer', amount:9, kind:'melee', skill:'cleave' });
    step('You slash a gnoll archer for 9 points of damage. (Riposte)', { type:'damage', victim:'a gnoll archer', amount:9, kind:'melee', skill:'slash' });
    assert.equal(fight.target(at), 'a gnoll guard', 'Cleave splash and ripostes do not move your target');
    const snap2 = fight.snapshot(at);
    assert.deepEqual([snap2.fight.you, snap2.fight.pet], [73, 200], 'Pet damage is split out; all your damage counts');
    assert.equal(snap2.fight.totalDps, Math.round(273 / snap2.fight.seconds));
    step('Your Allure spell has worn off of a gnoll pup.');
    assert.equal(fight.petName(), '', 'Charm break forgets the pet');
    step('', { type:'taken', attacker:'a gnoll pup', amount:20 });
    step('', { type:'kill', victim:'a gnoll guard' });
    assert.equal(fight.target(at), '', 'Kill ends the fight');
    at += 20000; step('', { type:'taken', attacker:'a gnoll pup', amount:20 });
    assert.equal(fight.target(at), 'a gnoll pup', 'After the charm breaks the old pet is a valid target');
    const seq = fight.sequence; step('', { type:'taken', attacker:'a gnoll pup', amount:20 });
    assert.equal(fight.sequence, seq, 'Same target keeps the same focus');
}

// Death by a DoT logs only "You died.": buffs and debuffs on you clear.
{
    let now = 0;
    const t = new SpellTracker({ now:() => now });
    t.setCatalog([parseSpellPage(`{{Spellpage|\n| spellname = Glow\n| spell_type = Beneficial\n| duration = 30 minutes\n| msg_cast_on_you = You glow.\n| msg_wears_off = Your glow fades.\n}}`)]);
    t.consume('You glow.', now);
    assert.equal(t.snapshot(now).buffs.length, 1);
    t.consume('You died.', now += 1000);
    assert.equal(t.snapshot(now).buffs.length, 0, '"You died." clears buffs');
}

// A long DoT ticking on you (or an old DoT from your now-charmed pet) neither
// starts nor holds a fight; DPS is timed from first to last damage dealt.
{
    const fight = new FightTracker(); fight.setCharacter('Tester');
    let at = 0;
    const step = (text, event) => { at += 1000; fight.consumeText(`[x] ${text}`, at); fight.consumeEvent(event, at); };
    step('a gnoll pup has been charmed.');
    for (let i = 0; i < 30; i += 1) step('', { type:'taken', attacker:'a gnoll scout', amount:1, kind:'dot' });
    step('', { type:'taken', attacker:'a gnoll pup', amount:1, kind:'melee' });
    assert.equal(fight.target(at), '', 'DoT ticks and the pet do not make a fight');
    step('', { type:'taken', attacker:'a gnoll guard', amount:10, kind:'melee' });
    at += 4000;
    step('', { type:'damage', victim:'a gnoll guard', amount:100, kind:'melee' });
    step('', { type:'combatant-damage', actor:'a gnoll pup', target:'a gnoll guard', amount:100, kind:'melee' });
    step('', { type:'damage', victim:'a gnoll guard', amount:100, kind:'melee' });
    const snap = fight.snapshot(at).fight;
    assert.deepEqual([snap.target, snap.seconds, snap.totalDps], ['a gnoll guard', 2, 150], 'Timed from first to last damage, not from the first hit taken');
}

// Starting the app while a mob is already charmed: earlier lines name the pet
// without starting a fight, so its damage counts straight away.
{
    const fight = new FightTracker(); fight.setCharacter('Tester');
    fight.learnPet('[x] a gnoll pup has been charmed.', 1000);
    fight.learnPet("[x] A gnoll pup told you, 'Attacking a gnoll guard Master.'", 2000);
    assert.equal(fight.petName().toLowerCase(), 'a gnoll pup');
    assert.equal(fight.fight, null, 'Old lines never start a fight');
    fight.consumeText('[x] You have entered an area where levitation effects do not function.', 3000);
    assert.equal(fight.petName().toLowerCase(), 'a gnoll pup', 'An area rule notice is not a zone change');
    fight.consumeEvent({ type:'combatant-damage', actor:'A gnoll pup', target:'a gnoll guard', amount:100, kind:'melee' }, 4000);
    assert.equal(fight.snapshot(4000).fight.petDps, 100);
    fight.setCharacter('Other');
    assert.equal(fight.petName(), '', 'Another character does not inherit the pet');
    // The session looks further back once, and a live pet always wins.
    const session = createOverlaySession({ getSession:() => ({}), storage:null, now:() => 5000, setInterval:() => 1, clearInterval() {} });
    session.consume(null, { live:false, character:'Tester', text:'[x] You begin casting Allure.', at:1000 });
    assert.equal(session.fightPet(), '');
    assert.equal(session.learnPetFrom('[Tue Dec 01 10:00:00 2026] a gnoll pup has been charmed.\r\n'), 'a gnoll pup');
    assert.equal(session.learnPetFrom('[Tue Dec 01 10:00:00 2026] a bat has been charmed.'), 'a gnoll pup');
    session.consume(null, { live:false, character:'Tester', text:'[x] You have entered Test Zone.', at:2000 });
    assert.equal(session.fightPet(), '');
    session.dispose();
}

// The Parse header adds the pet's row to your own DPS.
{
    const view = { scope:'live', name:'a gnoll guard', character:'Tester', metrics:{ dps:80 }, combatants:[{ name:'Tester', dps:80 }, { name:'A gnoll pup', dps:150 }] };
    assert.deepEqual(petTotals(view, 'a gnoll pup'), { pet:150, total:230 });
    assert.equal(petTotals(view, ''), null);
    assert.equal(petTotals({ ...view, name:'A gnoll pup' }, 'a gnoll pup'), null, 'Same-named enemy: pet damage cannot be separated');
    assert.equal(petTotals({ ...view, combatants:[{ name:'Tester', dps:230, combined:true }] }, 'a gnoll pup'), null);
}
// Spell timer rows keep the timer grid: no other overlay stylesheet may claim their class.
assert.doesNotMatch(readFileSync(new URL('../app/planning.css', import.meta.url), 'utf8'), /\.spell-timer-row/);
assert.match(renderCombatSections({ spells:{ settings:{}, mine:[{ name:'Slow', kind:'slow', target:'a gnoll', remainingMs:9000, durationMs:9000 }] } }), /timer-row spell-timer-row/);

console.log('Spell timers: wiki parsing, durations, shared messages, harmful/buff/mine tracking, learning, stats, board boundary and catalog download, permanent/instant/Quick Buff handling, overlay groups and the fight tracker passed.');
