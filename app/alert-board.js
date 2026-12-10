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
    const fight = state.fight ? `${state.fight.name} · ${state.fight.dps.toLocaleString()} DPS · ${clock(state.fight.duration * 1000)}` : state.sessionDps ? `Session ${state.sessionDps.toLocaleString()} DPS` : '';
    return { who, fight };
}

export function mountBoard({ document = globalThis.document, api = globalThis.eyeOfZommBoard, now = () => Date.now(), setInterval = globalThis.setInterval } = {}) {
    const $ = id => document.getElementById(id);
    let state = { available:false, alerts:[], timers:[], recent:[], notifications:[] }, receivedAt = now();
    function render() {
        const at = now(), elapsed = at - receivedAt;
        document.documentElement.style.setProperty('--scale', String(state.fontScale || 1));
        const { who, fight } = headline(state);
        $('board-who').textContent = who; $('board-fight').textContent = fight;
        $('board-clear').textContent = state.available ? 'All clear' : 'Offline';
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
        $('board-timers').innerHTML = timers.length ? timers.map(timer => timerRow(timer, elapsed)).join('') : '<p class="board-empty">No active timers</p>';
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
