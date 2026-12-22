// How well you are holding up: damage taken per second and how often attackers
// miss you or you dodge, parry, block or riposte, over the last 30 seconds.
// Also your fighting stance ("You assume a defensive stance.").
export const DEFENSE_WINDOW_MS = 30000;
const STAMP = /^\[[^\]]+\]\s*/;
const MAX = 1200;
const SWING = /^.+? tries to .+? YOU, but (?:(misses)|YOU (dodge|parry|block|riposte)|(YOUR magical skin))/;
export class DefenseTracker {
    constructor({ now = Date.now } = {}) { this.now = now; this.swings = []; this.damage = []; this.stance = ''; }
    consumeText(line, at = this.now()) {
        const message = String(line || '').replace(STAMP, '').slice(0, 400);
        let match = SWING.exec(message);
        if (match) { this.swings.push({ at, result:match[1] ? 'miss' : match[2] || 'absorb' }); if (this.swings.length > MAX) this.swings.shift(); return true; }
        if ((match = /^You assume an? (.+?) stance\.$/.exec(message))) { this.stance = match[1].slice(0, 40); return true; }
        if (/^You have entered (?!an? area where)/.test(message)) { this.swings = []; this.damage = []; }
        return false;
    }
    consumeEvent(event, at = this.now()) {
        if (event?.type !== 'taken' || !(Number(event.amount) >= 0)) return false;
        this.damage.push({ at, amount:Number(event.amount) }); if (this.damage.length > MAX) this.damage.shift();
        if (event.kind === 'melee') { this.swings.push({ at, result:'hit' }); if (this.swings.length > MAX) this.swings.shift(); }
        return true;
    }
    snapshot(at = this.now()) {
        const recent = list => list.filter(item => at - item.at <= DEFENSE_WINDOW_MS);
        this.swings = recent(this.swings); this.damage = recent(this.damage);
        const first = Math.min(...this.swings.map(item => item.at), ...this.damage.map(item => item.at), at);
        const seconds = Math.max(5, (at - first) / 1000), total = this.swings.length;
        const count = names => this.swings.filter(item => names.includes(item.result)).length;
        const percent = value => total ? Math.round(value / total * 100) : 0;
        return { stance:this.stance, swings:total, takenPerSecond:Math.round(this.damage.reduce((sum, item) => sum + item.amount, 0) / seconds),
            missedPercent:percent(count(['miss'])), avoidedPercent:percent(count(['dodge', 'parry', 'block', 'riposte', 'absorb'])) };
    }
}
