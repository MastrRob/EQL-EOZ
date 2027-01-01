// Rendering for the Spells screen's level-up note and Spell sets tab.
// Pure functions returning HTML; app/spellbook-view.js wires them up.
import { classBook } from './spellbook-core.js';
import { SET_KINDS, MAX_GEMS } from './spell-sets.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

// What a ding brings for the picked classes: brand-new spells and upgrades
// (a newer spell in a line you already had).
export function levelUpSpells(book, classes = [], level = 1) {
    const out = { upgrades:[], fresh:[] };
    for (const cls of classes) {
        for (const item of classBook(book, cls)) {
            if (item.level !== level) continue;
            if (item.previous) out.upgrades.push({ cls, name:item.spell.name, id:item.spell.id, replaces:item.previous.spell.name, replacesLevel:item.previous.level });
            else out.fresh.push({ cls, name:item.spell.name, id:item.spell.id });
        }
    }
    return out;
}

const upgradesIn = set => `${set.swaps.length} spell${set.swaps.length === 1 ? '' : 's'} in ${set.name} ${set.swaps.length === 1 ? 'has an upgrade' : 'have upgrades'}`;
/** One line for the overlay when this level outdated a saved set. */
export function oldSetsText(old = [], level = 0) { const set = old.find(entry => entry.swaps.some(swap => swap.level === level)); return set ? `${upgradesIn(set)}. See Spells` : ''; }
export function oldSetsHtml(old = []) {
    return old.length ? `<ul class="sb-old">${old.slice(0, 4).map(set => `<li>${escapeHtml(upgradesIn(set))} <button type="button" class="secondary-button" data-sb-renew="${set.number}">Show the updated set</button><br><span class="note">${set.swaps.slice(0, 6).map(swap => `${escapeHtml(swap.to)} for ${escapeHtml(swap.from)}`).join(', ')}${set.swaps.length > 6 ? ` and ${set.swaps.length - 6} more` : ''}</span></li>`).join('')}</ul>` : '';
}
export function levelUpNote(note, book, classes, old = []) {
    if (!note?.level || !book?.spells) return '';
    const { upgrades, fresh } = levelUpSpells(book, classes, note.level);
    const showClass = classes.length > 1;
    const tag = item => showClass ? ` <span class="sb-class">${escapeHtml(item.cls)}</span>` : '';
    const body = upgrades.length || fresh.length
        ? `${upgrades.map(item => `<li><button type="button" class="link-button" data-spell-id="${item.id}" data-class="${escapeHtml(item.cls)}">${escapeHtml(item.name)}</button>${tag(item)} <span class="note">replaces ${escapeHtml(item.replaces)} (${item.replacesLevel})</span></li>`).join('')}${
            fresh.map(item => `<li><button type="button" class="link-button" data-spell-id="${item.id}" data-class="${escapeHtml(item.cls)}">${escapeHtml(item.name)}</button>${tag(item)} <span class="note">new</span></li>`).join('')}`
        : '<li class="note">No new spells at this level for these classes.</li>';
    return `<div class="sb-levelup" role="status"><div><strong>Level ${note.level}!</strong> ${upgrades.length} upgrade${upgrades.length === 1 ? '' : 's'}, ${fresh.length} new spell${fresh.length === 1 ? '' : 's'}.
        <button type="button" class="secondary-button" data-sb-dismiss>Got it</button></div><ul>${body}</ul>${oldSetsHtml(old)}</div>`;
}

const gemRow = (gem, { removable = true } = {}) => gem.empty
    ? `<li class="sb-gem is-empty" data-sb-gem="${gem.gem}"><span class="sb-gem-n">${gem.gem}</span><span class="note">empty</span></li>`
    : `<li class="sb-gem${gem.notes?.length ? ' has-notes' : ''}" data-sb-gem="${gem.gem}" draggable="true"><span class="sb-gem-n"><button type="button" class="sb-grip" data-sb-grip="${gem.gem}" title="Drag to move, or use the up and down arrow keys" aria-label="Move ${escapeHtml(gem.name)}, gem ${gem.gem}. Use the up and down arrow keys.">⠿</button>${gem.gem}</span><span class="sb-main"><button type="button" class="link-button" data-spell-id="${gem.id}" data-class="${escapeHtml(gem.cls || '')}">${escapeHtml(gem.name)}</button>
        ${gem.cls ? `<span class="sb-class">${escapeHtml(gem.cls)} ${gem.level || ''}</span>` : ''}
        ${gem.why ? `<small>${escapeHtml(gem.why)}</small>` : ''}${gem.reagent ? `<small>${escapeHtml(gem.reagent)}</small>` : ''}${(gem.notes || []).map(note => `<small class="sb-warn">⚠ ${escapeHtml(note)}</small>`).join('')}</span>
        ${removable ? `<button type="button" class="icon-button" data-sb-gem-remove="${gem.gem}" aria-label="Remove from gem ${gem.gem}">×</button>` : ''}</li>`;

