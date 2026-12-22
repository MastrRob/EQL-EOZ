// The Gear screen: which slots nearby mobs can improve, where an item is stored,
// and gear you carry that is no better than what you wear. Everything here only
// lists things; nothing is sold, moved or destroyed.
import { CHARACTER_SLOTS } from './character-model.js';
import { itemKey, signed } from './gear-comparison.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

// "General 5-Slot2" is how the game's export says "bag 5, slot 2".
export function describePlace(copy) {
    const text = String(copy?.location || ''), match = /^(General|Bank|SharedBank)\s*(\d+)(?:-Slot(\d+))?/i.exec(text);
    if (!match) return copy?.group === 'equipment' ? 'Worn' : text || copy?.group || 'Unknown';
    const where = { general:'Bag', bank:'Bank', sharedbank:'Shared bank' }[match[1].toLowerCase()];
    return `${where} ${match[2]}${match[3] ? `, slot ${match[3]}` : ''}`;
}
export function findOwned(owned, query, limit = 60) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean), rows = [];
    for (const [key, entry] of owned || []) {
        if (words.length && !words.every(word => key.includes(word))) continue;
        for (const copy of entry.copies || []) rows.push({ key, name:copy.name || entry.name || key, tier:Number(copy.tier) || 0, count:copy.count || 1, group:copy.group, place:describePlace(copy) });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name) || a.place.localeCompare(b.place, undefined, { numeric:true })).slice(0, limit);
}

// Best drops per slot. `drops` is [{ item, npc, zone, near }], compare(item) the
// gear comparison, best position first.
export function slotUpgrades(drops, compare, { perSlot = 3 } = {}) {
    const slots = new Map();
    for (const drop of drops) {
        for (const result of compare(drop.item)) {
            if (result.locked || !result.gain || result.rank < 1) continue;
            if (!slots.has(result.slot.id)) slots.set(result.slot.id, new Map());
            const items = slots.get(result.slot.id), key = itemKey(drop.item.name);
            if (!items.has(key)) items.set(key, { name:drop.item.name, rank:result.rank, clean:result.rank === 3, gain:result.gain, loss:result.loss, review:result.review, sources:[] });
            const sources = items.get(key).sources;
            if (!sources.some(source => source.npc === drop.npc && source.zone === drop.zone)) sources.push({ npc:drop.npc, zone:drop.zone, near:drop.near, raid:drop.raid === true });
        }
    }
    return CHARACTER_SLOTS.filter(slot => slots.has(slot.id)).map(slot => {
        const items = [...slots.get(slot.id).values()].map(item => ({ ...item, sources:item.sources.sort((a, b) => Number(b.near) - Number(a.near) || Number(a.raid) - Number(b.raid)) }))
            .sort((a, b) => b.rank - a.rank || Number(b.sources[0].near) - Number(a.sources[0].near) || (a.gain.key === b.gain.key ? b.gain.change - a.gain.change : 0) || a.name.localeCompare(b.name));
        return { id:slot.id, label:slot.label || slot.id, clean:items.filter(item => item.clean).length, items:items.slice(0, perSlot), more:Math.max(0, items.length - perSlot) };
    }).sort((a, b) => Number(b.clean > 0) - Number(a.clean > 0) || b.clean - a.clean);
}

// Gear in your bags or bank that beats nothing you wear, in any slot it fits.
// Left out: anything saved, wanted for a goal, needing a look (effects, missing
// numbers), and everything that is not gear, since it may be for a quest or trade.
export function spareGear(owned, { lookup, compare, usable, keep = () => false }) {
    const worse = [], otherClass = [];
    for (const [key, entry] of owned || []) {
        const item = lookup(entry.name || key);
        if (!item?.slots?.length || !item.classes?.length || keep(key, item)) continue;
        for (const copy of entry.copies || []) {
            if (copy.group === 'equipment') continue;
            const row = { key, name:item.name, tier:Number(copy.tier) || 0, place:describePlace(copy), group:copy.group };
            if (!usable(item)) { otherClass.push(row); continue; }
            const results = compare(item, row.tier);
            if (!results.length || results.some(result => result.gain || result.review || result.locked)) continue;
            worse.push({ ...row, versus:results.map(result => result.items.map(worn => worn.name).filter(Boolean).join(' and ')).filter(Boolean)[0] || '' });
        }
    }
    const order = (a, b) => Number(a.group !== 'inventory') - Number(b.group !== 'inventory') || a.place.localeCompare(b.place, undefined, { numeric:true });
    return { worse:worse.sort(order), otherClass:otherClass.sort(order) };
}

