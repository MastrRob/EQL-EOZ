'use strict';
// How fast you leveled in each zone, from your own log: XP, kills, time and deaths per level,
// zone and difficulty. Fed line by line by log-journal.cjs. Read-only and kept in memory.
const MAX_ROWS = 4000, BREAK_MS = 600000, RECOVER_MS = 1200000;
const XP = /^You gain (?:party |raid )?experience!+ \((\d+(?:\.\d+)?)%\)/;
const WHO = /^\[(\d{1,3}) [A-Z]{3}(?:\/[A-Z]{3})*\] (\S+) /;
const TIER = /(\d+)\s*\(([^)]+)\)$/;

class LevelLog {
    constructor({ character = '', baseZone = name => name } = {}) { this.character = character.toLowerCase(); this.baseZone = baseZone; this.rows = new Map(); this.level = 0; this.life = 0; this.rebornAt = 0; this.zone = ''; this.tier = ''; this.markAt = 0; this.died = null; }
    row() {
        if (!this.zone || !this.level) return null;
        const key = `${this.life}|${this.zone}|${this.tier}|${this.level}`; let row = this.rows.get(key);
        if (!row && this.rows.size < MAX_ROWS) { row = { life:this.life, zone:this.zone, tier:this.tier, level:this.level, xp:0, kills:0, ms:0, deaths:0, last:0 }; this.rows.set(key, row); }
        return row || null;
    }
    /** @param at reads the line's time, only when it is needed. */
    line(text, at) {
        if (text[0] === '[') { const who = WHO.exec(text); if (who && who[2].toLowerCase() === this.character) this.level = Number(who[1]); return; }
        if (text[0] !== 'Y') return;
        if (text.startsWith('You gain ')) {
            const match = XP.exec(text), now = match && at(); if (!now) return;
            const row = this.row(), gap = now - this.markAt; this.markAt = now;
            // The run back after a death is charged to the place that killed you.
            const died = this.died; this.died = null;
            if (died && gap <= RECOVER_MS && gap > 0) died.ms += gap; else if (row && gap > 0 && gap <= BREAK_MS) row.ms += gap;
            if (row) { row.xp += Number(match[1]); row.kills++; row.last = now; }
        } else if (text.startsWith('You have been slain by ')) { const row = this.row(), now = at(); if (row && now) { if (this.markAt && now - this.markAt <= BREAK_MS && now > this.markAt) row.ms += now - this.markAt; row.deaths++; row.last = now; this.died = row; this.markAt = now; } }
        else if (text.startsWith('You have gained a level! Welcome to level ')) this.level = Number.parseInt(text.slice(42), 10) || this.level;
        else if (text.startsWith('You have entered ') && !text.startsWith('You have entered an area')) { const name = text.slice(17).replace(/\.$/, ''); this.zone = this.baseZone(name); this.tier = TIER.exec(name)?.slice(1).join(' ') || ''; if (!this.died) this.markAt = at(); }
    }
    reborn(at) { if (at - this.rebornAt > 5000) this.life++; this.rebornAt = at; this.level = 1; this.died = null; }
    result() { return { level:this.level, life:this.life, rows:[...this.rows.values()].filter(row => row.kills || row.deaths).map(row => ({ ...row, xp:Math.round(row.xp * 100) / 100 })) }; }
}
module.exports = { LevelLog };