// saving: { to, name, busy, sure, message, bad, undo }
function saveBox(sets, saving, filled) {
    const target = sets.find(set => set.number === saving.to), label = saving.busy ? 'Saving…' : !target ? 'Save as a new set' : saving.sure ? `Yes, replace ${target.name}` : `Update ${target.name}`;
    return `<h3 class="sb-group">Save it to the game</h3>
        <div class="sb-controls sb-save"><label>Save as <select data-sb-save-to><option value="0">A new set</option>${sets.map(set => `<option value="${set.number}"${set.number === saving.to ? ' selected' : ''}>Change ${escapeHtml(set.name)}</option>`).join('')}</select></label>
            <label>Name <input type="text" maxlength="24" value="${escapeHtml(saving.name)}" data-sb-save-name></label>
            <button type="button" class="${saving.sure ? 'primary-button' : 'secondary-button'}" data-sb-save${saving.busy || !filled ? ' disabled' : ''}>${escapeHtml(label)}</button>
            ${saving.undo ? `<button type="button" class="text-button" data-sb-undo${saving.busy ? ' disabled' : ''}>Undo ${escapeHtml(saving.undo)}</button>` : ''}</div>
        ${saving.message ? `<p class="${saving.bad ? 'sb-warn' : 'sb-saved'}" role="status">${escapeHtml(saving.message)}</p>` : ''}
        <p class="note">Close the game first. Zomm makes a backup, then changes only this one set. It shows up under Load spell set the next time you log in.</p>`;
}

export function setsPanel({ sets = [], setsError = '', gems = 8, gemsFrom = '', editor = [], kind = '', skipped = [], selectedSet = 0, level = 1, classes = [], saving = null, old = [] }) {
    const savedOptions = sets.map(set => `<option value="${set.number}"${set.number === selectedSet ? ' selected' : ''}>${escapeHtml(set.name)} (${set.slots.filter(Boolean).length} spells)</option>`).join('');
    const filled = editor.filter(gem => !gem.empty).length;
    return `<div class="sb-controls">
            <span>Suggest a set:</span>${SET_KINDS.map(([value, label]) => `<button type="button" class="sb-chip" data-sb-kind="${value}" aria-pressed="${kind === value}">${label}</button>`).join('')}
            <label>Gems <select data-sb-gems>${Array.from({ length:MAX_GEMS }, (_, i) => `<option value="${i + 1}"${i + 1 === gems ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label>
            <span class="note">${escapeHtml(gemsFrom)}</span>
        </div>
        <div class="sb-controls">
            <label>Your saved sets <select data-sb-saved><option value="0">${sets.length ? 'Pick one to check it' : 'None found'}</option>${savedOptions}</select></label>
            <button type="button" class="secondary-button" data-sb-clear>Clear gems</button>
            ${setsError ? `<span class="note">${escapeHtml(setsError)}</span>` : ''}
        </div>
        ${oldSetsHtml(old)}
        <div class="sb-layout">
            <div class="panel"><h3 class="sb-group">${kind ? `Suggested: ${escapeHtml((SET_KINDS.find(([value]) => value === kind) || [])[1] || '')}` : selectedSet ? 'Your saved set' : 'Gems'} · level ${level} · ${filled}/${gems}</h3>
                <ol class="sb-gems">${editor.slice(0, gems).map(gem => gemRow(gem)).join('')}</ol>
                <p class="note">Drag a spell to change its gem. Add any spell with “Add to gems” on the Spells tab: it replaces an older spell of the same line, otherwise it takes the first empty gem.</p></div>
            <div class="panel">
                ${saving ? saveBox(sets, saving, filled) : ''}
                <h3 class="sb-group">Or set it up in game</h3>
                <ol class="note"><li>Memorize the spells into the gems shown (gem 1 = top).</li><li>Right-click the book on your spell bar and pick Save spell set.</li></ol>
                ${skipped.length ? `<h3 class="sb-group">Left out</h3><ul class="sb-skipped">${skipped.slice(0, 20).map(item => `<li>${escapeHtml(item.spell.name)} <span class="note">${escapeHtml(item.why)}</span></li>`).join('')}</ul>` : ''}
                <p class="note">Buffs are ranked with eqlegends.tools' rough weights (haste, mana regen, AC, HP…), using ${classes.map(escapeHtml).join(', ') || 'no'} spells up to level ${level}. Only one haste counts at a time.</p>
            </div>
        </div>`;
}
