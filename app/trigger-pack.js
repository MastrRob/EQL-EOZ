// Trigger packs other players share: GINA (.gtp and its .xml) and EQLogParser (.tgf, .tgf.gz),
// turned into Zomm triggers. Reading only; nothing in a pack is ever run.
const MAX_BYTES = 24 * 1024 * 1024, MAX_TRIGGERS = 5000;
async function inflate(bytes, format) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader(), parts = []; let size = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BYTES) { await reader.cancel(); throw new Error('That pack is too large.'); } parts.push(value); }
    const all = new Uint8Array(size); let at = 0; for (const part of parts) { all.set(part, at); at += part.length; } return all;
}
// The first .xml inside a zip, found through the zip's own directory at its end.
async function unzipXml(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('That pack is damaged.');
    let at = view.getUint32(end + 16, true);
    for (let left = view.getUint16(end + 10, true); left > 0 && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; left--) {
        const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), names = view.getUint16(at + 28, true), offset = view.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + names));
        if (/\.xml$/i.test(name)) {
            const from = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true), data = bytes.subarray(from, from + size);
            if (method === 0) return data; if (method === 8) return inflate(data, 'deflate-raw'); throw new Error('That pack is packed in a way Zomm cannot open.');
        }
        at += 46 + names + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    throw new Error('There are no triggers in that pack.');
}
const decode = text => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (all, hex, dec, name) => { if (name) return { lt:'<', gt:'>', amp:'&', quot:'"', apos:"'" }[name.toLowerCase()]; const code = hex ? Number.parseInt(hex, 16) : Number(dec); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''; });
// Just enough XML for these files: tags, text and CDATA. Anything declared in a DOCTYPE is ignored.
export function readXml(text) {
    const root = { name:'', children:[], text:'' }, stack = [root], token = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)(?:\s[^>]*?)?(\/?)>|([^<]+)/g; let match;
    while ((match = token.exec(text))) {
        const top = stack.at(-1);
        if (match[1] !== undefined) top.text += match[1]; else if (match[5] !== undefined) top.text += decode(match[5]);
        else if (match[2]) { if (stack.length > 1 && top.name === match[2]) stack.pop(); }
        else if (match[3]) { const node = { name:match[3], children:[], text:'' }; top.children.push(node); if (!match[4]) { if (stack.length > 60) throw new Error('That pack is damaged.'); stack.push(node); } }
    }
    return root;
}
const kid = (node, name) => node?.children.find(child => child.name === name), value = (node, name) => (kid(node, name)?.text || '').trim(), yes = (node, name) => /^true$/i.test(value(node, name));

