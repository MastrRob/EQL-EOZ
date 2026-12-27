// Settings → Spell timers. The spell list comes from the EQL wiki and is
// cached on this PC; the tracker itself runs in the shared overlay session.
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

export function catalogLine(status = {}, now = Date.now()) {
    if (status.refreshing) return 'Downloading the spell list from the EQL wiki…';
    if (!status.count) return status.error ? `The spell list could not be downloaded: ${escapeHtml(status.error)}` : 'The spell list downloads from the EQL wiki shortly after Eye of Zomm starts.';
    const days = Math.floor((now - status.fetchedAt) / 86400000);
    return `${status.count.toLocaleString()} spells from the EQL wiki · updated ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}${status.error ? ` · last refresh failed: ${escapeHtml(status.error)}` : ''}`;
}

export function mountSpellTimerSettings({ root = globalThis.document?.getElementById('spell-timer-settings'), session, api, onCatalog = () => {}, now = Date.now,
    setInterval = globalThis.setInterval, clearInterval = globalThis.clearInterval } = {}) {
    if (!root || !session?.setSpellSettings) return { refresh() {}, dispose() {} };
    root.innerHTML = `<style>#spell-timer-settings .spell-grid{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:10px 0}#spell-timer-settings .note{font-size:calc(10px * var(--ui-font-scale,1));color:#9ba8b8;line-height:1.5;margin:8px 0}#spell-timer-settings input[type=number]{width:70px}</style>
        <h2>Spell timers</h2>
        <p class="note">Automatic countdowns for harmful effects on you, your buffs, and your spells on mobs (mez, slow, Tash, DoTs). Durations and messages come from the EQL wiki; timers learn from your log when a spell lasts longer than the wiki says, and a “worn off” line always ends one. A “~” means the time is an estimate (someone else cast it, or several spells share the message).</p>
        <div class="spell-grid">
            <label class="check-control"><input type="checkbox" data-spell="enabled"> Track spells automatically</label>
            <label class="check-control"><input type="checkbox" data-spell="announceHarmful"> Say harmful effects on me</label>
            <fieldset class="spell-overlay-groups"><legend>Show in the Triggers overlay</legend>
            <label class="check-control"><input type="checkbox" data-spell="overlayHarmful"> Harmful on me</label>
            <label class="check-control"><input type="checkbox" data-spell="overlayBuffs"> Buffs on me</label>
            <label class="check-control"><input type="checkbox" data-spell="overlayMine"> My spells on mobs</label>
            <label class="check-control"><input type="checkbox" data-spell="overlayCooldowns"> Cooldowns</label>
            <label>Tanking <select data-spell="overlayTanking"><option value="auto">When I am being hit without a pet</option><option value="always">Always</option><option value="off">Off</option></select></label></fieldset>
            <label class="check-control"><input type="checkbox" data-spell="announceControl"> Say when a mez is about to break</label>
            <label class="check-control"><input type="checkbox" data-spell="announceImmune"> Say when a mob can't be charmed, mezzed, rooted, snared, slowed or feared</label>
            <label class="check-control"><input type="checkbox" data-spell="announceReady"> Say when a cooldown of a minute or more is ready</label>
            <label>Buff ending reminder <select data-spell="buffReminderSeconds"><option value="0">Off</option><option value="30">30 seconds</option><option value="60">1 minute</option><option value="120">2 minutes</option></select></label>
            <label>My level <input type="number" min="0" max="125" data-spell="level" placeholder="Auto"></label>
        </div>
        <p class="note" data-spell-catalog></p>
        <button class="secondary-button" type="button" data-spell-refresh>Refresh spell list now</button>`;
    const $ = selector => root.querySelector(selector);
    let status = {}, disposed = false;
    function render() {
        const state = session.getSpells?.() || {};
        const settings = state.settings || {};
        $('[data-spell="enabled"]').checked = settings.enabled !== false;
        $('[data-spell="announceHarmful"]').checked = settings.announceHarmful !== false;
        $('[data-spell="announceImmune"]').checked = settings.announceImmune !== false;
        $('[data-spell="announceReady"]').checked = settings.announceReady === true;
        for (const name of ['overlayHarmful', 'overlayBuffs', 'overlayMine', 'overlayCooldowns']) $(`[data-spell="${name}"]`).checked = settings[name] !== false;
        $('[data-spell="announceControl"]').checked = settings.announceControl !== false; $('[data-spell="overlayTanking"]').value = settings.overlayTanking || 'auto';
        $('[data-spell="buffReminderSeconds"]').value = String(settings.buffReminderSeconds ?? 60);
        const level = $('[data-spell="level"]');
        if (root.ownerDocument?.activeElement !== level) level.value = settings.level ? String(settings.level) : '';
        level.placeholder = state.level && !settings.level ? `Auto (${state.level})` : 'Auto';
        const tracker = session.getSpells?.()?.catalog || {};
        $('[data-spell-catalog]').innerHTML = tracker.source === 'game'
            ? `Timers use your game's own spell files: ${Number(tracker.count || 0).toLocaleString()} timed spells with their exact land and wear-off text. The EQL wiki list is only a backup.`
            : catalogLine(status, now());
        $('[data-spell-refresh]').disabled = Boolean(status.refreshing);
    }
    async function load(full = false) {
        try {
            const data = await api(full ? '/api/spell-catalog' : '/api/spell-catalog?status=1');
            const changed = data.fetchedAt !== status.fetchedAt || data.count !== status.count;
            status = { count:data.count, fetchedAt:data.fetchedAt, refreshing:data.refreshing, error:data.error };
            if (full && Array.isArray(data.spells)) onCatalog(data.spells, { fetchedAt:data.fetchedAt });
            else if (changed && data.count) return load(true);
        } catch (error) { status = { ...status, error:String(error?.message || 'unavailable').slice(0, 160) }; }
        if (!disposed) render();
    }
    function change(event) {
        const key = event.target.dataset.spell;
        if (!key) return;
        const value = event.target.type === 'checkbox' ? event.target.checked : key === 'overlayTanking' ? event.target.value : Number(event.target.value || 0);
        session.setSpellSettings({ [key]:value }); render();
    }
    async function click(event) {
        if (!event.target.closest?.('[data-spell-refresh]')) return;
        status = { ...status, refreshing:true }; render();
        try { await api('/api/spell-catalog/refresh', { method:'POST' }); status.error = ''; } catch (error) { status.error = String(error?.message || 'failed').slice(0, 160); }
        status.refreshing = false; await load(true);
    }
    root.addEventListener('change', change); root.addEventListener('click', click);
    void load(true);
    // Pick up the first background download and weekly refreshes.
    const timer = setInterval(() => { if (!disposed) void load(false); }, 60000);
    return { refresh:render, dispose() { disposed = true; clearInterval(timer); root.removeEventListener('change', change); root.removeEventListener('click', click); } };
}
