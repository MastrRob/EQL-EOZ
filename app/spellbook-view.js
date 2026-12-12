// Spells screen: every class's spells by level, with ranks 0–10, spell lines
// (what each spell replaces and what replaces it), and the log messages the
// timers listen for. Spell data: eqlegends.tools (cached on this PC). Messages:
// the EQL wiki spell list plus wording this PC has learned from your log.
import { CLASS_LIST, normalizeClass, classBook, levelView, spellAt, formatMs, rankedName, MAX_RANK, splitRank, effectLines, fillDescription, targetName, skillName, isBeneficial } from './spellbook-core.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const PREFS_KEY = 'eye-of-zomm-spellbook-view-v1';
const FILTERS = [['all', 'All spells'], ['buff', 'Buffs'], ['debuff', 'Debuffs'], ['cc', 'Mez, charm, root, stun'], ['damage', 'Damage & DoTs'], ['heal', 'Heals'], ['pet', 'Pets'], ['utility', 'Utility']];

export function spellCategory(spell) {
    const lines = Array.isArray(spell.slots) && spell.slots.length ? effectLines(spell) : (spell.effects || []);
    const effects = lines.join(' ').toLowerCase(), type = spell.beneficial !== undefined ? (isBeneficial(spell) ? 'buff' : 'debuff') : String(spell.type || '').toLowerCase();
    if (/mesmeriz|charm|root|stun|pacify|fear/.test(effects)) return 'cc';
    if (/summons a pet|pet\b/.test(effects) || /pet/.test(type)) return 'pet';
    if (lines.some(line => /\bheal|^(?:current )?hp: \+|^hit points: \+|hp regen|hit point regen/i.test(line)) && !/debuff/.test(type)) return 'heal';
    if (/damage|hp: -|dot\b|hit points: -|decrease hit points/.test(effects)) return 'damage';
    if (/debuff|detriment/.test(type)) return 'debuff';
    if (/buff/.test(type)) return 'buff';
    return 'utility';
}

export function statusLine(status = {}, now = Date.now()) {
    if (status.refreshing) return 'Downloading spell data from eqlegends.tools…';
    if (!status.count) return status.error ? `Spell data could not be downloaded: ${escapeHtml(status.error)}` : 'Spell data downloads from eqlegends.tools shortly after Eye of Zomm starts.';
    const days = Math.floor((now - (Number(status.checkedAt || status.fetchedAt) || 0)) / 86400000);
    const size = status.bytes ? ` · ${Math.max(1, Math.round(status.bytes / 1024))} KB on disk` : '';
    return `${status.count.toLocaleString()} spells for ${status.classCount} ${status.classCount === 1 ? "class" : "classes"} · checked ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}${size}${status.error ? ` · last check failed: ${escapeHtml(status.error)}` : ''}`;
}

export function historyList(history = []) {
    if (!history.length) return '<p class="note">No changes recorded yet. Each update lists the spells that were added, changed or removed.</p>';
    const names = list => list.slice(0, 30).map(escapeHtml).join(', ') + (list.length > 30 ? ` and ${list.length - 30} more` : '');
    return history.map(entry => `<div class="sb-history"><strong>${escapeHtml(new Date(entry.at).toLocaleDateString())}</strong>${
        entry.added?.length ? `<div><span class="sb-tag add">Added ${entry.added.length}</span> ${names(entry.added)}</div>` : ''}${
        entry.changed?.length ? `<div><span class="sb-tag chg">Changed ${entry.changed.length}</span> ${names(entry.changed)}</div>` : ''}${
        entry.removed?.length ? `<div><span class="sb-tag del">Removed ${entry.removed.length}</span> ${names(entry.removed)}</div>` : ''}</div>`).join('');
}

// One row in a list. `item` is a classBook entry.
export function spellRow(item, { level, rank, cls, showClass, selected }) {
    const at = spellAt(item.spell, { level:Math.max(level, item.level), rank });
    const duration = at.permanent ? 'Permanent' : at.instant ? 'Instant' : formatMs(at.durationMs);
    const replaces = item.previous ? `<small>replaces ${escapeHtml(item.previous.spell.name)} (${item.previous.level})</small>` : '';
    const replaced = item.next ? `<small class="sb-next">→ ${escapeHtml(item.next.spell.name)} at ${item.next.level}</small>` : '';
    return `<button type="button" class="sb-row${selected ? ' is-selected' : ''}" data-spell-id="${item.spell.id}" data-class="${escapeHtml(cls)}">
        <span class="sb-level">${item.level}</span>
        <span class="sb-main"><strong>${escapeHtml(rankedName(item.spell.name, rank))}</strong>${showClass ? ` <span class="sb-class">${escapeHtml(cls)}</span>` : ''}
            <small>${escapeHtml(at.effects.filter(line => !/^Stacking/.test(line)).slice(0, 2).join(' · ') || item.spell.type || '')}</small>${replaces}${replaced}</span>
        <span class="sb-dur">${escapeHtml(duration)}</span></button>`;
}

