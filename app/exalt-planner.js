// The exaltation planner. An effect can be pulled out of an item once the item is high enough
// (focus +1, click +2, worn +3, proc +4) and put in the same kind of slot of another item. It keeps
// its own class and slot limits, so a wrist effect only fits a wrist item. Nothing here changes the game.
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export const KINDS = { focus:{ tier:1, socket:7 }, click:{ tier:2, socket:8 }, worn:{ tier:3, socket:9 }, proc:{ tier:4, socket:10 } };
const BY_SOCKET = Object.fromEntries(Object.entries(KINDS).map(([kind, { socket }]) => [socket, kind]));
const PLACES = { Ear:'EAR', Head:'HEAD', Face:'FACE', Neck:'NECK', Shoulders:'SHOULDERS', Arms:'ARMS', Back:'BACK', Wrist:'WRIST', Range:'RANGE', Hands:'HANDS', Primary:'PRIMARY', Secondary:'SECONDARY', Fingers:'FINGER', Chest:'CHEST', Legs:'LEGS', Feet:'FEET', Waist:'WAIST', Ammo:'AMMO', 'Any Slot':'ANY' };
const same = name => String(name || '').toLowerCase().replace(/[`’]/g, "'").replace(/\*$/, '').trim();
export const splitTier = name => { const match = /^(.*?)\s*\+(\d+)$/.exec(String(name).replace(/\s*\(Exaltation\)$/i, '')); return match ? { name:match[1], tier:Number(match[2]) } : { name:String(name).replace(/\s*\(Exaltation\)$/i, '').trim(), tier:0 }; };

// The /outputfile inventory rows: what you wear with its sockets, and everything that could give an effect.
export function readGear(text) {
    const worn = [], stored = [], parents = new Map(), counts = {};
    for (const line of String(text || '').split(/\r?\n/).slice(1)) {
        const [where = '', label = ''] = line.split('\t'); if (where === 'KeyRing') break; if (!where || !label) continue;
        const socket = /^(.*)-Slot(\d+)$/.exec(where), stone = /\(Exaltation\)$/i.test(label), base = socket?.[1] || where;
        if (PLACES[where]) { if (label === 'Empty') { parents.delete(where); continue; } counts[where] = (counts[where] || 0) + 1; const item = { ...splitTier(label), where, place:PLACES[where], nth:counts[where], sockets:{}, worn:true }; worn.push(item); parents.set(where, item); continue; }
        const parent = parents.get(base), kind = BY_SOCKET[socket?.[2]];
        if (parent && socket && (PLACES[base] || /-Slot\d+$/.test(base))) { if (kind && (label === 'Empty' || stone)) parent.sockets[kind] = label === 'Empty' ? '' : splitTier(label).name; continue; }
        if (label === 'Empty') continue;
        const item = { ...splitTier(label), where, sockets:{}, loose:stone }; stored.push(item); parents.set(where, item);
    }
    return { worn, stored };
}
const KIND_WORDS = [['proc', /^combat|combat[ ,)]/i], ['worn', /^worn/i], ['click', /click|cast(?:ing)? time|must equip|can equip|any slot/i]];
// The effects the wiki lists on an item: { kind, name, level }.
export function itemEffects(item) {
    const found = new Map(), add = (kind, raw) => { const name = String(raw).replace(/\s*\(.*$/, '').replace(/\s+at Level.*$/i, '').trim(); if (kind && name && !found.has(`${kind}|${same(name)}`)) found.set(`${kind}|${same(name)}`, { kind, name, level:Number(/(?:at|as) Level (\d+)|(?:Req(?:uired)?\.? (?:Level|Lvl):?|Lvl|Level) (\d+)/i.exec(raw)?.slice(1).find(Boolean)) || 0 }); };
    const read = (label, value) => { if (/consumable|charge clicky/i.test(value)) return; const word = /^(focus|proc|combat|worn|click)/i.exec(label)?.[1].toLowerCase(); add(word === 'combat' ? 'proc' : word || KIND_WORDS.find(([, test]) => test.test(/\(([^()]*)/.exec(value)?.[1] || ''))?.[0], value); };
    for (const detail of item?.details || []) if (/effect/i.test(detail?.label || '')) read(detail.label, String(detail.value || ''));
    for (const line of item?.displayLines || []) { const match = /^((?:[A-Za-z]+ )?Effect):\s*(.+)$/i.exec(String(line)); if (match) read(match[1], match[2]); }
    return [...found.values()];
}
export function itemPlaces(item) {
    if (item?.slots?.length) return item.slots;
    return (item?.displayLines || []).map(line => String(line).toUpperCase().split(/\s+/)).find(words => words.length && words.every(word => Object.values(PLACES).includes(word))) || [];
}
const meet = (a, b) => a.includes('ALL') ? b : b.includes('ALL') ? a : a.filter(item => b.includes(item));

const WEIGHT = { 124:1, 125:1, 127:.6, 132:.6, 128:.5, 129:.04, 167:.6, 413:1 };
const HELPS = { 124:'damage', 125:'healing', 127:'faster casting', 132:'less mana', 128:'longer buffs', 129:'more range', 167:'stronger pets', 413:'stronger songs' };
// How much a focus does for one spell at your level, in percent. The game's own limits, slot by slot.
export function focusOn(effect, spell, level) {
    const main = effect?.slots.find(slot => WEIGHT[slot[1]]); if (!main) return 0;
    const [, spa, low, high] = main, hits = spell.slots.filter(slot => slot[1] === 0 || slot[1] === 79);
    if (spa === 124 && !hits.some(slot => slot[2] < 0) || spa === 125 && !hits.some(slot => slot[2] > 0)) return 0;
    if (spa === 413 && !spell.levels?.BRD) return 0;
    let amount = high > low ? (low + high) / 2 : low; const only = {};
    for (const [, limit, one, two] of effect.slots) {
        if (limit === 134 && level > one) amount *= two ? Math.max(0, 1 - two / 100 * (level - one)) : 0;
        if (limit === 142 && level < one || limit === 138 && Boolean(one) !== Boolean(spell.beneficial) || limit === 140 && spell.ticks < one || limit === 141 && one === 1 && spell.ticks > 0 || limit === 143 && spell.castMs < one) return 0;
        const own = limit === 137 ? spell.slots.map(slot => slot[1]) : limit === 139 ? [spell.id] : limit === 136 ? [spell.target] : limit === 135 ? [spell.resist] : null; if (!own) continue;
        if (one < 0) { if (own.includes(-one)) return 0; } else (only[limit] ||= []).push(own.includes(one));
    }
    return Object.values(only).every(list => list.some(Boolean)) ? amount : 0;
}
// One spell takes only the best focus of each type, so a set is worth what each spell gets from it.
export function setValue(names, { effects, casts, level }) {
    let total = 0; const unique = [...new Set(names.map(same))].map(name => effects[name]).filter(Boolean);
    for (const spell of casts) { const best = {}; for (const effect of unique) { const type = effect.slots.find(slot => WEIGHT[slot[1]])?.[1], gain = focusOn(effect, spell, level); if (gain > (best[type] || 0)) best[type] = gain; } for (const type in best) total += best[type] * WEIGHT[type] * spell.share; }
    return total;
}
export function describeFocus(name, { effects, casts, level }) {
    const effect = effects[same(name)], type = effect?.slots.find(slot => WEIGHT[slot[1]])?.[1]; let part = 0, most = 0;
    for (const spell of casts) { const gain = focusOn(effect, spell, level); if (gain > 0) { part += spell.share; most = Math.max(most, gain); } }
    return { helps:HELPS[type] || '', part:Math.round(part * 100), amount:Math.round(most * 10) / 10 };
}
export function procDamage(effect) { return (effect?.slots || []).filter(slot => (slot[1] === 0 || slot[1] === 79) && slot[2] < 0).reduce((sum, slot) => sum + Math.max(Math.abs(slot[2]), Math.abs(slot[5] || 0)), 0); }

export function planExaltations({ gear, items, effects = {}, casts = [], classes = [], level = 60, allowed = () => true }) {
    const index = new Map(items.map(item => [same(item.name), item])), known = casts.filter(spell => Object.entries(spell.levels || {}).some(([cls, at]) => classes.includes(cls) && at <= level)), sum = known.reduce((all, spell) => all + spell.count, 0) || 1;
    const math = { effects, level, casts:known.map(spell => ({ ...spell, share:spell.count / sum })) };
    const effectOf = (name, kind) => itemEffects(index.get(same(name))).find(row => row.kind === kind);
    const donors = [], unknown = [];
    const addDonor = (kind, name, from) => { const item = index.get(same(name)), effect = effectOf(name, kind); if (item && effect && (effect.level || 0) <= level) donors.push({ kind, item, effect:effect.name, places:itemPlaces(item), classes:item.classes || [], ...from }); };
    for (const item of gear.stored) {
        if (item.loose) { for (const kind in KINDS) addDonor(kind, item.name, { from:item, ready:true }); continue; }
        for (const kind in KINDS) { const inside = item.sockets[kind]; if (inside) addDonor(kind, inside, { from:item, ready:true }); else if (inside === undefined && item.tier < KINDS[kind].tier) addDonor(kind, item.name, { from:item, ready:false, need:KINDS[kind].tier }); }
    }
    const hosts = gear.worn.filter(item => item.where !== 'Ammo').map(item => { const record = index.get(same(item.name)); if (!record) unknown.push(item.name); return { ...item, record, places:itemPlaces(record), classes:record?.classes || ['ALL'] }; });
    for (const host of hosts) for (const kind in KINDS) if (host.sockets[kind]) addDonor(kind, host.sockets[kind], { from:host, ready:true, worn:true, host });
    const mine = list => list.includes('ALL') ? classes : list.filter(cls => classes.includes(cls));
    // What the item could still be worn by with this effect in it, next to what its other slots hold.
    const usableBy = (host, donor) => { let left = host.classes; for (const kind in KINDS) if (kind !== donor.kind && host.sockets[kind]) left = meet(left, index.get(same(host.sockets[kind]))?.classes || ['ALL']); return mine(meet(left, donor.classes)); };
    const fits = (host, donor) => (host.place === 'ANY' ? !host.places.length || donor.places.some(place => host.places.includes(place)) : donor.places.includes(host.place)) && usableBy(host, donor).length > 0;
    const open = (host, kind) => host.sockets[kind] !== undefined;

    // Focus: the best set over everything you wear, not slot by slot.
    const seats = hosts.filter(host => open(host, 'focus')), fixed = hosts.filter(host => !open(host, 'focus')).map(host => effectOf(host.name, 'focus')?.name).filter(Boolean);
    const now = seats.map(host => donors.find(donor => donor.kind === 'focus' && donor.host === host) || null), nameOf = list => [...fixed, ...list.filter(Boolean).map(donor => donor.effect)], ready = donors.filter(donor => donor.kind === 'focus' && donor.ready);
    const climb = start => { const list = [...start]; let value = setValue(nameOf(list), math); for (let round = 0; round < 12; round++) { let moved = false; seats.forEach((host, at) => { for (const donor of [null, ...ready]) { if (donor && (!fits(host, donor) || list.includes(donor))) continue; const old = list[at]; list[at] = donor; const next = setValue(nameOf(list), math); if (next > value + 1e-6) { value = next; moved = true; } else list[at] = old; } }); if (!moved) break; } return { list, value }; };
    const tries = [climb(now), climb(now.map(() => null))]; for (const first of ready.slice(0, 40)) seats.forEach((host, at) => { if (fits(host, first)) { const start = now.map(() => null); start[at] = first; tries.push(climb(start)); } });
    const current = setValue(nameOf(now), math), best = tries.reduce((a, b) => b.value > a.value + 1e-6 ? b : a);
    // An effect that adds nothing next to the others is not worth moving.
    best.list.forEach((donor, at) => { if (!donor || donor === now[at]) return; const without = [...best.list]; without[at] = now[at] && !without.includes(now[at]) ? now[at] : null; if (setValue(nameOf(without), math) >= best.value - 1e-6) best.list = without; });
    const moves = seats.map((host, at) => ({ host, donor:best.list[at], out:now[at] })).filter(move => move.donor && move.donor !== move.out).map(move => { const without = best.list.filter(donor => donor !== move.donor); return { ...move, gain:best.value - setValue(nameOf(without), math), left:usableBy(move.host, move.donor), about:describeFocus(move.donor.effect, math) }; }).sort((a, b) => b.gain - a.gain);

    // Next: an upgrade that frees one you own or opens a slot, and items to go and find.
    const chosen = nameOf(best.list), upgrades = [], finds = [];
    const consider = (host, donor, extra) => { const at = seats.indexOf(host), base = at >= 0 && best.list[at] ? nameOf(best.list.filter((_, i) => i !== at)) : chosen, gain = setValue([...base, donor.effect], math) - best.value; return gain > .05 && fits(host, donor) ? { host, donor, gain, about:describeFocus(donor.effect, math), left:usableBy(host, donor), ...extra } : null; };
    const keep = (list, key, row) => { if (!row) return; const old = list.findIndex(other => key(other) === key(row)); if (old < 0) list.push(row); else if (row.gain > list[old].gain) list[old] = row; };
    for (const donor of donors.filter(row => row.kind === 'focus' && !row.ready)) for (const host of seats) keep(upgrades, row => row.donor?.from?.where + row.donor.item.name, consider(host, donor, { raise:donor.item.name, to:donor.need }));
    for (const host of hosts.filter(row => !open(row, 'focus') && !effectOf(row.name, 'focus'))) for (const donor of ready.filter(row => !best.list.includes(row))) keep(upgrades, row => row.raise, consider(host, donor, { raise:host.name, to:1 }));
    const owned = new Set([...gear.stored, ...gear.worn].map(item => same(item.name)));
    for (const item of items) { if (owned.has(same(item.name)) || !allowed(item) || !(item.dropSources?.length)) continue; const effect = itemEffects(item).find(row => row.kind === 'focus'); if (!effect || effect.level > level) continue; const donor = { kind:'focus', item, effect:effect.name, places:itemPlaces(item), classes:item.classes || [] }; for (const host of seats) keep(finds, row => same(row.donor.effect), consider(host, donor)); }

    // Procs hit when the weapon does, and how often is not in the game's files, so these are listed, not solved.
    const procs = hosts.filter(host => ['PRIMARY', 'SECONDARY'].includes(host.place)).map(host => {
        const have = host.sockets.proc || (!open(host, 'proc') ? effectOf(host.name, 'proc') && host.name : ''), row = (donor, state) => ({ name:donor.item.name, effect:donor.effect, damage:procDamage(effects[same(donor.effect)]), text:effectText(effects[same(donor.effect)]), state, item:donor.item, from:donor.from, left:usableBy(host, donor) });
        const mineNow = donors.filter(donor => donor.kind === 'proc' && donor.host !== host && fits(host, donor) && same(donor.effect) !== same(effectOf(have, 'proc')?.name)).map(donor => row(donor, donor.ready ? 'ready' : `needs +${donor.need}`));
        const others = items.filter(item => !owned.has(same(item.name)) && allowed(item) && item.dropSources?.length).flatMap(item => itemEffects(item).filter(effect => effect.kind === 'proc' && effect.level <= level).map(effect => ({ kind:'proc', item, effect:effect.name, places:itemPlaces(item), classes:item.classes || [] }))).filter(donor => fits(host, donor)).map(donor => row(donor, 'find'));
        const order = list => [...new Map(list.sort((a, b) => b.damage - a.damage).map(entry => [same(entry.effect), entry]).reverse()).values()].sort((a, b) => b.damage - a.damage);
        return { host, open:open(host, 'proc'), have:have ? { name:have, effect:effectOf(have, 'proc')?.name || '', damage:procDamage(effects[same(effectOf(have, 'proc')?.name)]) } : null, owned:order(mineNow).slice(0, 5), find:order(others).filter(entry => entry.damage > 0).slice(0, 5) };
    });
    // Worn and click effects you own that would fit an open, empty slot.
    const extras = donors.filter(donor => ['worn', 'click'].includes(donor.kind) && !donor.worn).map(donor => ({ donor, text:effectText(effects[same(donor.effect)]), hosts:hosts.filter(host => open(host, donor.kind) && !host.sockets[donor.kind] && fits(host, donor)) })).filter(row => row.hosts.length);
    return { moves, current, best:best.value, upgrades:upgrades.sort((a, b) => b.gain - a.gain).slice(0, 6), finds:finds.sort((a, b) => b.gain - a.gain).slice(0, 8), procs, extras, seats:seats.length, empty:hosts.flatMap(host => Object.keys(KINDS).filter(kind => host.sockets[kind] === '')).length, unknown };
}

// "#1" and "$1" in the game's text stand for the numbers in its effect lines. Text with anything else left over is not shown.
export function effectText(effect) {
    const text = String(effect?.text || '').replace(/([#$])(\d+)/g, (all, sign, n) => { const slot = effect.slots.find(row => row[0] === Number(n)); return slot ? String(Math.abs(slot[sign === '#' ? 2 : 3])) : all; });
    return /[#$@%{}]/.test(text.replace(/\d%/g, '')) ? '' : text;
}
const spot = where => { const bank = /^Bank(\d+)/.exec(where), shared = /^SharedBank/.exec(where), bag = /^General (\d+)/.exec(where); return bank ? `bank ${bank[1]}` : shared ? 'shared bank' : bag ? `bag ${bag[1]}` : where.replace(/-Slot\d+$/, '').toLowerCase(); };
const hostName = host => `${host.name}${host.tier ? ` +${host.tier}` : ''}`, placeName = host => `${host.where === 'Fingers' ? 'Finger' : host.where}${['Ear', 'Wrist', 'Fingers', 'Any Slot'].includes(host.where) ? ` ${host.nth}` : ''}`;
export function renderExaltPlan(plan, { classes = [], itemAttrs = () => '', at = 0, now = Date.now(), noCasts = false } = {}) {
    const item = (record, label = record.name) => `<span class="exalt-item" ${itemAttrs(record.name)}>${esc(label)}</span>`, about = row => `<b>${esc(row.donor.effect)}</b>${row.about.helps ? `: up to ${row.about.amount}% ${esc(row.about.helps)} on ${row.about.part}% of your casts` : ''}`;
    const limit = (row, host = row.host) => row.left.length && row.left.length < classes.filter(cls => (host?.classes || ['ALL']).some(own => own === 'ALL' || own === cls)).length ? ` <small>Then only ${esc(row.left.join('/'))} can wear it.</small>` : '', drop = record => { const source = record.dropSources?.[0]; return source ? `${esc(source.name)}, ${esc(source.zone)}` : ''; };
    const source = donor => donor.from.loose ? `loose in your ${esc(spot(donor.from.where))}` : donor.worn ? `in your ${esc(hostName(donor.from))}` : same(donor.from.name) === same(donor.item.name) ? `in your ${esc(spot(donor.from.where))}` : `inside ${esc(hostName(donor.from))}, ${esc(spot(donor.from.where))}`;
    const list = (rows, empty) => rows.length ? `<ol class="exalt-list">${rows.map(row => `<li>${row}</li>`).join('')}</ol>` : `<p class="gear-note">${empty}</p>`, days = at ? Math.floor((now - at) / 86400000) : 0;
    const proc = (row, host) => `${item(row.item)} <b>${esc(row.effect)}</b>${row.damage ? `, ${row.damage} damage` : ''}${row.text ? ` <small>${esc(row.text)}</small>` : ''}${limit(row, host)}`;
    return `<p class="gear-note">You have <b>${plan.empty}</b> empty exaltation slots on what you wear. An item gives up its focus at +1, click at +2, worn at +3 and proc at +4, and gets it back when you put it back. From the inventory you exported ${days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}; type <code>/outputfile inventory</code> to refresh it.</p>
        <h3>Do now, with what you own</h3>${noCasts ? '<p class="gear-note">Focus effects are ranked by the spells you cast. Your log has none yet.</p>' : list(plan.moves.map(move => `${move.out ? `Take <b>${esc(move.out.effect)}</b> out of your ${esc(placeName(move.host))} (${esc(hostName(move.host))}) and put in` : `${esc(placeName(move.host))} (${esc(hostName(move.host))}), focus slot: put in`} the focus from ${item(move.donor.item)}, ${source(move.donor)}. ${about(move)}.${limit(move)}`), 'Your focus effects are already the best you own for the spells you cast.')}
        ${plan.upgrades.length ? `<h3>One upgrade away</h3>${list(plan.upgrades.map(row => `Raise ${row.raise === row.donor.item.name ? item(row.donor.item) : esc(row.raise)} to +${row.to}, then put ${row.raise === row.donor.item.name ? 'its focus' : `the focus from ${item(row.donor.item)}`} in your ${esc(placeName(row.host))} (${esc(row.host.name)}). ${about(row)}.${limit(row)}`))}` : ''}
        ${plan.finds.length ? `<h3>Worth finding</h3>${list(plan.finds.map(row => `${item(row.donor.item)} from ${drop(row.donor.item)}, for your ${esc(placeName(row.host))}. ${about(row)}. <small>Needs +1 before the focus comes out.</small>${limit(row)}`))}` : ''}
        ${plan.procs.map(row => `<h3>${esc(placeName(row.host))} proc: ${esc(hostName(row.host))}</h3><p class="gear-note">${row.have ? `Now: <b>${esc(row.have.effect || row.have.name)}</b>${row.have.damage ? `, ${row.have.damage} damage` : ''}.` : 'Now: none.'}${row.open ? '' : ` Its proc slot opens at +4; it is +${row.host.tier}.`}</p>
            ${row.owned.length ? `<p>You also own: ${row.owned.map(entry => `${proc(entry, row.host)} <small>${entry.state === 'ready' ? `ready, ${esc(spot(entry.from.where))}` : esc(entry.state)}</small>`).join('; ')}</p>` : ''}${row.find.length ? `<details><summary>Hardest hitting that fit</summary>${list(row.find.map(entry => `${proc(entry, row.host)} <small>${drop(entry.item)}</small>`))}</details>` : ''}`).join('')}
        ${plan.extras.length ? `<h3>Worn and click effects you own that fit an empty slot</h3>${list(plan.extras.map(row => `${item(row.donor.item)} (${row.donor.kind}): <b>${esc(row.donor.effect)}</b>. ${esc(row.text)} <small>Fits ${esc(row.hosts.map(placeName).join(', '))}${row.donor.ready ? '' : `, once it is +${row.donor.need}`}</small>`))}` : ''}
        <p class="gear-note">Percentages use the game's own spell file at your level. A spell only uses the best focus of each type, so doubles are left out. Reagent savers are not ranked, as the files do not say which spells use reagents. Raising an item takes spare copies of it, or motes. How often a proc goes off is not in the files, so procs are listed by damage per hit.${plan.unknown.length ? ` Not in the wiki data: ${esc(plan.unknown.join(', '))}.` : ''}</p>`;
}
export function mountExaltPlanner({ root, load, getMe, getItems, allowed, itemAttrs }) {
    let busy = false; root.innerHTML = '<h2>Exaltations</h2><div data-exalt-body><button type="button" class="secondary-button" data-exalt-go>Plan my exaltations</button></div>';
    const body = root.querySelector('[data-exalt-body]');
    async function run() {
        if (busy) return; busy = true; body.innerHTML = '<p class="gear-note">Working it out…</p>';
        try {
            const data = await load(), me = getMe();
            if (!data?.inventory?.text) throw new Error('Type /outputfile inventory in game first, then press the button again.');
            if (!me.classes.length) throw new Error('Zomm does not know your classes yet. Type /who, or pick them in Settings.');
            const casts = data.casts || [], plan = planExaltations({ gear:readGear(data.inventory.text), items:getItems(), effects:data.effects || {}, casts:casts.map(spell => ({ ...spell, levels:Object.fromEntries(Object.entries(spell.levels || {}).map(([name, at]) => [CODES[name] || name, at])) })), classes:me.classes, level:me.level || data.level || 60, allowed });
            body.innerHTML = renderExaltPlan(plan, { classes:me.classes, itemAttrs, at:data.inventory.at, noCasts:!casts.length }) + '<button type="button" class="secondary-button" data-exalt-go>Work it out again</button>';
        } catch (error) { body.innerHTML = `<p class="gear-note">${esc(error.message)}</p><button type="button" class="secondary-button" data-exalt-go>Try again</button>`; }
        finally { busy = false; }
    }
    root.addEventListener('click', event => { if (event.target.closest('[data-exalt-go]')) void run(); });
    return { run };
}
const CODES = { Warrior:'WAR', Cleric:'CLR', Paladin:'PAL', Ranger:'RNG', 'Shadow Knight':'SHD', Druid:'DRU', Monk:'MNK', Bard:'BRD', Rogue:'ROG', Shaman:'SHM', Necromancer:'NEC', Wizard:'WIZ', Magician:'MAG', Enchanter:'ENC', Beastlord:'BST', Berserker:'BER' };