const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// {S}, {S1}, {N}, {C} and {TS} stand for text, a number, your name and a time in both programs.
export function convertPattern(pattern, regex, character = '') {
    const seen = new Set(); let tokens = 0;
    const swap = text => text.replace(regex ? /\{(S\d*|N\d*|C|TS)(?:[<>=!]+\d+)?\}/gi : /\\\{(S\d*|N\d*|C|TS)(?:[<>=!]+\d+)?\\\}/gi, (all, name) => {
        tokens++; name = name.toLowerCase(); if (name === 'c') return character ? escapeRegex(character) : '\\w+'; if (seen.has(name)) return `\\k<${name}>`; seen.add(name);
        return name === 'ts' ? '(?<ts>[\\d:]+)' : name[0] === 's' ? `(?<${name}>.+)` : `(?<${name}>\\d+)`;
    });
    if (!regex && !/\{(S\d*|N\d*|C|TS)(?:[<>=!]+\d+)?\}/i.test(pattern)) return { trigger:pattern.trim(), match:'contains' };
    let out = swap(regex ? pattern : escapeRegex(pattern));
    // .NET spellings JavaScript does not share. Matching already ignores capitals.
    if (regex) out = out.replace(/^\(\?i\)/, '').replace(/\(\?'(\w+)'/g, '(?<$1>').replace(/\\A/g, '^').replace(/\\[zZ]/g, '$').replace(/\(\?>/g, '(?:');
    new RegExp(out, 'i'); return { trigger:out, match:'regex' };
}
const template = (text, character) => String(text || '').replace(/\$?\{(\w+)\}/g, (all, name) => { const key = name.toLowerCase(); return key === 'c' ? character : /^(?:l|counter|repeated|null)$/.test(key) ? '' : `{${/^(?:s\d*|n\d*|ts)$/.test(key) ? key : name}}`; }).replace(/\s+/g, ' ').trim();

function build(raw, character, used) {
    const label = raw.name.replace(/\s+/g, ' ').trim().slice(0, 72) || 'Unnamed'; let name = label; for (let n = 2; used.has(name.toLowerCase()); n++) name = `${label} ${n}`; used.add(name.toLowerCase());
    const { trigger, match } = convertPattern(raw.pattern, raw.regex, character), fill = text => template(text, character);
    if (!trigger) throw new Error('it has no text to look for'); if (trigger.length > 2048) throw new Error('its text is too long');
    const show = fill(raw.timer ? raw.timerName || raw.text : raw.text), speak = fill(raw.speak), end = fill(raw.endSpeak), warn = fill(raw.warnSpeak);
    const out = { label:name, type:'text', match, trigger, displayLabel:show, timerEnabled:raw.timer, durationSeconds:Math.max(1, Math.min(86400, raw.seconds || 30)), countUp:raw.up === true, repeat:raw.repeat === true, overlap:raw.overlap || 'replace',
        action:speak ? 'speak' : raw.sound ? 'sound' : 'none', speech:speak, endAction:raw.timer && end ? 'speak' : 'none', endSpeech:end, warningAction:raw.timer && warn && raw.warnAt ? 'speak' : 'none', warningSpeech:warn, warningSeconds:raw.timer ? raw.warnAt || 0 : 0, notificationSeconds:6, cooldownSeconds:raw.lockout || 0,
        silent:!raw.timer && !show && Boolean(speak || raw.sound) };
    const list = [out];
    for (const early of raw.timer ? raw.enders : []) { try { const stop = convertPattern(early.text, early.regex, character); if (stop.trigger) { const title = `${name.slice(0, 66)} ends${list.length > 1 ? ` ${list.length}` : ''}`; used.add(title.toLowerCase()); list.push({ label:title, type:'text', ...stop, timerEnabled:false, action:'none', stops:name, silent:true }); } } catch { /* the timer still runs its full time */ } }
    return list;
}
function fromGina(root) {
    const rows = [], walk = (node, path) => {
        for (const group of kid(node, 'TriggerGroups')?.children || []) walk(group, [...path, value(group, 'Name')]);
        for (const item of kid(node, 'Triggers')?.children || []) {
            const type = value(item, 'TimerType'), ending = kid(item, 'TimerEndingTrigger'), ended = kid(item, 'TimerEndedTrigger'), say = part => yes(part, 'UseTextToVoice') ? value(part, 'TextToVoiceText') : '';
            rows.push({ group:path.filter(Boolean).join(' / '), name:value(item, 'Name'), pattern:value(item, 'TriggerText'), regex:yes(item, 'EnableRegex'), text:yes(item, 'UseText') ? value(item, 'DisplayText') : '', speak:say(item), sound:yes(item, 'PlayMediaFile'),
                timer:/^(?:Timer|RepeatingTimer|Stopwatch)$/.test(type), up:type === 'Stopwatch', repeat:type === 'RepeatingTimer', timerName:value(item, 'TimerName'), seconds:type === 'Stopwatch' ? 3600 : Number(value(item, 'TimerDuration')) || Math.round(Number(value(item, 'TimerMillisecondDuration')) / 1000) || 0,
                overlap:{ StartNewTimer:'add', IgnoreIfRunning:'ignore' }[value(item, 'TimerStartBehavior')] || 'replace', warnAt:yes(item, 'UseTimerEnding') ? Number(value(item, 'TimerEndingTime')) || 0 : 0, warnSpeak:say(ending), endSpeak:yes(item, 'UseTimerEnded') ? say(ended) : '',
                enders:(kid(item, 'TimerEarlyEnders')?.children || []).map(part => ({ text:value(part, 'EarlyEndText'), regex:yes(part, 'EnableRegex') })) });
        }
    };
    walk(kid(root, 'SharedData') || root, []); return rows;
}
function fromLogParser(data) {
    const rows = [], walk = (node, path) => {
        if (!node || typeof node !== 'object') return; const item = node.TriggerData;
        if (item) { const text = key => String(item[key] ?? ''), timer = Number(item.TimerType) || (item.EnableTimer ? 1 : 0), seconds = Number(item.DurationSeconds) || 0;
            rows.push({ group:path.join(' / '), name:String(node.Name || ''), pattern:text('Pattern'), regex:item.UseRegex === true, text:text('TextToDisplay'), speak:text('TextToSpeak'), sound:Boolean(item.SoundToPlay), timer:timer > 0, up:timer === 3, repeat:timer === 4, timerName:text('AltTimerName'), seconds, overlap:{ 0:'add', 2:'ignore' }[Number(item.TriggerAgainOption)] || 'replace',
                warnAt:Number(item.WarningSeconds) || 0, warnSpeak:text('WarningTextToSpeak'), endSpeak:text('EndTextToSpeak'), lockout:Number(item.LockoutTime) || 0, enders:['', '2', '3'].filter(n => item[`EndEarlyPattern${n}`]).map(n => ({ text:text(`EndEarlyPattern${n}`), regex:item[`EndUseRegex${n}`] === true })) }); }
        for (const child of Array.isArray(node.Nodes) ? node.Nodes : []) walk(child, item ? path : [...path, String(node.Name || '')].filter(Boolean));
    };
    for (const node of Array.isArray(data) ? data : [data]) walk(node, []); return rows;
}
// { source, triggers:[{ group, name, definitions }], skipped:[{ name, why }] }
export async function readTriggerPack(input, { character = '' } = {}) {
    let bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length > MAX_BYTES) throw new Error('That pack is too large.');
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) bytes = await unzipXml(bytes); else if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await inflate(bytes, 'gzip');
    const text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes).replace(/^\uFEFF/, '').trim();
    let rows, source;
    if (text.startsWith('<')) { rows = fromGina(readXml(text)); source = 'GINA'; }
    else { let data; try { data = JSON.parse(text); } catch { throw new Error('Zomm does not know that file. It reads .gtp, .xml, .tgf, .tgf.gz and its own .json.'); } if (Array.isArray(data) ? !data.some(node => node?.Nodes || node?.TriggerData) : data?.triggers || !(data?.Nodes || data?.TriggerData)) return { source:'Zomm', own:text }; rows = fromLogParser(data); source = 'EQLogParser'; }
    if (!rows.length) throw new Error('There are no triggers in that pack.'); if (rows.length > MAX_TRIGGERS) throw new Error(`That pack has ${rows.length} triggers, more than Zomm can read.`);
    const used = new Set(), triggers = [], skipped = [];
    for (const row of rows) { try { triggers.push({ group:row.group || 'No group', name:row.name || 'Unnamed', definitions:build(row, character, used) }); } catch (error) { skipped.push({ name:row.name || 'Unnamed', why:error instanceof SyntaxError ? 'its pattern uses something Zomm cannot read' : error.message }); } }
    return { source, triggers, skipped };
}
const CLASS_WORDS = [['WAR', /\bwarrior|\bwar\b/i], ['CLR', /\bcleric|\bclr\b/i], ['PAL', /\bpaladin|\bpal\b/i], ['RNG', /\branger|\brng\b/i], ['SHD', /\bshadow ?knight|\bshd\b|\bsk\b/i], ['DRU', /\bdruid|\bdru\b/i], ['MNK', /\bmonk|\bmnk\b/i], ['BRD', /\bbard|\bbrd\b/i], ['ROG', /\brogue|\brog\b/i], ['SHM', /\bshaman|\bshm\b/i], ['NEC', /\bnecro|\bnec\b/i], ['WIZ', /\bwizard|\bwiz\b/i], ['MAG', /\bmagician|\bmage\b|\bmag\b/i], ['ENC', /\benchanter|\benc\b/i], ['BST', /\bbeastlord|\bbst\b/i], ['BER', /\bberserker|\bber\b/i]];
// Groups for classes you do not play start unticked.
export const groupFits = (group, classes = []) => { const named = CLASS_WORDS.filter(([, word]) => word.test(group)).map(([code]) => code); return !named.length || !classes.length || named.some(code => classes.includes(code)); };
