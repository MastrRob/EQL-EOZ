import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ClassTracker, CLASS_CODES } from '../app/class-tracker.js';
import { DefenseTracker } from '../app/defense-tracker.js';
import { FightTracker } from '../app/fight-tracker.js';
import { SpellTracker } from '../app/spell-tracker.js';
import { gameCatalogSpells } from '../app/spell-catalog-core.js';
import { combatSections, tanking, classLabel, petBar } from '../app/combat-sections.js';
import { renderClassBar, renderCombatSections, sideOf } from '../app/overlay.js';
import { boardColumns } from '../app/alert-board.js';
import { createOverlaySession } from '../app/overlay-session.js';
const require = createRequire(import.meta.url);
const { spellKind, classMask, CLASS_NAMES } = require('../desktop/game-spells.cjs');
const { boardSnapshot } = require('../desktop/alert-board-host.cjs');
const { PREFERENCE_KEYS } = require('../desktop/profile-preferences.cjs');
if (PREFERENCE_KEYS) assert([...PREFERENCE_KEYS].includes('eye-of-zomm-classes-v1'));

// ---- what a spell does comes from its effects, for every class. Made-up spells.
const spell = (name, classes, slots, more = {}) => ({ name, beneficial:false, durationFormula:11, durationTicks:10, manaNum:50, castMs:2500, reuseMs:0, targetType:5,
    levels:Object.fromEntries(classes.map(item => [item, 10])), slots:slots.map(([spa, base], index) => [index + 1, spa, base, 0, 100, 0]), ...more });
for (const cls of CLASS_NAMES) assert.equal(classMask(spell('x', [cls], [])), 1 << CLASS_NAMES.indexOf(cls), cls);
const kinds = [['mez', [[31, 1]]], ['charm', [[22, 1]]], ['slow', [[11, 60]]], ['root', [[99, -100]]], ['stun', [[21, 1]]], ['fear', [[23, 1]]], ['lull', [[18, 1]]], ['dot', [[0, -20]]], ['snare', [[3, -40]]], ['debuff', [[1, -10]]]];
for (const [kind, slots] of kinds) assert.equal(spellKind(spell('Glorb', ['Shaman'], slots)), kind);
const good = { beneficial:true };
assert.equal(spellKind(spell('Soft Mend', ['Cleric'], [[100, 40]], { ...good, durationTicks:4 })), 'heal');
assert.equal(spellKind(spell('Slow Mend', ['Druid'], [[0, 5]], { ...good, durationTicks:200 })), 'buff', 'Long regeneration is a buff');
assert.equal(spellKind(spell('Hum of Glorb', ['Bard'], [[0, 5]], { ...good, durationTicks:2 })), 'song');
assert.equal(spellKind(spell('Iron Glorb Discipline', ['Warrior'], [[168, -20]], { ...good, manaNum:0, castMs:0 })), 'discipline');
assert.equal(spellKind(spell('Call Glorb', ['Magician'], [[33, 1]], good)), 'pet');

// ---- which classes you are playing
const names = CLASS_CODES.map((code, index) => [`Only ${code}`, 1 << index]).concat(CLASS_CODES.map((code, index) => [`Also ${code}`, 1 << index]), [['Shared', 0b1010]]);
const store = () => { const data = new Map(); return { getItem:key => data.get(key) ?? null, setItem:(key, value) => data.set(key, value) }; };
const tracker = storage => { const value = new ClassTracker({ storage }); value.setSpellNames(names); value.setCharacter('Tester'); return value; };
{
    const storage = store(), t = tracker(storage);
    assert.equal(classLabel(t.snapshot()), 'Set classes');
    assert(!t.consume('[x] You have finished memorizing Shared.', 1), 'A shared spell proves nothing');
    assert(t.consume('[x] You have finished memorizing Only DRU.', 2));
    assert.equal(classLabel(t.snapshot()), 'DRU · ?');
    assert(!t.consume('[x] You begin casting Only WIZ.', 3), 'One cast may be an item');
    assert(!t.consume('[x] You begin casting Only WIZ III.', 4), 'The same item again proves nothing');
    assert(t.consume('[x] You begin casting Also WIZ.', 5));
    assert(t.consume('[x] [54 WAR/DRU/ENC] Tester (Iksar)  ZONE: Test Zone 12 (testzone)', 6));
    assert.deepEqual(t.snapshot(), { classes:['WAR', 'DRU', 'ENC'], race:'Iksar', complete:true, source:'who' });
    assert(!t.consume('[x] [54 CLR/MNK/ENC] Someone (Troll)  ZONE: Test Zone 12 (testzone)', 7), 'Another player');
    assert(!t.consume('[x] You have finished memorizing Only ENC II.', 8));
    // A switch: the new class is certain, the others are dropped until confirmed.
    assert(t.consume('[x] You have finished memorizing Only NEC.', 9));
    assert.deepEqual([t.snapshot().classes, t.snapshot().complete], [['NEC'], false]);
    t.consume('[x] You have finished memorizing Only CLR.', 10); t.consume('[x] You have finished memorizing Only BRD.', 11);
    assert.deepEqual([t.snapshot().classes, t.snapshot().complete], [['NEC', 'CLR', 'BRD'], true]);
    assert.deepEqual(tracker(storage).snapshot().classes, ['NEC', 'CLR', 'BRD'], 'Remembered per character');
    assert(t.set(['MNK', 'ROG', 'BER'], { source:'picked', at:20 })); assert(!t.consume('[x] You have finished memorizing Only NEC.', 15), 'Older lines do not undo your choice');
    assert(!t.set(['XYZ'])); 
}
{   // Pure melee, from attacks only one class has; and every class can be detected by its spells.
    const t = tracker();
    for (const [index, verb] of ['backstab', 'frenzy on', 'flying kick'].entries()) for (const minute of [0, 2]) t.consume(`[x] You ${verb} a gnoll for 20 points of damage.`, 1000 + index * 1000000 + minute * 60000);
    assert.deepEqual(t.snapshot().classes, ['ROG', 'BER', 'MNK']);
    for (const code of CLASS_CODES) { const one = tracker(); one.consume(`[x] You have finished memorizing Only ${code}.`, 1); assert.deepEqual(one.snapshot().classes, [code]); }
}

