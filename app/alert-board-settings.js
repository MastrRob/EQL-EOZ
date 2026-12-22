// Settings → Alert board. Chooses the monitor (e.g. a XENEON EDGE) for the
// opaque full-screen board; the native host owns the window itself.
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

export function boardDisplayOptions(state = {}) {
    const displays = Array.isArray(state.displays) ? state.displays : [];
    if (!displays.length) return '<option value="">No displays found</option>';
    const chosen = displays.some(display => display.id === state.displayId) ? state.displayId : null;
    return (chosen === null ? '<option value="" selected>Choose a display…</option>' : '') + displays.map(display => `<option value="${escapeHtml(display.id)}" ${display.id === chosen ? 'selected' : ''}>${escapeHtml(display.label)}${display.primary ? ' · main display' : ''}</option>`).join('');
}

export function mountAlertBoardSettings({ root = globalThis.document?.getElementById('alert-board-settings'), api = globalThis.eyeOfZommAlertBoard } = {}) {
    if (!root) return { refresh() {}, dispose() {} };
    root.innerHTML = `<style>#alert-board-settings .board-settings-grid{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin:10px 0}#alert-board-settings select{min-width:260px}#alert-board-settings .overlay-controller-note{font-size:calc(10px * var(--ui-font-scale,1));color:#9ba8b8;line-height:1.5;margin:8px 0}</style>
        <h2>Alert board</h2>
        <p class="overlay-controller-note">A full-screen, high-contrast board on a second monitor such as a Corsair XENEON EDGE: critical alerts flash red for a few seconds, timers show as big bars, and recent alerts are listed. It never covers the game.</p>
        <div class="board-settings-grid">
            <label class="check-control"><input type="checkbox" data-board-enabled> Show the alert board</label>
            <label>Display <select data-board-display></select></label>
            <label>Text size <select data-board-scale><option value="0.85">Small</option><option value="1">Normal</option><option value="1.25">Large</option><option value="1.5">Largest</option></select></label>
            <button class="secondary-button" type="button" data-board-test>Send a test alert</button>
        </div>
        <p class="overlay-controller-note">Without a second monitor, critical alerts and a lost pet appear as a red banner over the game. Clicks go straight through it.</p>
        <div class="board-settings-grid"><label>Alert banner over the game <select data-banner-mode><option value="auto">When the alert board is off</option><option value="always">Always</option><option value="off">Never</option></select></label></div>
        <p class="overlay-controller-note" data-board-shortcut></p>
        <p class="overlay-controller-note" role="status" aria-live="polite" data-board-status></p>`;
    const $ = selector => root.querySelector(selector);
    let state = null, disposed = false;
    const status = message => { $('[data-board-status]').textContent = message || ''; };
    function render() {
        const supported = Boolean(api?.getState) && state;
        root.querySelectorAll('input,select,button').forEach(element => { element.disabled = !supported; });
        if (!supported) { $('[data-board-shortcut]').textContent = 'The alert board is available in the desktop app.'; return; }
        $('[data-board-enabled]').checked = state.enabled === true;
        $('[data-board-display]').innerHTML = boardDisplayOptions(state);
        $('[data-board-scale]').value = String([0.85, 1, 1.25, 1.5].reduce((best, value) => Math.abs(value - state.fontScale) < Math.abs(best - state.fontScale) ? value : best, 1));
        $('[data-banner-mode]').value = state.bannerMode || 'auto';
        $('[data-board-test]').disabled = (!state.enabled || state.displayId === null) && state.bannerMode === 'off';
        $('[data-board-shortcut]').textContent = state.shortcutRegistered ? `Critical alerts clear on their own. To clear one early, tap it or press ${state.shortcut}. Double-tap empty space to open Eye of Zomm.` : 'Critical alerts clear on their own. The clear-early hotkey is unavailable (another app may use it).';
    }
    async function refresh() { if (disposed || !api?.getState) { render(); return; } try { state = await api.getState(); } catch { state = null; } if (!disposed) render(); }
    async function set(value, message) {
        try { state = await api.set(value); status(message); } catch (error) { status(error?.message || 'The alert board setting could not be saved.'); await refresh(); return; }
        if (!disposed) render();
    }
    function change(event) {
        if (event.target.matches('[data-board-enabled]')) {
            if (event.target.checked && state?.displayId === null) { event.target.checked = false; status('Choose a display first.'); return; }
            void set({ enabled:event.target.checked }, event.target.checked ? 'Alert board shown.' : 'Alert board hidden.');
        } else if (event.target.matches('[data-board-display]') && event.target.value !== '') {
            void set({ displayId:Number(event.target.value) }, 'Display saved.');
        } else if (event.target.matches('[data-banner-mode]')) void set({ bannerMode:event.target.value }, 'Alert banner setting saved.');
        else if (event.target.matches('[data-board-scale]')) void set({ fontScale:Number(event.target.value) }, 'Text size saved.');
    }
    async function click(event) {
        if (!event.target.closest?.('[data-board-test]')) return;
        try { state = await api.test(); status('Test alert sent. It clears on its own after 8 seconds.'); } catch (error) { status(error?.message || 'The test could not be sent.'); }
    }
    root.addEventListener('change', change); root.addEventListener('click', click);
    void refresh();
    return { refresh, dispose() { disposed = true; root.removeEventListener('change', change); root.removeEventListener('click', click); } };
}
