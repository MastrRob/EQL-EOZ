// The Goals screen: epics, keys, race unlocks, named kills and raid bosses. Progress
// comes from the game's own exports (/outputfile achievements and inventory) and from
// your log; anything can also be ticked by hand. Nothing here changes the game.
import { parseAchievementExport } from './achievement-export.js';
import { EPICS, KEYS } from './epic-steps.js';
import { baseZone } from './mob-watch.js';
import { goalKey } from './goal-key.js';
import { CLASS_QUESTS, questsFor } from './class-quests.js';
import { className, inventoryPlaces, pageClasses, pagesDone, parseCollections, pieceDrops, pieceState, pieceTargets } from './collections.js';
import { skyTest } from './sky-tests.js';
import { KEY_OPENS } from './zone-keys.js';
import { needText, zoneNeeds } from './zone-needs.js';
import { countLogged, rebornAction, rebornHtml } from './reincarnation.js';
import { levelGuideHtml } from './level-guide.js';
import { aaAction, aaHtml, aaTell } from './aa-view.js';
export { goalKey };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export const QUESTS = [...EPICS, ...KEYS];
const ALL_QUESTS = [...QUESTS, ...CLASS_QUESTS];

// "Location<TAB>Name<TAB>ID<TAB>Count<TAB>Slots" rows of the inventory export.
export function inventoryNames(text) { return new Set(String(text || '').split(/\r?\n/).slice(1).map(line => line.split('\t')[1]).filter(name => name && name !== 'Empty').map(goalKey)); }
export function readExports(raw) {
    let achievements = null, error = ''; try { if (raw?.achievements?.text) achievements = parseAchievementExport(raw.achievements.text); } catch (problem) { error = problem.message; }
    const list = (achievements?.categories || []).flatMap(category => category.achievements.map(entry => ({ ...entry, category:category.name })));
    return { list, error, achievementsAt:raw?.achievements?.at || 0, inventoryAt:raw?.inventory?.at || 0, owned:raw?.inventory?.text ? inventoryNames(raw.inventory.text) : new Set(), places:inventoryPlaces(raw?.inventory?.text), chapters:parseCollections(raw?.collections) };
}
export function questDone(quest, exports) {
    if (quest.reward.some(name => exports.owned.has(goalKey(name)))) return true;
    const names = quest.reward.map(goalKey), found = exports.list.find(entry => (entry.name === `${quest.id} Epic 1.0` || names.includes(goalKey(entry.name))));
    return found?.completed === true;
}
// The game's own list of keys, from the achievements export. It repeats them per expansion.
export function keyRows(exports) {
    const rows = new Map();
    for (const entry of exports.list) if (/(?:^|: )Keys$/.test(entry.category) && !rows.has(entry.name)) rows.set(entry.name, { name:entry.name, opens:KEY_OPENS[entry.name] || '', done:entry.completed === true, parts:entry.objectives.map(goal => ({ text:goal.text, done:goal.completed || entry.completed === true })), quest:KEYS.find(quest => quest.reward.some(name => goalKey(name) === goalKey(entry.name))) || null });
    return [...rows.values()];
}
// true or false once the export says so, null while that is not known.
export function haveKey(exports, name) {
    const key = goalKey(name), row = exports.list.find(entry => goalKey(entry.name) === key), quest = KEYS.find(entry => entry.reward.some(reward => goalKey(reward) === key));
    if (row?.completed || [name, ...(quest?.reward || [])].some(item => exports.owned.has(goalKey(item)))) return true;
    return row ? false : null;
}
// Which steps are done: ticked by hand, in your bags, looted, or needed for a later step that is done.
export function questProgress(quest, { exports, looted = new Set(), offered = new Set(), manual = {} }) {
    const handedIn = step => step.act === 'give' && step.uses.length > 0 && step.who && step.uses.every(used => offered.has(`${goalKey(used)}|${goalKey(step.who)}`));
    const all = questDone(quest, exports), done = quest.steps.map((step, index) => { const mark = manual[`${quest.id}|${index}`]; if (mark === true || mark === false) return mark; return all || handedIn(step) || Boolean(step.gives) && (exports.owned.has(goalKey(step.gives)) || looted.has(goalKey(step.gives))); });
    for (let round = 0; round < quest.steps.length; round++) { let changed = false; quest.steps.forEach((step, index) => { if (!done[index]) return; for (const used of step.uses) quest.steps.forEach((earlier, at) => { if (at !== index && !done[at] && manual[`${quest.id}|${at}`] !== false && goalKey(earlier.gives) === goalKey(used)) { done[at] = true; changed = true; } }); }); if (!changed) break; }
    // Steps that give nothing (show something to someone) follow the step after them.
    quest.steps.forEach((step, index) => { if (!step.gives && !done[index] && manual[`${quest.id}|${index}`] !== false && done[index + 1]) done[index] = true; });
    const count = done.filter(Boolean).length;
    return { done, count, total:done.length, complete:all || count === done.length };
}
// A step can be started once everything it hands over is in hand.
export const stepReady = (quest, progress, index) => !progress.done[index] && quest.steps[index].uses.every(used => quest.steps.every((step, at) => goalKey(step.gives) !== goalKey(used) || progress.done[at]));