// Detail panel for one spell.
const RESISTS = ['Unresistable', 'Magic', 'Fire', 'Cold', 'Poison', 'Disease', 'Chromatic', 'Prismatic', 'Physical', 'Corruption'];
export function spellDetail(item, { level, rank, cls, wiki, learned = {}, classesFor = [] }) {
    const spell = item.spell, lvl = Math.max(level, item.level), at = spellAt(spell, { level:lvl, rank }), base = spellAt(spell, { level:lvl, rank:0 });
    const durationText = at.permanent ? 'Permanent' : at.instant ? 'Instant' : formatMs(at.durationMs);
    const duration = at.permanent || at.instant ? durationText : `${durationText}${rank && base.durationMs !== at.durationMs ? ` <span class="note">(rank 0: ${formatMs(base.durationMs)})</span>` : ''}`;
    const msg = (label, value, seen = []) => `<tr><th>${label}</th><td>${value ? escapeHtml(value) : '<span class="sb-missing">None in the game files</span>'}${
        seen.length ? `<div class="sb-seen">Seen in your log: ${seen.map(line => `“${escapeHtml(line)}”`).join(', ')}</div>` : ''}</td></tr>`;
    const chain = (item.line || [item]).map(member => member === item ? `<strong>${escapeHtml(member.spell.name)} (${member.level})</strong>` : `${escapeHtml(member.spell.name)} (${member.level})`).join(' → ');
    const learnedMs = learned.durationMs ? `<tr><th>Longest seen</th><td>${formatMs(learned.durationMs)} <span class="note">(timers use this when it is longer)</span></td></tr>` : '';
    const youText = spell.castOnYou || wiki?.castOnYou || '', otherText = spell.castOnOther || wiki?.castOnOther || '', offText = spell.wearsOff || wiki?.wearsOff || '';
    const description = Array.isArray(spell.slots) ? fillDescription(spell, { level:lvl, rank, durationText }) : spell.description;
    const resist = RESISTS[spell.resist] ?? (spell.resist ?? '—');
    const notRanked = rank && !at.effectsRanked ? `<p class="note">The game's spell window can't list this spell's effects, so they don't change with rank.</p>` : '';
    return `<h2>${escapeHtml(at.name)}</h2>
        <p class="note">${escapeHtml(classesFor.map(([name, value]) => `${name} ${value}`).join(' · ') || `${cls} ${item.level}`)}${skillName(spell) ? ` · ${escapeHtml(skillName(spell))}` : ''}</p>
        ${description ? `<p>${escapeHtml(description)}</p>` : ''}
        <table class="sb-table">
            <tr><th>Duration</th><td>${duration}</td></tr>
            <tr><th>Mana</th><td>${at.mana}</td></tr>
            <tr><th>Cast / recovery / recast</th><td>${(at.castMs / 1000).toFixed(2)}s / ${(at.recoveryMs / 1000).toFixed(2)}s / ${(at.reuseMs / 1000).toFixed(2)}s</td></tr>
            <tr><th>Target · range</th><td>${escapeHtml(targetName(spell))}${spell.rangeUnits ? ` · ${spell.rangeUnits}` : ''}</td></tr>
            <tr><th>Resist</th><td>${escapeHtml(resist)}${at.resistAdj ? ` (${at.resistAdj})` : ''}</td></tr>
            <tr><th>Effects at level ${lvl}</th><td>${at.effects.map(escapeHtml).join('<br>') || '—'}</td></tr>
            ${learnedMs}
        </table>${notRanked}
        <h3>Spell line</h3><p class="sb-chain">${chain}</p>
        <h3>Log messages</h3>
        <table class="sb-table">
            ${msg('Lands on you', youText, learned.you)}
            ${msg('Lands on others', otherText ? `<target> ${otherText}` : '', [])}
            ${msg('Wears off', offText, learned.off)}
        </table>
        <p class="note">Per rank: duration +${at.durationRate}%, mana −${at.manaRate}%, recovery and recast −2%, damage +6% (nukes) or +3% (DoTs), heals +3%, mez/charm level cap +1.
        Rank rules from eqlegends.tools (read from the game client); spell data from your game files.</p>`;
}

