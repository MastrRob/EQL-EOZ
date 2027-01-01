// The Current target overlay: the mob you are fighting, your DPS, and what it
// drops that is worth having. Between fights it shows your session. Meant to be
// enough on its own for someone with one monitor; the full Parse and Zone & loot
// panels open from its footer.
import { clock } from './combat-sections.js';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const number = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const count = value => Math.round(number(value)).toLocaleString();

// ---- one word per item, from the gear comparison (app/gear-comparison.js) --------
// best is plans.compare(...)[0]. No comparison (no inventory imported, or not your
// class) gives no verdict rather than a guess.
export function lootVerdict(best) {
    if (!best) return '';
    if (best.locked) return 'skip';
    if (best.gain && best.loss) return 'trade';
    if (best.gain) return best.review ? 'check' : 'upgrade';
    // Nothing better in numbers. "Check" only when an effect could still matter.
    return best.loss ? 'skip' : best.review ? 'check' : 'skip';
}
export const VERDICTS = { upgrade:'Upgrade', check:'Check', trade:'Trade-off', skip:'Skip' };
const ORDER = { upgrade:0, check:1, trade:2, '':3, skip:4 };
export function sortLoot(rows) {
    return rows.map((row, index) => ({ row, index })).sort((a, b) => Number(Boolean(b.row.wanted)) - Number(Boolean(a.row.wanted)) || ORDER[a.row.verdict] - ORDER[b.row.verdict] || a.index - b.index).map(item => item.row);
}

function lootRows(target, limit) {
    const drops = Array.isArray(target?.drops) ? target.drops : [], known = number(target?.known);
    if (!target?.found) return '';
    const shown = drops.filter(drop => drop.wanted || drop.verdict !== 'skip').slice(0, limit), rest = Math.max(0, known - shown.length);
    const spells = target.spellLabel ? `<button type="button" data-target-toggle="intel">${escapeHtml(target.spellLabel)} ▸</button>` : '';
    if (!shown.length) return `<div class="target-more"><span>${known ? target.compared ? 'No drops you need' : `${known} known drops` : 'No known drops'}</span>${spells}</div>`;
    return `<div class="spell-group-title"><span>Drops</span><span>${known} known</span></div>${shown.map(drop => `<div class="target-drop" data-target-drop="${escapeHtml(drop.name)}"><button type="button" class="target-item" data-target-item="${escapeHtml(drop.name)}">${drop.wanted ? '★ ' : ''}${escapeHtml(drop.name)}</button>${drop.verdict ? `<span class="verdict is-${drop.verdict}">${VERDICTS[drop.verdict]}</span>` : ''}<span class="target-change">${drop.gain ? `<span class="is-gain">${escapeHtml(drop.gain)}</span> ` : ''}${drop.loss ? `<span class="is-loss">${escapeHtml(drop.loss)}</span>` : ''}${!drop.gain && !drop.loss ? escapeHtml(drop.verdict === 'check' ? 'Numbers alone can’t settle this one' : drop.slots || '') : ''}</span></div>`).join('')}`
        + (rest || spells ? `<div class="target-more"><span>${rest ? target.compared ? `+${rest} you would skip` : `+${rest} more` : ''}</span>${spells}</div>` : '')
        + (!target.compared ? '<div class="target-hint">Import your inventory (Character) to see upgrades.</div>' : '');
}
function bars(rows) {
    const total = rows.reduce((sum, row) => sum + row.value, 0), several = rows.filter(row => row.value > 0).length > 1;
    return rows.filter(row => row.value > 0).sort((a, b) => b.value - a.value).map(row => `<div class="target-bar" style="--share:${(row.value / total * 100).toFixed(1)}%"><span>${escapeHtml(row.name)}${several ? ` <small>${Math.round(row.value / total * 100)}%${row.note ? ` · ${escapeHtml(row.note)}` : ''}</small>` : ''}</span><strong>${count(row.value)}</strong></div>`).join('');
}
function footer(zone) {
    return `<div class="target-foot"><button type="button" data-target-toggle="intel" title="Show or hide Zone &amp; loot">${escapeHtml(zone || 'Zone')} mobs ▾</button><button type="button" data-target-toggle="parse" title="Show or hide the full Parse">Full parse ▾</button></div>`;
}
const coin = copper => { const platinum = Math.floor(number(copper) / 1000); return platinum ? `${platinum.toLocaleString()}p` : `${Math.floor(number(copper) / 100)}g`; };
function level(minutes) { return minutes === null || minutes === undefined ? '—' : minutes >= 600 ? '10h+' : `${Math.floor(minutes / 60)}h ${Math.round(minutes % 60)}m`; }

