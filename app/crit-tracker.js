// Your crits, damage and healing, from the tags the game writes at the end of a
// line: "(Critical)", "(Finishing Blow)", "(Crippling Blow)" and their mixes.
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const amount = value => Number(String(value).replace(/,/g, ''));
const title = value => value.replace(/^./, char => char.toUpperCase());
const TAG = /\(([^()]*\b(?:Critical|Finishing Blow|Crippling Blow)\b[^()]*)\)\.?$/;
const HEAL = /^You healed (.+?)(?: over time)? for ([\d,]+)(?: \([\d,]+\))? hit points? by (.+?)\.? \(/;
const SPELL = /^You \S+ (?:on )?(.+?) for ([\d,]+) points? of \S+ damage by (.+?)\.? \(/;
const DOT = /^(.+?) has taken ([\d,]+) damage from your (.+?)\.? \(/;
const MELEE = /^You (\S+(?: on)?) (.+?) for ([\d,]+) points? of damage\.? \(/;
export function parseCrit(text) {
    const line = String(text || ''), tag = TAG.exec(line)?.[1];
    if (!tag) return null;
    const special = /Finishing Blow/.test(tag) ? 'Finishing blow' : /Crippling Blow/.test(tag) ? 'Crippling blow' : /Riposte/.test(tag) ? 'Riposte' : '';
    let match = HEAL.exec(line);
    if (match) return { kind:'heal', what:match[3], who:match[1], amount:amount(match[2]), special:'' };
    match = SPELL.exec(line);
    if (match) return { kind:'spell', what:match[3], who:match[1], amount:amount(match[2]), special };
    match = DOT.exec(line);
    if (match) return { kind:'dot', what:match[3], who:match[1], amount:amount(match[2]), special };
    match = MELEE.exec(line);
    return match ? { kind:'melee', what:title(match[1].replace(/ on$/, '')), who:match[2], amount:amount(match[3]), special } : null;
}
export class CritTracker {
    constructor({ now = Date.now, keep = 12 } = {}) { this.now = now; this.keep = keep; this.reset(); }
    reset() { this.recent = []; this.bestHit = null; this.bestHeal = null; this.count = 0; }
    consume(line, at = this.now()) {
        const crit = parseCrit(String(line || '').replace(/^\[[^\]]+\]\s*/, '').trim());
        if (!crit || !Number.isFinite(crit.amount)) return false;
        const entry = { ...crit, at }; this.count++;
        this.recent.unshift(entry); this.recent.length = Math.min(this.recent.length, this.keep);
        const best = crit.kind === 'heal' ? 'bestHeal' : 'bestHit';
        if (!this[best] || crit.amount > this[best].amount) this[best] = entry;
        return true;
    }
    snapshot() { return { recent:this.recent.map(entry => ({ ...entry, what:entry.what.slice(0, 60), who:entry.who.slice(0, 60) })), bestHit:this.bestHit?.amount || 0, bestHeal:this.bestHeal?.amount || 0, count:this.count }; }
}
const number = value => Math.round(Number(value) || 0).toLocaleString();
export function renderCrits(crits, { now = Date.now() } = {}) {
    const recent = Array.isArray(crits?.recent) ? crits.recent : [];
    const best = `<div class="crit-best"><span>Best hit <strong>${crits?.bestHit ? number(crits.bestHit) : '—'}</strong></span><span>Best heal <strong>${crits?.bestHeal ? number(crits.bestHeal) : '—'}</strong></span></div>`;
    if (!recent.length) return `${best}<div class="crit-empty">Your critical hits and heals show here.</div>`;
    return best + recent.map(crit => {
        const isBest = crit.amount === (crit.kind === 'heal' ? crits.bestHeal : crits.bestHit);
        return `<div class="crit-row is-${escapeHtml(crit.kind)}${isBest ? ' is-best' : ''}${now - crit.at > 20000 ? ' is-old' : ''}" title="${escapeHtml(crit.who)}"><span>${escapeHtml(crit.what)}${crit.special ? ` <em>${escapeHtml(crit.special)}</em>` : ''}</span><strong>${number(crit.amount)}</strong></div>`;
    }).join('');
}
