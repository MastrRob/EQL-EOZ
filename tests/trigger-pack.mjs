// Trigger packs from GINA and EQLogParser. Every trigger here is made up.
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { convertPattern, groupFits, readTriggerPack, readXml } from '../app/trigger-pack.js';
import { TimerEngine } from '../app/timer-engine.js';
const trigger = (name, text, extra = '') => `<Trigger><Name>${name}</Name><TriggerText>${text}</TriggerText>${extra}</Trigger>`;
const xml = `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE x [<!ENTITY a "b">]><SharedData><TriggerGroups><TriggerGroup><Name>Test &amp; Raid</Name><Triggers>${[
    trigger('Root', '{S} is rooted by {C}.', '<EnableRegex>False</EnableRegex><UseText>True</UseText><DisplayText>${S} rooted</DisplayText><UseTextToVoice>True</UseTextToVoice><TextToVoiceText>root on {S}</TextToVoiceText>'),
    trigger('Mez', '^(?&lt;who&gt;.+) has been mesmerized\\.$', '<EnableRegex>True</EnableRegex><UseText>False</UseText><TimerType>Timer</TimerType><TimerName>Mez ${who}</TimerName><TimerDuration>24</TimerDuration><TimerStartBehavior>StartNewTimer</TimerStartBehavior><UseTimerEnding>True</UseTimerEnding><TimerEndingTime>6</TimerEndingTime><TimerEndingTrigger><UseTextToVoice>True</UseTextToVoice><TextToVoiceText>mez soon</TextToVoiceText></TimerEndingTrigger><TimerEarlyEnders><EarlyEnder><EarlyEndText>is awake.</EarlyEndText><EnableRegex>False</EnableRegex></EarlyEnder></TimerEarlyEnders>'),
    trigger('Root', 'plain text (one)', '<EnableRegex>False</EnableRegex><UseTextToVoice>True</UseTextToVoice><TextToVoiceText>hey</TextToVoiceText>'), trigger('Broken', '(((', '<EnableRegex>True</EnableRegex>'), trigger('Empty', '')].join('')}</Triggers></TriggerGroup></TriggerGroups></SharedData>`;
function zip(name, text, method = 8) {
    const raw = Buffer.from(text), data = method ? zlib.deflateRawSync(raw) : raw, file = Buffer.from(name), local = Buffer.alloc(30), entry = Buffer.alloc(46), end = Buffer.alloc(22);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8); local.writeUInt16LE(file.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(method, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(file.length, 28);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + file.length + data.length, 16);
    return new Uint8Array(Buffer.concat([local, file, data, entry, file, end]));
}
for (const input of [zip('ShareData.xml', xml), zip('ShareData.xml', xml, 0), new TextEncoder().encode(`\uFEFF${xml}`)]) {
    const pack = await readTriggerPack(input, { character:'Tester' });
    assert.equal(pack.source, 'GINA'); assert.deepEqual(pack.triggers.map(item => [item.group, item.definitions.length]), [['Test & Raid', 1], ['Test & Raid', 2], ['Test & Raid', 1]]); assert.deepEqual(pack.skipped.map(item => item.name), ['Broken', 'Empty']);
    const [root, mez, again] = pack.triggers.map(item => item.definitions[0]);
    assert.equal(root.match, 'regex'); assert.equal(root.trigger, '(?<s>.+) is rooted by Tester\\.'); assert.equal(root.displayLabel, '{s} rooted'); assert.equal(root.speech, 'root on {s}');
    assert.equal(again.label, 'Root 2'); assert.deepEqual([again.match, again.trigger, again.silent], ['contains', 'plain text (one)', true]);
    assert.deepEqual([mez.durationSeconds, mez.displayLabel, mez.overlap, mez.warningSeconds, mez.warningAction, mez.warningSpeech], [24, 'Mez {who}', 'add', 6, 'speak', 'mez soon']); assert.equal(pack.triggers[1].definitions[1].stops, 'Mez');
}
// They really work once added: the ending line stops the timer and puts nothing on screen.
let clock = 1000000; const engine = new TimerEngine({ now:() => clock }), pack = await readTriggerPack(new TextEncoder().encode(xml), { character:'Tester' });
engine.command('import-definitions', { definitions:pack.triggers.flatMap(item => item.definitions) }); assert.equal(engine.snapshot().definitions.length, 4);
engine.consume(null, { live:true, text:'plain text (one) here', at:clock }); assert.equal(engine.snapshot().notifications.length, 0, 'spoken only'); assert(engine.drainCues().some(cue => /hey/.test(JSON.stringify(cue))));
engine.close();
const nodes = [{ Name:'Triggers', Nodes:[{ Name:'Enchanter', Nodes:[{ Name:'Slow', TriggerData:{ Pattern:'{S} yawns.', TextToDisplay:'', TextToSpeak:'slowed', TimerType:1, DurationSeconds:90, EndEarlyPattern:'^You died', EndUseRegex:true, TriggerAgainOption:1 } }] }] }];
for (const input of [zlib.gzipSync(JSON.stringify(nodes)), new TextEncoder().encode(JSON.stringify(nodes))]) { const read = await readTriggerPack(new Uint8Array(input)); assert.equal(read.source, 'EQLogParser'); assert.equal(read.triggers[0].group, 'Triggers / Enchanter'); assert.deepEqual([read.triggers[0].definitions[0].durationSeconds, read.triggers[0].definitions[1].trigger], [90, '^You died']); }
assert.equal((await readTriggerPack(new TextEncoder().encode('{"format":"eye-of-zomm-triggers","triggers":[]}'))).source, 'Zomm');
await assert.rejects(readTriggerPack(new TextEncoder().encode('hello')), /does not know/); await assert.rejects(readTriggerPack(zip('a.txt', 'x')), /no triggers/); await assert.rejects(readTriggerPack(new TextEncoder().encode('<SharedData></SharedData>')), /no triggers/);
await assert.rejects(readTriggerPack(new Uint8Array(zlib.gzipSync(Buffer.alloc(30 * 1024 * 1024)))), /too large/);
assert.equal(convertPattern('{S} hits {S}', false).trigger, '(?<s>.+) hits \\k<s>'); assert.equal(convertPattern('(?i)a{2}{N>=5}', true).trigger, 'a{2}(?<n>\\d+)'); assert.equal(convertPattern('{C} falls', false).trigger, '\\w+ falls');
assert.equal(readXml('<a><![CDATA[<b>]]>&#65;</a>').children[0].text, '<b>A');
assert(groupFits('Raid / Vox', ['WAR'])); assert(groupFits('Druid timers', ['DRU', 'ENC'])); assert(!groupFits('Bard songs', ['DRU'])); assert(groupFits('Bard songs', []));
console.log('Trigger packs passed.');
