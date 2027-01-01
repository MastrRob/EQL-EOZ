'use strict';
// Your loot, kills and faction points, counted from your log. The first read goes
// through the whole file once; later reads only the part added since. Read-only and
// kept in memory.
const fs = require('node:fs');
const readline = require('node:readline');
const path = require('node:path');
const { LevelLog } = require('./level-log.cjs');
const { AaLog } = require('./aa-log.cjs');
const { PlayLog } = require('./play-log.cjs');

const MAX_RECENT = 4000, MAX_ROWS = 20000;
const LOOT = /^(?:--)?You (?:have )?looted (?:(an?|the|\d+) )?(.+?) from (.+?)(?: and sold it for (.+?)| and (stored) it in your collections| and merged it in (your collections) to create an? (.+?)| to create an? (.+?))?\.?(?:--)?$/;
const OFFER = /^You offered \d+ (.+?)(?: \+\d{1,2})? to (.+?)\.$/;
const FACTION = /^Your faction standing with (.+) (?:has been adjusted by (-?\d+)|could not possibly get any (better|worse))\.$/;
// The game's own lockout message, and the lines /dzListTimers prints.
const LOCKOUT = /^(?:You have received a replay timer for '(.+?)':|'(.+?)' replay timer:)\s*(\d+)d:\s*(\d+)h:\s*(\d+)m:\s*(\d+)s remaining\.$/;
// One line for the race and one for each class, all in the same second.
const REBORN = /^You have (?:gained the ability|improved) "?(Class|Race) Reincarnation: ([A-Za-z ]{3,30}?)(?: \d+)?"? at a cost of /;
const ENTERED = /^You have entered (.+)\.$/;