export function mountGearHelper({ root, getData, openNpc, openItem, itemAttrs = (name, extra) => `class="${extra}"`, onTier = () => {} } = {}) {
    if (!root) return { show() {}, render() {} };
    let query = '', signature = '', visible = false;
    const tag = tier => tier ? ` +${tier}` : '';
    function render(force = false) {
        if (!visible) return;
        const data = getData(), next = JSON.stringify([data.signature, query]);
        if (!force && next === signature) return;
        signature = next;
        const focused = document.activeElement?.dataset?.gearSearch !== undefined, caret = focused ? document.activeElement.selectionStart : 0;
        if (!data.ready) { root.innerHTML = `<p class="gear-note">${esc(data.message)}</p>`; return; }
        const { slots, tier, zone, spare } = data.build(), found = query.trim() ? findOwned(data.owned, query) : [];
        const place = row => `<li><span ${itemAttrs(row.name, 'gear-name')}>${esc(row.name)}${tag(row.tier)}${row.count > 1 ? ` ×${row.count}` : ''}</span><span class="gear-place">${esc(row.place)}</span></li>`;
        const clear = slots.filter(slot => slot.clean), mixed = slots.filter(slot => !slot.clean);
        const slotRows = (slot, items, more) => `<div class="gear-slot"><h3>${esc(slot.label)}</h3><ul class="gear-list">${items.map(item => `<li><button type="button" data-gear-item="${esc(item.name)}" ${itemAttrs(item.name, 'gear-name')}>${esc(item.name)}</button>
                    <span class="gear-change"><b class="is-gain">${esc(signed(item.gain.change, item.gain.key))} ${esc(item.gain.key)}</b>${item.loss ? ` <b class="is-loss">${esc(signed(item.loss.change, item.loss.key))} ${esc(item.loss.key)}</b>` : ''}${item.review ? ' <i>check it</i>' : ''}</span>
                    <span class="gear-place">${item.sources.slice(0, 2).map(source => `<button type="button" data-gear-npc="${esc(source.npc)}" data-gear-raid="${source.raid}"${source.near ? '' : ' disabled'}>${esc(source.npc)}</button>${source.near ? '' : ` · ${esc(source.zone)}`}`).join(', ')}${item.sources.length > 2 ? ` +${item.sources.length - 2}` : ''}</span></li>`).join('')}</ul>${more ? `<p class="gear-more">+${more} more</p>` : ''}</div>`;
        root.innerHTML = `<p class="gear-note">${esc(data.note)}</p>
            <section class="gear-block"><h2>Find an item</h2><input type="search" data-gear-search placeholder="Part of the name" aria-label="Find an item you own" value="${esc(query)}">
                ${query.trim() ? found.length ? `<ul class="gear-list">${found.map(place).join('')}</ul>` : '<p class="gear-note">Not in your worn gear, bags or bank as of that export.</p>' : ''}</section>
            <section class="gear-block"><div class="gear-head"><h2>Upgrades near ${esc(zone || 'you')}</h2><label>Compare drops at <select data-gear-tier>${Array.from({ length:12 }, (_, value) => `<option value="${value}"${value === tier ? ' selected' : ''}>${value ? `+${value}` : 'base'}</option>`).join('')}</select></label></div>
                ${clear.length ? clear.map(slot => slotRows(slot, slot.items.filter(item => item.clean), slot.clean - slot.items.filter(item => item.clean).length)).join('') : `<p class="gear-note">${tier ? `Nothing that drops here or next door is a clear upgrade, even at +${tier}.` : 'Nothing that drops here or next door is a clear upgrade at base level. Try a higher level above.'}</p>`}
                ${mixed.length ? `<details><summary>Trade-offs in ${mixed.length} slot${mixed.length === 1 ? '' : 's'}</summary><p class="gear-note">Better in one number, worse in another, or with an effect the numbers can’t settle.</p>${mixed.map(slot => slotRows(slot, slot.items, slot.more)).join('')}</details>` : ''}</section>
            <section class="gear-block"><h2>Gear you could clear out</h2><p class="gear-note">Not better than what you wear in any slot. This is only a list, so check before you sell.</p>
                ${spare.worse.length ? `<ul class="gear-list">${spare.worse.map(row => `<li><span ${itemAttrs(row.name, 'gear-name')}>${esc(row.name)}${tag(row.tier)}</span><span class="gear-place">${esc(row.place)}</span>${row.versus ? `<span class="gear-change">you wear ${esc(row.versus)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="gear-note">Nothing stands out.</p>'}
                ${spare.otherClass.length ? `<details><summary>${spare.otherClass.length} for other classes</summary><p class="gear-note">You can’t use these as ${esc(data.classes.join(' / '))}, but you might after switching.</p><ul class="gear-list">${spare.otherClass.map(place).join('')}</ul></details>` : ''}</section>`;
        if (focused) { const input = root.querySelector('[data-gear-search]'); input?.focus(); input?.setSelectionRange?.(caret, caret); }
    }
    root.addEventListener('input', event => { if (event.target.dataset.gearSearch !== undefined) { query = event.target.value.slice(0, 80); render(); } });
    root.addEventListener('change', event => { if (event.target.dataset.gearTier !== undefined) { onTier(Number(event.target.value)); render(true); } });
    root.addEventListener('click', event => {
        const npc = event.target.closest?.('[data-gear-npc]'), item = event.target.closest?.('[data-gear-item]');
        if (npc && !npc.disabled) openNpc?.(npc.dataset.gearNpc, npc.dataset.gearRaid === 'true');
        else if (item) openItem?.(item.dataset.gearItem);
    });
    return { show() { visible = true; render(true); }, hide() { visible = false; }, render };
}