// The same numbers as "This session", on one line under a finished fight.
function sessionLine(stats) { return stats?.active ? `<div class="target-more"><span>${escapeHtml(stats.xpPerHour)}% XP per hour</span><span>${stats.toLevelKnown ? '' : '~'}${level(stats.toLevelMinutes)} ${stats.toLevelKnown ? 'to level' : 'per level'}</span></div>` : ''; }
export function renderTarget(session = {}, { now = Date.now(), limit = 4 } = {}) {
    const fight = session.fight?.fight, foot = footer(session.zone);
    if (fight) {
        const target = session.target?.name === fight.target ? session.target : null;
        const kind = [target?.level ? `Level ${target.level}` : '', target?.named ? 'named' : ''].filter(Boolean).join(' ') + (fight.active === false ? ' · last fight' : '');
        const pet = session.fight.pet || 'Your pet';
        return `<div class="target-name">${escapeHtml(fight.target)}</div><div class="target-sub">${escapeHtml(kind.replace(/^ · /, ''))}</div>${(session.fight.immune || []).length ? `<div class="target-immune">${session.fight.immune.map(note => `<span>${escapeHtml(note)}</span>`).join('')}</div>` : ''}
            <div class="target-dps"><strong>${count(fight.totalDps)}</strong><span>DPS<br>${clock(number(fight.seconds) * 1000)}</span></div>
            ${bars([{ name:'You', value:number(fight.youDps) }, { name:`${pet} (pet)`, value:number(fight.petDps), note:fight.petOwnDps ? `${count(fight.petOwnDps)} once in` : '' }])}${fight.active === false ? sessionLine(session.stats) : ''}${lootRows(target, limit)}${foot}`;
    }
    const stats = session.stats, last = session.fight?.last, recent = (session.timers?.recent || []).slice(-3).reverse();
    const cells = stats?.active ? [['XP per hour', `${stats.xpPerHour}%`], [stats.toLevelKnown ? 'to level' : 'per level', `${stats.toLevelKnown ? '' : '~'}${level(stats.toLevelMinutes)}`], ['kills per hour', count(stats.killsPerHour)], ['coin per hour', coin(stats.coinPerHour)]] : [];
    return `<div class="target-name">${cells.length ? 'This session' : 'Waiting for combat'}</div>${last ? `<div class="target-sub">Last fight: ${escapeHtml(last.target)} · ${count(last.totalDps)} DPS</div>` : ''}
        ${cells.length ? `<div class="target-stats">${cells.map(([name, value]) => `<div><strong>${escapeHtml(value)}</strong><span>${name}</span></div>`).join('')}</div>` : ''}
        ${recent.length ? `<div class="spell-group-title"><span>Recent</span></div>${recent.map(item => `<div class="target-recent${['high', 'critical'].includes(item.priority) ? ' is-high' : ''}"><span>${escapeHtml(item.label)}</span><span>${ago(now - number(item.at))}</span></div>`).join('')}` : ''}${foot}`;
}
function ago(milliseconds) { const seconds = Math.max(0, Math.round(milliseconds / 1000)); return seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds / 3600)}h`; }
