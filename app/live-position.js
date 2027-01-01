// The Live position switch and its status line (Settings).
export const LIVE_POSITION_TEXT = { off:'', looking:'Looking for the numbers…', reading:'Reading your position.',
    'not-found':'Can’t see the numbers. Show the compass (Alt+D) near the top of the game window and keep it uncovered. It needs the Zomm interface.',
    'no-game':'Waiting for EverQuest to be on screen.', unavailable:'The reader could not start. It will keep trying.' };
export const LIVE_MOBS_TEXT = { off:'', looking:'Looking for the game’s map…', reading:'Reading the dots.', 'no-settings':'Can’t find this character’s interface settings file. Pick your character log first.',
    'no-map':'Can’t see the game’s map. Open it, pick the “Zomm mini map” layout, zoom until your yellow arrow and some walls or part of the green circle show, and keep it uncovered, or turn on the setting below if Zomm’s map sits on top. If you just moved it, give it a few seconds.',
    'too-big':'The game’s map window is too big to read. Pick the “Zomm mini map” layout.', 'no-game':'Waiting for EverQuest to be on screen.', unavailable:'The reader could not start. It will keep trying.',
    'no-position':'Waiting for your position from the compass.', 'no-scale':'Found the map, but its walls don’t line up yet. Click Center on it to center it on you.' };
// The short form for the map itself, only for trouble worth a look, and only once it has lasted.
const MOB_NOTES = { 'no-map':'can’t see the game’s map. Open it and keep it uncovered', 'too-big':'the game’s map window is too big to read', 'no-scale':'can’t line up the game’s map. Click Center on it', 'no-position':'waiting for your position', 'no-settings':'can’t find this character’s interface settings', unavailable:'the reader could not start. It keeps trying' };
export class MobNote {
    constructor({ wait = 8000 } = {}) { this.wait = wait; this.status = ''; this.since = 0; }
    look(status, at) { if (status !== this.status) { this.status = status; this.since = at; } return MOB_NOTES[status] && at - this.since >= this.wait ? `No mob dots: ${MOB_NOTES[status]}.` : ''; }
}
export function mountLivePosition({ root, api, onPosition = () => {}, onState = () => {}, onMobs = () => {}, readMobs = () => null, onMobNote = () => {}, notify = () => {} } = {}) {
    if (!root || !api?.getState) return () => {};
    const toggle = root.querySelector('[data-live-position-toggle]'), line = root.querySelector('[data-live-position-state]');
    const mobs = root.querySelector('[data-live-mobs-toggle]'), under = root.querySelector('[data-live-mobs-under]'), mobsLine = root.querySelector('[data-live-mobs-state]');
    let wanted = false, mobState = null; const note = new MobNote();
    // The desktop side knows whether the picture arrives; the reader knows what it saw in it.
    function showMobs() {
        if (!mobsLine) return;
        const read = mobState?.status === 'reading' ? readMobs() : null, status = read && read.status !== 'looking' ? read.status : mobState?.status, text = mobState?.wanted ? LIVE_MOBS_TEXT[status] || '' : '';
        const line = status === 'reading' && read ? `Reading ${read.dots} mob${read.dots === 1 ? '' : 's'}${read.names ? ` and ${read.names} names` : '. No names: open the tracking window'}.` : text;
        if (mobsLine.textContent !== line) mobsLine.textContent = line;
        onMobNote(note.look(mobState?.wanted && mobState.enabled !== false ? status : '', Date.now()));
    }
    function show(state) {
        if (!state) return;
        if (typeof state.wanted === 'boolean') wanted = state.wanted;
        root.hidden = state.supported === false; toggle.checked = wanted;
        line.textContent = wanted ? state.enabled ? LIVE_POSITION_TEXT[state.status] || '' : 'Off while Live Map or Screen reading is turned off in Features.' : '';
        if (state.mobs) { mobState = { ...state.mobs }; if (mobs) mobs.checked = mobState.wanted === true; if (under) { under.checked = mobState.underMap === true; under.disabled = !mobState.wanted; } showMobs(); }
        onState({ ...state, wanted });
    }
    toggle.addEventListener('change', () => { const next = toggle.checked; void Promise.resolve(api.setEnabled(next)).then(show).catch(error => { toggle.checked = !next; notify(error?.message || 'Live position could not be changed.'); }); });
    const flip = (input, call, message) => input?.addEventListener('change', () => { const next = input.checked; void Promise.resolve(call?.(next)).then(show).catch(error => { input.checked = !next; notify(error?.message || message); }); });
    flip(mobs, api.setMobs, 'Live mobs could not be changed.'); flip(under, api.setUnderMap, 'That setting could not be changed.');
    const clock = mobsLine ? setInterval(showMobs, 1000) : null;
    const stops = [api.onState?.(show), api.onPosition?.(onPosition), api.onMobs?.(value => { onMobs(value); }), api.onMobsState?.(state => { mobState = { ...mobState, ...state }; showMobs(); }), () => clearInterval(clock)];
    void Promise.resolve(api.getState()).then(show).catch(() => {});
    return () => stops.forEach(stop => stop?.());
}