const isKill = step => /^(?:kill|charm|say)|kill$/.test(step.act) || /kill/.test(step.act);
export function questTargets(quests, progressOf) {
    const targets = [];
    for (const quest of quests) { const progress = progressOf(quest); if (progress.complete) continue; quest.steps.forEach((step, index) => { if (!step.who || !isKill(step) || progress.done[index]) return; for (const name of step.who.split(' / ')) targets.push({ key:goalKey(name), name, zone:step.zone, gives:step.gives, quest:quest.title }); }); }
    return targets;
}
export function raceRows(exports, factions = []) {
    const points = new Map(factions.map(row => [goalKey(row.name), row]));
    return exports.list.filter(entry => /^Race Unlock - /.test(entry.name)).map(entry => ({ name:entry.name.slice(14), completed:entry.completed, needs:entry.objectives.filter(goal => !/bypassed using|autocomplete if your character/i.test(goal.text)).map(goal => { const faction = /^Get maximum faction with (.+?)\.?$/.exec(goal.text)?.[1] || '', row = faction ? points.get(goalKey(faction)) : null; return { text:faction || goal.text, faction:Boolean(faction), done:goal.completed || entry.completed, points:row?.points ?? null, helps:(row?.by || []).filter(mob => mob.points > 0).slice(0, 2) }; }) }));
}
// Named mobs (Hunter) and raid bosses (Conqueror), by zone. Kills in your log since the export count too.
export function killLists(exports, kind, kills = []) {
    const killed = new Map(); for (const row of kills) { const key = goalKey(row.name), old = killed.get(key); if (!old || row.last > old.last) killed.set(key, row); }
    // A kill from before the export that the game did not count stays open.
    const since = row => Boolean(row && row.last > exports.achievementsAt);
    const zones = exports.list.filter(entry => entry.name.startsWith(`${kind} of `) && (kind === 'Hunter' ? /Hunter$/ : /Raids$/).test(entry.category) && !entry.objectives.some(goal => goal.text.startsWith(`${kind} of `)));
    return zones.map(entry => { const mobs = entry.objectives.map(goal => { const row = killed.get(goalKey(goal.text)); return { name:goal.text, done:goal.completed || since(row), fromLog:!goal.completed && since(row), last:row?.last || 0, count:row?.count || 0, tiers:row?.tiers || {} }; }); return { zone:entry.name.slice(kind.length + 4), mobs, left:mobs.filter(mob => !mob.done).length }; });
}
export function lockoutFor(boss, zone, lockouts = [], now = Date.now()) {
    const hits = lockouts.filter(row => row.until > now && (goalKey(row.name).includes(goalKey(boss)) || goalKey(baseZone(row.name)) === goalKey(baseZone(zone))));
    return hits.sort((a, b) => b.until - a.until)[0] || null;
}
export const span = ms => { const minutes = Math.max(0, Math.ceil(ms / 60000)), days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60); return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`; };

const CLASS_LIST = EPICS.map(quest => quest.id).sort();
const KEY = 'eye-of-zomm-goals-v1', TABS = [['here', 'In this zone'], ['level', 'Where to level'], ['aa', 'AAs'], ['epics', 'Epics'], ['collections', 'Collections'], ['quests', 'Class quests'], ['keys', 'Keys'], ['races', 'Race unlocks'], ['named', 'Named'], ['raids', 'Raids'], ['reborn', 'Reincarnation']];
export function mountGoals({ root, storage = null, loadExports, loadJournal, getClasses:readClasses = () => [], getZone = () => '', getCharacter = () => '', sameZone = (a, b) => goalKey(baseZone(a)) === goalKey(baseZone(b)), watch, openNpc = () => {}, lookup = () => null, itemAttrs = (name, extra) => `class="${extra}"`, onChange = () => {}, starredHere = () => [], getRace = () => '', planGear = null, levelZones = null, levelNotes = null, goThere = () => {}, exportNote = () => '', now = Date.now, setInterval:every = setInterval, clearInterval:stopEvery = clearInterval } = {}) {
    const getClasses = () => readClasses().map(className);
    let saved = {}; try { saved = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
    let tab = 'epics', openClass = '', questClass = '', exports = readExports(null), journal = null, looted = new Set(), loaded = false, error = '', visible = false, clockId = null, loading = false, targets = [], openZones = new Set(), offered = new Set(), stored = new Set(), wantedPieces = new Map(), pickedLevel = 0, allZones = false;
    const mine = () => { const id = getCharacter() || 'default', row = saved[id] ||= {}; row.manual ||= {}; row.pieces ||= {}; row.pages ||= []; row.off ||= []; row.on ||= []; return row; };
    const save = () => { try { storage?.setItem(KEY, JSON.stringify(saved)); } catch { /* full storage never stops the screen */ } };
    const progressOf = quest => questProgress(quest, { exports, looted, offered, manual:mine().manual });
    // ---- collections
    const pieceFacts = () => ({ done:pagesDone(exports), stored, places:exports.places, looted, manual:mine().pieces });
    const allPages = () => exports.chapters.flatMap(chapter => chapter.pages.map(page => ({ chapter, page })));
    const forMe = page => pageClasses(page, lookup).some(name => getClasses().includes(name));
    const haveNow = () => new Set([...exports.owned, ...looted]);
    const followed = quest => { const row = mine(); return row.on.includes(quest.id) || (getClasses().includes(quest.id) && !row.off.includes(quest.id)); };
    function retarget() {
        targets = loaded ? questTargets(ALL_QUESTS.filter(followed), progressOf) : []; wantedPieces = new Map(); if (!loaded) return;
        const facts = pieceFacts(), owned = haveNow(), follow = new Set(mine().pages);
        for (const { chapter, page } of allPages()) for (const item of page.items) {
            if (pieceState(item, page, facts, chapter) !== 'missing') continue;
            wantedPieces.set(goalKey(item.name), { name:item.name, page:page.title, chapter:chapter.title, mine:forMe(page) });
            if (follow.has(page.id)) for (const drop of pieceTargets(item, page, lookup, owned)) targets.push({ key:goalKey(drop.name), name:drop.name, zone:drop.zone, gives:drop.gives, quest:page.title });
        }
    }
    // Everything here that something you are working on wants, by mob, and the people here a quest needs.
    const HERE_KIND = quest => KEYS.some(entry => entry.title === quest) ? 'key' : EPICS.some(entry => entry.title === quest) ? 'epic' : ALL_QUESTS.some(entry => entry.title === quest) ? 'quest' : 'collection';
    function needsHere() {
        const zone = getZone(); if (!zone || !loaded) return [];
        const found = targets.filter(entry => sameZone(entry.zone, zone)).map(entry => ({ name:entry.name, gives:entry.gives || entry.quest, why:entry.gives ? entry.quest : '', kind:HERE_KIND(entry.quest) }));
        const facts = pieceFacts(), owned = haveNow();
        for (const { chapter, page } of allPages()) if (forMe(page)) for (const item of page.items) if (pieceState(item, page, facts, chapter) === 'missing') for (const drop of pieceTargets(item, page, lookup, owned)) if (sameZone(drop.zone, zone)) found.push({ name:drop.name, gives:drop.gives, why:page.title, kind:'collection' });
        for (const row of watch?.rows || []) if (row.on && (row.zone ? sameZone(row.zone, zone) : false)) found.push({ name:row.name, kind:'watch' });
        for (const row of killLists(exports, 'Hunter', journal?.kills)) if (sameZone(row.zone, zone)) for (const entry of row.mobs) if (!entry.done) found.push({ name:entry.name, kind:'hunter' });
        return zoneNeeds([...found, ...starredHere().map(entry => ({ ...entry, kind:'star', why:'starred gear' }))]);
    }
    function handInsHere() {
        const zone = getZone(); if (!zone || !loaded) return [];
        return ALL_QUESTS.filter(followed).flatMap(quest => { const progress = progressOf(quest); return progress.complete ? [] : quest.steps.flatMap((step, index) => step.who && step.zone && sameZone(step.zone, zone) && !isKill(step) && stepReady(quest, progress, index) ? [{ quest, step }] : []); });
    }
    const mob = name => `<button type="button" data-goal-npc="${esc(name)}">${esc(name)}</button>`, list = rows => `<ul class="gear-list">${rows.join('')}</ul>`;
    const bar = (count, total) => `<span class="goal-bar" role="img" aria-label="${count} of ${total}"><i style="width:${total ? (count / total * 100).toFixed(0) : 0}%"></i></span> ${count}/${total}`;
    function questHtml(quest) {
        const progress = progressOf(quest), zone = getZone();
        const rows = quest.steps.map((step, index) => { const here = step.zone && sameZone(step.zone, zone), ready = stepReady(quest, progress, index), who = step.who ? step.who.split(' / ').map(name => /,/.test(name) ? esc(name) : mob(name)).join(' or ') : '';
            return `<li class="goal-step${progress.done[index] ? ' is-done' : here ? ' is-here' : ''}"><label class="goal-check"><input type="checkbox" data-goal-step="${esc(quest.id)}|${index}"${progress.done[index] ? ' checked' : ''} aria-label="Step ${index + 1} done"></label><span>${step.uses.length && !/^combine|quill/.test(step.act) ? `${esc(step.act[0].toUpperCase() + step.act.slice(1))} ${who}: ${esc(step.uses.join(', '))}` : `${esc(step.act[0].toUpperCase() + step.act.slice(1))} ${who}${/^combine/.test(step.act) && step.uses.length ? ` (${esc(step.uses.join(', '))})` : ''}`}${step.gives ? ` → <span ${itemAttrs(step.gives, 'gear-name')}>${esc(step.gives)}</span>` : ''}</span><span class="gear-place">${[esc(step.zone), here && !progress.done[index] && 'you are here', !progress.done[index] && !ready && 'needs earlier steps'].filter(Boolean).join(' · ')}</span></li>`; });
        return `<section class="gear-block"><div class="gear-head"><h2>${esc(quest.title)}</h2><span>${progress.complete ? 'Done' : bar(progress.count, progress.total)}</span></div>
            <p class="gear-note"><label class="check-control"><input type="checkbox" data-goal-follow="${esc(quest.id)}"${followed(quest) ? ' checked' : ''}> Ring and announce its mobs when they are up</label> <a href="${esc(quest.page)}" target="_blank" rel="noreferrer">Full walkthrough on the wiki</a></p>
            <p class="gear-note">${quest.linkOnly ? 'Zomm does not have the steps for this one; they are on the wiki.' : quest.ordered ? 'Steps run in order.' : 'What has to be collected, not every conversation; the wiki has the full order.'}${quest.notes ? ` ${esc(quest.notes)}` : ''}</p>${list(rows)}</section>`;
    }
    const needExport = what => `<p class="gear-note">${esc(error) || `Type /outputfile achievements in game, then come back. Zomm reads ${what} from that file.`}</p>`;
    const zoneList = (rows, extra = () => '') => { const zone = getZone(); return [...rows].sort((a, b) => Number(sameZone(b.zone, zone)) - Number(sameZone(a.zone, zone)) || Number(a.left === 0) - Number(b.left === 0) || Number(b.left < b.mobs.length) - Number(a.left < a.mobs.length) || a.left - b.left || a.zone.localeCompare(b.zone)).map(row => `<details data-goal-zone="${esc(row.zone)}"${openZones.has(row.zone) || (sameZone(row.zone, zone) && !openZones.has(`-${row.zone}`)) ? ' open' : ''}><summary>${esc(row.zone)} ${bar(row.mobs.length - row.left, row.mobs.length)}${row.left ? '' : ' · done'}</summary>${list(row.mobs.sort((a, b) => Number(a.done) - Number(b.done)).map(entry => `<li class="${entry.done ? 'is-done' : ''}"><span>${entry.done ? '✓ ' : ''}${mob(entry.name)}</span><span class="gear-change">${extra(entry, row) || (entry.fromLog ? 'killed since that export' : '')}</span><span class="gear-place">${entry.done ? '' : `<button type="button" data-goal-watch="${esc(entry.name)}">Watch</button>`}</span></li>`))}</details>`).join(''); };
    const itemName = name => `<span ${itemAttrs(name, 'gear-name')}>${esc(name)}</span>`;
    const dropList = (drops, limit = 3) => { const zones = new Map(); for (const drop of drops) zones.set(drop.zone, [...(zones.get(drop.zone) || []), drop.name]); return [...zones].map(([zone, names]) => `${names.slice(0, limit).map(mob).join(', ')}${names.length > limit ? ` and ${names.length - limit} more` : ''} <span class="gear-place">${esc(zone)}</span>`).join(' · '); };
    const spot = { worn:'you are wearing it', bags:'in your bags', bank:'in your bank', 'shared bank':'in the shared bank' };
    function pieceHtml(item, page, state, owned) {
        const test = skyTest(item.name), drops = pieceDrops(item, lookup), key = goalKey(item.name);
        const how = state === 'in' ? '' : state === 'have' ? `You have it: ${spot[exports.places.get(key)] || 'looted since your last export'}` : drops.length ? dropList(drops)
            : test ? `${mob(test.giver)} wants ${test.hand.map(name => `${owned.has(goalKey(name)) ? '✓ ' : ''}${itemName(name)}`).join(' + ')} + ${test.rune ? `${owned.has(goalKey(`Wind Rune ${test.rune}`)) ? '✓ ' : ''}Wind Rune ${esc(test.rune)}` : 'a Wind Rune'}${test.hand.some(name => !owned.has(goalKey(name))) ? `<br>${test.hand.filter(name => !owned.has(goalKey(name))).map(name => `${esc(name)}: ${dropList(pieceDrops({ name }, lookup), 4) || 'drop not recorded'}`).join('<br>')}` : ''}`
            : EPICS.some(quest => quest.reward.some(name => goalKey(name) === key)) ? 'Epic quest: see the Epics tab' : 'Drop not recorded on the wiki';
        return `<li class="goal-piece${state === 'in' ? ' is-done' : state === 'have' ? ' is-here' : ''}"><label class="goal-check"><input type="checkbox" data-goal-piece="${esc(item.slot)}"${state === 'in' ? ' checked' : ''} aria-label="${esc(item.name)} is in my collections"></label><span>${itemName(item.name)}</span><span class="goal-how">${how}</span></li>`;
    }
    function collectionsHtml() {
        if (!exports.chapters.length) return '<p class="gear-note">Zomm could not find the game’s collection list. Check the EverQuest Legends folder in Settings.</p>';
        const facts = pieceFacts(), owned = haveNow(), zone = getZone(), row = mine(), pages = allPages().map(({ chapter, page }) => { const states = page.items.map(item => pieceState(item, page, facts, chapter)); return { chapter, page, states, count:states.filter(state => state === 'in').length, mine:forMe(page) }; });
        const all = pages.reduce((sum, entry) => sum + entry.count, 0), total = pages.reduce((sum, entry) => sum + entry.states.length, 0);
        const ready = pages.flatMap(entry => entry.page.items.filter((item, index) => entry.states[index] === 'have').map(item => ({ item, page:entry.page })));
        // What this zone still has for you, by mob.
        const mobsHere = wanted => { const here = new Map(); if (zone) for (const entry of pages.filter(wanted)) entry.page.items.forEach((item, index) => { if (entry.states[index] !== 'missing' ) return; for (const drop of pieceTargets(item, entry.page, lookup, owned)) if (sameZone(drop.zone, zone)) { const mobs = here.get(goalKey(drop.name)) || { name:drop.name, gives:new Set() }; mobs.gives.add(drop.gives); here.set(goalKey(drop.name), mobs); } }); return [...here.values()].sort((a, b) => b.gives.size - a.gives.size || a.name.localeCompare(b.name)).slice(0, 40); };
        const mobRows = mobs => list(mobs.map(entry => `<li class="goal-mob"><span>${mob(entry.name)}</span><span>${[...entry.gives].slice(0, 8).map(itemName).join(', ')}${entry.gives.size > 8 ? ` and ${entry.gives.size - 8} more` : ''}</span></li>`)), here = mobsHere(entry => entry.mine), others = mobsHere(entry => !entry.mine);
        // Sky tests you hold every item for, apart from the rune when it is not known.
        const handIn = pages.flatMap(entry => entry.page.items.filter((item, index) => entry.states[index] === 'missing' && skyTest(item.name)?.hand.every(name => owned.has(goalKey(name)))).map(item => ({ item, page:entry.page })));
        const pageHtml = entry => { const id = `page-${entry.page.id}`; return `<details data-goal-zone="${id}"${openZones.has(id) ? ' open' : ''}><summary>${esc(entry.page.title)} ${bar(entry.count, entry.states.length)}${entry.count === entry.states.length ? ' · done' : ''}</summary><p class="gear-note"><label class="check-control"><input type="checkbox" data-goal-page="${esc(entry.page.id)}"${row.pages.includes(entry.page.id) ? ' checked' : ''}> Ring and announce the mobs for this page when they are up</label></p>${list(entry.page.items.map((item, index) => pieceHtml(item, entry.page, entry.states[index], owned)))}</details>`; };
        const group = (title, rows) => rows.length ? `<section class="gear-block"><div class="gear-head"><h2>${esc(title)}</h2><span>${bar(rows.reduce((sum, entry) => sum + entry.count, 0), rows.reduce((sum, entry) => sum + entry.states.length, 0))}</span></div>${rows.map(pageHtml).join('')}</section>` : '';
        const mineRows = pages.filter(entry => entry.mine);
        return `<p class="gear-note">${bar(all, total)} pieces. Zomm counts what your log shows going into your collections and pages your achievements export marks done. It cannot see pieces you put in by hand, so tick those once.</p>
            <p class="gear-note"><label class="check-control"><input type="checkbox" data-goal-only-mine${row.onlyMine ? ' checked' : ''}> Only alert for pages of my current classes</label></p>
            ${ready.length ? `<section class="gear-block"><div class="gear-head"><h2>You already own these</h2><span>${ready.length}</span></div><p class="gear-note">Not in your collections as far as Zomm knows. Tick them if they are.</p>${list(ready.map(({ item, page }) => pieceHtml(item, page, 'have', owned)))}</section>` : ''}
            ${handIn.length ? `<section class="gear-block"><div class="gear-head"><h2>Ready for a Sky test</h2><span>${handIn.length}</span></div><p class="gear-note">You hold the items for these. Each test also takes its Wind Rune, which drops in the Plane of Sky; a ✓ means you have it.</p>${list(handIn.map(({ item, page }) => pieceHtml(item, page, 'missing', owned)))}</section>` : ''}
            ${here.length || others.length ? `<section class="gear-block"><div class="gear-head"><h2>In this zone</h2><span>${here.length ? `${here.length} mobs for your classes` : ''}</span></div>${here.length ? mobRows(here) : ''}${others.length ? `<details data-goal-zone="zone-others"${openZones.has('zone-others') ? ' open' : ''}><summary>Other classes: ${others.length} mobs</summary>${mobRows(others)}</details>` : ''}</section>` : ''}
            ${group('Your classes', mineRows)}${exports.chapters.map(chapter => group(chapter.title, pages.filter(entry => entry.chapter === chapter && !entry.mine))).join('')}`;
    }
    function classQuestsHtml() {
        const classes = getClasses(), pick = CLASS_LIST.includes(questClass) ? questClass : '', shown = pick === '' ? questsFor(classes) : questsFor([pick], { shared:false });
        const block = quest => { const progress = progressOf(quest), id = quest.id; return `<details class="goal-quest" data-goal-zone="${esc(id)}"${openZones.has(id) ? ' open' : ''}><summary>${esc(quest.title)}${quest.level ? ` <span class="gear-place">level ${quest.level}+</span>` : ''} ${progress.complete ? '✓ done' : quest.linkOnly ? '' : bar(progress.count, progress.total)}</summary>${questHtml(quest)}</details>`; };
        return `<div class="goal-classes"><button type="button" data-goal-quest-class="" aria-pressed="${!pick}">Your classes</button>${CLASS_LIST.map(name => `<button type="button" data-goal-quest-class="${esc(name)}" aria-pressed="${name === pick}">${esc(name)}</button>`).join('')}</div><p class="gear-note">Quests your collections do not cover. Plane of Sky tests are on the Collections tab.</p>${shown.map(block).join('') || '<p class="gear-note">Zomm doesn’t know your classes yet. Pick one above.</p>'}`;
    }
    function hereHtml() {
        const zone = getZone(); if (!zone) return '<p class="gear-note">Zomm does not know your zone yet. It fills in when you zone or type /who.</p>';
        const rows = needsHere(), wanted = rows.filter(row => row.rank < 5), named = rows.filter(row => row.rank >= 5), hand = handInsHere();
        const giveHtml = give => `${give.what && lookup(give.what) ? itemName(give.what) : esc(give.what)}${give.what && give.why.length ? ` <span class="gear-place">${esc(give.why.join(', '))}</span>` : give.what ? '' : `<span class="gear-place">${esc(needText(give))}</span>`}`;
        const line = row => `<li class="goal-mob"><span>${mob(row.name)}</span><span>${row.gives.slice(0, 8).map(giveHtml).join('<br>')}${row.gives.length > 8 ? `<br>and ${row.gives.length - 8} more` : ''}</span></li>`;
        return `<p class="gear-note">What ${esc(zone)} still has for you: epics, keys and quests you follow, starred gear, collection pages for your classes, and your watch list.</p>
            <section class="gear-block"><div class="gear-head"><h2>Mobs to kill</h2><span>${wanted.length}</span></div>${wanted.length ? list(wanted.map(line)) : '<p class="gear-note">Nothing you are working on drops here.</p>'}</section>
            ${hand.length ? `<section class="gear-block"><div class="gear-head"><h2>People to see</h2><span>${hand.length}</span></div>${list(hand.map(({ quest, step }) => `<li class="goal-mob"><span>${step.who.split(' / ').map(name => /,/.test(name) ? esc(name) : mob(name)).join(' or ')}</span><span>${step.uses.length ? step.uses.map(itemName).join(' + ') : esc(step.act)} <span class="gear-place">${esc(quest.title)}</span></span></li>`))}</section>` : ''}
            ${named.length ? `<details class="gear-block" data-goal-zone="here-named"${openZones.has('here-named') ? ' open' : ''}><summary>Named mobs left for the Hunter achievement: ${named.length}</summary><p>${named.map(row => mob(row.name)).join(' ')}</p></details>` : ''}`;
    }
    function levelHtml() {
        const data = levelZones?.() || { zones:[] }, own = data.level || journal?.leveling?.level || 0, wanted = new Map();
        for (const entry of targets) { const id = data.idOf?.(entry.zone) || ''; if (id) wanted.set(id, (wanted.get(id) || new Set()).add(entry.key)); }
        const zones = data.zones.map(zone => { const goals = wanted.get(zone.name)?.size || 0; return { ...zone, goals, wants:goals + (zone.stars || 0) }; });
        return levelGuideHtml({ ...data, zones, level:pickedLevel || own, mine:own, leveling:journal?.leveling, notes:levelNotes?.get?.() !== false, openAll:allZones });
    }
    const aaSaved = () => ({ ...mine().aa, ...me(), level:levelZones?.()?.level || journal?.leveling?.level || 0 });
    const me = () => ({ classes:getClasses(), race:getRace() });
    const panes = {
        here:hereHtml, level:levelHtml, aa:() => aaHtml(journal?.aa, { ...aaSaved(), path:openZones.has('aa-path'), all:openZones.has('aa-all'), now:now() }), reborn:() => rebornHtml(mine().reborn, { ...me(), canGear:Boolean(planGear), openHistory:openZones.has('reborn-history') }),
        collections:collectionsHtml, quests:classQuestsHtml,
        epics() { const classes = getClasses(), pick = EPICS.some(quest => quest.id === openClass) ? openClass : '', shown = pick ? EPICS.filter(quest => quest.id === pick) : EPICS.filter(quest => classes.includes(quest.id)); return `<div class="goal-classes"><button type="button" data-goal-class="" aria-pressed="${!pick}">Your classes</button>${EPICS.map(quest => { const progress = progressOf(quest); return `<button type="button" data-goal-class="${esc(quest.id)}" aria-pressed="${quest.id === pick}">${esc(quest.id)}${progress.complete ? ' ✓' : progress.count ? ` ${progress.count}/${progress.total}` : ''}</button>`; }).join('')}</div>${shown.length ? shown.map(questHtml).join('') : '<p class="gear-note">Zomm doesn’t know your classes yet. Pick one above.</p>'}`; },
        keys() {
            const rows = keyRows(exports), left = rows.filter(row => !row.done), known = new Set(rows.map(row => row.quest?.id).filter(Boolean));
            const fold = (id, title, state, body) => `<details class="goal-quest" data-goal-zone="${esc(id)}"${openZones.has(id) ? ' open' : ''}><summary>${title} ${state}</summary>${body}</details>`;
            const row = entry => { const progress = entry.quest ? progressOf(entry.quest) : null, title = `${esc(entry.name)}${entry.opens ? ` <span class="gear-place">${esc(entry.opens)}</span>` : ''}`, count = entry.parts.filter(part => part.done).length;
                if (entry.done) return `<li class="is-done"><span>✓ ${esc(entry.name)}</span><span class="gear-place">${esc(entry.opens)}</span></li>`;
                return fold(`key|${entry.name}`, title, progress ? bar(progress.count, progress.total) : entry.parts.length > 1 ? bar(count, entry.parts.length) : '', entry.quest ? questHtml(entry.quest)
                    : list(entry.parts.map(part => { const drops = part.done ? [] : pieceDrops({ name:part.text }, lookup); return `<li class="${part.done ? 'is-done' : ''}"><span>${part.done ? '✓ ' : ''}${esc(part.text)}</span><span>${drops.length ? dropList(drops) : ''}</span></li>`; }))); };
            const others = KEYS.filter(quest => !known.has(quest.id) && !questDone(quest, exports));
            return `${rows.length ? `<p class="gear-note">Every key the game keeps track of. ${rows.length - left.length} of ${rows.length} done as of your ${esc(new Date(exports.achievementsAt).toLocaleDateString())} export. A key can stay open here until you use it once.</p>${left.map(row).join('')}` : needExport('your keys')}
                ${others.length ? `${rows.length ? '' : '<p class="gear-note">The keys Zomm has steps for:</p>'}${others.map(quest => fold(quest.id, esc(quest.title), bar(progressOf(quest).count, quest.steps.length), questHtml(quest))).join('')}` : ''}
                ${rows.length > left.length ? `<section class="gear-block"><h2>Done</h2>${list(rows.filter(entry => entry.done).map(row))}</section>` : ''}`;
        },
        races() { const rows = raceRows(exports, journal?.factions); return rows.length ? `<p class="gear-note">${rows.filter(row => row.completed).length} of ${rows.length} unlocked as of your ${esc(new Date(exports.achievementsAt).toLocaleDateString())} export. Each faction has to reach its maximum. Points are what your log shows you earned.</p>${list(rows.sort((a, b) => Number(a.completed) - Number(b.completed)).map(row => `<li class="goal-race${row.completed ? ' is-done' : ''}"><b>${row.completed ? '✓ ' : ''}${esc(row.name)}</b><span>${row.needs.map(need => `${need.done ? '✓ ' : ''}${esc(need.text)}${need.points !== null && !need.done ? ` <b class="${need.points < 0 ? 'is-loss' : 'is-gain'}">${need.points > 0 ? '+' : ''}${need.points}</b>${need.helps.length ? ` (${need.helps.map(entry => `${esc(entry.name)} +${entry.points}`).join(', ')})` : ''}` : ''}`).join('<br>')}</span></li>`))}` : needExport('race unlocks'); },
        named() { const rows = killLists(exports, 'Hunter', journal?.kills); return rows.length ? `<p class="gear-note">The game’s Hunter achievements: every named mob in a zone. Your zone is first, then the ones you have started.</p>${zoneList(rows)}` : needExport('named kills'); },
        raids() { const rows = killLists(exports, 'Conqueror', journal?.kills), locks = (journal?.lockouts || []).filter(row => row.until > now()); return rows.length ? `<p class="gear-note">Lockouts come from the game’s own replay timer messages. Type /dzListTimers in game to refresh them.</p>${locks.length ? list(locks.sort((a, b) => a.until - b.until).map(row => `<li><b>${esc(row.name)}</b><span class="gear-change">open again in ${span(row.until - now())}</span></li>`)) : '<p class="gear-note">No lockouts running that your log knows of.</p>'}${zoneList(rows, (entry, row) => { const lock = lockoutFor(entry.name, row.zone, journal?.lockouts, now()), tiers = Object.entries(entry.tiers).map(([name, at]) => `${esc(name)} ${new Date(at).toLocaleDateString()}`); return [entry.last && `last kill ${new Date(entry.last).toLocaleDateString()}`, tiers.length && `tiers: ${tiers.join(', ')}`, lock && `locked ${span(lock.until - now())}`].filter(Boolean).join(' · '); })}` : needExport('raid bosses'); }
    };
    function render() {
        if (!visible || !root) return;
        const scroll = root.scrollTop;
        root.innerHTML = `<div class="journal-tabs" role="tablist">${TABS.map(([id, label]) => `<button type="button" role="tab" data-goal-tab="${id}" aria-selected="${id === tab}">${label}</button>`).join('')}</div>${exportNote() ? `<p class="gear-note">${esc(exportNote())}</p>` : ''}${loaded || tab === 'reborn' ? panes[tab]() : `<p class="gear-note">${esc(error || 'Reading your exports and log…')}</p>`}`; root.scrollTop = scroll;
    }
    let shape = '';
    async function refresh() {
        if (loading) return; loading = true;
        try { const [raw, log] = await Promise.all([loadExports(), loadJournal().catch(() => null)]); exports = readExports(raw); error = exports.error; journal = log; // The export says what you have; the log only adds what you kept since then.
            const counted = countLogged(mine().reborn, log?.reborn, log?.until); if (counted) { mine().reborn = counted; save(); }
            offered = new Set((log?.offers || []).map(row => `${goalKey(row.item)}|${goalKey(row.to)}`)); stored = new Set((log?.stored || []).map(goalKey));
            looted = new Set((log?.loot || []).filter(row => row.keptAt > exports.inventoryAt).map(row => goalKey(row.item))); loaded = true; }
        catch (problem) { error = problem?.message || 'Your exports could not be read.'; }
        finally { loading = false; retarget(); const next = JSON.stringify([error, exports.achievementsAt, exports.inventoryAt, looted.size, offered.size, stored.size, journal?.kills?.reduce((sum, row) => sum + row.count, 0), journal?.lockouts?.length, tab === 'aa' ? [journal?.aa?.listAt, journal?.aa?.points, journal?.aa?.pointsAt, journal?.aa?.used?.length, Object.values(journal?.aa?.bought || {}).map(row => row.at), levelZones?.()?.level] : 0, tab === 'level' ? [levelZones?.()?.level, journal?.leveling?.rows?.reduce((sum, row) => sum + row.kills + row.deaths, 0)] : 0, getZone(), getClasses(), mine(), tab, tab === 'raids' ? Math.floor(now() / 60000) : 0]); if (next !== shape) { shape = next; render(); } onChange(); }
    }
    // The AAs tab: the focus, what you own, and picks moved up or left out.
    const aaChange = event => { if (tab !== 'aa') return; const next = aaAction(mine().aa || {}, event.type, event.target.closest?.('[data-aa]')?.dataset, event.target); if (next) { mine().aa = next; save(); render(); } };
    root?.addEventListener('change', aaChange); root?.addEventListener('click', aaChange);
    root?.addEventListener('change', event => { const data = event.target.dataset; if ('levelPick' in data) { pickedLevel = Math.max(0, Math.min(60, Math.round(Number(event.target.value)) || 0)); render(); } else if ('levelNotes' in data) levelNotes?.set?.(event.target.checked); });
    root?.addEventListener('click', event => { const data = event.target.closest?.('button')?.dataset; if (!data) return; if (data.levelRoute) goThere(data.levelRoute); else if ('levelMine' in data) { pickedLevel = 0; render(); } else if ('levelAll' in data) { allZones = !allZones; render(); } });
    root?.addEventListener('change', event => { if (event.target.dataset.rebornTop) { mine().reborn = rebornAction(mine().reborn, event.target.dataset, event.target.value, me()); save(); render(); } });
    root?.addEventListener('change', event => { const { goalStep, goalFollow, goalPiece, goalPage, goalOnlyMine } = event.target.dataset, row = mine(); if (goalPiece) row.pieces[goalPiece] = event.target.checked; else if (goalPage) { row.pages = row.pages.filter(id => id !== goalPage); if (event.target.checked) row.pages.push(goalPage); } else if (goalOnlyMine !== undefined) row.onlyMine = event.target.checked; else if (goalStep) { row.manual[goalStep] = event.target.checked; } else if (goalFollow) { row.on = row.on.filter(id => id !== goalFollow); row.off = row.off.filter(id => id !== goalFollow); (event.target.checked ? row.on : row.off).push(goalFollow); } else return; save(); retarget(); render(); onChange(); });
    root?.addEventListener('toggle', event => { const zone = event.target.dataset?.goalZone; if (!zone) return; openZones.delete(event.target.open ? `-${zone}` : zone); openZones.add(event.target.open ? zone : `-${zone}`); }, true);
    root?.addEventListener('click', event => {
        const at = event.target.closest?.('button')?.dataset; if (!at) return;
        if (at.rebornGear) { planGear?.(at.rebornGear.split('|')); return; }
        const next = rebornAction(mine().reborn, at, '', me()); if (next) { mine().reborn = next; if (next.open) openZones.add('reborn-history'); save(); render(); }
    });
    root?.addEventListener('click', event => { const at = event.target.closest?.('button')?.dataset; if (!at) return; if (at.goalTab) { tab = at.goalTab; render(); } else if (at.goalClass !== undefined) { openClass = at.goalClass; render(); } else if (at.goalQuestClass !== undefined) { questClass = at.goalQuestClass; render(); } else if (at.goalNpc) openNpc(at.goalNpc); else if (at.goalWatch) { watch?.add(at.goalWatch); event.target.textContent = 'Watching'; onChange(); } });
    return { show() { visible = true; shape = ''; render(); void refresh(); clockId ||= every(() => void refresh(), 15000); }, hide() { visible = false; stopEvery(clockId); clockId = null; }, refresh, render,
        // The quest a mob is needed for right now, or null.
        target(name, zone) { const key = goalKey(name); return key ? targets.find(entry => entry.key === key && sameZone(entry.zone, zone)) || null : null; }, retarget,
        needsHere,
        // After a new ability point: the AA it lets you buy, once each.
        async aaReady() { if (loading) await new Promise(done => setTimeout(done, 1500)); await refresh(); const found = aaTell(journal?.aa, aaSaved()); if (!found) return null; mine().aa = { ...mine().aa, told:found.told }; save(); return found.row; },
        haveKey:name => loaded ? haveKey(exports, name) : null,
        // The collection page this item is still missing from, or null.
        piece(name) { return wantedPieces.get(goalKey(name)) || null; },
        // A piece just looted. Says what to announce, once, and stops asking for it.
        lootedPiece(name, line = '') { const piece = wantedPieces.get(goalKey(name)); if (!piece) return null; wantedPieces.delete(goalKey(name)); const inside = /in your collections/.test(line); (inside ? stored : looted).add(goalKey(name)); return mine().onlyMine && !piece.mine ? null : { ...piece, stored:inside }; } };
}
