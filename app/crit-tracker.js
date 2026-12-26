// Your crits, damage and healing, from the tags the game writes at the end of a
// line: "(Critical)", "(Finishing Blow)", "(Crippling Blow)" and their mixes.
//
// A big one is big for that attack: a good slash is a good slash even when your spells
// hit far harder. Every crit gets a row and the big ones stand out; with "every crit" off, only big
// ones get a row and the rest are counted together. What is usual for
// you comes from your whole log (desktop/crit-history.cjs), so it is there at startup.
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const amount = value => Number(String(value).replace(/,/g, ''));
const title = value => value.replace(/^./, char => char.toUpperCase());
const CRIT = /\b(?:Critical|Finishing Blow|Crippling Blow)\b/;
const NOTE = '(?: \\(([^()]*)\\)\\.?)?$';
const HEAL = new RegExp(`^You healed (.+?)(?: over time)? for ([\\d,]+)(?: \\([\\d,]+\\))? hit points? by (.+?)\\.${NOTE}`);
const SPELL = new RegExp(`^You \\S+ (?:on )?(.+?) for ([\\d,]+) points? of \\S+ damage by (.+?)\\.${NOTE}`);
const DOT = new RegExp(`^(.+?) has taken ([\\d,]+) damage from your (.+?)\\.${NOTE}`);
const MELEE = new RegExp(`^You (\\S+(?: on)?) (.+?) for ([\\d,]+) points? of damage\\.${NOTE}`);
const OTHER = /^(.+?) for ([\d,]+) points? of (?:\S+ )?damage(?: by .+?)?\. \(([^()]*)\)\.?$/;
// Every hit or heal of yours: { kind, what, who, amount, crit, special }.
export function parseHit(text) {
    const line = String(text || ''); let match, hit = null;
    if (line.startsWith('You ')) {
        if ((match = HEAL.exec(line))) hit = { kind:'heal', what:match[3], who:match[1], amount:amount(match[2]), tag:match[4] };
        else if ((match = SPELL.exec(line))) hit = { kind:'spell', what:match[3], who:match[1], amount:amount(match[2]), tag:match[4] };
        else if ((match = MELEE.exec(line))) hit = { kind:'melee', what:title(match[1].replace(/ on$/, '')), who:match[2], amount:amount(match[3]), tag:match[4] };
    } else if (line.includes(' damage from your ') && (match = DOT.exec(line))) hit = { kind:'dot', what:match[3], who:match[1], amount:amount(match[2]), tag:match[4] };
    if (!hit || !Number.isFinite(hit.amount)) return null;
    const tag = hit.tag || ''; delete hit.tag;
    return { ...hit, crit:CRIT.test(tag), special:hit.kind === 'heal' ? '' : /Finishing Blow/.test(tag) ? 'Finishing blow' : /Crippling Blow/.test(tag) ? 'Crippling blow' : /Riposte/.test(tag) ? 'Riposte' : '' };
}
export function parseCrit(text) { const hit = parseHit(text); if (!hit?.crit) return null; const { crit, ...rest } = hit; return rest; }

const RECENT = 60;
export const hitKey = hit => `${hit.kind}|${hit.what.toLowerCase()}`;
export function addHit(table, hit, at) {
    const key = hitKey(hit); let row = table.get(key);
    if (!row) { if (table.size >= 1000) return null; row = { kind:hit.kind, what:hit.what.slice(0, 60), hits:0, total:0, crits:0, critTotal:0, best:0, bestAt:0, recent:[] }; table.set(key, row); }
    row.hits++; row.total += hit.amount;
    if (hit.crit) { row.crits++; row.critTotal += hit.amount; row.recent.push(hit.amount); if (row.recent.length > RECENT) row.recent.shift(); if (hit.amount > row.best) { row.best = hit.amount; row.bestAt = at; } }
    return row;
}
const share = (list, part) => { const sorted = [...list].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]; };
// The size from which a crit of this attack counts as a big one.
export function bigFrom(row) { return !row?.crits ? 0 : row.recent.length >= 8 ? share(row.recent, .8) : row.critTotal / row.crits * 1.2; }

