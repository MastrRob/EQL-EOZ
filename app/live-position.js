// The Live position switch and its status line (Settings).
export const LIVE_POSITION_TEXT = { off:'', looking:'Looking for the numbers…', reading:'Reading your position.',
    'not-found':'Can’t see the numbers. Show the compass (Alt+D) near the top of the game window and keep it uncovered. It needs the Zomm interface.',
    'no-game':'Waiting for EverQuest to be on screen.', unavailable:'The reader could not start. It will keep trying.' };
export function mountLivePosition({ root, api, onPosition = () => {}, onState = () => {}, notify = () => {} } = {}) {
    if (!root || !api?.getState) return () => {};
    const toggle = root.querySelector('[data-live-position-toggle]'), line = root.querySelector('[data-live-position-state]');
    let wanted = false;
    function show(state) {
        if (!state) return;
        if (typeof state.wanted === 'boolean') wanted = state.wanted;
        root.hidden = state.supported === false; toggle.checked = wanted;
        line.textContent = wanted ? state.enabled ? LIVE_POSITION_TEXT[state.status] || '' : 'Off while Live Map or Screen reading is turned off in Features.' : '';
        onState({ ...state, wanted });
    }
    toggle.addEventListener('change', () => { const next = toggle.checked; void Promise.resolve(api.setEnabled(next)).then(show).catch(error => { toggle.checked = !next; notify(error?.message || 'Live position could not be changed.'); }); });
    const stops = [api.onState?.(show), api.onPosition?.(onPosition)];
    void Promise.resolve(api.getState()).then(show).catch(() => {});
    return () => stops.forEach(stop => stop?.());
}