{   // Startup reads the newest lines first; an earlier /who still completes them.
    const t = tracker(); t.consume('[x] You have finished memorizing Only ENC.', 900);
    const lines = [['[x] [54 WAR/DRU/ENC] Tester (Iksar)  ZONE: Test Zone 12 (testzone)', 500], ['[x] You have finished memorizing Only ENC.', 900]];
    assert(t.learnFrom(lines)); assert.deepEqual([t.snapshot().classes, t.snapshot().complete], [['WAR', 'DRU', 'ENC'], true]);
    t.set(['CLR', 'MNK', 'BRD'], { source:'picked', at:1000 }); assert(!t.learnFrom(lines), 'Your newer choice stays');
    const moved = tracker(); assert(moved.learnFrom([...lines, ['[x] You have finished memorizing Only NEC.', 950]])); assert.deepEqual(moved.snapshot().classes, ['NEC']);
}

// ---- pets of any class
{
    let at = 1000; const f = new FightTracker({ now:() => at }); f.setCharacter('Tester');
    f.consumeText("[x] Gobanik told you, 'Attacking a gnoll guard Master.'", at);
    assert.deepEqual([f.snapshot(at).petState.kind, f.snapshot(at).petState.status], ['summoned', 'active']);
    f.consumeText('[x] Gobanik has been slain by a gnoll guard!', at += 1000);
    assert.equal(f.snapshot(at).petState.status, 'died'); assert.equal(f.petName(), '');
    assert.equal(f.snapshot(at + 60000).petState, null, 'The warning goes away');
    f.consumeEvent({ type:'combatant-damage', actor:'Tester`s warder', target:'a gnoll', amount:9, kind:'melee' }, at);
    assert.equal(f.petName(), 'Tester`s warder');
    f.consumeText('[x] You begin casting Glorb Charm.', at); f.consumeText('[x] a gnoll pup has been charmed.', at);
    f.consumeText('[x] A gnoll pup has been slain by a gnoll pup!', at); assert.equal(f.petName(), 'a gnoll pup', 'Same names: the log cannot tell which one died');
    f.consumeText('[x] Your Glorb Charm spell has worn off of a gnoll pup.', at += 5000);
    assert.equal(f.snapshot(at).petState.status, 'broke');
    assert.equal(petBar(f.snapshot(at).petState).name, 'Charm broke!');
}

// ---- tanking
{
    let at = 100000; const d = new DefenseTracker({ now:() => at });
    for (const line of ['misses!', 'YOU dodge!', 'YOU parry!', 'misses! (Riposte)', 'YOUR magical skin absorbs the blow!']) d.consumeText(`[x] A gnoll tries to hit YOU, but ${line}`, at);
    for (let i = 0; i < 5; i += 1) d.consumeEvent({ type:'taken', amount:60, kind:'melee' }, at += 2000);
    d.consumeText('[x] You assume a defensive stance.', at);
    assert.deepEqual(d.snapshot(at), { stance:'defensive', swings:10, takenPerSecond:30, missedPercent:20, avoidedPercent:30 });
    assert(tanking(d.snapshot(at))); assert.equal(tanking(d.snapshot(at), { hasPet:true }), null); assert(tanking(d.snapshot(at), { hasPet:true, mode:'always' }));
    assert.equal(d.snapshot(at + 60000).swings, 0);
}