export function mountSpellbook({ root = globalThis.document?.getElementById('spellbook-view'), api, getProfile = () => ({}), getKnowledge = () => ({}), onBook = () => {},
    storage = globalThis.localStorage, now = Date.now } = {}) {
    if (!root || typeof api !== 'function') return { setWikiSpells() {}, show() {}, dispose() {} };
    let prefs = {};
    try { prefs = JSON.parse(storage?.getItem(PREFS_KEY) || '{}') || {}; } catch { prefs = {}; }
    const profile = getProfile() || {};
    const fromProfile = (profile.classes || []).map(normalizeClass).filter(Boolean);
    let state = {
        classes:(Array.isArray(prefs.classes) && prefs.classes.length ? prefs.classes : fromProfile.length ? fromProfile : ['Enchanter']).map(normalizeClass).filter(Boolean).slice(0, 3),
        level:Number(prefs.level) || Number(profile.level) || 1, rank:Number(prefs.rank) || 0, filter:prefs.filter || 'all', query:'', mode:prefs.mode || 'level', selected:null
    };
    let book = null, status = {}, wiki = new Map(), loading = false, disposed = false;
    const save = () => { try { storage?.setItem(PREFS_KEY, JSON.stringify({ classes:state.classes, level:state.level, rank:state.rank, filter:state.filter, mode:state.mode })); } catch { /* optional */ } };

    root.innerHTML = `<style>
        #spellbook-view .sb-controls{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:8px 0 12px}#spellbook-view .sb-classes{display:flex;flex-wrap:wrap;gap:4px}
        #spellbook-view .sb-chip{padding:3px 8px;border-radius:12px;border:1px solid #3a4656;background:transparent;color:inherit;cursor:pointer;font-size:calc(11px * var(--ui-font-scale,1))}
        #spellbook-view .sb-chip[aria-pressed="true"]{background:#3b4f6b;border-color:#6f8fb8}#spellbook-view .sb-layout{display:grid;grid-template-columns:minmax(320px,1.1fr) minmax(300px,1fr);gap:14px;align-items:start}
        #spellbook-view .sb-list{max-height:calc(100vh - 290px);overflow:auto;padding-right:4px}#spellbook-view .sb-detail{position:sticky;top:0;max-height:calc(100vh - 290px);overflow:auto}
        #spellbook-view .sb-row{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:8px;width:100%;text-align:left;padding:6px 8px;margin:0 0 3px;border:1px solid transparent;border-radius:6px;background:rgba(255,255,255,.03);color:inherit;cursor:pointer}
        #spellbook-view .sb-row:hover,#spellbook-view .sb-row.is-selected{border-color:#6f8fb8;background:rgba(111,143,184,.12)}#spellbook-view .sb-level{font-weight:700;color:#9fb6d6}
        #spellbook-view .sb-main small{display:block;color:#9ba8b8;font-size:calc(10.5px * var(--ui-font-scale,1))}#spellbook-view .sb-next{color:#d8b75c!important}#spellbook-view .sb-dur{color:#80b892;white-space:nowrap}
        #spellbook-view .sb-class{font-size:calc(10px * var(--ui-font-scale,1));color:#b79bea}#spellbook-view h3.sb-group{margin:12px 0 6px;font-size:calc(12px * var(--ui-font-scale,1));letter-spacing:.05em;text-transform:uppercase;color:#9ba8b8}
        #spellbook-view .sb-table{width:100%;border-collapse:collapse;margin:6px 0}#spellbook-view .sb-table th{text-align:left;font-weight:600;color:#9ba8b8;padding:4px 8px 4px 0;vertical-align:top;width:34%}#spellbook-view .sb-table td{padding:4px 0}
        #spellbook-view .sb-missing{color:#f1b9a8}#spellbook-view .sb-seen{color:#80b892;font-size:calc(11px * var(--ui-font-scale,1))}#spellbook-view .note{font-size:calc(11px * var(--ui-font-scale,1));color:#9ba8b8}
        #spellbook-view .sb-tag{display:inline-block;padding:0 6px;border-radius:8px;font-size:calc(10px * var(--ui-font-scale,1));margin-right:4px}#spellbook-view .sb-tag.add{background:#2f5a3c}#spellbook-view .sb-tag.chg{background:#5a4f2f}#spellbook-view .sb-tag.del{background:#5a2f2f}
        #spellbook-view .sb-history{margin:6px 0}#spellbook-view input[type=range]{vertical-align:middle}#spellbook-view .sb-chain{line-height:1.6}
        @media (max-width:900px){#spellbook-view .sb-layout{grid-template-columns:1fr}#spellbook-view .sb-detail{position:static;max-height:none}}
        </style>
        <p class="note" data-sb-status></p>
        <div class="sb-controls">
            <div class="sb-classes" data-sb-classes role="group" aria-label="Classes (up to 3)"></div>
        </div>
        <div class="sb-controls">
            <label>Level <input type="range" min="1" max="60" data-sb="level"> <strong data-sb-level></strong></label>
            <label>Rank <input type="range" min="0" max="${MAX_RANK}" data-sb="rank"> <strong data-sb-rank></strong></label>
            <label>Show <select data-sb="mode"><option value="level">My level</option><option value="all">Every level</option></select></label>
            <label><select data-sb="filter">${FILTERS.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
            <input type="search" data-sb="query" placeholder="Search spells or effects…" aria-label="Search spells">
            <button class="secondary-button" type="button" data-sb-refresh>Check for updates</button>
        </div>
        <div class="sb-layout"><div class="sb-list" data-sb-list></div><div class="sb-detail panel" data-sb-detail><p class="note">Pick a spell to see its details and log messages.</p></div></div>
        <details><summary>What changed in spell updates</summary><div data-sb-history></div></details>`;
    const $ = selector => root.querySelector(selector);

    function entriesFor(cls) {
        const all = classBook(book, cls);
        const q = state.query.trim().toLowerCase();
        return all.filter(item => (state.filter === 'all' || spellCategory(item.spell) === state.filter) &&
            (!q || item.spell.name.toLowerCase().includes(q) || (item.spell.effects || []).join(' ').toLowerCase().includes(q) || String(item.spell.description || '').toLowerCase().includes(q)));
    }
    function classesFor(spellId) {
        const listed = Object.entries(book?.classes || {}).flatMap(([name, list]) => list.filter(([id]) => id === spellId).map(([, level]) => [name, level]));
        return listed.length ? listed : Object.entries(book?.spells?.[spellId]?.levels || {});
    }

    function renderList() {
        const target = $('[data-sb-list]');
        if (!book?.spells || !Object.keys(book.spells).length) { target.innerHTML = `<p class="note">${loading ? 'Loading spells…' : 'No spell data yet.'}</p>`; return; }
        const showClass = state.classes.length > 1, opts = { level:state.level, rank:state.rank, showClass };
        let html = '';
        if (state.mode === 'all') {
            const merged = state.classes.flatMap(cls => entriesFor(cls).map(item => ({ item, cls }))).sort((a, b) => a.item.level - b.item.level || a.item.spell.name.localeCompare(b.item.spell.name));
            html = merged.length ? merged.map(({ item, cls }) => spellRow(item, { ...opts, cls, selected:state.selected?.id === item.spell.id && state.selected?.cls === cls })).join('') : '<p class="note">No spells match.</p>';
        } else {
            const groups = { unlocks:[], upcoming:[], current:[], outdated:[] };
            for (const cls of state.classes) { const view = levelView(entriesFor(cls), state.level); for (const key of Object.keys(groups)) groups[key].push(...view[key].map(item => ({ item, cls }))); }
            const section = (title, list, empty) => `<h3 class="sb-group">${title} (${list.length})</h3>${list.length ? list.sort((a, b) => a.item.level - b.item.level || a.item.spell.name.localeCompare(b.item.spell.name)).map(({ item, cls }) => spellRow(item, { ...opts, cls, selected:state.selected?.id === item.spell.id && state.selected?.cls === cls })).join('') : `<p class="note">${empty}</p>`}`;
            html = section(`New at level ${state.level}`, groups.unlocks, 'Nothing new at this level.') +
                section(`Coming up (levels ${state.level + 1}–${state.level + 5})`, groups.upcoming, 'Nothing in the next five levels.') +
                section('Your spells at this level', groups.current, 'None yet.') +
                `<details><summary class="sb-group">Replaced by newer spells (${groups.outdated.length})</summary>${groups.outdated.map(({ item, cls }) => spellRow(item, { ...opts, cls, selected:false })).join('')}</details>`;
        }
        target.innerHTML = html;
    }

    function renderDetail() {
        const target = $('[data-sb-detail]'), selected = state.selected;
        if (!selected || !book?.spells?.[selected.id]) { target.innerHTML = '<p class="note">Pick a spell to see its details and log messages.</p>'; return; }
        const cls = selected.cls || state.classes[0];
        const item = classBook(book, cls).find(entry => entry.spell.id === selected.id) || { spell:book.spells[selected.id], level:0, line:null };
        const spell = item.spell, knowledge = getKnowledge() || {};
        const nameKey = spell.name.toLowerCase();
        const wikiSpell = wiki.get(nameKey) || wiki.get(splitRank(spell.name).base.toLowerCase()) || null;
        const seen = kind => Object.entries(knowledge[kind] || {}).filter(([, name]) => splitRank(String(name)).base.toLowerCase() === nameKey).map(([line]) => line).slice(0, 4);
        const learned = { you:seen('you'), off:seen('off'), durationMs:Number(knowledge.learned?.[nameKey]) || 0 };
        target.innerHTML = spellDetail(item, { level:state.level, rank:state.rank, cls, wiki:wikiSpell, learned, classesFor:classesFor(spell.id) });
    }

    function render() {
        if (disposed) return;
        const source = book?.dataSource === 'game'
            ? (book.unfiltered ? 'Spell data from your game files. eqlegends.tools could not be reached, so this shows every spell in the game file up to level 60, including ones Legends does not have.'
                : 'Spell data and messages from your game files · which spells Legends has, from eqlegends.tools (unofficial fan project).')
            : `Spell data from eqlegends.tools (unofficial fan project)${book?.gameError ? ` · game files not read: ${escapeHtml(book.gameError)}` : ''}.`;
        $('[data-sb-status]').innerHTML = `${statusLine(status, now())} · <span class="note">${source}</span>`;
        $('[data-sb-classes]').innerHTML = CLASS_LIST.map(name => `<button type="button" class="sb-chip" data-sb-class="${escapeHtml(name)}" aria-pressed="${state.classes.includes(name)}"${book?.classes && !book.classes[name]?.length ? ' disabled' : ''}>${escapeHtml(name)}</button>`).join('');
        const max = Number(book?.gate?.maxLevel) || 60;
        const levelInput = $('[data-sb="level"]'); levelInput.max = String(max); state.level = Math.min(Math.max(1, state.level), max); levelInput.value = String(state.level);
        $('[data-sb-level]').textContent = String(state.level);
        $('[data-sb="rank"]').value = String(state.rank); $('[data-sb-rank]').textContent = state.rank ? `${state.rank}` : '0';
        $('[data-sb="mode"]').value = state.mode; $('[data-sb="filter"]').value = state.filter;
        $('[data-sb-refresh]').disabled = Boolean(status.refreshing);
        $('[data-sb-history]').innerHTML = historyList(status.history || []);
        renderList(); renderDetail();
    }

    async function load() {
        if (loading) return;
        loading = true; render();
        try { const data = await api('/api/spell-book'); book = data; status = data; try { onBook(data); } catch { /* timers are optional */ } }
        catch (error) { status = { ...status, error:String(error?.message || 'unavailable').slice(0, 200) }; }
        loading = false; render();
    }

    function input(event) {
        const key = event.target.dataset?.sb;
        if (!key) return;
        if (key === 'level' || key === 'rank') state[key] = Number(event.target.value) || 0;
        else state[key] = event.target.value;
        if (key !== 'query') save();
        render();
    }
    async function click(event) {
        const chip = event.target.closest?.('[data-sb-class]');
        if (chip) {
            const name = chip.dataset.sbClass;
            state.classes = state.classes.includes(name) ? state.classes.filter(item => item !== name) : [...state.classes, name].slice(-3);
            if (!state.classes.length) state.classes = [name];
            save(); render(); return;
        }
        const row = event.target.closest?.('[data-spell-id]');
        if (row) { state.selected = { id:Number(row.dataset.spellId), cls:row.dataset.class || state.classes[0] }; render(); return; }
        if (event.target.closest?.('[data-sb-refresh]')) {
            status = { ...status, refreshing:true }; render();
            try { await api('/api/spell-book/refresh', { method:'POST' }); status.error = ''; } catch (error) { status.error = String(error?.message || 'failed').slice(0, 160); }
            status.refreshing = false; book = null; await load();
        }
    }
    root.addEventListener('input', input); root.addEventListener('change', input); root.addEventListener('click', click);
    let shown = false;
    return {
        setWikiSpells(list = []) { wiki = new Map((Array.isArray(list) ? list : []).filter(spell => spell?.name).map(spell => [spell.name.toLowerCase(), spell])); if (shown) renderDetail(); },
        show() { shown = true; if (!book && !loading) void load(); else render(); },
        reload:load,
        dispose() { disposed = true; root.removeEventListener('input', input); root.removeEventListener('change', input); root.removeEventListener('click', click); }
    };
}