const KEY = 'eye-of-zomm-crits-v1', RECORD_AFTER = 10, HELD = 5000;
export class CritTracker {
    constructor({ now = Date.now, keep = 4, keepAll = 40, fightGapMs = 15000, storage = null } = {}) {
        this.now = now; this.keep = keep; this.keepAll = keepAll; this.fightGapMs = fightGapMs; this.storage = storage;
        let saved = {}; try { saved = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
        this.settings = { records:saved.settings?.records !== false, pets:saved.settings?.pets !== false, all:saved.settings?.all !== false }; this.saved = saved.best && typeof saved.best === 'object' ? saved.best : {}; this.character = ''; this.reset();
    }
    reset() { this.table = new Map(); this.held = []; this.seeded = false; this.rows = []; this.all = []; this.lastAt = 0; this.fight = this.blank(); }
    // A new session: the fight and its rows go, what is usual and your records stay.
    resetFight() { this.rows = []; this.all = []; this.lastAt = 0; this.fight = this.blank(); }
    // Hits further apart than the gap are two fights.
    touch(at) { if (at - this.lastAt > this.fightGapMs) { this.fight = this.blank(); this.fight.start = at; } this.lastAt = at; }
    blank() { return { hits:0, crits:0, damage:0, critDamage:0, small:new Map(), pets:{ count:0, total:0, best:0 }, start:0 }; }
    save() { try { this.storage?.setItem(KEY, JSON.stringify({ settings:this.settings, best:this.saved })); } catch { /* full storage never stops a fight */ } }
    set(name, on) { if (name in this.settings) { this.settings[name] = on === true; this.save(); } return { ...this.settings }; }
    // Another character: other attacks, other records.
    setCharacter(name) { name = String(name || '').toLowerCase(); if (!name || name === this.character) return false; const first = !this.character; this.character = name; if (!first) this.reset(); return true; }
    best(row) { return Math.max(row?.best || 0, this.saved[this.character]?.[row ? hitKey(row) : ''] || 0); }
    remember(row) { if (!this.character) return; const mine = this.saved[this.character] ||= {}, key = hitKey(row); if (row.best > (mine[key] || 0)) { mine[key] = row.best; const names = Object.keys(mine); if (names.length > 600) delete mine[names[0]]; this.save(); } }
    // What the whole log says is usual, read up to `until`. Hits seen live before then are in it already.
    seed(history) {
        if (history?.character) this.setCharacter(history.character);
        const until = Number(history?.until) || 0, live = this.held; this.held = []; this.seeded = true; this.table = new Map();
        for (const row of Array.isArray(history?.rows) ? history.rows : []) if (row && typeof row.what === 'string' && Number.isFinite(row.hits)) this.table.set(hitKey(row), { ...row, recent:Array.isArray(row.recent) ? row.recent.slice(-RECENT) : [] });
        for (const { hit, at } of live) if (at > until) addHit(this.table, hit, at);
        if (this.character) for (const row of this.table.values()) if (row.crits) { const mine = this.saved[this.character] ||= {}, key = hitKey(row); if (row.best > (mine[key] || 0)) mine[key] = row.best; }
        this.save();
    }
    consume(line, at = this.now(), { isPet = () => false } = {}) {
        const text = String(line || '').replace(/^\[[^\]]+\]\s*/, '').trim(), hit = parseHit(text);
        if (!hit) {
            const other = text.endsWith(')') || text.endsWith(').') ? OTHER.exec(text) : null;
            // "Xeelot kicks a ghoul for 50 points of damage. (Critical)": is Xeelot your pet?
            if (!other || !CRIT.test(other[3])) return false;
            const words = other[1].split(' '); let mine = false; for (let i = Math.min(6, words.length - 1); i > 0 && !mine; i--) mine = isPet(words.slice(0, i).join(' '));
            if (!mine) return false;
            this.touch(at); const pets = this.fight.pets, size = amount(other[2]); pets.count++; pets.total += size; pets.best = Math.max(pets.best, size); return true;
        }
        this.touch(at);
        if (hit.kind !== 'heal') { this.fight.hits++; this.fight.damage += hit.amount; if (hit.crit) { this.fight.crits++; this.fight.critDamage += hit.amount; } }
        const before = this.table.get(hitKey(hit)), known = before?.crits || 0, big = bigFrom(before), top = this.best(before || hit);
        if (!this.seeded) { this.held.push({ hit, at }); if (this.held.length > HELD) this.held.shift(); }
        const row = addHit(this.table, hit, at); if (!hit.crit || !row) return false;
        const record = this.seeded && known >= RECORD_AFTER && hit.amount > top; if (hit.amount > top) this.remember(row);
        const shown = { kind:hit.kind, what:hit.what.slice(0, 60), who:hit.who.slice(0, 60), amount:hit.amount, special:hit.special, record, at };
        this.all.unshift({ ...shown, big:record || hit.amount >= big }); this.all.length = Math.min(this.all.length, this.keepAll);
        if (record || hit.amount >= big) { this.rows.unshift(shown); this.rows.length = Math.min(this.rows.length, this.keep); }
        else { const small = this.fight.small.get(hit.what) || { count:0, total:0, heal:hit.kind === 'heal' }; small.count++; small.total += hit.amount; this.fight.small.set(hit.what, small); }
        return record ? { record:true, what:hit.what, amount:hit.amount, kind:hit.kind } : true;
    }
    snapshot() {
        const { small, pets, ...fight } = this.fight; let hits = 0, crits = 0, damage = 0, critDamage = 0;
        for (const row of this.table.values()) if (row.kind !== 'heal') { hits += row.hits; crits += row.crits; damage += row.total; critDamage += row.critTotal; }
        const rows = [...small].map(([what, row]) => ({ what:what.slice(0, 60), count:row.count, total:row.total })).sort((a, b) => b.count - a.count);
        return { rows:this.rows, ...(this.settings.all ? { all:this.all } : {}), fight, usual:{ hits, crits, damage, critDamage }, small:{ rows:rows.slice(0, 3), others:rows.slice(3).reduce((sum, row) => sum + row.count, 0), total:rows.reduce((sum, row) => sum + row.total, 0) },
            pets:this.settings.pets && pets.count ? pets : null,
            table:[...this.table.values()].filter(row => row.crits).sort((a, b) => b.critTotal - a.critTotal).slice(0, 14).map(row => ({ kind:row.kind, what:row.what, hits:row.hits, crits:row.crits, average:Math.round(row.critTotal / row.crits), best:this.best(row) })) };
    }
}

