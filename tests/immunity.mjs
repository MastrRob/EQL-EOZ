import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { Immunities } from '../app/immunity.js';
import { SpellTracker } from '../app/spell-tracker.js';
import { renderTarget } from '../app/target-panel.js';
const { LogJournal } = createRequire(import.meta.url)('../desktop/log-journal.cjs');
let saved = null; const known = new Immunities({ onChange:rows => { saved = rows; } }), T = 1_800_000_000_000, say = (line, at = T) => known.consume(`[Sun Jan 03 10:00:00 2027] ${line}`, at);
assert.equal(say('This NPC cannot be charmed.'), ''); assert.equal(say('A bog noble resisted your Allure VIII!'), "Can't charm a bog noble"); assert.deepEqual(known.notes('A bog noble'), ['No charm']);
say('This NPC cannot be charmed.', T + 5000); assert.equal(say('A bog noble resisted your Allure VIII!', T + 5000), '', 'not repeated at once');
// An area mez names each mob after its own message.
say('Your target cannot be mesmerized.'); assert.equal(say('Old Croaker resisted your Bright Lights III!'), "Can't mez Old Croaker"); say('Your target cannot be mesmerized (with this spell).'); assert.equal(say('A swamp thing resisted your Dazzle V!'), "Dazzle can't mez a swamp thing");
assert.deepEqual(known.notes('a swamp thing'), ["Dazzle won't mez"]); assert.deepEqual(known.notes('Old Croaker'), ['No mez']);
// An ordinary resist says nothing about immunity, and neither does chat.
assert.equal(say('A mud crab resisted your Allure VIII!'), ''); say("Someone says, 'This NPC cannot be charmed.'"); say('A mud crab resisted your Allure VIII!'); say('Your target is immune to the stun portion of this effect.'); say('A mud crab resisted your Kick!'); assert.deepEqual(known.notes('a mud crab'), []);
say('This NPC cannot be charmed.'); say('A mud crab bites YOU for 5 points of damage.'); say('A mud crab bites YOU for 5 points of damage.'); say('A mud crab resisted your Allure VIII!'); assert.deepEqual(known.notes('a mud crab'), [], 'too far from the message');
assert.equal(say('A bog noble scowls at you, ready to attack -- looks kind of dangerous. (Lvl: 41)', T + 60000), "Can't charm a bog noble"); assert.equal(say('A bog noble scowls at you, ready to attack -- looks kind of dangerous. (Lvl: 41)', T + 61000), '');
assert.deepEqual(new Immunities({ saved }).notes('a bog noble'), ['No charm'], 'kept between sessions'); assert.deepEqual(new Immunities({ saved:[{ name:'x', never:['nope'] }, null, 4] }).notes('x'), []);
say('a bog noble has been charmed.'); assert.deepEqual(known.notes('a bog noble'), [], 'a charm that worked clears it');
// Through the tracker, the overlay and the whole log.
const tracker = new SpellTracker({ now:() => T }); tracker.consume('This NPC cannot be charmed.', T); tracker.consume('A bog noble resisted your Allure VIII!', T); assert.equal(tracker.drainCues()[0].text, "Can't charm a bog noble");
tracker.setSettings({ announceImmune:false }); tracker.consume('This NPC cannot be charmed.', T + 60000); tracker.consume('Bog King resisted your Allure VIII!', T + 60000); assert.equal(tracker.drainCues().length, 0); assert.deepEqual(tracker.immune.notes('Bog King'), ['No charm'], 'still remembered');
const fight = { fight:{ target:'a bog noble', totalDps:1, seconds:1, youDps:1, petDps:0, active:true }, immune:['No charm'] }; assert.match(renderTarget({ fight }), /target-immune"><span>No charm</); assert.doesNotMatch(renderTarget({ fight:{ ...fight, immune:undefined } }), /target-immune/);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'immune-')), file = path.join(folder, 'eqlog_Tester_sample.txt'); fs.writeFileSync(file, ['This NPC cannot be charmed.', 'A bog noble resisted your Allure VIII!'].map(line => `[Sun Jan 03 10:00:00 2027] ${line}\r\n`).join(''));
const found = await new LogJournal().read(file); fs.rmSync(folder, { recursive:true }); assert.deepEqual(found.immune, [{ name:'a bog noble', never:['charm'], spells:{} }]);
console.log('Mobs that cannot be charmed or mezzed passed.');
