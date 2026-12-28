// Session stats for the alert board, from live log lines only:
// XP per hour (Legends logs "You gain experience! (2.3%)"), estimated time
// to level, kills, coin and the last tell. Bounded; nothing is persisted.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_EVENTS = 2000;
const STAMP = /^\[[^\]]+\]\s*/;
const COIN = { platinum:1000, gold:100, silver:10, copper:1 };

export function coinValue(message) {
    let total = 0;
    for (const match of String(message).matchAll(/(\d+)\s+(platinum|gold|silver|copper)/gi)) total += Number(match[1]) * COIN[match[2].toLowerCase()];
    return total;
}
export function formatCoin(copper) {
    const value = Math.max(0, Math.round(copper));
    const platinum = Math.floor(value / 1000), gold = Math.floor(value % 1000 / 100);
    return platinum ? `${platinum.toLocaleString()}p${gold ? ` ${gold}g` : ''}` : `${gold}g ${Math.floor(value % 100 / 10)}s`;
}

export class SessionStats {
    constructor({ now = Date.now } = {}) {
        this.now = now; this.startedAt = 0;
        this.xp = []; this.kills = []; this.coin = [];
        this.sinceDing = null; this.level = 0; this.lastTell = null; this.lastLoot = null;
    }
    trim(list, at) { while (list.length && (at - list[0].at > WINDOW_MS || list.length > MAX_EVENTS)) list.shift(); }
    consume(line, at = this.now()) {
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, '').slice(0, 600);
        if (!message) return false;
        let match;
        if ((match = /^You gain (?:party |raid )?experience!+\s*\((\d+(?:\.\d+)?)%\)/i.exec(message))) {
            const percent = Math.min(100, Number(match[1]));
            this.mark(at); this.xp.push({ at, value:percent }); this.trim(this.xp, at);
            if (this.sinceDing !== null) this.sinceDing = Math.min(100, this.sinceDing + percent);
            return true;
        }
        if ((match = /Welcome to level (\d+)!/i.exec(message))) { this.level = Number(match[1]); this.sinceDing = 0; return true; }
        if (/^You have (?:gained the ability|improved) \"?Class Reincarnation: /.test(message)) { this.level = 1; this.sinceDing = 0; return true; }
        if ((match = /^You have slain (.+?)!$/.exec(message))) { this.mark(at); this.kills.push({ at, name:match[1].slice(0, 80) }); this.trim(this.kills, at); return true; }
        if (/^You receive .+ from the corpse\.$/.test(message)) { const value = coinValue(message); if (value) { this.mark(at); this.coin.push({ at, value }); this.trim(this.coin, at); } return true; }
        if ((match = /^--You have looted an? (.+?) from .+?\.--$/.exec(message))) { this.lastLoot = { at, item:match[1].slice(0, 80) }; return true; }
        if ((match = /^(\w+) tells you, '(.*)'$/.exec(message))) { this.lastTell = { at, from:match[1].slice(0, 40), text:match[2].slice(0, 200) }; return true; }
        return false;
    }
    mark(at) { if (!this.startedAt) this.startedAt = at; }
    snapshot(at = this.now()) {
        for (const list of [this.xp, this.kills, this.coin]) this.trim(list, at);
        // Rates use the last hour, or the time since the first event if shorter.
        const span = Math.max(5 * 60 * 1000, Math.min(WINDOW_MS, at - (this.startedAt || at)));
        const hours = span / 3600000;
        const xpHour = this.xp.reduce((sum, item) => sum + item.value, 0) / hours;
        const remaining = this.sinceDing === null ? null : Math.max(0, 100 - this.sinceDing);
        return {
            active:Boolean(this.startedAt), level:this.level,
            xpPerHour:Math.round(xpHour * 10) / 10,
            toLevelMinutes:xpHour > 0 ? Math.round((remaining ?? 100) / xpHour * 60) : null, toLevelKnown:remaining !== null,
            killsPerHour:Math.round(this.kills.length / hours), coinPerHour:Math.round(this.coin.reduce((sum, item) => sum + item.value, 0) / hours),
            lastTell:this.lastTell && at - this.lastTell.at < 30 * 60 * 1000 ? { ...this.lastTell } : null,
            lastLoot:this.lastLoot && at - this.lastLoot.at < 30 * 60 * 1000 ? { ...this.lastLoot } : null
        };
    }
}
