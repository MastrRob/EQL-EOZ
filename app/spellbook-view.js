// Spells screen: every class's spells by level, with ranks 0–10, spell lines
// (what each spell replaces and what replaces it), and the log messages the
// timers listen for. Spell data: eqlegends.tools (cached on this PC). Messages:
// the EQL wiki spell list plus wording this PC has learned from your log.
import { buildSet, reviewSet, parseSpellSets, gemCount, oldSets, addToGems, moveGem, setName, SET_KINDS, MAX_GEMS, DEFAULT_GEMS } from './spell-sets.js';
import { levelUpNote, oldSetsText, setsPanel } from './spell-sets-view.js';
import { CLASS_LIST, normalizeClass, classBook, levelView, spellAt, formatMs, rankedName, MAX_RANK, splitRank, effectLines, fillDescription, targetName, skillName, isBeneficial } from './spellbook-core.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const PREFS_KEY = 'eye-of-zomm-spellbook-view-v1';
const OWNED_KEY = 'eye-of-zomm-spell-owned-v1';
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
// "cast 183× · 1 day ago · rank V" for a spell your log shows you casting.
export function usageLine(usage, now = Date.now()) {
    if (!usage?.count) return '';
    const day = value => { const date = new Date(value); return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()); };
    const days = Math.round((day(now) - day(Number(usage.last) || 0)) / 86400000);
    const when = !usage.last ? '' : days <= 0 ? ' · today' : days === 1 ? ' · yesterday' : ` · ${days} days ago`;
    return `cast ${Number(usage.count).toLocaleString()}×${when}${usage.rank ? ` · rank ${ROMAN[usage.rank] || usage.rank}` : ''}`;
}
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
export function spellRow(item, { level, rank, cls, showClass, selected, usage = null, missing = false, now = Date.now() }) {
    const at = spellAt(item.spell, { level:Math.max(level, item.level), rank });
    const duration = at.permanent ? 'Permanent' : at.instant ? 'Instant' : formatMs(at.durationMs);
    const replaces = item.previous ? `<small>replaces ${escapeHtml(item.previous.spell.name)} (${item.previous.level})</small>` : '';
    const replaced = item.next ? `<small class="sb-next">→ ${escapeHtml(item.next.spell.name)} at ${item.next.level}</small>` : '';
    const used = usageLine(usage, now);
    const mine = missing ? '<small class="sb-missing-row">not in your spell book</small>' : used ? `<small class="sb-used">${escapeHtml(used)}</small>` : '';
    return `<button type="button" class="sb-row${selected ? ' is-selected' : ''}${missing ? ' is-missing' : ''}" data-spell-id="${item.spell.id}" data-class="${escapeHtml(cls)}">
        <span class="sb-level">${item.level}</span>
        <span class="sb-main"><strong>${escapeHtml(rankedName(item.spell.name, rank))}</strong>${showClass ? ` <span class="sb-class">${escapeHtml(cls)}</span>` : ''}
            <small>${escapeHtml(at.effects.filter(line => !/^Stacking/.test(line)).slice(0, 2).join(' · ') || item.spell.type || '')}</small>${replaces}${replaced}${mine}</span>
        <span class="sb-dur">${escapeHtml(duration)}</span></button>`;
}

