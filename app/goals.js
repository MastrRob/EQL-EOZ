// The Goals screen: epics, keys, race unlocks, named kills and raid bosses. Progress
// comes from the game's own exports (/outputfile achievements and inventory) and from
// your log; anything can also be ticked by hand. Nothing here changes the game.
import { parseAchievementExport } from './achievement-export.js';
import { EPICS, KEYS } from './epic-steps.js';
import { watchKey, baseZone } from './mob-watch.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
// "The ghoul arch magus", "a singed scroll" and "Singed Scroll" are matched without the article.
export const goalKey = name => watchKey(name).replace(/^(?:an?|the) /, '').replace(/\s\+\d{1,2}$/, '').replace(/\*$/, '');
export const QUESTS = [...EPICS, ...KEYS];

// "Location<TAB>Name<TAB>ID<TAB>Count<TAB>Slots" rows of the inventory export.
export function inventoryNames(text) { return new Set(String(text || '').split(/\r?\n/).slice(1).map(line => line.split('\t')[1]).filter(name => name && name !== 'Empty').map(goalKey)); }
export function readExports(raw) {
    let achievements = null, error = ''; try { if (raw?.achievements?.text) achievements = parseAchievementExport(raw.achievements.text); } catch (problem) { error = problem.message; }
    const list = (achievements?.categories || []).flatMap(category => category.achievements.map(entry => ({ ...entry, category:category.name })));
    return { list, error, achievementsAt:raw?.achievements?.at || 0, inventoryAt:raw?.inventory?.at || 0, owned:raw?.inventory?.text ? inventoryNames(raw.inventory.text) : new Set() };
}
export function questDone(quest, exports) {
    if (quest.reward.some(name => exports.owned.has(goalKey(name)))) return true;
    const names = quest.reward.map(goalKey), found = exports.list.find(entry => (entry.name === `${quest.id} Epic 1.0` || names.includes(goalKey(entry.name))));
    return found?.completed === true;
}
// Which steps are done: ticked by hand, in your bags, looted, or needed for a later step that is done.
export function questProgress(quest, { exports, looted = new Set(), manual = {} }) {
    const all = questDone(quest, exports), done = quest.steps.map((step, index) => { const mark = manual[`${quest.id}|${index}`]; if (mark === true || mark === false) return mark; return all || Boolean(step.gives) && (exports.owned.has(goalKey(step.gives)) || looted.has(goalKey(step.gives))); });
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

const KEY = 'eye-of-zomm-goals-v1', TABS = [['epics', 'Epics'], ['keys', 'Keys'], ['races', 'Race unlocks'], ['named', 'Named'], ['raids', 'Raids']];
export function mountGoals({ root, storage = null, loadExports, loadJournal, getClasses = () => [], getZone = () => '', getCharacter = () => '', sameZone = (a, b) => goalKey(baseZone(a)) === goalKey(baseZone(b)), watch, openNpc = () => {}, itemAttrs = (name, extra) => `class="${extra}"`, onChange = () => {}, now = Date.now, setInterval:every = setInterval, clearInterval:stopEvery = clearInterval } = {}) {
    let saved = {}; try { saved = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
    let tab = 'epics', openClass = '', exports = readExports(null), journal = null, looted = new Set(), loaded = false, error = '', visible = false, clockId = null, loading = false, targets = [], openZones = new Set();
    const mine = () => { const id = getCharacter() || 'default', row = saved[id] ||= {}; row.manual ||= {}; row.off ||= []; row.on ||= []; return row; };
    const save = () => { try { storage?.setItem(KEY, JSON.stringify(saved)); } catch { /* full storage never stops the screen */ } };
    const progressOf = quest => questProgress(quest, { exports, looted, manual:mine().manual });
    const followed = quest => { const row = mine(); return row.on.includes(quest.id) || (getClasses().includes(quest.id) && !row.off.includes(quest.id)); };
    function retarget() { targets = loaded ? questTargets(QUESTS.filter(followed), progressOf) : []; }
    const mob = name => `<button type="button" data-goal-npc="${esc(name)}">${esc(name)}</button>`, list = rows => `<ul class="gear-list">${rows.join('')}</ul>`;
    const bar = (count, total) => `<span class="goal-bar" role="img" aria-label="${count} of ${total}"><i style="width:${total ? (count / total * 100).toFixed(0) : 0}%"></i></span> ${count}/${total}`;
    function questHtml(quest) {
        const progress = progressOf(quest), zone = getZone();
        const rows = quest.steps.map((step, index) => { const here = step.zone && sameZone(step.zone, zone), ready = stepReady(quest, progress, index), who = step.who ? step.who.split(' / ').map(name => /,/.test(name) ? esc(name) : mob(name)).join(' or ') : '';
            return `<li class="goal-step${progress.done[index] ? ' is-done' : here ? ' is-here' : ''}"><label class="goal-check"><input type="checkbox" data-goal-step="${esc(quest.id)}|${index}"${progress.done[index] ? ' checked' : ''} aria-label="Step ${index + 1} done"></label><span>${step.uses.length && !/^combine|quill/.test(step.act) ? `${esc(step.act[0].toUpperCase() + step.act.slice(1))} ${who}: ${esc(step.uses.join(', '))}` : `${esc(step.act[0].toUpperCase() + step.act.slice(1))} ${who}${/^combine/.test(step.act) && step.uses.length ? ` (${esc(step.uses.join(', '))})` : ''}`}${step.gives ? ` → <span ${itemAttrs(step.gives, 'gear-name')}>${esc(step.gives)}</span>` : ''}</span><span class="gear-place">${[esc(step.zone), here && !progress.done[index] && 'you are here', !progress.done[index] && !ready && 'needs earlier steps'].filter(Boolean).join(' · ')}</span></li>`; });
        return `<section class="gear-block"><div class="gear-head"><h2>${esc(quest.title)}</h2><span>${progress.complete ? 'Done' : bar(progress.count, progress.total)}</span></div>
            <p class="gear-note"><label class="check-control"><input type="checkbox" data-goal-follow="${esc(quest.id)}"${followed(quest) ? ' checked' : ''}> Ring and announce its mobs when they are up</label> <a href="${esc(quest.page)}" target="_blank" rel="noreferrer">Full walkthrough on the wiki</a></p>
            <p class="gear-note">${quest.ordered ? 'Steps run in order.' : 'What has to be collected, not every conversation; the wiki has the full order.'}${quest.notes ? ` ${esc(quest.notes)}` : ''}</p>${list(rows)}</section>`;
    }
    const needExport = what => `<p class="gear-note">${esc(error) || `Type /outputfile achievements in game, then come back. Zomm reads ${what} from that file.`}</p>`;
    const zoneList = (rows, extra = () => '') => { const zone = getZone(); return [...rows].sort((a, b) => Number(sameZone(b.zone, zone)) - Number(sameZone(a.zone, zone)) || Number(a.left === 0) - Number(b.left === 0) || Number(b.left < b.mobs.length) - Number(a.left < a.mobs.length) || a.left - b.left || a.zone.localeCompare(b.zone)).map(row => `<details data-goal-zone="${esc(row.zone)}"${openZones.has(row.zone) || (sameZone(row.zone, zone) && !openZones.has(`-${row.zone}`)) ? ' open' : ''}><summary>${esc(row.zone)} ${bar(row.mobs.length - row.left, row.mobs.length)}${row.left ? '' : ' · done'}</summary>${list(row.mobs.sort((a, b) => Number(a.done) - Number(b.done)).map(entry => `<li class="${entry.done ? 'is-done' : ''}"><span>${entry.done ? '✓ ' : ''}${mob(entry.name)}</span><span class="gear-change">${extra(entry, row) || (entry.fromLog ? 'killed since that export' : '')}</span><span class="gear-place">${entry.done ? '' : `<button type="button" data-goal-watch="${esc(entry.name)}">Watch</button>`}</span></li>`))}</details>`).join(''); };
    const panes = {
        epics() { const classes = getClasses(), pick = EPICS.some(quest => quest.id === openClass) ? openClass : '', shown = pick ? EPICS.filter(quest => quest.id === pick) : EPICS.filter(quest => classes.includes(quest.id)); return `<div class="goal-classes"><button type="button" data-goal-class="" aria-pressed="${!pick}">Your classes</button>${EPICS.map(quest => { const progress = progressOf(quest); return `<button type="button" data-goal-class="${esc(quest.id)}" aria-pressed="${quest.id === pick}">${esc(quest.id)}${progress.complete ? ' ✓' : progress.count ? ` ${progress.count}/${progress.total}` : ''}</button>`; }).join('')}</div>${shown.length ? shown.map(questHtml).join('') : '<p class="gear-note">Zomm doesn’t know your classes yet. Pick one above.</p>'}`; },
        keys: () => KEYS.map(questHtml).join(''),
        races() { const rows = raceRows(exports, journal?.factions); return rows.length ? `<p class="gear-note">${rows.filter(row => row.completed).length} of ${rows.length} unlocked as of your ${esc(new Date(exports.achievementsAt).toLocaleDateString())} export. Each faction has to reach its maximum. Points are what your log shows you earned.</p>${list(rows.sort((a, b) => Number(a.completed) - Number(b.completed)).map(row => `<li class="goal-race${row.completed ? ' is-done' : ''}"><b>${row.completed ? '✓ ' : ''}${esc(row.name)}</b><span>${row.needs.map(need => `${need.done ? '✓ ' : ''}${esc(need.text)}${need.points !== null && !need.done ? ` <b class="${need.points < 0 ? 'is-loss' : 'is-gain'}">${need.points > 0 ? '+' : ''}${need.points}</b>${need.helps.length ? ` (${need.helps.map(entry => `${esc(entry.name)} +${entry.points}`).join(', ')})` : ''}` : ''}`).join('<br>')}</span></li>`))}` : needExport('race unlocks'); },
        named() { const rows = killLists(exports, 'Hunter', journal?.kills); return rows.length ? `<p class="gear-note">The game’s Hunter achievements: every named mob in a zone. Your zone is first, then the ones you have started.</p>${zoneList(rows)}` : needExport('named kills'); },
        raids() { const rows = killLists(exports, 'Conqueror', journal?.kills), locks = (journal?.lockouts || []).filter(row => row.until > now()); return rows.length ? `<p class="gear-note">Lockouts come from the game’s own replay timer messages. Type /dzListTimers in game to refresh them.</p>${locks.length ? list(locks.sort((a, b) => a.until - b.until).map(row => `<li><b>${esc(row.name)}</b><span class="gear-change">open again in ${span(row.until - now())}</span></li>`)) : '<p class="gear-note">No lockouts running that your log knows of.</p>'}${zoneList(rows, (entry, row) => { const lock = lockoutFor(entry.name, row.zone, journal?.lockouts, now()), tiers = Object.entries(entry.tiers).map(([name, at]) => `${esc(name)} ${new Date(at).toLocaleDateString()}`); return [entry.last && `last kill ${new Date(entry.last).toLocaleDateString()}`, tiers.length && `tiers: ${tiers.join(', ')}`, lock && `locked ${span(lock.until - now())}`].filter(Boolean).join(' · '); })}` : needExport('raid bosses'); }
    };
    function render() {
        if (!visible || !root) return;
        const scroll = root.scrollTop;
        root.innerHTML = `<div class="journal-tabs" role="tablist">${TABS.map(([id, label]) => `<button type="button" role="tab" data-goal-tab="${id}" aria-selected="${id === tab}">${label}</button>`).join('')}</div>${loaded ? panes[tab]() : `<p class="gear-note">${esc(error || 'Reading your exports and log…')}</p>`}`; root.scrollTop = scroll;
    }
    let shape = '';
    async function refresh() {
        if (loading) return; loading = true;
        try { const [raw, log] = await Promise.all([loadExports(), loadJournal().catch(() => null)]); exports = readExports(raw); error = exports.error; journal = log; // The export says what you have; the log only adds what you kept since then.
            looted = new Set((log?.loot || []).filter(row => row.keptAt > exports.inventoryAt).map(row => goalKey(row.item))); loaded = true; }
        catch (problem) { error = problem?.message || 'Your exports could not be read.'; }
        finally { loading = false; retarget(); const next = JSON.stringify([error, exports.achievementsAt, exports.inventoryAt, looted.size, journal?.kills?.reduce((sum, row) => sum + row.count, 0), journal?.lockouts?.length, getZone(), getClasses(), mine(), tab, tab === 'raids' ? Math.floor(now() / 60000) : 0]); if (next !== shape) { shape = next; render(); } onChange(); }
    }
    root?.addEventListener('change', event => { const { goalStep, goalFollow } = event.target.dataset, row = mine(); if (goalStep) { row.manual[goalStep] = event.target.checked; } else if (goalFollow) { row.on = row.on.filter(id => id !== goalFollow); row.off = row.off.filter(id => id !== goalFollow); (event.target.checked ? row.on : row.off).push(goalFollow); } else return; save(); retarget(); render(); onChange(); });
    root?.addEventListener('toggle', event => { const zone = event.target.dataset?.goalZone; if (!zone) return; openZones.delete(event.target.open ? `-${zone}` : zone); openZones.add(event.target.open ? zone : `-${zone}`); }, true);
    root?.addEventListener('click', event => { const at = event.target.closest?.('button')?.dataset; if (!at) return; if (at.goalTab) { tab = at.goalTab; render(); } else if (at.goalClass !== undefined) { openClass = at.goalClass; render(); } else if (at.goalNpc) openNpc(at.goalNpc); else if (at.goalWatch) { watch?.add(at.goalWatch); event.target.textContent = 'Watching'; onChange(); } });
    return { show() { visible = true; shape = ''; render(); void refresh(); clockId ||= every(() => void refresh(), 15000); }, hide() { visible = false; stopEvery(clockId); clockId = null; }, refresh, render,
        // The quest a mob is needed for right now, or null.
        target(name, zone) { const key = goalKey(name); return key ? targets.find(entry => entry.key === key && sameZone(entry.zone, zone)) || null : null; }, retarget };
}
