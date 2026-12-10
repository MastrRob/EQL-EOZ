'use strict';
// Spell book data for the Spells screen: every class's spells with levels,
// ranks-relevant stats, spell lines and stacking data, from the community
// site eqlegends.tools (an unofficial fan project; its numbers are read from
// the EverQuest Legends client). Downloaded once, kept on this PC as a small
// gzip file, and updated only when the site's data version changes. Each
// update records what was added, changed or removed. Read-only: plain GETs.

const fsp = require('node:fs/promises');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

const ORIGIN = 'https://eqlegends.tools';
const SCHEMA = 1;
const CLASSES = ['warrior', 'cleric', 'paladin', 'ranger', 'shadow-knight', 'druid', 'monk', 'bard', 'rogue', 'shaman',
    'necromancer', 'wizard', 'magician', 'enchanter', 'beastlord', 'berserker'];
const CLASS_NAMES = { 'shadow-knight':'Shadow Knight' };
// The parts of the site's data version that change spell data.
const VERSION_KEYS = ['spells', 'class-lists', 'spell-stacking', 'spell-details', 'descriptions', 'spell-gate', 'spell-eras'];
// Kept per spell (each spell is stored once, however many classes have it).
const KEEP = ['id', 'name', 'icon', 'skill', 'rangeUnits', 'castMs', 'recoveryMs', 'reuseMs', 'manaNum', 'durationTicks', 'durationFormula',
    'duration', 'target', 'type', 'kind', 'resist', 'resistAdj', 'effects', 'line', 'description', 'era', 'slots', 'stackGroup', 'stackRank', 'stun'];
const CHECK_MS = 3 * 24 * 60 * 60 * 1000;
const PAUSE_MS = 400;
const MAX_HISTORY = 40, MAX_BYTES = 8 * 1024 * 1024, MAX_SPELLS = 6000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const className = slug => CLASS_NAMES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);
const text = (value, limit) => String(value ?? '').slice(0, limit);

function compactSpell(raw) {
    const spell = {};
    for (const key of KEEP) if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') spell[key] = raw[key];
    spell.id = Number(raw.id); spell.name = text(raw.name, 120);
    if (spell.description) spell.description = text(spell.description, 1000);
    if (Array.isArray(spell.effects)) spell.effects = spell.effects.slice(0, 16).map(line => text(line, 200));
    if (Array.isArray(spell.slots)) spell.slots = spell.slots.slice(0, 16).filter(Array.isArray).map(slot => slot.slice(0, 6).map(Number));
    return spell;
}

// What changed between two saved copies, by spell name for display.
function diffBooks(before, after) {
    const old = before?.spells || {}, now = after.spells;
    const added = [], changed = [], removed = [];
    for (const [id, spell] of Object.entries(now)) {
        if (!old[id]) added.push(spell.name);
        else if (JSON.stringify(old[id]) !== JSON.stringify(spell)) changed.push(spell.name);
    }
    for (const [id, spell] of Object.entries(old)) if (!now[id]) removed.push(spell.name);
    // Level moves count as changes too.
    const levels = book => { const map = new Map(); for (const [cls, list] of Object.entries(book?.classes || {})) for (const [id, level] of list) map.set(`${cls}|${id}`, level); return map; };
    const was = levels(before), is = levels(after);
    for (const [key, level] of is) if (was.has(key) && was.get(key) !== level) { const name = after.spells[key.split('|')[1]]?.name; if (name && !changed.includes(name)) changed.push(`${name} (${key.split('|')[0]} level)`); }
    const cap = list => list.sort().slice(0, 200);
    return { added:cap(added), changed:cap(changed), removed:cap(removed) };
}

class SpellBookStore {
    constructor({ filePath, fetchImpl = globalThis.fetch, now = Date.now, pause = PAUSE_MS, warn = console.warn, userAgent = 'EyeOfZomm' }) {
        Object.assign(this, { filePath, fetch:fetchImpl, now, pause, warn, userAgent });
        this.data = null; this.refreshing = null; this.lastError = '';
    }

    async load() {
        if (this.data) return this.data;
        try {
            const bytes = await fsp.readFile(this.filePath);
            if (bytes.length > MAX_BYTES) throw new Error('too large');
            const saved = JSON.parse((await gunzip(bytes)).toString('utf8'));
            if (saved?.schemaVersion === SCHEMA && saved.spells && saved.classes) this.data = saved;
        } catch { /* Missing or unreadable: download again. */ }
        this.data ||= { schemaVersion:SCHEMA, fetchedAt:0, checkedAt:0, versions:{}, gate:null, classes:{}, spells:{}, history:[] };
        return this.data;
    }

