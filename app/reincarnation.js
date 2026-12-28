// The reincarnation planner (Goals → Reincarnation). Rewards and the experience rule are
// from the EQL wiki's Reincarnation System and Alternate Advancement pages (December 2026).
// The game writes no list of past reincarnations, so those are entered by hand.
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
// [passive with # for the number, [rank 1, 2, 3], ability, what it does]
export const CLASS_REWARDS = {
    Bard:['#% faster movement', [3, 6, 9], 'Fading Memories', 'escape monsters up to 5 levels above you and turn invisible'],
    Beastlord:['#% less delay on pet attacks', [3, 6, 9], 'Bestial Fury', 'pet procs twice as often for 30 seconds'],
    Berserker:['#% lower endurance costs', [3, 6, 9], 'Blood Scar', 'a rune worth 66% of the health you are missing'],
    Cleric:['#% cheaper healing spells', [2, 4, 6], 'Divine Wrath', 'Cleric and Paladin nukes hit 50% harder and cast in half the time'],
    Druid:['#% faster casting', [2, 4, 6], "Nature's Revenge", 'thorn damage shields do double damage for 30 seconds'],
    Enchanter:['#% cheaper debuffs that do no damage', [3, 6, 9], 'Rune of Acceleration', 'your next 2 spells are instant, within 2 minutes'],
    Magician:['#% more pet damage', [3, 6, 9], "Summoner's Rune", 'fully restores and cures your pet'],
    Monk:['#% better chance to dodge', [2, 4, 6], 'Perfect Self', 'cures everything bad on you and heals half your health'],
    Necromancer:['#% cheaper damage over time spells', [2, 4, 6], 'Defiled Rune', 'spells cost health instead of mana for 30 seconds'],
    Paladin:['#% more from instant heals on you', [3, 6, 9], 'Healing Touch', 'heals a friend for half their health'],
    Ranger:['#% better chance to hit', [3, 6, 9], 'Perfect Technique', 'double chance to hit and no blocks or parries for 24 seconds'],
    Rogue:['#% more damage from skill attacks', [3, 6, 9], 'Preparation', 'restores 20% of your health and endurance'],
    'Shadow Knight':['#% more from instant lifetaps', [3, 6, 9], 'Drain Touch', 'spends half your current health and deals it as damage'],
    Shaman:['#% cheaper buffs', [3, 6, 9], 'Judgement', 'finishes a target your damage over time would have killed anyway'],
    Warrior:['#% less melee damage taken', [2, 4, 6], 'Thrash', '4 rounds of main hand attacks on everything within 40 feet'],
    Wizard:['#% cheaper nukes', [2, 4, 6], 'Rune of Twincast', 'your next 2 nukes cast twice, within 2 minutes']
};
export const RACE_REWARDS = {
    Barbarian:['#% less cold damage', [3, 6, 9]], 'Dark Elf':['#% less fire damage', [3, 6, 9]], Dwarf:['#% better chance to resist fear', [10, 20, 30]], Erudite:['+# mana regeneration', [2, 4, 6]],
    Froglok:['+# health regeneration, and higher jumps', [1, 2, 3]], Gnome:['+# chance to resist charm and mez', [10, 20, 30]], 'Half Dark Elf':['#% more tracking and map range', [10, 20, 30]], 'Half Elf':['+# to stat caps and all resists', [3, 6, 9]],
    Halfling:['#% less effect from snares', [15, 30, 45]], 'High Elf':['#% less magic damage', [3, 6, 9]], Human:['+# to stat caps', [5, 10, 15]], Iksar:['+# health regeneration, and more AC', [2, 4, 6]],
    Kerran:['+# endurance regeneration, and safer falls', [2, 4, 6]], Ogre:['#% chance to resist a stun', [10, 20, 30]], Troll:['+# health regeneration', [3, 6, 9]], 'Wood Elf':['+# range on spells and bows', [10, 20, 30]]
};
export const CLASSES = Object.keys(CLASS_REWARDS), RACES = Object.keys(RACE_REWARDS);
const MAX_COUNT = 99;
const entries = (saved, names) => Object.fromEntries(names.flatMap(name => { const row = saved?.[name], n = Math.min(MAX_COUNT, Math.max(0, Math.trunc(Number(row?.n) || 0))); return n ? [[name, { n, top:row.top === 50 ? 50 : 55 }]] : []; }));
export function cleanReborn(saved) {
    const plan = [...new Set(Array.isArray(saved?.plan) ? saved.plan.filter(name => CLASSES.includes(name)) : [])].slice(0, 3);
    return { classes:entries(saved?.classes, CLASSES), races:entries(saved?.races, RACES), plan, race:RACES.includes(saved?.race) ? saved.race : '', open:saved?.open === true, seen:Math.max(0, Number(saved?.seen) || 0), doneAt:Math.max(0, Number(saved?.doneAt) || 0) };
}
// Each reincarnation adds 10% to the XP needed, up to 300%, only through the level it was done at.
export const penalty = row => row?.n ? { percent:Math.min(300, row.n * 10), through:row.top } : { percent:0, through:0 };
export const passive = (reward, rank) => reward[0].replace('#', reward[1][Math.min(3, rank) - 1]);
/** What the next climb costs and pays for these classes and this race. */
export function planRow(kind, name, reborn) {
    const reward = (kind === 'race' ? RACE_REWARDS : CLASS_REWARDS)[name], done = (kind === 'race' ? reborn.races : reborn.classes)[name], rank = Math.min(3, done?.n || 0);
    return { kind, name, done:done?.n || 0, rank, ...penalty(done), gain:rank < 3 ? { rank:rank + 1, passive:passive(reward, rank + 1), ability:kind === 'class' && rank === 2 ? `${reward[2]}: ${reward[3]}` : '' } : null, later:kind === 'class' && rank < 2 ? `${reward[2]} at rank 3: ${reward[3]}` : '' };
}
export function climb(reborn) { return [...reborn.plan.map(name => planRow('class', name, reborn)), ...(reborn.race ? [planRow('race', reborn.race, reborn)] : [])]; }
// Your level is the lowest of the three classes and the race, so the biggest penalty should set the pace.
export function pace(rows, level) { return rows.reduce((top, row) => level <= row.through ? Math.max(top, row.percent) : top, 0); }
export function markDone(reborn, level = 55) {
    const next = structuredClone(reborn), add = (list, name) => { const old = list[name]; list[name] = { n:Math.min(MAX_COUNT, (old?.n || 0) + 1), top:Math.max(old?.top || 0, level) }; };
    for (const name of next.plan) add(next.classes, name); if (next.race) add(next.races, next.race); return next;
}
// Kunark opened, and raised the top level from 50 to 55, on December 8, 2026.
const KUNARK = Date.UTC(2026, 11, 8);
/** Counts the reincarnations your log shows, each once. events: [{ at, race, classes }]. Returns the new saved value, or null when nothing is new. */
export function countLogged(saved, events, until = 0) {
    const next = cleanReborn(saved), fresh = (Array.isArray(events) ? events : []).filter(event => event?.at > next.seen).sort((a, b) => a.at - b.at); if (!fresh.length) return !next.seen && until > 0 ? { ...next, seen:until } : null; // nothing yet: whatever comes later is new
    // Counts typed in before Zomm read these from the log may already hold them: the first time, only fill what is missing.
    const first = !next.seen, tally = new Map();
    for (const event of fresh) {
        const top = event.at < KUNARK ? 50 : 55, clicked = next.doneAt && next.doneAt >= event.at; if (clicked) next.doneAt = 0;
        for (const [list, name, known] of [...(event.classes || []).map(name => [next.classes, name, CLASSES]), [next.races, event.race, RACES]]) {
            if (!known.includes(name)) continue; const key = `${known === RACES ? 'r' : 'c'}|${name}`, old = list[name]; tally.set(key, (tally.get(key) || 0) + 1);
            const n = clicked ? Math.max(old?.n || 0, 1) : first ? Math.max(old?.n || 0, tally.get(key)) : (old?.n || 0) + 1; list[name] = { n:Math.min(MAX_COUNT, n), top:Math.max(old?.top || 0, top) };
        }
        next.seen = event.at;
    }
    return next;
}
const extra = percent => percent ? `+${percent}% XP` : 'No extra XP';
export function rebornHtml(saved, { classes = [], race = '', canGear = false, openHistory = false } = {}) {
    const mine = cleanReborn(saved), reborn = { ...mine, plan:mine.plan.length ? mine.plan : classes.filter(name => CLASSES.includes(name)).slice(0, 3), race:mine.race || (RACES.includes(race) ? race : '') };
    const rows = climb(reborn), low = pace(rows, 50), high = pace(rows, 55), total = Object.values(reborn.classes).reduce((sum, row) => sum + Math.min(3, row.n), 0);
    const button = (kind, name) => { const row = planRow(kind, name, reborn), on = kind === 'race' ? reborn.race === name : reborn.plan.includes(name); return `<button type="button" data-reborn-pick="${kind}|${esc(name)}" aria-pressed="${on}" title="${esc(extra(row.percent))}">${esc(name)}${row.done ? ` <small>${row.rank}/3</small>` : ''}</button>`; };
    const history = (kind, names) => `<table class="reborn-table"><thead><tr><th scope="col">${kind === 'race' ? 'Race' : 'Class'}</th><th scope="col">Times done</th><th scope="col">Highest at</th></tr></thead><tbody>${names.map(name => { const row = (kind === 'race' ? reborn.races : reborn.classes)[name]; return `<tr><th scope="row">${esc(name)}</th><td><button type="button" data-reborn-count="${kind}|${esc(name)}|-1" aria-label="One fewer for ${esc(name)}"${row ? '' : ' disabled'}>−</button> <b>${row?.n || 0}</b> <button type="button" data-reborn-count="${kind}|${esc(name)}|1" aria-label="One more for ${esc(name)}">+</button></td><td>${row ? `<select data-reborn-top="${kind}|${esc(name)}" aria-label="Highest level ${esc(name)} was reincarnated at"><option value="50"${row.top === 50 ? ' selected' : ''}>50</option><option value="55"${row.top === 55 ? ' selected' : ''}>55</option></select>` : ''}</td></tr>`; }).join('')}</tbody></table>`;
    const paceText = !rows.length ? '' : !low && !high ? 'No extra XP at any level.' : low === high ? `About ${low}% more XP than a first climb, all the way to 55.` : `About ${low}% more XP up to level 50, then ${high ? `${high}% more` : 'no extra'} from 51 to 55.`;
    return `<section class="gear-block"><div class="gear-head"><h2>Next climb</h2><span>${total} of ${CLASSES.length * 3} class ranks</span></div>
        <p class="gear-note">Pick up to three classes and a race to see what they earn and what the climb costs.</p>
        <div class="goal-classes">${CLASSES.map(name => button('class', name)).join('')}</div><div class="goal-classes">${RACES.map(name => button('race', name)).join('')}</div>
        ${rows.length ? `<ul class="gear-list">${rows.map(row => `<li class="reborn-row"><span><b>${esc(row.name)}</b> <span class="gear-place">${row.percent ? `${extra(row.percent)} through level ${row.through}` : 'No extra XP'}</span></span><span>${row.gain ? `Rank ${row.gain.rank}: ${esc(row.gain.passive)}${row.gain.ability ? `<br>New ability, ${esc(row.gain.ability)}` : ''}${row.later ? `<br><span class="gear-place">${esc(row.later)}</span>` : ''}` : 'All 3 ranks done. Another one only adds to the XP you need.'}</span></li>`).join('')}</ul>
        <p class="gear-note"><b>${paceText}</b> Your level is the lowest of your classes and race, so the one with the biggest penalty should set the pace. AAs never cost more.</p>
        <p class="reborn-actions">${canGear && reborn.plan.length ? `<button type="button" class="secondary-button" data-reborn-gear="${esc(reborn.plan.join('|'))}">Plan gear for these classes</button> ` : ''}<button type="button" class="secondary-button" data-reborn-done${reborn.plan.length === 3 && reborn.race ? '' : ' disabled'}>I reincarnated with these</button></p>` : ''}</section>
        <details class="gear-block" data-goal-zone="reborn-history"${openHistory || reborn.open ? ' open' : ''}><summary>Reincarnations you have done</summary><p class="gear-note">Zomm counts these from your log. Set any it could not see, such as ones done with logging off.</p><div class="reborn-tables">${history('class', CLASSES)}${history('race', RACES)}</div></details>
        <section class="gear-block"><h2>Good to know</h2><ul class="gear-list"><li>You need all three classes and your race at the top level, 55 with Rulers of Kunark, and a reincarnation token.</li><li>Tokens come from voidlings outside instances, 5 of the 8 weekly Dungeon Crawls, the third weekly Void-Touched task, three Void-Touched Potentials handed to a voidling, or the shop.</li><li>To start: have the token in your bags, pick the loadout, open the Loadouts tab (N) and click Reincarnate, then hold Confirm for 5 seconds. It cannot be undone.</li><li>Any other loadout that shares the race or a class also drops, to the lowest level of its four.</li><li>The first one turns the hard caps on your seven main stats into soft caps, and each one after raises them.</li><li>Your classes and race go back to level 1. You keep your gear, spells, spell ranks and AAs, but can only cast spells of your new level (seen in play, December 2026).</li></ul>
        <p class="gear-note">From the game's own text and the <a href="https://eqlwiki.com/Reincarnation_System" target="_blank" rel="noreferrer">EQL wiki</a>, December 2026. A patch can change these numbers.</p></section>`;
}
/** Applies one click or choice. Returns the new saved value, or null when it was not for this screen. */
export function rebornAction(saved, data, value, { classes = [], race = '' } = {}) {
    const next = cleanReborn(saved), seed = () => { if (!next.plan.length) next.plan = classes.filter(name => CLASSES.includes(name)).slice(0, 3); if (!next.race && RACES.includes(race)) next.race = race; };
    if (data.rebornPick) { const [kind, name] = data.rebornPick.split('|'); seed(); if (kind === 'race') next.race = RACES.includes(name) ? name : next.race; else next.plan = next.plan.includes(name) && next.plan.length > 1 ? next.plan.filter(old => old !== name) : next.plan.includes(name) ? next.plan : [...next.plan, name].slice(-3); return cleanReborn(next); }
    if (data.rebornCount) { const [kind, name, step] = data.rebornCount.split('|'), list = kind === 'race' ? next.races : next.classes; list[name] = { n:(list[name]?.n || 0) + Number(step), top:list[name]?.top || 55 }; next.open = true; return { ...cleanReborn(next), open:true }; }
    if (data.rebornTop) { const [kind, name] = data.rebornTop.split('|'), list = kind === 'race' ? next.races : next.classes; if (list[name]) list[name].top = Number(value) === 50 ? 50 : 55; return { ...cleanReborn(next), open:true }; }
    if (data.rebornDone !== undefined) { seed(); return next.plan.length === 3 && next.race ? { ...markDone(next), doneAt:Date.now() } : cleanReborn(next); }
    return null;
}