const number = value => Math.round(Number(value) || 0).toLocaleString(), percent = (part, whole) => whole ? `${Math.round(part / whole * 100)}%` : '—';
export const SHOW_MS = 20000;
export function renderCrits(crits, { now = Date.now(), open = false } = {}) {
    const fight = crits?.fight || {}, usual = crits?.usual || {}, enough = fight.hits >= 20, tiny = value => `<small>${value}</small>`;
    const top = enough ? `<span><b>${percent(fight.crits, fight.hits)}</b> ${tiny(`this fight${usual.hits >= 200 ? `, usually ${percent(usual.crits, usual.hits)}` : ''}`)}</span><span><b>${percent(fight.critDamage, fight.damage)}</b> ${tiny('of damage')}</span>`
        : usual.hits >= 200 ? `<span><b>${percent(usual.crits, usual.hits)}</b> ${tiny('of your hits crit')}</span><span><b>${percent(usual.critDamage, usual.damage)}</b> ${tiny('of damage')}</span>` : `<span>${tiny('Crit rate shows after a few hits')}</span>`;
    const head = `<button type="button" class="crit-top" data-crits-toggle aria-expanded="${open}" title="${open ? 'Back to recent crits' : 'Crits by attack'}">${top}</button>`;
    if (open) return `${head}<table class="crit-table"><thead><tr><th>Attack</th><th>Rate</th><th>Avg crit</th><th>Best</th></tr></thead><tbody>${(crits?.table || []).map(row => `<tr class="is-${escapeHtml(row.kind)}"><td>${escapeHtml(row.what)}</td><td>${percent(row.crits, row.hits)}</td><td>${number(row.average)}</td><td><b>${number(row.best)}</b></td></tr>`).join('') || '<tr><td colspan="4">No crits yet.</td></tr>'}</tbody></table>`;
    const all = Array.isArray(crits?.rows) ? crits.rows : [], fresh = all.filter(row => now - row.at < SHOW_MS), rows = fresh.length ? fresh : all.slice(0, 1);
    const since = at => { const seconds = Math.max(0, Math.round((now - at) / 1000)); return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m`; };
    if (Array.isArray(crits?.all)) {
        // Every crit, newest first, in as many columns as fit. The window shows as many as it has room for.
        const every = crits.all.map(row => `<div class="crit-row is-${escapeHtml(row.kind)}${row.big ? ' is-big' : ''}${row.record ? ` is-best${now - row.at < 1500 ? ' is-new' : ''}` : ''}${/Finishing|Crippling/.test(row.special || '') ? ' is-blow' : ''}${now - row.at >= SHOW_MS ? ' is-old' : ''}" title="${escapeHtml([row.what, row.special, row.who, `${since(row.at)} ago`].filter(Boolean).join(' · '))}"><span>${escapeHtml(row.what)}${row.record ? ' <em>best</em>' : row.kind === 'heal' ? ' <em>heal</em>' : ''}</span><strong>${number(row.amount)}</strong></div>`).join('');
        const pet = crits.pets ? `<div class="crit-small is-pet"><span>Pet: ${crits.pets.count} crit${crits.pets.count === 1 ? '' : 's'}, best ${number(crits.pets.best)}</span><span>${number(crits.pets.total)}</span></div>` : '';
        return `${head}<div class="crit-every">${every || '<div class="crit-empty">Your crits show here.</div>'}</div>${pet}`;
    }
    const list = rows.map(row => `<div class="crit-row is-${escapeHtml(row.kind)}${row.record ? ` is-best${now - row.at < 1500 ? ' is-new' : ''}` : ''}${/Finishing|Crippling/.test(row.special || '') ? ' is-blow' : ''}${now - row.at >= SHOW_MS ? ' is-old' : ''}" title="${escapeHtml(row.who)}"><span>${escapeHtml(row.what)}${row.record ? ' <em>New best</em>' : row.special ? ` <em>${escapeHtml(row.special)}</em>` : row.kind === 'heal' ? ' <em>heal</em>' : ''} ${tiny(since(row.at))}</span><strong>${number(row.amount)}</strong></div>`).join('');
    const small = crits?.small?.rows?.length ? `<div class="crit-small"><span>Smaller: ${crits.small.rows.map(row => `${escapeHtml(row.what)} ×${row.count}`).join(', ')}${crits.small.others ? `, others ×${crits.small.others}` : ''}</span><span>${number(crits.small.total)}</span></div>` : '';
    const pets = crits?.pets ? `<div class="crit-small is-pet"><span>Pet: ${crits.pets.count} crit${crits.pets.count === 1 ? '' : 's'}, best ${number(crits.pets.best)}</span><span>${number(crits.pets.total)}</span></div>` : '';
    return `${head}<div class="crit-list">${list || '<div class="crit-empty">Your big crits show here.</div>'}</div>${small}${pets}`;
}
