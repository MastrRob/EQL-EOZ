// Goals → AAs: what to buy with the points you have, the whole path, and what you own.
import { FOCUS, buyNow, handCounts, inRows, ownedAas, planAas } from './aa-plan.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const points = count => `${count} point${count === 1 ? '' : 's'}`, BANK = 50;
const effect = row => / I+, when activated/.test(row.text || '') && row.what || (row.text || '').replace(/^This (?:passive |toggleable )?ability(?:, when activated,)? /, '').replace(/^(.{140}\S*).*$/, '$1…') || row.what;

/** saved: { focus, skip, first, have }. Returns the next saved state, or null when the click was not one of ours. */
export function aaAction(saved, type, data, target) {
    const what = data?.aa, name = data?.aaName; if (!what) return null; const without = list => (list || []).filter(item => item !== name && !item.startsWith(`${name}|`)), pin = `${name}|${data.aaRank}`;
    if (type === 'click') {
        if (what === 'focus') return { ...saved, focus:data.aaFocus };
        if (what === 'skip') return { ...saved, skip:[...without(saved.skip), name], first:without(saved.first) };
        if (what === 'back') return { ...saved, skip:without(saved.skip) };
        if (what === 'first') return { ...saved, first:(saved.first || []).includes(pin) ? without(saved.first) : [...without(saved.first), pin], skip:without(saved.skip) };
        if (what === 'low') return { ...saved, low:{ ...saved.low, [name]:{ rank:Number(data.aaRank) || 1, level:Number(data.aaLevel) || 0 } }, first:without(saved.first) };
        if (what === 'able') { const { [name]:_, ...low } = saved.low || {}; return { ...saved, low }; }
        if (what === 'have') return { ...saved, have:{ ...saved.have, [name]:Number(data.aaRank) } };
        if (what === 'forget') { const { [name]:_, ...have } = saved.have || {}; return { ...saved, have }; }
    }
    if (type === 'change' && what === 'points') { const value = Math.max(0, Math.min(500, Math.round(Number(target.value)) || 0)); return { ...saved, points:value, pointsSet:Date.now() }; }
    return null;
}
export function aaHtml(aa, { focus = 'balanced', skip = [], first = [], have = {}, low = {}, points:typed = null, pointsSet = 0, level = 0, path:openPath = false, all:openAll = false, now = Date.now() } = {}) {
    const how = '<p class="gear-note">Type <b>/alternateadv list</b> in game to send your AAs to your log. Do it again after you change classes. Do not use buyall: it could spend everything at once.</p>';
    if (!aa?.list?.length) return `${how}<p class="gear-note">Zomm has not seen your list yet.</p>`;
    const owned = ownedAas(aa, have), { path, later } = planAas(owned, { focus, level:level || 60, skip, first, low }), logged = aa.points, bank = typed !== null && pointsSet > (aa.pointsAt || 0) ? typed : logged ?? typed ?? 0, { buy, left } = buyNow(path, bank);
    const saving = path.find(row => row.cost > left && !buy.includes(row) && row.rank === (buy.filter(item => item.name === row.name).at(-1)?.rank ?? row.rank - 1) + 1), button = (what, row, label, more = '') => `<button type="button" class="text-button" data-aa="${what}" data-aa-name="${esc(row.name)}"${more}>${label}</button>`;
    const line = (row, tools = true) => `<li class="aa-row"><span class="aa-cost">${row.about ? '~' : ''}${row.cost}</span><span><b>${esc(row.name)} ${row.from1 < row.rank ? `${row.from1} to ${row.rank}` : row.rank}</b> <span class="gear-place">${esc(row.from1 < row.rank ? row.what : effect(row))}</span></span><span class="gear-place">${row.total ? `${row.total} in all` : ''}</span><span>${tools ? `${button('first', row, row.pinned ? 'Not first' : 'Buy first', ` data-aa-rank="${row.rank}"`)} ${button('skip', row, 'Skip')}${level ? ` ${button('low', row, 'Can’t yet', ` data-aa-rank="${row.from1 || row.rank}" data-aa-level="${level}" title="The game will not let you buy it at this level"`)}` : ''}` : ''}</span></li>`;
    const unsure = owned.filter(row => row.unsure && !row.extra), hand = owned.filter(row => handCounts(aa, have, row.name)), other = owned.filter(row => !row.listed && row.next && row.next.cost && !row.extra), extras = owned.filter(row => row.extra && row.next), mine = owned.filter(row => row.rank && !row.extra).sort((a, b) => a.name.localeCompare(b.name));
    const block = (title, count, body, note = '') => `<section class="gear-block"><div class="gear-head"><h2>${title}</h2><span>${count}</span></div>${note ? `<p class="gear-note">${note}</p>` : ''}${body}</section>`;
    const age = Math.floor((now - aa.listAt) / 86400000);
    return `<div class="goal-classes">${FOCUS.map(([id, label]) => `<button type="button" data-aa="focus" data-aa-focus="${id}" aria-pressed="${id === focus}">${label}</button>`).join('')}</div>
        <p class="level-ask"><label>Points to spend <input type="number" min="0" max="500" value="${bank}" data-aa="points"></label><span class="gear-place">${level ? `Level ${level}. ` : ''}List from ${age > 0 ? `${age} day${age === 1 ? '' : 's'} ago` : 'today'}, plus what you bought since.</span></p>
        ${bank >= BANK - 5 ? `<p class="aa-full">You hold ${points(bank)}. The bank stops at ${BANK}, so spend some soon.</p>` : ''}
        ${block(buy.length ? 'Buy now' : 'Nothing to buy yet', buy.length ? points(bank - left) : '', buy.length ? `<ul class="gear-list">${inRows(buy).map(row => line({ ...row, total:0 })).join('')}</ul>` : '', [buy.length && left ? `${points(left)} left over.` : '', saving ? `Next to save for: ${esc(saving.name)} ${saving.rank}, ${points(saving.cost)}.` : ''].filter(Boolean).join(' '))}
        ${unsure.length ? block('Do you have these?', unsure.length, `<ul class="gear-list">${unsure.map(row => `<li class="aa-row is-ask"><span class="aa-cost">${row.next?.cost ?? ''}</span><span><b>${esc(row.name)}</b> <span class="gear-place">${esc(row.what)}</span></span><span></span><span>${button('have', row, 'Yes', ' data-aa-rank="1"')} ${button('have', row, 'No', ' data-aa-rank="0"')}</span></li>`).join('')}</ul>`, 'They have one rank, and the game lists them the same way either way. Until you say, they stay out of the plan.') : ''}
        <details class="goal-quest" data-goal-zone="aa-path"${openPath ? ' open' : ''}><summary>The path from here <span class="gear-place">${points(path.at(-1)?.total || 0)} for the next ${path.length}</span></summary><ul class="gear-list">${inRows(path).map(row => line(row)).join('')}</ul></details>
        ${later.length ? block('When you are higher', later.length, `<ul class="gear-list">${later.map(row => `<li class="aa-row"><span class="aa-cost">${row.about ? '~' : ''}${row.cost}</span><span><b>${esc(row.name)} ${row.rank}</b> <span class="gear-place">${esc(row.what)}</span></span><span class="gear-place">${row.told ? 'at your next level, maybe' : `level ${row.from}${row.guess ? '?' : ''}`}</span><span>${row.told ? button('able', row, 'Put back') : ''}</span></li>`).join('')}</ul>`, later.some(row => row.guess) ? 'A ? means nobody has written the level down. Newer AAs seem to need 51.' : '') : ''}
        ${other.length ? block('Also on offer', other.length, `<ul class="gear-list">${other.map(row => `<li class="aa-row"><span class="aa-cost">${row.next.cost}</span><span><b>${esc(row.name)} ${row.rank + 1}</b> <span class="gear-place">${esc(effect({ text:row.next.text, what:row.what }))}</span></span><span></span><span></span></li>`).join('')}</ul>`, 'Zomm has no opinion on these, so they are not in the plan.') : ''}
        ${skip.length ? `<p class="gear-note">Left out: ${skip.map(name => `${esc(name)} ${button('back', { name }, 'Put back')}`).join(', ')}</p>` : ''}
        <details class="goal-quest" data-goal-zone="aa-all"${openAll ? ' open' : ''}><summary>What you have <span class="gear-place">${mine.length} AAs</span></summary><ul class="gear-list">${mine.map(row => `<li><span>${esc(row.name)}</span><span class="gear-place">${row.listed && row.top > 1 ? `${row.rank} of ${row.top}` : row.top > 1 ? `rank ${row.rank}` : 'yes'}</span></li>`).join('')}</ul>${hand.length ? `<p class="gear-note">Set by hand: ${hand.map(row => `${esc(row.name)} ${button('forget', row, 'Undo')}`).join(', ')}</p>` : ''}</details>
        ${how}<p class="gear-note">Costs and effects come from your game's list and the EQL wiki; ~ marks a cost nobody has written down yet. The order is worth for its cost as Zomm judges it, not measured. ${extras.length ? `${extras.length} tradeskill and convenience AAs are left out. ` : ''}Zomm never buys anything.</p>`;
}