    async save(data) {
        const bytes = await gzip(Buffer.from(JSON.stringify(data)), { level:9 });
        const temp = `${this.filePath}.${process.pid}.tmp`;
        await fsp.writeFile(temp, bytes);
        await fsp.rename(temp, this.filePath);
        this.bytes = bytes.length;
    }

    async status() {
        const data = await this.load();
        return { count:Object.keys(data.spells).length, classCount:Object.keys(data.classes).length, fetchedAt:data.fetchedAt || 0, checkedAt:data.checkedAt || 0,
            refreshing:Boolean(this.refreshing), error:this.lastError, source:ORIGIN, bytes:this.bytes || 0,
            stale:!data.checkedAt || this.now() - data.checkedAt > CHECK_MS, history:data.history.slice(0, 10) };
    }

    async get() {
        const data = await this.load();
        return { ...(await this.status()), gate:data.gate, classes:data.classes, spells:data.spells };
    }

    async refreshIfStale() {
        const status = await this.status();
        if (status.stale && !this.refreshing) void this.refresh().catch(() => {});
        return status;
    }

    async getJson(path) {
        const response = await this.fetch(`${ORIGIN}${path}`, { headers:{ accept:'application/json', 'user-agent':this.userAgent }, redirect:'error', cache:'no-store' });
        if (!response.ok) throw new Error(`eqlegends.tools answered ${response.status}.`);
        const body = await response.text();
        if (body.length > MAX_BYTES) throw new Error('eqlegends.tools sent more data than expected.');
        return JSON.parse(body);
    }

    // force: download even when the version has not changed.
    refresh({ force = false } = {}) {
        if (this.refreshing) return this.refreshing;
        this.refreshing = (async () => {
            const before = await this.load();
            // The smallest class list carries the site's data version.
            const probe = await this.getJson('/api/v1/spells/?class=warrior&page=1&page_size=500');
            const versions = Object.fromEntries(VERSION_KEYS.map(key => [key, probe?.data_version?.[key] ?? null]));
            const same = before.fetchedAt && VERSION_KEYS.every(key => before.versions?.[key] === versions[key]);
            if (same && !force) { before.checkedAt = this.now(); await this.save(before); this.lastError = ''; return this.status(); }
            const gate = await this.getJson('/api/v1/gate/').catch(() => null);
            const hide = new Set(Array.isArray(gate?.hideIds) ? gate.hideIds.map(Number) : []);
            const next = { schemaVersion:SCHEMA, fetchedAt:this.now(), checkedAt:this.now(), versions,
                gate:gate ? { maxLevel:Number(gate.maxLevel) || 0, minLevel:Number(gate.minLevel) || 1 } : null, classes:{}, spells:{}, history:before.history || [] };
            for (const slug of CLASSES) {
                const page = slug === 'warrior' ? probe : await this.getJson(`/api/v1/spells/?class=${slug}&page=1&page_size=500`);
                const list = Array.isArray(page?.items) ? page.items : [];
                next.classes[className(slug)] = list.filter(raw => Number.isFinite(Number(raw?.id)) && !hide.has(Number(raw.id)))
                    .map(raw => { if (!next.spells[raw.id]) next.spells[raw.id] = compactSpell(raw); return [Number(raw.id), Number(raw.level) || 0]; })
                    .sort((a, b) => a[1] - b[1]);
                if (Object.keys(next.spells).length > MAX_SPELLS) throw new Error('eqlegends.tools sent more spells than expected.');
                if (slug !== 'warrior') await sleep(this.pause);
            }
            if (!Object.keys(next.spells).length) throw new Error('eqlegends.tools returned no spells.');
            if (before.fetchedAt) {
                const change = diffBooks(before, next);
                if (change.added.length || change.changed.length || change.removed.length) next.history = [{ at:this.now(), ...change }, ...next.history].slice(0, MAX_HISTORY);
            }
            await this.save(next);
            this.data = next; this.lastError = '';
            return this.status();
        })().catch(error => { this.lastError = text(error?.message || error, 300); throw error; })
            .finally(() => { this.refreshing = null; });
        return this.refreshing;
    }
}

module.exports = { SpellBookStore, compactSpell, diffBooks, CLASSES, ORIGIN };
