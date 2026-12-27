// Alert board renderer. Presentation only: it draws the bounded state pushed
// by the native host and can acknowledge alerts. No parser or timer engine.
import { combatSections, classLabel } from './combat-sections.js';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const clock = milliseconds => {
    const total = Math.max(0, Math.round(Number(milliseconds) / 1000) || 0), hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = total % 60;
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
};
const ago = (at, now) => { const seconds = Math.max(0, Math.round((now - at) / 1000)); return seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds / 3600)}h`; };
const validColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;

// Pure renderers, exported for tests.
export function timerRow(timer, elapsedSinceState = 0) {
    const running = timer.status === 'running';
    const remaining = Math.max(0, timer.remainingMs - (running ? elapsedSinceState : 0));
    const fraction = timer.durationMs ? Math.min(1, Math.max(0, remaining / timer.durationMs)) : 0;
    const value = timer.countUp ? `+${clock(timer.durationMs - remaining)}` : clock(remaining);
    const tone = timer.countUp ? validColor(timer.color, '#3f8f6a') : remaining <= timer.lowMs ? validColor(timer.lowColor, '#d0463c')
        : timer.warningMs && remaining <= timer.warningMs ? validColor(timer.warningColor, '#c9a13f') : validColor(timer.color, '#3f8f6a');
    const fill = timer.countUp ? 100 : fraction * 100;
    return `<div class="board-timer ${running ? '' : 'is-paused'}" style="--fill:${fill.toFixed(1)}%;--timer-color:${tone}"><span class="board-timer-fill"></span><span class="board-timer-label">${escapeHtml(timer.label)}${running ? '' : ' (paused)'}</span><span class="board-timer-value">${value}</span></div>`;
}
export function recentList(recent = [], now = Date.now()) {
    return recent.map(item => `<li class="${item.priority}"><span>${escapeHtml(item.label)}</span><span>${ago(item.at, now)}</span></li>`).join('');
}
export function headline(state = {}) {
    if (!state.available) return { who:'Waiting for Eye of Zomm…', fight:'' };
    const who = [state.character, state.zone].filter(Boolean).join(' · ') || 'Eye of Zomm';
    const f = state.fight;
    const dps = f ? (f.petDps ? `You ${f.youDps.toLocaleString()} · Pet ${f.petDps.toLocaleString()} · Total ${f.dps.toLocaleString()} DPS` : `${f.dps.toLocaleString()} DPS`) : '';
    const fight = f ? `${f.active === false ? 'Last: ' : ''}${f.name} · ${dps} · ${clock(f.duration * 1000)}` : state.sessionDps ? `Session ${state.sessionDps.toLocaleString()} DPS` : '';
    return { who, fight };
}

export function effectRow(effect, kind, elapsed = 0) {
    const remaining = Math.max(0, effect.remainingMs - elapsed);
    const fill = effect.open ? 100 : effect.durationMs ? Math.min(100, remaining / effect.durationMs * 100) : 0;
    const low = !effect.open && kind === 'buff' && remaining <= 60000;
    const label = kind === 'mine' ? `${escapeHtml(effect.name)} <span class="est">→</span> ${escapeHtml(effect.target)}` : escapeHtml(effect.name);
    const estimate = effect.ambiguous || effect.estimated ? '<span class="est">~</span>' : '';
    return `<div class="board-effect ${kind}${effect.fresh ? ' fresh' : ''}${low ? ' low' : ''}" style="--fill:${fill.toFixed(1)}%"><i class="board-effect-fill"></i><span class="name">${label}</span><span class="value">${effect.open ? 'on' : `${estimate}${clock(remaining)}`}</span></div>`;
}
export function effectList(list = [], kind, elapsed = 0, limit = 8) {
    // Least time left on top, re-sorted on every draw.
    const shown = list.filter(effect => effect.remainingMs - elapsed > 0).sort((left, right) => left.remainingMs - right.remainingMs);
    return shown.slice(0, limit).map(effect => effectRow(effect, kind, elapsed)).join('') + (shown.length > limit ? `<p class="board-more">+${shown.length - limit} more</p>` : '');
}
export function statsList(stats) {
    if (!stats?.active) return '';
    const ttl = stats.toLevelMinutes === null ? '—' : stats.toLevelMinutes >= 600 ? '10h+' : `${Math.floor(stats.toLevelMinutes / 60)}h ${stats.toLevelMinutes % 60}m`;
    const coin = copper => { const value = Math.max(0, Math.round(copper)); const p = Math.floor(value / 1000); return p ? `${p.toLocaleString()}p` : `${Math.floor(value / 100)}g`; };
    const rows = [['XP / hour', `${stats.xpPerHour}%`], [stats.toLevelKnown ? 'To level' : 'Per level', `${stats.toLevelKnown ? '' : '~'}${ttl}`],
        ['Kills / hour', String(stats.killsPerHour)], ['Coin / hour', coin(stats.coinPerHour)]];
    return rows.map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
}

const TONES = { mine:'#a59cf0', low:'#ff7f76', harmful:'#ff7f76', heal:'#7fcf9c', song:'#74b6e8', discipline:'#e8c66a', wait:'#7f8b9a' };
const boardRow = row => `<div class="board-row${row.fresh && row.tone === 'harmful' ? ' fresh' : ''}" style="--fill:${row.fill.toFixed(1)}%;--tone:${TONES[row.tone] || TONES.mine}"><i class="board-ring"></i><span class="name">${escapeHtml(row.name)}${row.note ? ` <small>${escapeHtml(row.note)}</small>` : ''}</span><span class="value">${escapeHtml(row.value)}</span><u></u></div>`;
export function sectionHtml(section, limit = section.rows.length) {
    if (!limit) return '';
    const more = section.rows.length - limit;
    return `<div class="board-section board-${section.id}"><h2><span>${escapeHtml(section.title)}</span><span>${escapeHtml([section.side, more > 0 ? `+${more} more` : ''].filter(Boolean).join(' · '))}</span></h2>${section.rows.slice(0, limit).map(boardRow).join('')}</div>`;
}
// What goes in each column, from the same grouping as the Triggers overlay.
export function boardColumns(state = {}, elapsed = 0) {
    const view = combatSections({ spells:{ enabled:true, settings:{ overlayTanking:state.tankingMode }, harmful:state.onYou?.harmful, buffs:state.onYou?.buffs, mine:state.mine, disciplines:state.disciplines, cooldowns:state.cooldowns, primed:state.buffsKnown },
        fight:{ petState:state.petState, fight:state.fight ? { target:state.fight.name } : null }, defense:state.defense }, elapsed);
    const you = view.sections.filter(section => section.id === 'harmful'), combat = view.sections.filter(section => section.id !== 'harmful');
    if (view.buffs.count) you.push({ id:'buffs', title:'Buffs on you', side:`${view.buffs.count} on, next to fade`, rows:view.buffs.rows, quiet:true });
    if (view.others.length) combat.push({ id:'others', title:'Your buffs on others', side:'', rows:view.others, quiet:true });
    if (view.tanking) combat.splice(combat.findIndex(section => section.id === 'control') + 1, 0, { id:'tanking', title:'Tanking', side:view.tanking.stance ? `${view.tanking.stance} stance` : 'last 30 seconds',
        rows:view.tanking.rows.map(([name, value]) => ({ name, value, note:'', tone:'wait', fill:0 })) });
    return { pet:view.pet, you, combat, buffsKnown:view.buffs.known };
}
// As many rows as the pane has room for: the last section gives up rows first,
// then earlier ones, but every section keeps at least one while it can.
export function fitSections(pane, element, sections) {
    const limits = sections.map(section => section.rows.length);
    const draw = () => { element.innerHTML = sections.map((section, index) => sectionHtml(section, limits[index])).join(''); };
    const over = () => pane.scrollHeight > pane.clientHeight + 1;
    draw();
    for (const floor of [1, 0]) for (let index = sections.length - 1; index >= 0 && over(); index -= 1) while (limits[index] > floor && over()) { limits[index] -= 1; draw(); }
    return limits;
}

export function mountBoard({ document = globalThis.document, api = globalThis.eyeOfZommBoard, now = () => Date.now(), setInterval = globalThis.setInterval } = {}) {
    const $ = id => document.getElementById(id);
    let state = { available:false, alerts:[], timers:[], recent:[], notifications:[] }, receivedAt = now();
    function render() {
        const at = now(), elapsed = at - receivedAt;
        document.documentElement.style.setProperty('--scale', String(state.fontScale || 1));
        const { who, fight } = headline(state), f = state.fight;
        $('board-who').textContent = who; $('board-fight').textContent = f ? '' : fight;
        $('board-classes').hidden = !state.available; $('board-classes').textContent = classLabel(state.classes);
        $('board-target').textContent = f ? `${f.active === false ? 'Last: ' : ''}${f.name}` : ''; $('board-dps').hidden = !f;
        if (f) {
            $('board-dps-total').textContent = f.dps.toLocaleString(); $('board-dps-label').textContent = 'DPS';
            $('board-dps-parts').textContent = `${f.petDps ? `you ${f.youDps.toLocaleString()} · pet ${f.petDps.toLocaleString()}${f.petOwnDps ? ` (${f.petOwnDps.toLocaleString()} since it joined)` : ''} · ` : ''}${clock(f.duration * 1000)}`;
        }
        const columns = boardColumns(state, elapsed), pet = columns.pet;
        $('board-pet').innerHTML = pet ? `<div class="board-pet${pet.lost ? ' is-lost' : ''}"><span class="name">${escapeHtml(pet.name)}<small>${escapeHtml(pet.note)}</small></span><span class="value">${escapeHtml(pet.value)}</span></div>` : '';
        const timers = state.timers || [];
        $('board-timers').innerHTML = timers.slice(0, columns.combat.length ? 3 : 8).map(timer => timerRow(timer, elapsed)).join('');
        fitSections($('board-you').closest('section'), $('board-you'), columns.you);
        if (!columns.you.length) $('board-you').innerHTML = `<p class="board-idle">${!state.available ? 'Offline' : state.spellsReady === false ? 'Spell list loading…' : columns.buffsKnown ? 'No buffs on you in the log' : 'Buffs not known yet'}</p>`;
        fitSections($('board-combat').closest('section'), $('board-combat'), columns.combat);
        $('board-idle').hidden = Boolean(timers.length || columns.combat.length);
        $('board-stats').innerHTML = statsList(state.stats); $('board-stats-title').hidden = !state.stats?.active;
        const tell = state.lastTell;
        $('board-tell').hidden = !tell;
        if (tell) $('board-tell').innerHTML = `<strong>${escapeHtml(tell.from)}</strong> <span class="est">${ago(tell.at, at)} ago</span><br>${escapeHtml(tell.text)}`;
        // Alerts clear on their own; hide one locally the moment its time is up.
        const shown = (state.alerts || []).filter(item => !item.expiresAt || item.expiresAt > at - 0);
        const alert = shown.at(-1), button = $('board-critical');
        button.hidden = !alert;
        if (alert) {
            button.dataset.alertId = alert.id;
            $('board-critical-label').textContent = alert.label + (alert.count > 1 ? ` ×${alert.count}` : '');
            const others = shown.length - 1;
            $('board-critical-more').textContent = others > 0 ? `+${others} more critical alert${others === 1 ? '' : 's'}` : `${ago(alert.createdAt, at)} ago`;
            const left = alert.expiresAt ? Math.max(0, Math.ceil((alert.expiresAt - at) / 1000)) : 0;
            $('board-critical-hint').textContent = left ? `Clears in ${left}s · tap to clear now` : 'Tap to clear';
        }
        $('board-notice').innerHTML = (state.notifications || []).filter(item => item.expiresAt > at - elapsed).map(item => `<div>${escapeHtml(item.label)}</div>`).join('');
        $('board-recent').innerHTML = recentList(state.recent || [], at);
    }
    function receive(next) { if (!next || typeof next !== 'object') return; state = next; receivedAt = now(); render(); }
    $('board-critical').addEventListener('click', () => {
        const id = $('board-critical').dataset.alertId || '';
        state = { ...state, alerts:(state.alerts || []).filter(alert => alert.id !== id) }; render();
        void api?.acknowledge?.(id);
    });
    document.addEventListener('dblclick', event => { if (!event.target.closest?.('#board-critical')) void api?.showMain?.(); });
    api?.onState?.(receive);
    void api?.getState?.().then(receive).catch(() => {});
    setInterval(render, 250);
    render();
    return { render, receive };
}

if (globalThis.document?.getElementById('board')) mountBoard();