// "The Ruins of Old Guk 4 (Refined)" and "Nagafen's Lair - Solo" are the same place.
function baseZone(name) { return String(name || '').replace(/\s+\d+\s*\([^)]*\)$/, '').replace(/\s*\([^)]*\)$/, '').replace(/\s+-\s+(?:Solo|Group|Raid)(?:\s+\d+)?$/i, '').trim(); }
const isZone = name => !/^an area where /i.test(name);
function readLoot(text) {
    const match = LOOT.exec(text); if (!match) return null;
    const source = match[3].replace(/'s corpse$/, ''), tier = /\s\+(\d{1,2})$/.exec(match[2]);
    if (!source || match[2].length > 120 || source.length > 120) return null;
    return { item:match[2].replace(/\s\+\d{1,2}$/, '').replace(/\*$/, ''), tier:tier ? Number(tier[1]) : 0, mob:source, count:/^\d+$/.test(match[1] || '') ? Number(match[1]) : 1, sold:match[4] || '', made:match[7] || match[8] || '', ...(match[5] || match[6] ? { stored:true } : {}) };
}

class LogJournal {
    constructor() { this.reading = null; this.reset(''); }
    reset(file) { Object.assign(this, { file, aa:new AaLog(), play:new PlayLog(), leveling:new LevelLog({ character:/^eqlog_([^_]+)_/i.exec(path.basename(String(file || '')))?.[1] || '', baseZone }), reborn:[], immune:null, offset:0, zone:'', kills:new Map(), loot:new Map(), recent:[], factions:new Map(), cons:new Map(), offers:new Map(), stored:new Set(), pending:[], pendingAt:0, expAt:0, unpaid:null, tier:'', lockouts:new Map(), since:0, activeMs:0, lastAt:0 }); }
    line(line) {
        if (line.length < 30 || line.length > 400 || line[0] !== '[') return;
        const end = line.indexOf('] '); if (end < 20) return;
        const text = line.slice(end + 2), first = text[0];
        this.immune?.consume(text);
        this.play.line(text);
        if (first === 'Y' || first === 'A' || first === 'D' || first === 'C') this.aa.line(text, () => Date.parse(line.slice(1, end)) || 0);
        if (first === 'Y' || first === '[') this.leveling.line(text, () => Date.parse(line.slice(1, end)) || 0);
        if (first === 'Y' && text.includes(' Reincarnation: ')) {
            const match = REBORN.exec(text), at = match && Date.parse(line.slice(1, end)); if (!at) return;
            this.leveling.reborn(at); this.play.reset();
            let row = this.reborn.at(-1); if (!row || at - row.at > 5000) { row = { at, race:'', classes:[] }; this.reborn.push(row); if (this.reborn.length > 500) this.reborn.shift(); }
            if (match[1] === 'Race') row.race = match[2]; else if (!row.classes.includes(match[2])) row.classes.push(match[2]); return;
        }
        // Skip chat and the bulk of combat before parsing a date.
        if (text.includes('replay timer') && (text.startsWith('You have received a replay timer') || first === "'")) { const match = LOCKOUT.exec(text), at = match && Date.parse(line.slice(1, end)); if (at && this.lockouts.size < 500) this.lockouts.set(match[1] || match[2], { name:match[1] || match[2], until:at + (((+match[3] * 24 + +match[4]) * 60 + +match[5]) * 60 + +match[6]) * 1000, at }); return; }
        // "A kobold scowls at you, ready to attack -- looks kind of risky. (Lvl: 12)"
        if (text.endsWith(')') && !text.includes(", '")) { const level = /^(.{2,160}) \(Lvl: ?(\d{1,3})\)$/.exec(text); if (level) { this.con(level[1], Number(level[2])); return; } }
        // What you handed to someone, for the quest steps on the Goals screen.
        if (first === 'Y' && text.startsWith('You offered ')) { const offer = OFFER.exec(text); if (offer && this.offers.size < MAX_ROWS) this.offers.set(`${offer[1]}|${offer[2]}`, { item:offer[1], to:offer[2] }); return; }
        const kind = first === 'Y' || first === '-' ? text.startsWith('You have slain ') ? 'kill' : text.startsWith('Your faction standing') ? 'faction' : text.startsWith('You gain ') && text.includes('experience') ? 'exp' : text.startsWith('You have entered ') ? 'zone' : text.startsWith('You looted ') || text.startsWith('You have looted ') || text.startsWith('--You have looted ') ? 'loot' : '' : '';
        const other = !kind && text.endsWith('!') && text.includes(' has been slain by ');
        if (!kind && !other) return;
        const at = Date.parse(line.slice(1, end)) || 0; if (!at) return;
        if (!this.since) this.since = at;
        if (this.lastAt && at > this.lastAt && at - this.lastAt < 300000) this.activeMs += at - this.lastAt;
        this.lastAt = at;
        if (kind === 'zone') { const match = ENTERED.exec(text); if (match && isZone(match[1])) { this.zone = baseZone(match[1]); this.tier = /(\d+)\s*\(([^)]+)\)$/.exec(match[1])?.slice(1).join(' ') || ''; } return; }
        if (kind === 'exp') { this.expAt = at; if (this.unpaid && at - this.unpaid.at <= 1000) { this.kill(this.unpaid.name, at); this.unpaid = null; } return; }
        if (kind === 'faction') { this.faction(text, at); return; }
        if (kind === 'loot') { this.take(readLoot(text), at); return; }
        // "A test rat has been slain" starts a sentence; the mob is "a test rat".
        let name = kind === 'kill' ? text.slice(15, -1) : text.slice(0, text.indexOf(' has been slain by '));
        if (other && /^(?:An? |[A-Z][a-z]+ [a-z])/.test(name)) name = name[0].toLowerCase() + name.slice(1);
        if (/(?:`s| )pet$/.test(name)) return;
        if (!name || name.length > 120 || /[,'"]\s/.test(name)) return;
        // Someone else's kill counts as yours only when you were paid experience for it.
        if (kind === 'kill' || at - this.expAt <= 1000) this.kill(name, at); else this.unpaid = { name, at };
    }
    con(text, level) {
        const key = `${this.zone}|${text}`, row = this.cons.get(key);
        if (row) { row.min = Math.min(row.min, level); row.max = Math.max(row.max, level); }
        else if (this.cons.size < MAX_ROWS) this.cons.set(key, { text, zone:this.zone, min:level, max:level });
    }
    // Every consider line with its lowest and highest level, for app/contribution-autofill.js.
    levels() { return [...this.cons.values()]; }
    kill(name, at) {
        const key = `${this.zone}|${name.toLowerCase()}`; let row = this.kills.get(key);
        if (!row) { if (this.kills.size >= MAX_ROWS) return; row = { name, zone:this.zone, count:0, last:0 }; this.kills.set(key, row); }
        row.count++; row.last = at; if (this.tier) (row.tiers ||= {})[this.tier] = at;
        if (at - this.pendingAt <= 2000) for (const change of this.pending) { const by = change.faction.by, mob = name.toLowerCase(), old = by.get(mob); if (old) { old.kills++; if (change.points) old.points = change.points; } else if (by.size < 400) by.set(mob, { name, zone:this.zone, points:change.points, kills:1 }); }
        this.pending = [];
    }
    faction(text, at) {
        const match = FACTION.exec(text); if (!match) return;
        let row = this.factions.get(match[1]); if (!row) { if (this.factions.size >= 1000) return; row = { name:match[1], points:0, up:0, down:0, last:0, capped:'', by:new Map() }; this.factions.set(match[1], row); }
        const points = Number(match[2] || 0); row.points += points; row.up += Math.max(0, points); row.down += Math.min(0, points); row.last = at; row.capped = match[3] === 'better' ? 'max' : match[3] === 'worse' ? 'min' : '';
        if (at - this.pendingAt > 2000) this.pending = [];
        this.pendingAt = at; if (this.pending.length < 30) this.pending.push({ faction:row, points });
    }
    take(entry, at) {
        if (!entry) return;
        if (entry.stored && this.stored.size < MAX_ROWS) this.stored.add(entry.item);
        const key = `${this.zone}|${entry.mob.toLowerCase()}|${entry.item.toLowerCase()}`; let row = this.loot.get(key);
        if (!row) { if (this.loot.size >= MAX_ROWS) return; row = { item:entry.item, mob:entry.mob, zone:this.zone, count:0, last:0 }; this.loot.set(key, row); }
        row.count += entry.count; row.last = at; if (!entry.sold) row.keptAt = at;
        this.recent.push({ at, item:entry.item, tier:entry.tier, count:entry.count, mob:entry.mob, zone:this.zone, sold:entry.sold, made:entry.made });
        if (this.recent.length > MAX_RECENT + 500) this.recent.splice(0, 500);
    }
    read(file) {
        if (this.reading) return this.reading;
        this.reading = (async () => {
            const { Immunities } = await import('../app/immunity.js'), { size } = await fs.promises.stat(file);
            if (file !== this.file || size < this.offset) this.reset(file);
            // Mobs your own log already showed cannot be charmed, mezzed and so on.
            this.immune ||= new Immunities();
            if (size > this.offset) {
                // Stop at the last full line; the game may be halfway through writing one.
                const handle = await fs.promises.open(file, 'r'), tail = Buffer.alloc(Math.min(65536, size - this.offset)); let end = size;
                try { await handle.read(tail, 0, tail.length, size - tail.length); const cut = tail.lastIndexOf(10); end = cut < 0 ? this.offset : size - tail.length + cut + 1; } finally { await handle.close(); }
                if (end > this.offset) { for await (const line of readline.createInterface({ input:fs.createReadStream(file, { encoding:'latin1', start:this.offset, end:end - 1 }), crlfDelay:Infinity })) this.line(line); this.offset = end; }
            }
            return this.result();
        })().finally(() => { this.reading = null; });
        return this.reading;
    }
    result() {
        return { leveling:this.leveling.result(), aa:{ ...this.aa.result(), play:this.play.result() }, reborn:this.reborn.map(row => ({ ...row, classes:[...row.classes] })), immune:this.immune?.list() || [], bytes:this.offset, since:this.since, until:this.lastAt, activeMs:this.activeMs, zone:this.zone, lockouts:[...this.lockouts.values()], offers:[...this.offers.values()], stored:[...this.stored], kills:[...this.kills.values()], loot:[...this.loot.values()], recent:this.recent.slice(-MAX_RECENT),
            factions:[...this.factions.values()].map(row => ({ ...row, by:[...row.by.values()].filter(mob => mob.points).sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || b.kills - a.kills).slice(0, 12) })) };
    }
}
module.exports = { LogJournal, readLoot, baseZone };
