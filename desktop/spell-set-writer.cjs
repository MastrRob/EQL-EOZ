'use strict';
// Saves a spell set into <Character>_<server>_LO1.ini, the file the game keeps your sets in.
// The only place Zomm writes to a game file: on a click, with the game closed, after a backup,
// and only the lines of the one set. The game reads the file when you log in.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const GEMS = 14, MAX_SETS = 60, MAX_BYTES = 2 * 1024 * 1024, NAME_MAX = 24, KEEP_BACKUPS = 20;
const LINE = /^SpellLoadout(\d+)\.(inuse|name|slot(\d+))=(.*)$/i;
const refuse = message => Object.assign(new Error(message), { expected:true });
const digest = text => crypto.createHash('sha256').update(text, 'latin1').digest('hex');

function cleanName(value) {
    const name = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!name || name.length > NAME_MAX || !/^[A-Za-z0-9][A-Za-z0-9 '_-]*$/.test(name)) throw refuse(`Give the set a name of up to ${NAME_MAX} letters, numbers and spaces.`);
    return name;
}
function cleanSlots(value) {
    if (!Array.isArray(value) || value.length > GEMS) throw refuse('That set has too many gems.');
    const slots = Array.from({ length:GEMS }, (_, index) => { const id = value[index] || 0; if (!Number.isInteger(id) || id < 0 || id > 999999) throw refuse('That set has a spell Zomm does not know.'); return id; });
    if (!slots.some(Boolean)) throw refuse('Put at least one spell in the gems first.');
    return slots;
}
function readSets(lines) {
    const sets = new Map();
    for (const line of lines) { const match = LINE.exec(line.trim()); if (!match) continue; const number = Number(match[1]); if (number < 1 || number > MAX_SETS) continue;
        const set = sets.get(number) || { inUse:false, name:'', slots:Array(GEMS).fill(0) }, value = match[4].trim();
        if (/^inuse$/i.test(match[2])) set.inUse = value === '1'; else if (/^name$/i.test(match[2])) set.name = value; else if (Number(match[3]) >= 1 && Number(match[3]) <= GEMS) set.slots[Number(match[3]) - 1] = Math.max(0, Number.parseInt(value, 10) || 0);
        sets.set(number, set); }
    return sets;
}
/** The file's text with one set added (number 0) or changed. `was` is that set as Zomm last read it. */
function withSet(text, { number = 0, name, slots, was = null }) {
    name = cleanName(name); slots = cleanSlots(slots);
    const eol = text.includes('\r\n') ? '\r\n' : '\n', lines = text.split(/\r?\n/), start = lines.findIndex(line => /^\s*\[SpellLoadouts\]\s*$/i.test(line));
    if (start < 0) throw refuse('The game has not made its spell set list for this character yet. Save any set in game once, log out, then try again.');
    let end = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line)); if (end < 0) end = lines.length;
    const body = lines.slice(start + 1, end), sets = readSets(body);
    if (number) {
        const now = sets.get(number); if (!now?.inUse) throw refuse('That set is no longer saved in game. Save it as a new one instead.');
        if (was && (now.name !== was.name || now.slots.some((id, index) => id !== (was.slots?.[index] || 0)))) throw refuse('That set changed in game since Zomm read it. It has been read again; check it and save once more.');
    } else {
        for (let free = 1; free <= MAX_SETS && !number; free++) if (!sets.get(free)?.inUse) number = free;
        if (!number) throw refuse('All the spell set places are in use. Change one of your saved sets, or delete one in game.');
    }
    for (const [other, set] of sets) if (other !== number && set.inUse && set.name.toLowerCase() === name.toLowerCase()) throw refuse(`You already have a set called ${set.name}. Pick another name, or change that one.`);
    const flag = `SpellLoadout${number}.inuse=1`, fresh = [`SpellLoadout${number}.name=${name}`, ...slots.map((id, index) => `SpellLoadout${number}.slot${index + 1}=${id || -1}`)];
    const out = []; let flagged = false, placed = false;
    for (const line of body) { const match = LINE.exec(line.trim());
        if (!match || Number(match[1]) !== number) { out.push(line); continue; }
        if (/^inuse$/i.test(match[2])) { if (!flagged) out.push(flag); flagged = true; } else if (!placed) { out.push(...fresh); placed = true; } }
    let tail = out.length; while (tail && !out[tail - 1].trim()) tail--;
    out.splice(tail, 0, ...(flagged ? [] : [flag]), ...(placed ? [] : fresh));
    return { text:[...lines.slice(0, start + 1), ...out, ...lines.slice(end)].join(eol), number, name };
}
function gameRunning({ platform = process.platform, run = execFile } = {}) {
    if (platform !== 'win32') return Promise.resolve(false);
    return new Promise((resolve, reject) => run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe'), ['/FI', 'IMAGENAME eq eqgame.exe', '/FO', 'CSV', '/NH'], { windowsHide:true, timeout:10000 },
        (error, stdout) => error ? reject(refuse('Zomm could not tell whether the game is closed, so nothing was changed.')) : resolve(/"eqgame\.exe"/i.test(String(stdout)))));
}
class SpellSetWriter {
    constructor({ backupDir, running = gameRunning, now = Date.now, io = fs }) { Object.assign(this, { backupDir, running, now, io }); this.queue = Promise.resolve(); }
    serialize(work) { const next = this.queue.then(work, work); this.queue = next.catch(() => {}); return next; }
    async readText(file) {
        const stat = await this.io.stat(file).catch(() => null); if (!stat?.isFile()) throw refuse(`${path.basename(file)} was not found in the game folder.`);
        if (stat.size > MAX_BYTES) throw refuse(`${path.basename(file)} is larger than expected, so nothing was changed.`); return (await this.io.readFile(file)).toString('latin1');
    }
    async closed() { if (await this.running()) throw refuse('EverQuest Legends is still open. Close the game first, or it could overwrite the change.'); }
    async replace(file, before, after) {
        const temp = `${file}.zomm-tmp`;
        try {
            await this.io.writeFile(temp, Buffer.from(after, 'latin1'), { flush:true });
            if (await this.readText(file) !== before) throw refuse('The file changed while saving, so nothing was changed. Try again.');
            await this.io.rename(temp, file);
        } catch (error) { await this.io.rm(temp, { force:true }).catch(() => {}); throw error.expected ? error : refuse(`Windows did not let Zomm write ${path.basename(file)}, so nothing was changed.`); }
        if (await this.readText(file) !== after) throw refuse('The file does not read back as saved. Use Undo to put it back.');
    }
    save(file, change) { return this.serialize(async () => {
        await this.closed(); const before = await this.readText(file), result = withSet(before, change), base = path.basename(file);
        if (result.text === before) return { number:result.number, name:result.name, same:true };
        await this.io.mkdir(this.backupDir, { recursive:true });
        const backup = `${base.replace(/\.ini$/i, '')}-${new Date(this.now()).toISOString().replace(/[:.]/g, '-')}.ini`;
        await this.io.writeFile(path.join(this.backupDir, backup), Buffer.from(before, 'latin1'), { flush:true });
        await this.io.writeFile(path.join(this.backupDir, 'last.json'), JSON.stringify({ file, backup, name:result.name, after:digest(result.text) }), { flush:true });
        await this.replace(file, before, result.text);
        const old = (await this.io.readdir(this.backupDir)).filter(name => name.endsWith('.ini')).sort((a, b) => a.slice(-28).localeCompare(b.slice(-28))).slice(0, -KEEP_BACKUPS);
        for (const name of old) await this.io.rm(path.join(this.backupDir, name), { force:true }).catch(() => {});
        return { number:result.number, name:result.name, backup };
    }); }
    async last(file) { const last = await this.io.readFile(path.join(this.backupDir, 'last.json'), 'utf8').then(JSON.parse).catch(() => null); return last && last.file === file && last.backup === path.basename(String(last.backup)) ? last : null; }
    async canUndo(file) { const last = await this.last(file); return last ? digest(await this.readText(file).catch(() => '')) === last.after ? last.name : '' : ''; }
    /** Puts back the file from before the last save, unless the game has written to it since. */
    undo(file) { return this.serialize(async () => {
        await this.closed(); const last = await this.last(file), now = await this.readText(file); if (!last) throw refuse('There is nothing to undo.');
        if (digest(now) !== last.after) throw refuse('The game has changed this file since, so undoing would lose that. Change the set in game instead.');
        await this.replace(file, now, await this.readText(path.join(this.backupDir, last.backup))); await this.io.rm(path.join(this.backupDir, 'last.json'), { force:true }); return { name:last.name };
    }); }
}
module.exports = { SpellSetWriter, withSet, gameRunning, NAME_MAX };