// ---- sections, disciplines, startup buffs, spoken warnings
const entry = (i, n, k, more = {}) => ({ i, n, k, b:0, f:11, t:10, y:`You feel ${n.toLowerCase()} strongly.`, o:` looks ${n.toLowerCase()}.`, w:`The ${n.toLowerCase()} fades.`, p:1, r:10, c:1, ...more });
const catalog = [entry(1, 'Glimmertrance', 'mez', { t:5 }), entry(2, 'Mudfeet', 'slow'), entry(3, 'Ironhide Discipline', 'discipline', { b:1, t:3, u:600 }), entry(4, 'Trill', 'song', { b:1, t:2 }), entry(5, 'Slowmend', 'heal', { b:1, t:4 }), entry(6, 'Barkskin', 'buff', { b:1, t:300 })];
{
    const start = Date.parse('Tue Dec 01 10:00:00 2026'); let at = start;
    const t = new SpellTracker({ now:() => at }); t.setCatalog(gameCatalogSpells(catalog), { source:'game' });
    for (const [name, target] of [['Glimmertrance', 'A gnoll'], ['Mudfeet', 'A gnoll guard']]) { t.consume(`[x] You begin casting ${name}.`, at); t.consume(`[x] ${target} looks ${name.toLowerCase()}.`, at += 1000); }
    for (const name of ['Ironhide Discipline', 'Trill', 'Slowmend', 'Barkskin']) t.consume(`[x] You feel ${name.toLowerCase()} strongly.`, at);
    const view = combatSections({ spells:t.snapshot(at), fight:{ fight:{ target:'a gnoll guard' } } });
    assert.deepEqual(view.sections.map(section => [section.id, section.rows[0].name]), [['control', 'A gnoll'], ['debuffs', 'Mudfeet'], ['healing', 'Slowmend'], ['songs', 'Trill'], ['disciplines', 'Ironhide']]);
    assert.equal(view.sections[1].side, 'A gnoll guard'); assert.equal(view.buffs.count, 1);
    t.drainCues(); t.snapshot(at += 19000);
    assert(t.drainCues().some(cue => /Glimmertrance breaking on A gnoll/.test(cue.text)), 'Says a mez is about to break');
    assert.equal(combatSections({ spells:t.snapshot(at) }).sections.find(section => section.id === 'disciplines').rows[0].note, 'ready in');
    t.setSettings({ announceControl:false });
    // Started later: the long buff is still on, the short ones are over, nothing is spoken.
    const later = new SpellTracker({ now:() => start + 300000 }); later.setCatalog(gameCatalogSpells(catalog), { source:'game' });
    later.prime(['[Tue Dec 01 10:00:00 2026] You feel barkskin strongly.', '[Tue Dec 01 10:00:00 2026] You feel trill strongly.']);
    assert.deepEqual([later.snapshot().buffs.map(item => item.name), later.drainCues().length, later.snapshot().primed], [['Barkskin'], 0, true]);
    // The board draws the same groups from its bounded copy.
    const board = boardSnapshot({ session:{ spells:later.snapshot(), classes:{ classes:['WAR'], complete:false }, fight:{ petState:{ name:'Gobanik', kind:'summoned', status:'died', forMs:1000 } } } });
    const columns = boardColumns(board);
    assert.equal(columns.you[0].rows[0].name, 'Barkskin'); assert.equal(columns.pet.name, 'Your pet died'); assert(columns.buffsKnown);
}
// ---- picker, sides, session
assert.match(renderClassBar({ classes:['WAR'], complete:false }), /is-unsure[\s\S]*WAR · \?/);
assert.equal((renderClassBar({ classes:[] }, ['CLR']).match(/data-class-choice/g) || []).length, 16);
assert.match(renderCombatSections({ fight:{ petState:{ name:'<b>', kind:'charmed', status:'active', forMs:0 } } }), /&lt;b&gt;/);
const view = { character:'Tester', petName:'a gnoll pup', foe:'Lord Glorb', name:'Lord Glorb' };
assert.deepEqual(['Tester', 'A gnoll pup', 'Friend', 'a gnoll', 'Lord Glorb'].map(name => sideOf(view, name)), [0, 0, 0, 1, 1]);
assert.equal(sideOf({ ...view, attackers:['Fangglorb'] }, 'Fangglorb'), 1, 'A named mob that hit you');
{
    const seen = [], session = createOverlaySession({ getSession:() => ({}), storage:null, now:() => Date.parse('Tue Dec 01 10:05:00 2026'), setInterval:() => 1, clearInterval() {}, onClasses:(next, before) => seen.push([before.classes.join(), next.classes.join()]) });
    session.setSpellNames(names); session.setSpellCatalog(gameCatalogSpells(catalog), { source:'game' });
    session.consume(null, { live:false, character:'Tester', text:'[x] hello', at:0 });
    session.prime('[Tue Dec 01 10:00:00 2026] You have finished memorizing Only SHM.\r\n[Tue Dec 01 10:01:00 2026] You feel barkskin strongly.\r\n[Tue Dec 01 10:02:00 2026] a gnoll pup has been charmed.');
    assert.equal(session.getSpells().buffs.length, 1); assert.equal(session.fightPet(), 'a gnoll pup');
    session.chooseClasses(['PAL', 'SHD', 'RNG']);
    assert.deepEqual(seen, [['', 'SHM'], ['SHM', 'PAL,SHD,RNG']]);
    session.dispose();
}
console.log('All classes: spell kinds, class detection and switches, pets, tanking, disciplines, startup buffs, sections, picker and board passed.');