// Detail panel for one spell.
const RESISTS = ['Unresistable', 'Magic', 'Fire', 'Cold', 'Poison', 'Disease', 'Chromatic', 'Prismatic', 'Physical', 'Corruption'];
export function spellDetail(item, { level, rank, cls, wiki, learned = {}, classesFor = [], usage = null, missing = false, now = Date.now() }) {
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
    const fromWiki = spell.fromWiki ? `<p class="note">Listed on the EQL wiki${spell.era ? ` (${escapeHtml(spell.era.charAt(0).toUpperCase() + spell.era.slice(1))} era)` : ''}; eqlegends.tools doesn't list it yet.</p>` : '';
    const notRanked = rank && !at.effectsRanked ? `<p class="note">The game's spell window can't list this spell's effects, so they don't change with rank.</p>` : '';
    return `<h2>${escapeHtml(at.name)}</h2>
        <p class="note">${escapeHtml(classesFor.map(([name, value]) => `${name} ${value}`).join(' · ') || `${cls} ${item.level}`)}${skillName(spell) ? ` · ${escapeHtml(skillName(spell))}` : ''}</p>
        ${description ? `<p>${escapeHtml(description)}</p>` : ''}
        <p class="note">${usage?.count ? `Your log: ${escapeHtml(usageLine(usage, now))}.` : 'Your log shows no casts of this spell (Quick Buff casts are not logged).'}
            <label class="check-control"><input type="checkbox" data-sb-missing="${spell.id}"${missing ? ' checked' : ''}> Not in my spell book</label></p>
        <table class="sb-table">
            <tr><th>Duration</th><td>${duration}</td></tr>
            <tr><th>Mana</th><td>${at.mana}</td></tr>
            <tr><th>Cast / recovery / recast</th><td>${(at.castMs / 1000).toFixed(2)}s / ${(at.recoveryMs / 1000).toFixed(2)}s / ${(at.reuseMs / 1000).toFixed(2)}s</td></tr>
            <tr><th>Target · range</th><td>${escapeHtml(targetName(spell))}${spell.rangeUnits ? ` · ${spell.rangeUnits}` : ''}</td></tr>
            <tr><th>Resist</th><td>${escapeHtml(resist)}${at.resistAdj ? ` (${at.resistAdj})` : ''}</td></tr>
            <tr><th>Effects at level ${lvl}</th><td>${at.effects.map(escapeHtml).join('<br>') || '—'}</td></tr>
            ${learnedMs}
        </table>${notRanked}${fromWiki}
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

export function mountSpellbook({ root = globalThis.document?.getElementById('spellbook-view'), api, getProfile = () => ({}), getKnowledge = () => ({}), onBook = () => {}, onOldSets = () => {},
    storage = globalThis.localStorage, now = Date.now } = {}) {
    if (!root || typeof api !== 'function') return { setWikiSpells() {}, show() {}, dispose() {} };
    let prefs = {};
    try { prefs = JSON.parse(storage?.getItem(PREFS_KEY) || '{}') || {}; } catch { prefs = {}; }
    const profile = getProfile() || {};
    const fromProfile = (profile.classes || []).map(normalizeClass).filter(Boolean);
    let state = {
        classes:(Array.isArray(prefs.classes) && prefs.classes.length ? prefs.classes : fromProfile.length ? fromProfile : ['Enchanter']).map(normalizeClass).filter(Boolean).slice(0, 3),
        level:Number(prefs.level) || Number(profile.level) || 1, rank:Number(prefs.rank) || 0, filter:prefs.filter || 'all', query:'', mode:prefs.mode || 'level', selected:null,
        tab:'spells', note:prefs.note && Number(prefs.note.level) ? { level:Number(prefs.note.level) } : null,
        gems:Number(prefs.gems) || 0, editor:Array.isArray(prefs.editor) ? prefs.editor.slice(0, MAX_GEMS).map(id => Number(id) || 0) : [], kind:'', skipped:[], selectedSet:0
    };
    let sets = null, setsError = '', setsLoading = false;
    let usage = {}, usageLoaded = false, usageError = '';
    let owned = {};
    try { owned = JSON.parse(storage?.getItem(OWNED_KEY) || '{}') || {}; } catch { owned = {}; }
    const missing = new Set(Array.isArray(owned.missing) ? owned.missing.map(Number).filter(Number.isFinite) : []);
    state.myRanks = prefs.myRanks !== false;
    const saveOwned = () => { try { storage?.setItem(OWNED_KEY, JSON.stringify({ missing:[...missing].slice(0, 3000) })); } catch { /* optional */ } };
    const usageOf = spell => usage[String(spell?.name || '').toLowerCase()] || null;
    // The rank to show: your rank from the log, or the slider's.
    const rankFor = spell => state.myRanks ? (usageOf(spell)?.rank || 0) : state.rank;
    const ranksMap = () => new Map(Object.values(book?.spells || {}).map(spell => [spell.id, rankFor(spell)]).filter(([, r]) => r));
    async function loadUsage() {
        try { const data = await api('/api/spell-usage'); usage = data?.spells && typeof data.spells === 'object' ? data.spells : {}; usageError = ''; }
        catch (error) { usageError = String(error?.message || 'Your log could not be read.').slice(0, 160); }
        usageLoaded = true; if (!disposed) render();
    }
    let book = null, status = {}, wiki = new Map(), loading = false, disposed = false, loadedAt = 0;
    const save = () => { try { storage?.setItem(PREFS_KEY, JSON.stringify({ classes:state.classes, level:state.level, rank:state.rank, filter:state.filter, mode:state.mode,
        note:state.note, gems:state.gems, editor:state.editor, myRanks:state.myRanks })); } catch { /* optional */ } };
    // The Spells nav button shows a dot until the level-up note is read.
    const badge = () => { const button = globalThis.document?.querySelector?.('[data-view="spells"]'); if (button) button.toggleAttribute('data-sb-badge', Boolean(state.note)); };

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
        #spellbook-view .sb-levelup{border:1px solid #d8b75c;border-radius:8px;padding:8px 12px;margin:6px 0 10px;background:rgba(216,183,92,.08)}
        #spellbook-view .sb-levelup ul{margin:6px 0 0;padding-left:18px}#spellbook-view .link-button{background:none;border:0;padding:0;color:#9fc3ff;cursor:pointer;font:inherit;text-align:left}
        #spellbook-view .sb-gems{list-style:none;margin:0;padding:0}#spellbook-view .sb-gem{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:8px;align-items:start;padding:5px 6px;margin:0 0 3px;border-radius:6px;background:rgba(255,255,255,.03)}
        #spellbook-view .sb-gem[draggable]{cursor:grab}#spellbook-view .sb-gem.is-dragging{opacity:.4}#spellbook-view .sb-gem.drop-up{box-shadow:0 -2px 0 #7fb4ff}#spellbook-view .sb-gem.drop-down{box-shadow:0 2px 0 #7fb4ff}#spellbook-view .sb-gem.is-empty.drop-up,#spellbook-view .sb-gem.is-empty.drop-down{box-shadow:inset 0 0 0 2px #7fb4ff}
        #spellbook-view .sb-gem.is-empty .sb-gem-n{padding-left:20px}#spellbook-view .sb-grip{width:20px;padding:0;border:0;background:none;color:#7d8ba0;cursor:grab;font:inherit;text-align:left}#spellbook-view .sb-grip:hover,#spellbook-view .sb-grip:focus-visible{color:#dce8fa}
        #spellbook-view .sb-gem.has-notes{border:1px solid #8a6b2f}#spellbook-view .sb-gem-n{font-weight:700;color:#9fb6d6}#spellbook-view .sb-warn{display:block;color:#e7c06a!important}#spellbook-view .sb-gem small{display:block;color:#9ba8b8}
        #spellbook-view .sb-used{color:#80b892!important}#spellbook-view .sb-missing-row{color:#f1b9a8!important}#spellbook-view .sb-row.is-missing{opacity:.6}#spellbook-view .sb-skipped{font-size:calc(12px * var(--ui-font-scale,1));padding-left:18px}#spellbook-view .icon-button{background:none;border:0;color:#9ba8b8;cursor:pointer;font-size:16px}#spellbook-view [hidden]{display:none!important}
        .nav-button[data-view="spells"][data-sb-badge]::after{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#d8b75c;margin-left:6px;vertical-align:middle}
        @media (max-width:900px){#spellbook-view .sb-layout{grid-template-columns:1fr}#spellbook-view .sb-detail{position:static;max-height:none}}
        </style>
        <div class="journal-tabs" role="tablist"><button type="button" role="tab" data-sb-tab="spells">Spells</button><button type="button" role="tab" data-sb-tab="sets">Spell sets</button></div>
        <p class="note" data-sb-status></p>
        <div data-sb-note></div>
        <div class="sb-controls">
            <div class="sb-classes" data-sb-classes role="group" aria-label="Classes (up to 3)"></div>
        </div>
        <div class="sb-controls">
            <label>Level <input type="range" min="1" max="60" data-sb="level"> <strong data-sb-level></strong></label>
            <label class="check-control"><input type="checkbox" data-sb-myranks> My ranks</label>
            <label>Rank <input type="range" min="0" max="${MAX_RANK}" data-sb="rank"> <strong data-sb-rank></strong></label>
            <label>Show <select data-sb="mode"><option value="level">My level</option><option value="cast">Spells I've cast</option><option value="all">Every level</option></select></label>
            <label><select data-sb="filter">${FILTERS.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
            <input type="search" data-sb="query" placeholder="Search spells or effects…" aria-label="Search spells">
            <button class="secondary-button" type="button" data-sb-refresh>Check for updates</button>
        </div>
        <div data-sb-pane="spells"><div class="sb-layout"><div class="sb-list" data-sb-list></div><div class="sb-detail panel" data-sb-detail><p class="note">Pick a spell to see its details and log messages.</p></div></div>
        <details><summary>What changed in spell updates</summary><div data-sb-history></div></details></div>
        <div data-sb-pane="sets" hidden></div>`;
    const $ = selector => root.querySelector(selector);

    function entriesFor(cls) {
        const all = classBook(book, cls);
        const q = state.query.trim().toLowerCase();
        return all.filter(item => (state.filter === 'all' || spellCategory(item.spell) === state.filter) &&
            (!q || item.spell.name.toLowerCase().includes(q) || spellAt(item.spell, { level:state.level }).effects.join(' ').toLowerCase().includes(q) || String(item.spell.description || '').toLowerCase().includes(q)));
    }
    function classesFor(spellId) {
        const listed = Object.entries(book?.classes || {}).flatMap(([name, list]) => list.filter(([id]) => id === spellId).map(([, level]) => [name, level]));
        return listed.length ? listed : Object.entries(book?.spells?.[spellId]?.levels || {});
    }

    function renderList() {
        const target = $('[data-sb-list]');
        if (!book?.spells || !Object.keys(book.spells).length) { target.innerHTML = `<p class="note">${loading ? 'Loading spells…' : 'No spell data yet.'}</p>`; return; }
        const showClass = state.classes.length > 1, base = { level:state.level, showClass, now:now() };
        const row = (item, cls, selected) => spellRow(item, { ...base, cls, selected, rank:rankFor(item.spell), usage:usageOf(item.spell), missing:missing.has(item.spell.id) });
        let html = '';
        if (state.mode === 'all') {
            const merged = state.classes.flatMap(cls => entriesFor(cls).map(item => ({ item, cls }))).sort((a, b) => a.item.level - b.item.level || a.item.spell.name.localeCompare(b.item.spell.name));
            html = merged.length ? merged.map(({ item, cls }) => row(item, cls, state.selected?.id === item.spell.id && state.selected?.cls === cls)).join('') : '<p class="note">No spells match.</p>';
        } else if (state.mode === 'cast') {
            const seen = new Set();
            const cast = state.classes.flatMap(cls => entriesFor(cls).map(item => ({ item, cls }))).filter(({ item }) => usageOf(item.spell)?.count && !seen.has(item.spell.id) && seen.add(item.spell.id))
                .sort((a, b) => (usageOf(b.item.spell).last || 0) - (usageOf(a.item.spell).last || 0));
            html = !usageLoaded ? '<p class="note">Reading your log…</p>' : usageError ? `<p class="note">${escapeHtml(usageError)}</p>`
                : cast.length ? `<p class="note">Most recently cast first. Spells cast with Quick Buff don't appear in the log.</p>${cast.map(({ item, cls }) => row(item, cls, state.selected?.id === item.spell.id && state.selected?.cls === cls)).join('')}` : '<p class="note">Your log shows no casts of these classes\' spells yet.</p>';
        } else {
            const groups = { unlocks:[], upcoming:[], current:[], outdated:[] };
            for (const cls of state.classes) { const view = levelView(entriesFor(cls), state.level); for (const key of Object.keys(groups)) groups[key].push(...view[key].map(item => ({ item, cls }))); }
            const section = (title, list, empty) => `<h3 class="sb-group">${title} (${list.length})</h3>${list.length ? list.sort((a, b) => a.item.level - b.item.level || a.item.spell.name.localeCompare(b.item.spell.name)).map(({ item, cls }) => row(item, cls, state.selected?.id === item.spell.id && state.selected?.cls === cls)).join('') : `<p class="note">${empty}</p>`}`;
            html = section(`New at level ${state.level}`, groups.unlocks, 'Nothing new at this level.') +
                section(`Coming up (levels ${state.level + 1}–${state.level + 5})`, groups.upcoming, 'Nothing in the next five levels.') +
                section('Your spells at this level', groups.current, 'None yet.') +
                `<details><summary class="sb-group">Replaced by newer spells (${groups.outdated.length})</summary>${groups.outdated.map(({ item, cls }) => row(item, cls, false)).join('')}</details>`;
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
        const inGems = state.editor.includes(spell.id);
        target.innerHTML = `<p><button type="button" class="secondary-button" data-sb-add-gem="${spell.id}"${inGems ? ' disabled' : ''}>${inGems ? 'In your gems' : 'Add to gems'}</button></p>` +
            spellDetail(item, { level:state.level, rank:rankFor(spell), cls, wiki:wikiSpell, learned, classesFor:classesFor(spell.id), usage:usageOf(spell), missing:missing.has(spell.id), now:now() });
    }

    // ---- spell sets -----------------------------------------------------------
    const gemLimit = () => Math.max(1, Math.min(MAX_GEMS, state.gems || (sets ? gemCount(sets) : DEFAULT_GEMS)));
    function editorGems() {
        const slots = Array.from({ length:MAX_GEMS }, (_, index) => state.editor[index] || 0);
        const why = new Map((state.why || []).map(([id, text]) => [id, text]));
        return reviewSet(book, slots, { classes:state.classes, level:state.level, exclude:missing, ranks:ranksMap() }).map(gem => ({ ...gem, why:why.get(gem.id) || '' }));
    }
    const outdated = () => book?.spells && sets?.length ? oldSets(book, sets, { classes:state.classes, level:state.level, exclude:missing }) : [];
    function renderSets() {
        const pane = $('[data-sb-pane="sets"]');
        if (!book?.spells) { pane.innerHTML = '<p class="note">Loading spells…</p>'; return; }
        const gemsFrom = state.gems ? 'set here' : sets?.length ? 'from your saved sets' : 'default';
        pane.innerHTML = setsPanel({ sets:sets || [], setsError:setsLoading ? 'Reading your saved sets…' : setsError, gems:gemLimit(), gemsFrom, editor:editorGems(), kind:state.kind,
            skipped:state.skipped, selectedSet:state.selectedSet, level:state.level, classes:state.classes, saving:{ ...saving, name:suggestedName() }, old:state.note ? [] : outdated() });
    }
    // Saving to the game: a new set, or one you already have.
    const saving = { to:0, name:'', typed:false, busy:false, sure:false, message:'', bad:false, undo:'' }; let setsOwner = '';
    const suggestedName = () => saving.typed ? saving.name : (sets || []).find(set => set.number === saving.to)?.name || setName(`Level ${state.level} ${(SET_KINDS.find(([value]) => value === state.kind) || [])[1] || 'Set'}`);
    const say = (message = '', bad = false) => { saving.message = message; saving.bad = bad; saving.sure = false; };
    async function saveSet() {
        const target = (sets || []).find(set => set.number === saving.to); if (saving.busy) return;
        if (target && !saving.sure) { saving.sure = true; saving.message = ''; render(); return; }
        const gems = gemLimit(), slots = Array.from({ length:MAX_GEMS }, (_, index) => index < gems && state.editor[index] || 0), name = suggestedName();
        saving.busy = true; saving.sure = false; saving.message = ''; render(); let result;
        try { result = await api('/api/spell-sets/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ character:setsOwner, number:target?.number || 0, name, slots, was:target ? { name:target.name, slots:target.slots } : null }) }); }
        catch (error) { result = { ok:false, error:String(error?.message || 'The set could not be saved.').slice(0, 200) }; }
        saving.busy = false; await loadSets(true);
        if (result.ok) { saving.to = result.number; saving.typed = false; state.selectedSet = result.number; say(result.same ? `${result.name} already has these spells.` : `Saved ${result.name}. Log in and pick it under Load spell set.`); } else say(result.error, true);
        save(); render();
    }
    async function undoSet() {
        if (saving.busy) return; saving.busy = true; render(); let result;
        try { result = await api('/api/spell-sets/undo', { method:'POST' }); } catch (error) { result = { ok:false, error:String(error?.message || 'Undo did not work.').slice(0, 200) }; }
        saving.busy = false; await loadSets(true); if (!(sets || []).some(set => set.number === saving.to)) { saving.to = 0; state.selectedSet = 0; }
        say(result.ok ? `Put your sets back to how they were before ${result.name}.` : result.error, !result.ok); render();
    }
    async function loadSets(fresh = false) {
        if ((sets && !fresh) || setsLoading) return;
        setsLoading = true; renderSets();
        try { const data = await api('/api/spell-sets'); sets = parseSpellSets(data?.lines); setsOwner = String(data?.character || ''); saving.undo = String(data?.undo || ''); if (saving.to && !sets.some(set => set.number === saving.to)) saving.to = 0; setsError = sets.length ? `${data.file}` : `No saved sets in ${data?.file || 'your character file'} yet.`; }
        catch (error) { sets = []; setsError = String(error?.message || 'Your saved sets could not be read.').slice(0, 200); }
        setsLoading = false; render();
    }

    function render() {
        if (disposed) return;
        const source = book?.dataSource === 'game'
            ? (book.unfiltered ? 'Spell data from your game files. eqlegends.tools could not be reached, so this shows every spell in the game file up to level 60, including ones Legends does not have.'
                : `Spell data and messages from your game files · which spells Legends has, from eqlegends.tools (unofficial fan project)${book.wikiAdded ? `, plus ${book.wikiAdded} newer ones from the EQL wiki` : ''}.`)
            : `Spell data from eqlegends.tools (unofficial fan project)${book?.gameError ? ` · game files not read: ${escapeHtml(book.gameError)}` : ''}.`;
        $('[data-sb-status]').innerHTML = `${statusLine(status, now())} · <span class="note">${source}</span>`;
        $('[data-sb-classes]').innerHTML = CLASS_LIST.map(name => `<button type="button" class="sb-chip" data-sb-class="${escapeHtml(name)}" aria-pressed="${state.classes.includes(name)}"${book?.classes && !book.classes[name]?.length ? ' disabled' : ''}>${escapeHtml(name)}</button>`).join('');
        const max = Math.max(Number(book?.levelCap) || 0, Number(book?.gate?.maxLevel) || 0, 60);
        const levelInput = $('[data-sb="level"]'); levelInput.max = String(max); state.level = Math.min(Math.max(1, state.level), max); levelInput.value = String(state.level);
        $('[data-sb-level]').textContent = String(state.level);
        $('[data-sb="rank"]').value = String(state.rank); $('[data-sb="rank"]').disabled = state.myRanks;
        $('[data-sb-rank]').textContent = state.myRanks ? 'from your log' : String(state.rank);
        $('[data-sb-myranks]').checked = state.myRanks;
        $('[data-sb="mode"]').value = state.mode; $('[data-sb="filter"]').value = state.filter;
        $('[data-sb-refresh]').disabled = Boolean(status.refreshing);
        $('[data-sb-history]').innerHTML = historyList(status.history || []);
        $('[data-sb-note]').innerHTML = levelUpNote(state.note, book, state.classes, state.note ? outdated() : []); badge();
        root.querySelectorAll('[data-sb-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.sbTab === state.tab)));
        $('[data-sb-pane="spells"]').hidden = state.tab !== 'spells'; $('[data-sb-pane="sets"]').hidden = state.tab !== 'sets';
        if (state.tab === 'sets') renderSets(); else { renderList(); renderDetail(); }
    }

    async function load() {
        if (loading) return;
        loading = true; render();
        try { const data = await api('/api/spell-book'); book = data; status = data; loadedAt = now(); try { onBook(data); } catch { /* timers are optional */ } }
        catch (error) { status = { ...status, error:String(error?.message || 'unavailable').slice(0, 200) }; }
        loading = false; render();
    }

    function input(event) {
        if (event.target.matches?.('[data-sb-myranks]')) { state.myRanks = event.target.checked; save(); render(); return; }
        if (event.target.matches?.('[data-sb-missing]')) {
            const id = Number(event.target.dataset.sbMissing);
            if (event.target.checked) missing.add(id); else missing.delete(id);
            saveOwned(); render(); return;
        }
        if (event.target.matches?.('[data-sb-gems]')) { state.gems = Number(event.target.value) || 0; save(); render(); return; }
        if (event.target.matches?.('[data-sb-saved]')) {
            const set = (sets || []).find(item => item.number === Number(event.target.value));
            state.selectedSet = set ? set.number : 0; saving.to = state.selectedSet; saving.typed = false; say(); state.kind = ''; state.skipped = []; state.why = [];
            if (set) state.editor = set.slots.slice(0, MAX_GEMS);
            save(); render(); return;
        }
        // Typing a name must not redraw the box being typed in.
        if (event.target.matches?.('[data-sb-save-name]')) { saving.name = setName(event.target.value); saving.typed = Boolean(saving.name); return; }
        if (event.target.matches?.('[data-sb-save-to]')) { if (event.type === 'change') { saving.to = Number(event.target.value) || 0; saving.typed = false; say(); render(); } return; }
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
        const tab = event.target.closest?.('[data-sb-tab]');
        if (tab) { state.tab = tab.dataset.sbTab === 'sets' ? 'sets' : 'spells'; if (state.tab === 'sets') void loadSets(true); render(); return; }
        if (event.target.closest?.('[data-sb-save]')) { await saveSet(); return; }
        saving.sure = false;
        const renew = Number(event.target.closest?.('[data-sb-renew]')?.dataset.sbRenew) || 0;
        if (renew) { const set = outdated().find(entry => entry.number === renew); if (!set) return; say(); Object.assign(state, { tab:'sets', editor:set.slots.slice(0, MAX_GEMS), selectedSet:renew, kind:'', skipped:[], why:[] }); saving.to = renew; saving.typed = false; save(); render(); return; }
        if (event.target.closest?.('[data-sb-undo]')) { await undoSet(); return; }
        if (event.target.closest?.('[data-sb-dismiss]')) { state.note = null; save(); render(); return; }
        const kind = event.target.closest?.('[data-sb-kind]');
        if (kind) {
            say(); const result = buildSet(book, { classes:state.classes, level:state.level, gems:gemLimit(), kind:kind.dataset.sbKind, exclude:missing, ranks:ranksMap() });
            state.kind = kind.dataset.sbKind; state.selectedSet = 0; state.skipped = result.skipped;
            state.editor = Array.from({ length:MAX_GEMS }, (_, index) => result.picks[index]?.spell.id || 0);
            state.why = result.picks.map(pick => [pick.spell.id, pick.why]);
            save(); render(); return;
        }
        if (event.target.closest?.('[data-sb-clear]')) { state.editor = []; state.kind = ''; state.skipped = []; state.selectedSet = 0; save(); render(); return; }
        const remove = event.target.closest?.('[data-sb-gem-remove]');
        if (remove) { const index = Number(remove.dataset.sbGemRemove) - 1; state.editor = state.editor.slice(); state.editor[index] = 0; save(); render(); return; }
        const add = event.target.closest?.('[data-sb-add-gem]');
        if (add) {
            const spell = book?.spells?.[Number(add.dataset.sbAddGem)];
            const slots = Array.from({ length:MAX_GEMS }, (_, index) => book?.spells?.[state.editor[index]] || null);
            const next = addToGems(slots, spell, { gems:gemLimit() });
            state.editor = next.map(item => item?.id || 0); save(); render(); return;
        }
        const row = event.target.closest?.('[data-spell-id]');
        if (row) { state.selected = { id:Number(row.dataset.spellId), cls:row.dataset.class || state.classes[0] }; state.tab = 'spells'; render(); return; }
        if (event.target.closest?.('[data-sb-refresh]')) {
            status = { ...status, refreshing:true }; render();
            try { await api('/api/spell-book/refresh', { method:'POST' }); status.error = ''; } catch (error) { status.error = String(error?.message || 'failed').slice(0, 160); }
            status.refreshing = false; book = null; await load();
        }
    }
    // Changing the order of the gems: drag a row, or arrow keys on its handle.
    let dragged = 0;
    const gemAt = event => Number(event.target.closest?.('[data-sb-gem]')?.dataset.sbGem) || 0;
    const clearDrop = () => root.querySelectorAll('.drop-up,.drop-down').forEach(row => row.classList.remove('drop-up', 'drop-down'));
    function move(from, to) { const next = moveGem(state.editor, from, to, gemLimit()); saving.sure = false; state.editor = next; save(); render(); }
    function dragStart(event) { const gem = gemAt(event); if (!gem || !state.editor[gem - 1]) return; dragged = gem; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', `gem ${gem}`); event.target.closest('[data-sb-gem]').classList.add('is-dragging'); }
    function dragOver(event) {
        const gem = gemAt(event); if (!dragged || !gem) return;
        event.preventDefault(); event.dataTransfer.dropEffect = 'move'; clearDrop();
        if (gem !== dragged) event.target.closest('[data-sb-gem]').classList.add(gem < dragged ? 'drop-up' : 'drop-down');
    }
    function drop(event) { const to = gemAt(event), from = dragged; if (!from) return; event.preventDefault(); dragged = 0; clearDrop(); if (to && to !== from) move(from, to); }
    function dragEnd() { dragged = 0; clearDrop(); root.querySelectorAll('.is-dragging').forEach(row => row.classList.remove('is-dragging')); }
    function keys(event) {
        const from = Number(event.target.dataset?.sbGrip) || 0, step = { ArrowUp:-1, ArrowDown:1 }[event.key]; if (!from || !step) return;
        event.preventDefault(); const to = from + step; if (to < 1 || to > gemLimit()) return;
        move(from, to); root.querySelector(`[data-sb-grip="${to}"]`)?.focus();
    }
    const ordering = { dragstart:dragStart, dragover:dragOver, drop, dragend:dragEnd, keydown:keys };
    for (const [type, run] of Object.entries(ordering)) root.addEventListener(type, run);
    root.addEventListener('input', input); root.addEventListener('change', input); root.addEventListener('click', click);
    let shown = false;
    return {
        setWikiSpells(list = []) { wiki = new Map((Array.isArray(list) ? list : []).filter(spell => spell?.name).map(spell => [spell.name.toLowerCase(), spell])); if (shown) renderDetail(); },
        // Re-read on each visit after a minute: the wiki list may have finished downloading.
        show() { shown = true; void loadUsage(); if (state.note) void loadSets(); if ((!book || now() - loadedAt > 60000) && !loading) void load(); else render(); },
        // A ding from the log: note what it brings, point the screen at the new level.
        levelUp(level) {
            const value = Math.round(Number(level) || 0);
            if (value < 1 || value > 130) return;
            state.note = { level:value }; state.level = value; save(); badge();
            if (shown && book) render();
            void (async () => { if (!book && !loading) await load(); await loadSets(true); const text = disposed || state.level !== value ? '' : oldSetsText(outdated(), value); if (text) onOldSets(text); })();
        },
        // You changed classes: show the new ones.
        setClasses(list) {
            const next = (Array.isArray(list) ? list : []).map(normalizeClass).filter(Boolean).slice(0, 3);
            if (!next.length || next.join('|') === state.classes.join('|')) return;
            state.classes = next; save(); badge(); if (shown && book) render();
        },
        reload:load,
        dispose() { disposed = true; for (const [type, run] of Object.entries(ordering)) root.removeEventListener(type, run); root.removeEventListener('input', input); root.removeEventListener('change', input); root.removeEventListener('click', click); }
    };
}
