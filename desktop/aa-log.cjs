'use strict';
// Your alternate advancement from your own log: the list "/alternateadv list" prints, what you
// have bought since, what you have used, and your unspent points. Fed line by line by
// log-journal.cjs. Read-only.
const HEAD = /^Ability #(\d{1,6}): (.{1,80})$/, COST = /^Cost per Level: (\d{1,3})/;
const GAINED = /^You have gained the ability "(.{1,80})" at a cost of (\d{1,3}) ability points?\.$/, BETTER = /^You have improved (.{1,80}) (\d{1,2}) at a cost of (\d{1,3}) ability points?\.$/;
const POINTS = /^You have gained an ability point!\s+You now have (\d{1,3}) ability points?\./, USED = /^You activate (.{2,60})\.$/;
const LIST_GAP = 5000, MAX_LIST = 600, MAX_NAMES = 600;

class AaLog {
    constructor() { this.list = []; this.listAt = 0; this.bought = new Map(); this.used = new Set(); this.points = null; this.pointsAt = 0; this.open = null; }
    /** @param at reads the line's time, only when it is needed. */
    line(text, at) {
        const first = text[0];
        if (first === 'A') {
            const head = text.startsWith('Ability #') && HEAD.exec(text); if (!head) return; const now = at(); if (!now) return;
            // Each time the command is typed starts over: AAs differ by class.
            if (now - this.listAt > LIST_GAP) this.list = []; this.listAt = now;
            this.open = this.list.length < MAX_LIST ? { id:Number(head[1]), name:head[2].trim(), cost:null, text:'' } : null; if (this.open) this.list.push(this.open);
        } else if (first === 'D') { if (this.open && text.startsWith('Description: ')) this.open.text = text.slice(13, 313).trim(); }
        else if (first === 'C') { const cost = this.open && COST.exec(text); if (cost) { this.open.cost = Number(cost[1]); this.open = null; } }
        else if (first === 'Y') {
            if (text.startsWith('You activate ')) { const used = USED.exec(text); if (used && this.used.size < MAX_NAMES) this.used.add(used[1]); return; }
            if (!text.startsWith('You have ') || !text.includes('ability')) return;
            const points = POINTS.exec(text); if (points) { this.points = Number(points[1]); this.pointsAt = at(); return; }
            const gained = GAINED.exec(text), better = gained ? null : BETTER.exec(text); if (!gained && !better) return;
            const name = (gained || better)[1], rank = better ? Number(better[2]) : 1, cost = Number(better ? better[3] : gained[2]), old = this.bought.get(name);
            if (this.bought.size < MAX_NAMES || old) this.bought.set(name, { rank:Math.max(rank, old?.rank || 0), at:at() });
            if (this.points !== null) this.points = Math.max(0, this.points - cost);
        }
    }
    result() { return { listAt:this.listAt, list:this.list.map(row => ({ ...row })), bought:Object.fromEntries(this.bought), used:[...this.used], points:this.points, pointsAt:this.pointsAt }; }
}
module.exports = { AaLog };
