// Alert board renderer. Presentation only: it draws the bounded state pushed
// by the native host and can acknowledge alerts. No parser or timer engine.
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

// Show as many rows as the pane has room for. Lists are given in priority
// order (harmful before buffs); rows are trimmed from the last list first and
// replaced by a "+N more" line only when the pane is genuinely full.
export function fitLists(pane, lists, elapsed = 0) {
    const visible = lists.map(list => list.items.filter(item => item.remainingMs - elapsed > 0).length);
    const limits = [...visible];
    const draw = () => lists.forEach((list, index) => { list.element.innerHTML = effectList(list.items, list.kind, elapsed, limits[index]); });
    const over = () => pane.scrollHeight > pane.clientHeight + 1;
    draw();
    for (let index = lists.length - 1; index >= 0 && over(); index -= 1) {
        while (limits[index] > (index === 0 ? 1 : 0) && over()) { limits[index] -= 1; draw(); }
    }
    return limits;
}

export function mountBoard({ document = globalThis.document, api = globalThis.eyeOfZommBoard, now = () => Date.now(), setInterval = globalThis.setInterval } = {}) {
    const $ = id => document.getElementById(id);
    let state = { available:false, alerts:[], timers:[], recent:[], notifications:[] }, receivedAt = now();
    function render() {
        const at = now(), elapsed = at - receivedAt;
        document.documentElement.style.setProperty('--scale', String(state.fontScale || 1));
        const { who, fight } = headline(state);
        $('board-who').textContent = who; $('board-fight').textContent = fight;
        const harmful = state.onYou?.harmful || [], buffs = state.onYou?.buffs || [], mine = state.mine || [];
        fitLists($('board-harmful').closest('section'), [{ element:$('board-harmful'), items:harmful, kind:'harmful' }, { element:$('board-buffs'), items:buffs, kind:'buff' }], elapsed);
        const anyOnYou = harmful.concat(buffs).some(effect => effect.remainingMs - elapsed > 0);
        $('board-clear').hidden = anyOnYou;
        $('board-clear').textContent = !state.available ? 'Offline' : state.spellsReady === false ? 'Spell list loading…' : 'Nothing on you';
        const mineShown = mine.some(effect => effect.remainingMs - elapsed > 0);
        $('board-mine-title').hidden = !mineShown;
        $('board-stats').innerHTML = statsList(state.stats);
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
        const timers = state.timers || [];
        $('board-timers').innerHTML = timers.length ? timers.slice(0, mineShown ? 4 : 8).map(timer => timerRow(timer, elapsed)).join('') : '<p class="board-empty">No active timers</p>';
        fitLists($('board-mine').closest('section'), [{ element:$('board-mine'), items:mine, kind:'mine' }], elapsed);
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
