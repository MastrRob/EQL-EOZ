'use strict';
// Downloads spell durations and log messages from the EQL wiki's
// {{Spellpage}} articles, keeps a local copy, and refreshes it weekly.
// Read-only: anonymous wiki queries through the app's existing wiki client.

const fsp = require('node:fs/promises');

// 2: adds Spellpagesmart pages and permanent/instant flags; older copies are re-downloaded.
// 3: adds each spell's expansion (era); older copies are re-downloaded.
const SCHEMA = 3;
const MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_LIST_PAGES = 30;       // 30 × 500 titles
const BATCH = 50;                // MediaWiki anonymous title limit per query
const PAUSE_MS = 250;            // Be gentle with the community wiki.
const MAX_SPELLS = 15000;

let corePromise = null;
const core = () => (corePromise ||= import('../app/spell-catalog-core.js'));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class SpellCatalogStore {
    constructor({ request, filePath, readJson, writeJson, now = Date.now, pause = PAUSE_MS, warn = console.warn }) {
        Object.assign(this, { request, filePath, readJson, writeJson, now, pause, warn });
        this.data = null; this.refreshing = null; this.lastError = '';
    }

    async load() {
        if (this.data) return this.data;
        const saved = await this.readJson(this.filePath, null).catch(() => null);
        this.data = saved?.schemaVersion === SCHEMA && Array.isArray(saved.spells) ? saved : { schemaVersion:SCHEMA, fetchedAt:0, spells:[] };
        return this.data;
    }

    async status() {
        const data = await this.load();
        return { count:data.spells.length, fetchedAt:data.fetchedAt || 0, refreshing:Boolean(this.refreshing), error:this.lastError,
            stale:!data.fetchedAt || this.now() - data.fetchedAt > MAX_AGE_MS };
    }

    async get() { const data = await this.load(); return { ...(await this.status()), spells:data.spells }; }

    // Starts a refresh when the copy is missing or a week old. Never throws.
    async refreshIfStale() {
        const status = await this.status();
        if (status.stale && !this.refreshing) void this.refresh().catch(() => {});
        return status;
    }

    refresh() {
        if (this.refreshing) return this.refreshing;
        this.refreshing = this.download().then(async spells => {
            if (!spells.length) throw new Error('The wiki returned no spell pages.');
            this.data = { schemaVersion:SCHEMA, fetchedAt:this.now(), spells };
            await this.writeJson(this.filePath, this.data);
            this.lastError = '';
            return this.status();
        }).catch(error => { this.lastError = String(error?.message || error).slice(0, 300); throw error; })
            .finally(() => { this.refreshing = null; });
        return this.refreshing;
    }

    async download() {
        const { parseSpellPage } = await core();
        const found = new Set();
        // Spell articles use either template; a page using both is fetched once.
        for (const template of ['Template:Spellpage', 'Template:Spellpagesmart']) {
            let next = {};
            for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
                const data = await this.request({ action:'query', list:'embeddedin', eititle:template, einamespace:'0', eilimit:'500', ...next });
                for (const item of data?.query?.embeddedin || []) if (Number.isSafeInteger(item.pageid)) found.add(item.pageid);
                if (!data?.continue?.eicontinue) break;
                next = { eicontinue:String(data.continue.eicontinue).slice(0, 300), continue:String(data.continue.continue || '').slice(0, 50) };
                await sleep(this.pause);
            }
        }
        const ids = [...found];
        const spells = [], seen = new Set();
        for (let index = 0; index < ids.length && spells.length < MAX_SPELLS; index += BATCH) {
            const data = await this.request({ action:'query', prop:'revisions', rvprop:'content', rvslots:'main', pageids:ids.slice(index, index + BATCH).join('|') });
            for (const page of data?.query?.pages || []) {
                const content = page?.revisions?.[0]?.slots?.main?.content;
                if (typeof content !== 'string' || content.length > 200000) continue;
                const spell = parseSpellPage(content, page.title);
                if (!spell || seen.has(spell.name.toLowerCase())) continue;
                seen.add(spell.name.toLowerCase()); spells.push(spell);
            }
            await sleep(this.pause);
        }
        return spells;
    }
}

module.exports = { SpellCatalogStore, MAX_AGE_MS };
