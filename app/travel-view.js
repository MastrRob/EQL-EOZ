// The Travel screen: every zone and how they connect, a search, and the way there.
import { LINKS, ZONES, availablePorts, findRoute, stepText, travelZone } from './travel-routes.js';
import { CITIES, FIT_TEXT, fit, rangeText } from './zone-levels.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
// Laid out by hand, roughly as the lands lie. Not to scale.
export const PLACES = {
    'Erudin Palace':[60, 70], 'Erudin':[60, 125], 'Toxxulia Forest':[60, 190], 'Kerra Island':[60, 235], 'Paineel':[150, 220], 'The Hole':[150, 165], 'The Warrens':[150, 270], 'Stonebrunt Mountains':[60, 290], "Erud's Crossing":[150, 115],
    'Jaggedpine Forest':[245, 55], 'Surefall Glade':[245, 100], 'Qeynos Hills':[245, 150], 'North Qeynos':[245, 205], 'Qeynos Aqueducts':[340, 232], 'South Qeynos':[245, 260], 'Blackburrow':[340, 85], 'Everfrost Peaks':[430, 60], 'Halas':[430, 20], 'Permafrost':[520, 45],
    'West Karana':[340, 150], 'North Karana':[430, 150], 'East Karana':[520, 150], 'Gorge of King Xorbb':[520, 100], 'Runnyeye Citadel':[610, 70], 'Misty Thicket':[700, 70], 'Rivervale':[700, 115], 'Kithicor Forest':[700, 165], 'Highpass Hold':[610, 165], 'High Keep':[610, 210],
    'South Karana':[430, 215], 'Splitpaw Lair':[430, 262], 'Lake Rathetear':[340, 300], 'The Arena':[245, 315], 'Rathe Mountains':[340, 360], 'The Feerrott':[430, 390], 'Oggok':[340, 415], 'Cazic Thule':[430, 440], 'Plane of Fear':[520, 440], 'Innothule Swamp':[520, 370], 'Grobb':[610, 400], 'Upper Guk':[520, 315], 'Lower Guk':[610, 335],
    'West Commonlands':[700, 220], 'Befallen':[610, 258], 'East Commonlands':[790, 220], 'Nektulos Forest':[790, 165], 'Lake Nerius':[880, 180], 'Nektropos Castle':[970, 195], 'Neriak - Foreign Quarter':[880, 135], 'Neriak - Commons':[970, 115], 'Neriak - Third Gate':[1000, 78],
    'Lavastorm Mountains':[790, 105], 'Najena':[880, 90], 'The Temple of Solusek Ro':[790, 60], "Solusek's Eye (Sol A)":[880, 50], "Nagafen's Lair (Sol B)":[975, 22],
    'West Freeport':[880, 235], 'North Freeport':[970, 240], 'East Freeport':[880, 285], 'Plane of Sky':[970, 280], 'North Ro':[790, 285], 'New Sebilis Expedition':[700, 270], 'Oasis of Marr':[790, 340], 'Plane of Hate':[880, 345], 'South Ro':[700, 375],
    'Ocean of Tears':[1000, 325], 'Butcherblock Mountains':[1110, 305], 'South Kaladim':[1110, 255], 'North Kaladim':[1110, 210], 'Greater Faydark / Kelethin':[1210, 270], 'Crushbone':[1210, 220], 'Northern Felwithe':[1310, 240], 'Southern Felwithe':[1310, 195], 'Lesser Faydark':[1210, 325], 'Mistmoore Castle':[1210, 372], 'Steamfont Mountains':[1310, 325], "Ak'Anon":[1310, 372], "Dagnor's Cauldron":[1110, 365], 'The Estate of Unrest':[1110, 412], 'Kedge Keep':[1000, 385],
    'Timorous Deep':[880, 455], 'The Overthere':[520, 540], 'Howling Stones (Charasis)':[420, 510], 'Skyfire Mountains':[420, 580], "Veeshan's Peak":[320, 580], 'Frontier Mountains':[520, 620], 'Temple of Droga':[620, 580], 'Mines of Nurga':[620, 620], 'Burning Wood':[420, 660], 'Chardok':[320, 660], 'Dreadlands':[520, 700], "Karnor's Castle":[420, 720], 'Firiona Vie':[640, 720], 'Lake of Ill Omen':[720, 660], 'Warsliks Woods':[720, 560], 'Dalnir':[720, 510],
    'Cabilis':[820, 610], 'Field of Bone':[930, 560], "Kurn's Tower":[1040, 530], 'Kaesora':[1040, 575], 'Swamp of No Hope':[860, 680], 'Emerald Jungle':[1010, 640], 'City of Mist':[1120, 640], "Trakanon's Teeth":[960, 710], 'Old Sebilis':[1070, 715]
};
const SHORT = { 'Greater Faydark / Kelethin':'Greater Faydark', 'Howling Stones (Charasis)':'Howling Stones', "Solusek's Eye (Sol A)":"Solusek's Eye", "Nagafen's Lair (Sol B)":"Nagafen's Lair", 'The Temple of Solusek Ro':'Temple of Sol Ro', 'Neriak - Foreign Quarter':'Neriak Foreign Qtr', 'Neriak - Third Gate':'Neriak Third Gate', 'Neriak - Commons':'Neriak Commons', 'Gorge of King Xorbb':'King Xorbb', 'New Sebilis Expedition':'New Sebilis Exp.', 'The Estate of Unrest':'Unrest', 'West Commonlands':'W. Commons', 'East Commonlands':'E. Commons', 'Steamfont Mountains':'Steamfont', 'Skyfire Mountains':'Skyfire Mts', 'Frontier Mountains':'Frontier Mts', 'Mistmoore Castle':'Mistmoore', 'Runnyeye Citadel':'Runnyeye', 'Stonebrunt Mountains':'Stonebrunt', 'Butcherblock Mountains':'Butcherblock', 'Lavastorm Mountains':'Lavastorm', 'Burning Wood':'Burning Woods' };
const GAME = { 'Burning Wood':'The Burning Woods', 'Greater Faydark / Kelethin':'Greater Faydark', 'Howling Stones (Charasis)':'Howling Stones', "Solusek's Eye (Sol A)":"Solusek's Eye", "Nagafen's Lair (Sol B)":"Nagafen's Lair", 'Lower Guk':'Lower Guk (Ruins of Old Guk)', 'Upper Guk':'Upper Guk (City of Guk)' };
export const fullZone = zone => GAME[zone] || zone;
export const shortZone = zone => SHORT[zone] || zone;
// What people type, next to the names above.
const ALSO = { 'Greater Faydark / Kelethin':'gfay kelethin', 'Lesser Faydark':'lfay', 'Howling Stones (Charasis)':'charasis hs', "Karnor's Castle":'kc', 'Lake of Ill Omen':'loio', 'Old Sebilis':'ruins of sebilis seb', 'Lower Guk':'ruins of old guk lguk', 'Upper Guk':'city of guk uguk', "Nagafen's Lair (Sol B)":'solb naggy', "Solusek's Eye (Sol A)":'sola', 'Firiona Vie':"fv tomar's terrorfields", 'East Commonlands':'ec', 'West Commonlands':'wc', 'North Karana':'nk northern plains', 'South Karana':'sk southern plains', 'East Karana':'ek eastern plains', 'West Karana':'wk western plains', 'North Ro':'northern desert nro', 'South Ro':'southern desert sro', 'Dreadlands':'dl combines', 'Frontier Mountains':'fm', 'The Overthere':'ot', 'Field of Bone':'fob', 'Emerald Jungle':'ej', "Trakanon's Teeth":'tt', 'Ocean of Tears':'oot', 'Timorous Deep':'td firepots', 'New Sebilis Expedition':'nse', 'Plane of Fear':'pof', 'Plane of Hate':'poh', 'Plane of Sky':'pos air', 'Cazic Thule':'temple of cazic-thule ct', 'Burning Wood':'burning woods bw', 'Splitpaw Lair':'paw', 'The Estate of Unrest':'unrest', 'Neriak - Commons':'neriak commons', 'Neriak - Third Gate':'neriak third gate', 'Neriak - Foreign Quarter':'neriak foreign quarter' };
const plain = value => String(value || '').toLowerCase().replace(/[’`]/g, "'").replace(/^the /, '').trim();
export function searchZones(query) {
    const wanted = plain(query); if (!wanted) return [];
    const rank = zone => { const name = plain(zone), also = (ALSO[zone] || '').split(' '); return name === wanted || also.includes(wanted) ? 0 : name.startsWith(wanted) ? 1 : name.split(/[\s'-]+/).some(word => word.startsWith(wanted)) ? 2 : name.includes(wanted) || (ALSO[zone] || '').includes(wanted) ? 3 : 9; };
    return ZONES.map(zone => [rank(zone), zone]).filter(([at]) => at < 9).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).map(([, zone]) => zone);
}
const KEYED = new Set(["Veeshan's Peak", 'Old Sebilis']);
const KEY = 'eye-of-zomm-travel-v1', PORTERS = ['Druid', 'Wizard'];

export function mountTravelView({ root, storage, load, getMe, resolve, levels = () => new Map(), onRoute = () => {} }) {
    let saved = {}, facts = { ports:[], gate:{}, log:{} }, problem = '', shown = false, to = '', planFrom = '', route = null, walk = null, short = null, character = '';
    try { saved = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
    const mine = () => saved[character] ||= {};
    const save = () => { try { storage?.setItem(KEY, JSON.stringify(saved)); } catch { /* a full store never stops a trip */ } };
    const zone = name => { const found = name ? travelZone(resolve(String(name).replace(/\s*-\s*(?:solo|group)\b.*$/i, '')) || '') : ''; return ZONES.includes(found) ? found : ''; };
    root.innerHTML = `<div class="travel-top"><label class="travel-search">Where to? <input type="search" autocomplete="off" placeholder="Type a zone, or click one on the map" data-travel-to></label>
        <label>From <select data-travel-from></select></label><button type="button" class="secondary-button" data-travel-clear>Clear</button></div><div class="travel-found" data-travel-found></div>
        <div class="travel-steps" data-travel-steps role="status"></div>
        <div class="travel-ports" data-travel-ports></div>
        <p class="travel-key" data-travel-key></p>
        <div class="travel-map" data-travel-map></div>
        <p class="gear-note">Solid lines are zone lines, dashed are boats and translocators (free below level 20, up to 50pp after), dotted are portals. A purple arc with a spell name on it is a teleport. An arrow only goes one way. Connections come from the EQL wiki and your game's maps. Levels are where most mobs sit in the normal zone, from the wiki.</p>`;
    const $ = selector => root.querySelector(selector), search = $('[data-travel-to]');
    $('[data-travel-from]').innerHTML = `<option value="">Where I am</option>${ZONES.map(name => `<option>${esc(name)}</option>`).join('')}`;
    const line = ([a, b, type, oneWay], index) => { const [x1, y1] = PLACES[a], [x2, y2] = PLACES[b]; return `<line data-link="${index}" class="travel-link is-${type}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${oneWay ? ' marker-end="url(#travel-arrow)"' : ''}/>`; };
    $('[data-travel-map]').innerHTML = `<svg viewBox="0 0 1380 750" role="img" aria-label="Zone connections"><defs><marker id="travel-arrow" viewBox="0 0 8 8" refX="16" refY="4" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto"><path d="M0 0L8 4L0 8z" fill="#7d8ba0"/></marker></defs>
        <g class="travel-lands"><text x="16" y="28">ODUS</text><text x="245" y="28">ANTONICA</text><text x="1110" y="165">FAYDWER</text><text x="230" y="520">KUNARK</text></g>
        <g>${LINKS.map(line).join('')}</g><g data-travel-hops></g>
        <g>${ZONES.map(name => { const [x, y] = PLACES[name] || [0, 0]; return `<g class="travel-zone" data-travel-zone="${esc(name)}" tabindex="0" role="button" aria-label="${esc(name)}"><circle cx="${x}" cy="${y}" r="6"/><text x="${x}" y="${y + 19}">${esc(shortZone(name))}</text><text class="travel-level" x="${x}" y="${y + 30}"></text><title>${esc(name)}</title></g>`; }).join('')}</g></svg>`;

    // The session knows your level after a /who or a level gained; the log remembers older ones.
    const me = () => { const now = getMe(); return { ...now, level:now.level || Number(facts.log.level) || 0 }; };
    function here() { return planFrom || zone(getMe().zone); }
    function porters() {
        const you = me(), mineNow = mine(), list = [];
        for (const cls of PORTERS) { const active = you.classes.includes(cls), level = active ? you.level : Number(mineNow.levels?.[cls]) || 0; if (level) list.push({ cls, level, active }); }
        return { me:list, friends:PORTERS.filter(cls => mineNow.friends?.includes(cls)).map(cls => ({ cls, level:60 })) };
    }
    const canGate = () => me().classes.some(cls => facts.gate[cls] <= me().level);
    function ports() {
        const own = mine(), { me:casters, friends } = porters();
        return availablePorts({ spells:facts.ports, me:casters, friends, withGroup:own.group === true, skip:own.skip || [], gate:own.noGate || !canGate() ? '' : zone(own.bind || facts.log.bind), origin:own.noOrigin ? '' : zone(own.origin || facts.log.origin) });
    }
    const fits = name => CITIES.has(name) ? '' : fit(levels().get(name), me().level);
    const danger = name => ({ high:` <small class="is-danger">too high for you, level ${rangeText(levels().get(name))}</small>`, tough:` <small>tough for you, level ${rangeText(levels().get(name))}</small>` }[fits(name)] || '');
    // Passing through a zone far above you costs about as much as three more zones.
    const risk = () => { if (mine().risky) return undefined; const seen = new Map(); return name => { if (!seen.has(name)) seen.set(name, { high:30, tough:4 }[fits(name)] || 0); return seen.get(name); }; };
    function solve() {
        const from = here(); route = null; walk = null; short = null;
        if (to && from) { const own = ports(); route = findRoute(from, to, own, risk()); walk = findRoute(from, to, [], risk()); const quick = mine().risky ? null : findRoute(from, to, own); 
            // The quicker way is still yours to take, Gate included; it is shown with its warnings.
            if (route && quick && quick.length <= route.length && quick.some(leg => leg.to !== to && fits(leg.to) === 'high')) short = quick; }
        onRoute(planFrom ? null : route?.length ? { to, next:route[0].type === 'spell' ? '' : route[0].to, text:stepText(route[0], fullZone), left:route.length } : null);
    }
    function drawPorts() {
        const own = mine(), you = me(), { me:casters } = porters(), usable = facts.ports.filter(spell => spell.target !== 5 && casters.some(({ cls, level }) => spell.levels[cls] <= level)), cast = new Set(facts.log.cast || []);
        const pick = (name, value) => `<select data-travel-set="${name}"><option value="">${value ? `${esc(shortZone(value))} (from your log)` : 'Pick a zone'}</option>${ZONES.map(item => `<option${item === own[name] ? ' selected' : ''}>${esc(item)}</option>`).join('')}</select>`;
        const html = `<div class="travel-row"><b>My ports</b>${PORTERS.map(cls => you.classes.includes(cls) ? `<span class="travel-chip is-on">${cls} ${you.level || ''}</span>` : `<label class="travel-chip">${cls} <input type="number" min="0" max="60" placeholder="–" value="${Number(own.levels?.[cls]) || ''}" data-travel-level="${cls}" title="A class you have leveled but are not playing can still port you, as a ritual: 20 seconds, out of combat, all your mana"></label>`).join('')}
            ${canGate() ? `<label><input type="checkbox" data-travel-flag="noGate"${own.noGate ? '' : ' checked'}> Gate to</label>${pick('bind', zone(facts.log.bind))}${danger(own.bind || zone(facts.log.bind))}` : ''}<label><input type="checkbox" data-travel-flag="noOrigin"${own.noOrigin ? '' : ' checked'}> Origin to</label>${pick('origin', zone(facts.log.origin))}</div>
            <div class="travel-row"><b>In my group</b>${PORTERS.map(cls => `<label><input type="checkbox" data-travel-friend="${cls}"${own.friends?.includes(cls) ? ' checked' : ''}> ${cls}</label>`).join('')}<label><input type="checkbox" data-travel-flag="group"${own.group ? ' checked' : ''}> Bring everyone with me</label></div>
            <div class="travel-row"><label><input type="checkbox" data-travel-flag="risky"${own.risky ? '' : ' checked'}> Go around zones too high for me</label></div>
            ${usable.length ? `<details${$('[data-travel-ports] details')?.open ? ' open' : ''}><summary>My ${usable.length} port spells: untick any I don't have</summary><div class="travel-spells">${usable.map(spell => `<label><input type="checkbox" data-travel-spell="${esc(spell.name)}"${own.skip?.includes(spell.name) ? '' : ' checked'}> ${esc(spell.name)} <small>${esc(shortZone(spell.to))}${spell.target === 6 ? '' : ', group'}${cast.has(spell.name) ? ', you\'ve cast it' : ''}</small></label>`).join('')}</div></details>` : ''}${problem ? `<p class="gear-note">${esc(problem)}</p>` : ''}`;
        const host = $('[data-travel-ports]'); if (host._html !== html) { host.innerHTML = html; host._html = html; }
    }
    // The level range under each name, and a dot colored for your level.
    let leveled = '';
    function drawLevels() {
        const known = levels(), { level } = me(), key = `${known.size}|${level}`; if (key === leveled) return; leveled = key;
        for (const group of root.querySelectorAll('[data-travel-zone]')) {
            const name = group.dataset.travelZone, info = known.get(name), city = CITIES.has(name), kind = city ? '' : fit(info, level), text = city ? '' : rangeText(info);
            group.dataset.fit = kind; group.querySelector('.travel-level').textContent = text;
            group.querySelector('title').textContent = city ? `${name}: city` : info ? `${name}: mostly level ${text}, usually around ${info.mid}${info.top > info.high + 8 ? `, a few up to ${info.top}` : ''}${kind ? `. ${FIT_TEXT[kind]} at level ${level}` : ''}` : name;
        }
        $('[data-travel-key]').innerHTML = !known.size ? '' : level ? `At level ${level}: ${Object.entries(FIT_TEXT).map(([id, label]) => `<span data-fit="${id}"><i></i>${label}</span>`).join('')}` : 'Type /who in game and Zomm colors the zones for your level.';
    }
    function draw() {
        character = getMe().character || ''; solve(); if (!shown) return;
        const from = here(), on = new Set(route?.length ? [route[0].from, ...route.map(leg => leg.to)] : []);
        drawPorts(); drawLevels();
        const steps = $('[data-travel-steps]'), count = list => `${list.length} step${list.length === 1 ? '' : 's'}`, usesPort = route?.some(leg => leg.type === 'spell');
        const html = !to ? `<p class="gear-note">${from ? `You are in ${esc(fullZone(from))}.` : 'Zomm does not know your zone yet. Pick one under From.'}</p>` : !from ? '<p class="gear-note">Zomm does not know your zone yet. Pick one under From.</p>' : !route ? '<p class="gear-note">No known way there.</p>' : !route.length ? `<p><b>You are in ${esc(fullZone(to))}.</b></p>`
            : `<h2>${esc(fullZone(from))} to ${esc(fullZone(to))}: ${count(route)}</h2><ol>${route.map(leg => `<li class="is-${leg.type}">${esc(stepText(leg, fullZone))}${leg.port?.name === 'Origin' ? ' <small>ready every 18 minutes</small>' : KEYED.has(leg.to) ? ' <small>needs its key</small>' : ''}${danger(leg.to)}</li>`).join('')}</ol>${usesPort && walk?.length ? `<p class="gear-note">Without porting it is ${count(walk)}.</p>` : ''}${short ? `<p class="gear-note">Or, ${count(short)}: ${short.map((leg, at) => { const text = stepText(leg, fullZone), note = danger(leg.to); return `${esc(at ? text[0].toLowerCase() + text.slice(1) : text)}${note && ` (${note.trim()})`}`; }).join(', then ')}.</p>` : ''}`;
        if (steps._html !== html) { steps.innerHTML = html; steps._html = html; }
        for (const group of root.querySelectorAll('[data-travel-zone]')) { const name = group.dataset.travelZone; group.classList.toggle('is-here', name === from); group.classList.toggle('is-goal', name === to); group.classList.toggle('is-way', on.has(name)); }
        const walked = new Set((route || []).filter(leg => leg.type !== 'spell').map(leg => [leg.from, leg.to].sort().join('|')));
        root.querySelectorAll('[data-link]').forEach(item => { const [a, b] = LINKS[item.dataset.link]; item.classList.toggle('is-way', walked.has([a, b].sort().join('|'))); });
        const hop = route?.find(leg => leg.type === 'spell'); let arc = '';
        if (hop) { const [x1, y1] = PLACES[hop.from], [x2, y2] = PLACES[hop.to], lift = Math.min(120, Math.hypot(x2 - x1, y2 - y1) / 3); arc = `<path class="travel-hop" d="M${x1} ${y1}Q${(x1 + x2) / 2} ${Math.max(6, (y1 + y2) / 2 - lift)} ${x2} ${y2}"/><text class="travel-hop-name" x="${(x1 + x2) / 2}" y="${Math.max(14, ((y1 + y2) / 2 + Math.max(6, (y1 + y2) / 2 - lift)) / 2 - 9)}">${esc(hop.port.name)}</text>`; }
        $('[data-travel-hops]').innerHTML = arc; $('[data-travel-map]').classList.toggle('has-route', on.size > 0);
    }
    function found() {
        const hits = search.value.trim() && search.value !== to ? searchZones(search.value).slice(0, 8) : [];
        $('[data-travel-found]').innerHTML = hits.map(name => `<button type="button" data-travel-pick="${esc(name)}">${esc(fullZone(name))}</button>`).join('') || (search.value.trim() && search.value !== to ? '<span class="gear-note">No zone by that name.</span>' : '');
    }
    function go(name) { to = name; search.value = name; found(); draw(); }
    search.addEventListener('input', found);
    search.addEventListener('keydown', event => { if (event.key === 'Enter') { const [first] = searchZones(search.value); if (first) go(first); } });
    root.addEventListener('click', event => {
        const target = event.target.closest('[data-travel-pick],[data-travel-zone],[data-travel-clear]'); if (!target) return;
        go(target.dataset.travelPick || target.dataset.travelZone || '');
    });
    root.addEventListener('keydown', event => { const target = event.target.closest?.('[data-travel-zone]'); if (target && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); go(target.dataset.travelZone); } });
    root.addEventListener('change', event => {
        const { dataset, value, checked } = event.target, own = mine();
        if ('travelFrom' in dataset) planFrom = value;
        else if (dataset.travelLevel) own.levels = { ...own.levels, [dataset.travelLevel]:Math.max(0, Math.min(60, Number(value) || 0)) };
        else if (dataset.travelFriend) own.friends = PORTERS.filter(cls => cls === dataset.travelFriend ? checked : own.friends?.includes(cls));
        else if (dataset.travelFlag) own[dataset.travelFlag] = dataset.travelFlag === 'group' ? checked : !checked;
        else if (dataset.travelSet) own[dataset.travelSet] = value;
        else if (dataset.travelSpell) own.skip = [...new Set([...(own.skip || []).filter(name => name !== dataset.travelSpell), ...(checked ? [] : [dataset.travelSpell])])];
        else return;
        save(); draw();
    });
    async function refresh() {
        try { const data = await load(); facts = { gate:data.gate || {}, log:data.log || {}, ports:(data.ports || []).map(spell => ({ ...spell, to:zone(spell.zone) })).filter(spell => spell.to) }; problem = ''; }
        catch (error) { problem = `Port spells could not be read: ${error.message}`; }
        draw();
    }
    return { show() { shown = true; draw(); void refresh(); }, hide() { shown = false; }, update:draw, refresh, go, target:() => to, level:() => me().level,
        // How far every zone is from where you stand, with the ports you have.
        distances() { character = getMe().character || ''; const from = zone(getMe().zone); if (!from) return new Map(); const own = ports(), avoid = risk(); return new Map(ZONES.map(name => [name, name === from ? 0 : findRoute(from, name, own, avoid)?.length ?? null])); }, here:() => zone(getMe().zone), zoneId:zone };
}
