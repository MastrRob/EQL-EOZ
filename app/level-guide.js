// Goals → Where to level: zones that fit your level, how you did in them, and the way there.
import { DUNGEONS, FIT_TEXT, fit, rangeText, resultsNear, suggestZones } from './zone-levels.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
export const tierText = tier => { const match = /^(\d+) (.+)$/.exec(tier || ''); return match ? `${match[2]} (${match[1]})` : ''; };
const levelsText = row => row.from === row.to ? `level ${row.from}` : `levels ${row.from}–${row.to}`;
export const paceText = row => [row.perHour ? `${Math.round(row.perHour)}% an hour` : '', row.perKill ? `${row.perKill.toFixed(row.perKill < 10 ? 1 : 0)}% a kill` : '', row.deaths ? plural(row.deaths, 'death') : 'no deaths'].filter(Boolean).join(', ');

/** data: { level, zones:[{ name, label, info, steps, wants, stars, lock }], leveling, here, idOf } */
export function levelGuideHtml({ level = 0, mine = 0, zones = [], leveling = null, here = '', idOf = name => name, notes = true, openAll = false } = {}) {
    const ask = `<p class="level-ask"><label>Level <input type="number" min="1" max="60" value="${level || ''}" data-level-pick></label>${mine && level !== mine ? ` <button type="button" data-level-mine>Back to mine (${mine})</button>` : ''}
        <label class="check-control"><input type="checkbox" data-level-notes${notes ? ' checked' : ''}> Tell me when my XP drops off or I outgrow a zone</label></p>`;
    if (!level) return `${ask}<p class="gear-note">Zomm does not know your level yet. Type /who in game, or put it in above.</p>`;
    if (!zones.some(zone => zone.info)) return `${ask}<p class="gear-note">Waiting for the wiki’s mob levels.</p>`;
    const { now, before } = resultsNear(leveling, level), byZone = new Map();
    for (const row of [...now, ...before]) { const id = idOf(row.zone); byZone.set(id, [...(byZone.get(id) || []), row]); }
    const resultLine = row => `<span class="level-mine${row.before ? ' is-before' : ''}">${row.before ? 'Before you reincarnated' : 'You'}${row.tier ? `, ${esc(tierText(row.tier))}` : ''}, ${levelsText(row)}: ${paceText(row)}</span>`;
    const zoneRow = zone => { const kind = fit(zone.info, level), lock = zone.lock, own = byZone.get(zone.name) || [];
        const facts = [DUNGEONS.has(zone.name) ? 'dungeon' : '', zone.name === here ? 'you are here' : zone.steps > 0 ? `${plural(zone.steps, 'step')} away` : '', zone.stars ? `${plural(zone.stars, 'starred item')}` : '', zone.goals ? `${plural(zone.goals, 'mob')} for your quests` : '',
            lock && lock.have !== true ? lock.soft ? 'has a key, but there is another way in' : lock.have === false ? `you need ${lock.say}` : `needs ${lock.say}` : ''].filter(Boolean);
        return `<li class="level-zone is-${kind}"><span class="level-range" title="${esc(FIT_TEXT[kind] || '')} at level ${level}">${rangeText(zone.info)}</span><span><b>${esc(zone.label)}</b> <span class="gear-place">${esc(facts.join(' · '))}</span>${own.map(row => `<br>${resultLine(row)}`).join('')}</span><span>${zone.name === here ? '' : `<button type="button" data-level-route="${esc(zone.name)}">Route</button>`}</span></li>`; };
    // A zone behind a key you do not have is no use tonight.
    const open = zones.filter(zone => !(zone.lock && zone.lock.have === false && !zone.lock.soft)), right = suggestZones(open, level), tough = suggestZones(open, level, 'tough'), shut = suggestZones(zones.filter(zone => !open.includes(zone)), level);
    const block = (title, rows, limit, note = '') => rows.length ? `<section class="gear-block"><div class="gear-head"><h2>${title}</h2><span>${rows.length}</span></div>${note ? `<p class="gear-note">${note}</p>` : ''}<ul class="gear-list">${rows.slice(0, openAll ? 99 : limit).map(zoneRow).join('')}</ul>${rows.length > limit ? `<button type="button" class="text-button" data-level-all>${openAll ? 'Show fewer' : `Show all ${rows.length}`}</button>` : ''}</section>` : '';
    const table = rows => `<table class="level-table"><thead><tr><th>Where</th><th>Levels</th><th>XP an hour</th><th>XP a kill</th><th>Kills</th><th>Deaths</th><th>Time</th></tr></thead><tbody>${rows.map(row => `<tr${row.before ? ' class="is-before"' : ''}><td>${esc(row.zone)}${row.tier ? ` <span class="gear-place">${esc(tierText(row.tier))}</span>` : ''}${row.before ? ' <span class="gear-place">before you reincarnated</span>' : ''}</td><td>${row.from === row.to ? row.from : `${row.from}–${row.to}`}</td><td>${row.perHour ? `${Math.round(row.perHour)}%` : '<span class="gear-place">too few kills</span>'}</td><td>${row.perKill.toFixed(1)}%</td><td>${row.kills}</td><td class="${row.deaths ? 'is-loss' : ''}">${row.deaths || '–'}</td><td>${row.ms >= 3600000 ? `${Math.floor(row.ms / 3600000)}h ${Math.round(row.ms % 3600000 / 60000)}m` : `${Math.round(row.ms / 60000)}m`}</td></tr>`).join('')}</tbody></table>`;
    const own = [...now, ...before].filter(row => row.kills >= 3).slice(0, 10);
    return `${ask}${own.length ? `<section class="gear-block"><div class="gear-head"><h2>How you did around level ${level}</h2></div>${table(own)}<p class="gear-note">From your log, levels ${Math.max(1, level - 3)} to ${level + 1}. Time includes getting back after a death. Breaks over ten minutes are left out.</p></section>` : ''}
        ${block('About right', right, 10)}${block('Tough, but in reach', tough, 5, 'Plenty here is 4 to 9 levels above you.')}${block('You need a key first', shut, 3)}
        <p class="gear-note">Ranges are where most mobs sit in the normal zone, from the EQL wiki. Difficulty instances are harder. The order goes by how many mobs fit your level, room to grow, how far it is and what you want from there. It does not measure XP; your own results do.</p>`;
}
