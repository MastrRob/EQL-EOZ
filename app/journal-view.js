// The Journal screen: loot, your own drop rates, factions, named kills and the watch
// list. Numbers come from your log (desktop/log-journal.cjs).
import { clock, dueText, readClock } from './mob-watch.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const fold = value => String(value || '').toLowerCase();
export const FACTION_SPAN = 2000;
export const ago = (at, now = Date.now()) => { const minutes = Math.floor((now - at) / 60000); return !at ? '' : minutes < 1 ? 'just now' : minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`; };
const has = (query, ...parts) => { const words = fold(query).split(/\s+/).filter(Boolean), all = fold(parts.join(' ')); return words.every(word => all.includes(word)); };

export function lootRows(data, query = '', { motes = false, limit = 200 } = {}) { return [...(data?.recent || [])].reverse().filter(row => (!motes || /^mote of /i.test(row.item)) && has(query, row.item, row.mob, row.zone)).slice(0, limit); }
// How often each drop came from mobs you killed enough of to mean something.
export function dropRates(data, query = '', { least = 5, limit = 200 } = {}) {
    const kills = new Map((data?.kills || []).map(row => [`${row.zone}|${fold(row.name)}`, row]));
    return (data?.loot || []).map(row => { const killed = kills.get(`${row.zone}|${fold(row.mob)}`); return { ...row, kills:killed?.count || 0, rate:killed ? row.count / killed.count : 0 }; })
        .filter(row => has(query, row.item, row.mob, row.zone) && (row.kills >= least || (query.trim() && row.kills)))
        .sort((a, b) => b.last - a.last).slice(0, limit);
}
export function moteRates(data) {
    const byName = new Map(); let total = 0;
    for (const row of data?.loot || []) if (/^mote of /i.test(row.item)) { total += row.count; const entry = byName.get(row.item) || { name:row.item, count:0, zones:new Map() }; entry.count += row.count; entry.zones.set(row.zone, (entry.zones.get(row.zone) || 0) + row.count); byName.set(row.item, entry); }
    const hours = (data?.activeMs || 0) / 3600000;
    return { total, perHour:hours >= .5 ? total / hours : 0, rows:[...byName.values()].map(row => ({ name:row.name, count:row.count, best:[...row.zones].sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => b.count - a.count) };
}
export function factionRows(data, query = '') { return (data?.factions || []).filter(row => has(query, row.name)).map(row => ({ ...row, points:row.capped === 'max' ? Math.max(row.points, 0) : row.points, share:Math.max(-1, Math.min(1, row.points / FACTION_SPAN)) })).sort((a, b) => b.last - a.last); }

const TABS = [['loot', 'Loot'], ['rates', 'Drop rates'], ['factions', 'Factions'], ['named', 'Named kills'], ['watch', 'Watch list']];
export function mountJournal({ root, load, isNamed = () => false, watch, respawns, getZone = () => '', zoneMobs = () => [], fromLog = null, openNpc = () => {}, itemAttrs = (name, extra) => `class="${extra}"`, onChange = () => {}, now = Date.now, setInterval:every = setInterval, clearInterval:stopEvery = clearInterval } = {}) {
    if (!root) return { show() {}, hide() {} };
    let tab = 'loot', query = '', motes = false, data = null, error = '', visible = false, clockId = null, loading = false;
    const item = (name, tier = 0) => `<span ${itemAttrs(name, 'gear-name')}>${esc(name)}${tier ? ` +${tier}` : ''}</span>`, mob = name => `<button type="button" data-journal-npc="${esc(name)}">${esc(name)}</button>`;
    const list = (rows, empty) => rows.length ? `<ul class="gear-list">${rows.join('')}</ul>` : `<p class="gear-note">${empty}</p>`;
    const panes = {
        loot() {
            const rows = lootRows(data, query, { motes }), rate = moteRates(data);
            return `<label class="check-control"><input type="checkbox" data-journal-motes${motes ? ' checked' : ''}> Motes only</label>${rate.total ? `<p class="gear-note">${rate.total} motes${rate.perHour ? `, about ${rate.perHour.toFixed(1)} an hour of play` : ''}. ${rate.rows.slice(0, 4).map(row => `${row.count} ${esc(row.name)} (mostly ${esc(row.best)})`).join(' · ')}</p>` : ''}
                ${list(rows.map(row => `<li>${item(row.item, row.tier)}${row.count > 1 ? ` ×${row.count}` : ''}<span class="gear-change">${row.sold ? `sold for ${esc(row.sold)}` : row.made ? `made ${esc(row.made)}` : ''}</span><span class="gear-place">${mob(row.mob)} · ${esc(row.zone)} · ${ago(row.at, now())}</span></li>`), 'No loot matches that.')}`;
        },
        rates() { return `<p class="gear-note">What you looted, out of your kills of that mob. Loot others took is not in your log, so the real rate can be higher in a group. Mobs with fewer than 5 kills show only when you search for them.</p>${list(dropRates(data, query).map(row => `<li>${item(row.item)}<span class="gear-change"><b class="is-gain">${row.rate >= .995 ? Math.round(row.rate * 100) : (row.rate * 100).toFixed(row.rate < .1 ? 1 : 0)}%</b> ${row.count} in ${row.kills} kill${row.kills === 1 ? '' : 's'}</span><span class="gear-place">${mob(row.mob)} · ${esc(row.zone)}</span></li>`), 'Nothing matches that yet.')}`; },
        factions() { return `<p class="gear-note">Points from your log since ${data.since ? esc(new Date(data.since).toLocaleDateString()) : 'it began'}. The game’s own total also counts your race, class and deity, and anything before that date.</p>${list(factionRows(data, query).map(row => { const helps = row.by.filter(entry => entry.points > 0).slice(0, 3), hurts = row.by.filter(entry => entry.points < 0).slice(0, 3), names = rows => rows.map(entry => `${esc(entry.name)} ${entry.points > 0 ? '+' : ''}${entry.points}`).join(', ');
            return `<li class="journal-faction"><b>${esc(row.name)}</b><span class="faction-bar" role="img" aria-label="${row.points} of ${FACTION_SPAN}"><i class="${row.points < 0 ? 'is-down' : 'is-up'}" style="${row.points < 0 ? `right:50%;width:${(-row.share * 50).toFixed(1)}%` : `left:50%;width:${(row.share * 50).toFixed(1)}%`}"></i></span><span class="gear-change"><b class="${row.points < 0 ? 'is-loss' : 'is-gain'}">${row.points > 0 ? '+' : ''}${row.points}</b>${row.capped === 'max' ? ' · at its best' : row.capped === 'min' ? ' · at its worst' : ''}</span><span class="gear-place">${[helps.length && `Raises: ${names(helps)}`, hurts.length && `Lowers: ${names(hurts)}`].filter(Boolean).join(' · ')}</span></li>`; }), 'No faction changes in your log match that.')}`; },
        named() { const rows = (data.kills || []).filter(row => isNamed(row.name) && has(query, row.name, row.zone)).sort((a, b) => b.last - a.last).slice(0, 200); return list(rows.map(row => { const due = dueText(respawns?.due(row.name, row.zone, now())); return `<li>${mob(row.name)}<span class="gear-change">${row.count} kill${row.count === 1 ? '' : 's'}${due ? ` · ${due}` : ''}</span><span class="gear-place">${esc(row.zone)} · ${ago(row.last, now())} <button type="button" data-journal-watch="${esc(row.name)}">Watch</button></span></li>`; }), 'No named kills match that.'); },
        watch() {
            const zone = getZone(), rows = watch.rows.map((row, index) => ({ row, index })).filter(({ row }) => has(query, row.name, row.zone)), times = [...respawns.rows.values()].filter(row => (row.seconds || row.manual) && has(query, row.name, row.zone)).sort((a, b) => (b.killedAt || 0) - (a.killedAt || 0)).slice(0, 100);
            return `<p class="gear-note">When a mob on this list shows up on your tracking window, Zomm says so and rings it on the map. Needs Live mobs (Settings). Part of a name works: “herald” catches any herald.</p>
                <form data-journal-add class="journal-add"><input name="mob" list="journal-mobs" maxlength="80" placeholder="Mob name" aria-label="Mob to watch" required><datalist id="journal-mobs">${zoneMobs().slice(0, 400).map(name => `<option value="${esc(name)}">`).join('')}</datalist><label class="check-control"><input type="checkbox" name="here"${zone ? '' : ' disabled'}> Only in ${esc(zone || 'this zone')}</label><button type="submit">Watch</button></form>
                ${fromLog ? `<p class="gear-note"><label class="check-control"><input type="checkbox" data-journal-from-log${fromLog.get() ? ' checked' : ''}> Also tell me when one shows up in my combat log. This needs no tracking, but it cannot see a mob nobody is fighting.</label></p>` : ''}
                ${list(rows.map(({ row, index }) => `<li><label class="check-control"><input type="checkbox" data-journal-on="${index}"${row.on ? ' checked' : ''}> ${esc(row.name)}</label><span class="gear-place">${esc(row.zone || 'Any zone')} <button type="button" data-journal-remove="${index}" aria-label="Stop watching ${esc(row.name)}">Remove</button></span></li>`), 'Nothing on the list yet.')}
                <h2>Respawn times</h2><p class="gear-note">Zomm learns these when you kill a named mob and stay with Live mobs and tracking running until it is back. Type a time to set your own (6:40, 22m, 1h 10m); clear it to go back to the learned one.</p>
                <form data-journal-time class="journal-add"><input name="mob" list="journal-mobs" maxlength="80" placeholder="Named mob in ${esc(zone || 'this zone')}" aria-label="Mob to time" required><input name="time" maxlength="12" placeholder="22m" aria-label="Respawn time" required><button type="submit"${zone ? '' : ' disabled'}>Set time</button></form>
                ${list(times.map(row => `<li>${mob(row.name)}<span class="gear-change">${clock((row.manual || row.seconds) * 1000)}${row.manual ? ' · yours' : ` · learned, seen ${row.seen}×`} ${dueText(respawns.due(row.name, row.zone, now()))}</span><span class="gear-place">${esc(row.zone)}${row.manual ? ` <button type="button" data-journal-clear="${esc(row.name)}" data-zone="${esc(row.zone)}">Clear mine</button>` : ''}</span></li>`), 'No times learned yet.')}`;
        }
    };
    function render() {
        if (!visible) return;
        const active = document.activeElement, focus = root.contains(active) && active.name ? null : active?.dataset?.journalSearch !== undefined ? active.selectionStart : null;
        // Leave a form alone while you are typing in it.
        if (root.contains(active) && active.closest('form')) return;
        root.innerHTML = `<div class="journal-tabs" role="tablist">${TABS.map(([id, label]) => `<button type="button" role="tab" data-journal-tab="${id}" aria-selected="${id === tab}">${label}</button>`).join('')}</div><input type="search" data-journal-search placeholder="Search" aria-label="Search the journal" value="${esc(query)}">
            ${tab === 'watch' ? panes.watch() : data ? panes[tab]() : `<p class="gear-note">${esc(error || 'Reading your log. The first time can take a few seconds.')}</p>`}`;
        if (focus !== null) { const input = root.querySelector('[data-journal-search]'); input.focus(); input.setSelectionRange(focus, focus); }
    }
    async function refresh() { if (loading) return; loading = true; try { data = await load(); error = ''; } catch (problem) { error = problem?.message || 'Your log could not be read.'; } finally { loading = false; render(); } }
    root.addEventListener('input', event => { if (event.target.dataset.journalSearch !== undefined) { query = event.target.value.slice(0, 80); render(); } });
    root.addEventListener('change', event => { const { dataset, checked } = event.target; if (dataset.journalMotes !== undefined) { motes = checked; render(); } if (dataset.journalFromLog !== undefined) fromLog?.set(checked); if (dataset.journalOn !== undefined) { watch.toggle(Number(dataset.journalOn), checked); onChange(); } });
    root.addEventListener('submit', event => { event.preventDefault(); const form = event.target, name = form.elements.mob.value; if (form.dataset.journalAdd !== undefined) watch.add(name, form.elements.here.checked ? getZone() : ''); else { const seconds = readClock(form.elements.time.value); if (!seconds) { form.elements.time.setCustomValidity('Use 6:40, 22m or 1h 10m.'); form.elements.time.reportValidity(); form.elements.time.addEventListener('input', () => form.elements.time.setCustomValidity(''), { once:true }); return; } respawns.setManual(name.trim(), getZone(), seconds); } document.activeElement?.blur?.(); onChange(); render(); });
    root.addEventListener('click', event => {
        const at = event.target.closest?.('button')?.dataset; if (!at) return;
        if (at.journalTab) { tab = at.journalTab; render(); } else if (at.journalNpc) openNpc(at.journalNpc); else if (at.journalWatch) { watch.add(at.journalWatch); tab = 'watch'; onChange(); render(); }
        else if (at.journalRemove !== undefined) { watch.remove(Number(at.journalRemove)); onChange(); render(); } else if (at.journalClear) { respawns.setManual(at.journalClear, at.zone, 0); onChange(); render(); }
    });
    return { show() { visible = true; render(); void refresh(); clockId ||= every(() => void refresh(), 15000); }, hide() { visible = false; stopEvery(clockId); clockId = null; }, render, refresh };
}
