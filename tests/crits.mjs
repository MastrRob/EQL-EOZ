// The Crits window: what counts as a big one, records, pet crits, history. Every log line here is made up.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CritTracker, parseHit, renderCrits } from '../app/crit-tracker.js';
const { CritHistory } = createRequire(import.meta.url)('../desktop/crit-history.cjs');
const line = text => `[Mon Jan 05 10:00:00 2026] ${text}`, slash = (n, tag = '') => `You slash a dummy for ${n} points of damage.${tag}`, C = ' (Critical)';
assert.equal(parseHit(slash(10)).crit, false); assert.equal(parseHit(slash(10, ' (Riposte)')).crit, false); assert.equal(parseHit(slash(10, ' (Critical Flurry)')).crit, true);
assert.equal(parseHit('You say, hello'), null); assert.equal(parseHit('Someone slashes a dummy for 9 points of damage. (Critical)'), null);

const store = new Map(), storage = { getItem:key => store.get(key) ?? null, setItem:(key, value) => store.set(key, value) };
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crits-')), 'eqlog_Tester_test.txt');
fs.writeFileSync(file, [...Array.from({ length:180 }, () => slash(50)), ...Array.from({ length:20 }, (_, i) => slash(100 + i, C)), 'A stranger slashes a dummy for 999 points of damage. (Critical)'].map(line).join('\r\n'));
const history = await new CritHistory().read(file); fs.rmSync(path.dirname(file), { recursive:true });
assert.equal(history.rows.length, 1); assert.equal(history.rows[0].hits, 200); assert.equal(history.rows[0].crits, 20); assert.equal(history.rows[0].best, 119); assert.equal(history.until, Date.parse('Mon Jan 05 10:00:00 2026'));

const crits = new CritTracker({ now:() => 0, storage }), t0 = history.until + 60000;
// A hit read live before the history arrives is not lost, and one the history already holds is not counted twice.
crits.consume(line(slash(50)), t0 - 1000); crits.consume(line(slash(50)), history.until);
crits.seed({ character:'Tester', ...history }); assert.equal(crits.snapshot().usual.hits, 201); assert.equal(crits.snapshot().usual.crits, 20);
assert.equal(crits.consume(line(slash(50)), t0 + 20000), false); const t = t0 + 20000;
assert.equal(crits.consume(line(slash(101, C)), t), true); assert.equal(crits.snapshot().rows.length, 0, 'an ordinary crit has no row'); assert.deepEqual(crits.snapshot().small.rows, [{ what:'Slash', count:1, total:101 }]);
assert.equal(crits.consume(line(slash(118, C)), t), true); assert.equal(crits.snapshot().rows[0].amount, 118);
assert.equal(crits.consume(line(slash(300, C)), t).record, true); assert.equal(crits.consume(line(slash(300, C)), t), true, 'an equal hit is no record');
// The first crit of a new attack has a row, but is no record.
assert.equal(crits.consume(line('You hit a dummy for 700 points of fire damage by Test Bolt. (Critical)'), t), true); assert.equal(crits.snapshot().rows[0].what, 'Test Bolt');
// Pet crits have their own line and never touch your numbers.
const before = crits.snapshot().fight.hits, isPet = name => name === 'A test wolf';
assert.equal(crits.consume(line('A test wolf bites a dummy for 40 points of damage. (Critical)'), t, { isPet }), true); assert.equal(crits.consume(line('A stranger bites a dummy for 40 points of damage. (Critical)'), t, { isPet }), false);
assert.deepEqual(crits.snapshot().pets, { count:1, total:40, best:40 }); assert.equal(crits.snapshot().fight.hits, before);
crits.set('pets', false); assert.equal(crits.snapshot().pets, null); crits.set('pets', true);
// Every crit has a row by default, newest first, and the big ones stand out. The older view is a setting away.
{ const every = crits.snapshot().all; assert.deepEqual(every.map(row => [row.amount, row.big]), [[700, true], [300, true], [300, true], [118, true], [101, false]]); const shown = renderCrits(crits.snapshot(), { now:t + 1000 }); assert.equal((shown.match(/class="crit-row/g) || []).length, 5); assert(shown.includes('is-big') && !shown.includes('Smaller:') && shown.includes('Pet: 1 crit'));
  assert.equal((renderCrits(crits.snapshot(), { now:t + 600000 }).match(/is-old/g) || []).length, 5, 'older ones fade but stay'); const many = new CritTracker({ now:() => 0 }); for (let i = 0; i < 60; i++) many.consume(line('You kick a dummy for 9 points of damage. (Critical)'), t); assert.equal(many.snapshot().all.length, 40); many.resetFight(); assert.equal(many.snapshot().all.length, 0); }
crits.set('all', false); assert.equal(crits.snapshot().all, undefined);
// Text, both views, escaping, fading.
const text = renderCrits(crits.snapshot(), { now:t + 1000 }); assert(text.includes('New best') && text.includes('Smaller: Slash ×1') && text.includes('Pet: 1 crit') && text.includes('is-new'));
assert(renderCrits(crits.snapshot(), { now:t + 1000, open:true }).includes('Avg crit')); assert.equal((renderCrits(crits.snapshot(), { now:t + 60000 }).match(/class="crit-row/g) || []).length, 1, 'only the last one stays, faded');
assert(renderCrits({ rows:[{ kind:'spell', what:'<b>', who:'"', amount:5, at:0 }] }, { now:1 }).includes('&lt;b&gt;')); assert(renderCrits(null).includes('show here'));
// The next fight starts clean; what is usual stays, also over a new session.
crits.consume(line(slash(50)), t + 60000); assert.equal(crits.snapshot().fight.hits, 1); assert.equal(crits.snapshot().pets, null); assert.equal(crits.snapshot().fight.start, t + 60000);
crits.resetFight(); assert.equal(crits.snapshot().rows.length, 0); assert(crits.snapshot().usual.hits > 200);
// Records outlive the log; another character has its own.
const later = new CritTracker({ now:() => 0, storage }); later.seed({ character:'Tester', until:0, rows:[{ ...history.rows[0] }] });
assert.equal(later.snapshot().table[0].best, 300); assert.equal(later.consume(line(slash(299, C)), 5), true); later.setCharacter('Other'); assert.equal(later.snapshot().table.length, 0);
console.log('Crit sizes, records, pet crits, history and the Crits window passed.');
