// How high each zone is, from the wiki's mob levels, and how that fits your level.
// Ranges are for the normal zone; difficulty instances are harder. No screen here.
import { ZONES, travelZone } from './travel-routes.js';

export const CITIES = new Set(["Ak'Anon", 'Cabilis', 'Erudin', 'Erudin Palace', 'Northern Felwithe', 'Southern Felwithe', 'North Freeport', 'East Freeport', 'West Freeport', 'Grobb', 'Halas', 'High Keep', 'North Kaladim', 'South Kaladim', 'Neriak - Foreign Quarter', 'Neriak - Commons', 'Neriak - Third Gate', 'North Qeynos', 'South Qeynos', 'Oggok', 'Rivervale', 'Paineel', 'Surefall Glade', 'The Temple of Solusek Ro', 'The Arena']);
export const RAIDS = new Set(['Plane of Fear', 'Plane of Hate', 'Plane of Sky', "Veeshan's Peak"]);
export const DUNGEONS = new Set(['Befallen', 'Blackburrow', 'Cazic Thule', 'Chardok', 'City of Mist', 'Crushbone', 'Dalnir', 'Howling Stones (Charasis)', 'Kaesora', "Karnor's Castle", 'Kedge Keep', "Kurn's Tower", 'Lower Guk', 'Mines of Nurga', 'Mistmoore Castle', "Nagafen's Lair (Sol B)", 'Najena', 'Nektropos Castle', 'Old Sebilis', 'Permafrost', 'Qeynos Aqueducts', 'Runnyeye Citadel', "Solusek's Eye (Sol A)", 'Splitpaw Lair', 'Temple of Droga', 'The Estate of Unrest', 'The Hole', 'The Warrens', 'Upper Guk']);
// Shopkeepers, trainers and guards are not what you level on.
const NOT_PREY = /merchant|banker|\bGM\b|guildmaster|shopkeep|NPC|guard/i;
const at = (list, part) => list[Math.min(list.length - 1, Math.floor(list.length * part))];

/** Map of travel zone name → { low, high, mid, top, levels } */
export function zoneLevels(npcs, { zoneOf = name => name, isRaid = () => false } = {}) {
    const zones = new Map();
    for (const npc of npcs || []) {
        const low = Number(npc.levelMin) || Number(npc.avgLevel) || 0, high = Math.max(low, Number(npc.levelMax) || 0);
        if (!low || low > 100 || high > 100 || isRaid(npc) || NOT_PREY.test(String(npc.class || ''))) continue;
        const zone = travelZone(zoneOf(npc.zone) || ''); if (!zone) continue;
        if (!zones.has(zone)) zones.set(zone, []); zones.get(zone).push((low + high) / 2);
    }
    const out = new Map();
    for (const zone of ZONES) {
        const all = zones.get(zone); if (!all || all.length < 5) continue; all.sort((a, b) => a - b);
        // A few level 50 wanderers do not make a newbie zone a level 50 zone.
        const mid = at(all, .5), levels = all.filter(level => level <= mid * 1.6 + 8);
        out.set(zone, { low:Math.round(at(levels, .1)), mid:Math.round(at(levels, .5)), high:Math.round(at(levels, .9)), top:Math.round(all.at(-1)), levels });
    }
    return out;
}
const near = (info, level) => info.levels.filter(mob => mob >= level * .9 - 3 && mob <= level + 3).length;
/** 'easy', 'right', 'tough', 'high', or '' when it cannot be told. */
export function fit(info, level) {
    if (!info || !level) return '';
    const good = near(info, level), need = Math.max(4, info.levels.length * .2);
    if (good >= need) return 'right';
    // Mostly newbie mobs with a few high ones is not a place to go for a challenge.
    if (info.high < level || info.mid < level - 2) return 'easy';
    return info.levels.filter(mob => mob > level + 3 && mob <= level + 9).length + good >= Math.max(5, info.levels.length * .2) ? 'tough' : 'high';
}
export const FIT_TEXT = { easy:'Too easy', right:'About right', tough:'Tough', high:'Too high' };
export const rangeText = info => !info ? '' : info.low === info.high ? `${info.low}` : `${info.low}–${info.high}`;

/** Zones worth going to at this level, best first. zones: [{ name, info, steps, wants }] */
export function suggestZones(zones, level, wanted = 'right') {
    return zones.filter(zone => zone.info && !CITIES.has(zone.name) && !RAIDS.has(zone.name) && fit(zone.info, level) === wanted).map(zone => {
        const good = near(zone.info, level), room = Math.max(0, Math.min(1, (zone.info.high - level) / 8));
        const score = wanted === 'tough' ? 1 - Math.max(0, zone.info.low - level) / 12 : .6 * Math.min(good, 10) / 10 + .25 * good / zone.info.levels.length + .15 * room;
        return { ...zone, good, score:score + (DUNGEONS.has(zone.name) ? .15 : 0) + Math.min(.15, (zone.wants || 0) * .03) - Math.min(.2, (zone.steps ?? 8) * .02) };
    }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

// ---- your own results, from desktop/level-log.cjs
export function tallies(rows, { life = null, from = 0, to = 999 } = {}) {
    const found = new Map();
    for (const row of rows || []) {
        if ((life !== null && row.life !== life) || row.level < from || row.level > to) continue;
        const key = `${row.zone}|${row.tier}`, sum = found.get(key) || { zone:row.zone, tier:row.tier, from:row.level, to:row.level, xp:0, kills:0, ms:0, deaths:0, last:0 };
        sum.from = Math.min(sum.from, row.level); sum.to = Math.max(sum.to, row.level); for (const part of ['xp', 'kills', 'ms', 'deaths']) sum[part] += row[part]; sum.last = Math.max(sum.last, row.last); found.set(key, sum);
    }
    return [...found.values()].map(sum => ({ ...sum, perKill:sum.kills ? sum.xp / sum.kills : 0, perHour:sum.kills >= 5 && sum.ms >= 180000 ? sum.xp / sum.ms * 3600000 : 0 })).sort((a, b) => b.perHour - a.perHour || b.kills - a.kills);
}
/** This time through if you have been there, otherwise the most recent time before. */
export function resultsNear(leveling, level, { below = 3, above = 1 } = {}) {
    const rows = leveling?.rows || [], range = { from:level - below, to:level + above }, now = tallies(rows, { ...range, life:leveling?.life ?? 0 });
    const had = new Set(now.map(row => `${row.zone}|${row.tier}`)), before = tallies(rows.filter(row => row.life !== leveling?.life), range).filter(row => !had.has(`${row.zone}|${row.tier}`)).map(row => ({ ...row, before:true }));
    return { now, before };
}

// ---- a note when the XP here has fallen off, from live log lines
const WINDOW_MS = 600000, GAP_MS = 600000, SITTING_MS = 1800000, RECENT_MS = 5400000;
export class XpWatch {
    constructor() { this.key = ''; this.said = new Map(); this.start(''); }
    start(key) { this.key = key; this.xp = []; this.clock = 0; this.last = 0; this.peaks = []; this.told = false; }
    /** Percent per hour over the last ten minutes of play here, 0 when there is too little to go on. */
    rate() {
        const from = this.clock - WINDOW_MS, list = this.xp.filter(row => row.at > from); if (this.clock < WINDOW_MS || list.length < 5) return 0;
        return list.reduce((sum, row) => sum + row.value, 0) / (WINDOW_MS / 3600000);
    }
    /** Returns { kind:'slow'|'outgrown', now, best } at most once a sitting and once an hour per place, or null. */
    gain(value, { zone, tier = '', level = 0, info = null }, at) {
        const key = `${zone}|${tier}`; if (!zone || !(value > 0)) return null; // XP per kill falls with every level, so only the last few levels of this sitting count.
        if (key !== this.key || at - this.last > SITTING_MS) this.start(key);
        if (this.last && at > this.last) this.clock += Math.min(at - this.last, GAP_MS); this.last = at;
        this.xp.push({ at:this.clock, value }); while (this.xp.length > 600 || this.xp[0].at <= this.clock - WINDOW_MS) this.xp.shift();
        const now = this.rate(); if (!now) return null;
        const peak = this.peaks.at(-1); if (peak && this.clock - peak.at < 60000) peak.rate = Math.max(peak.rate, now); else this.peaks.push({ at:this.clock, rate:now, level });
        this.peaks = this.peaks.filter(row => row.at > this.clock - RECENT_MS && row.level >= level - 2); const best = Math.max(...this.peaks.map(row => row.rate));
        const easy = fit(info, level) === 'easy', kind = easy && now < best * .7 ? 'outgrown' : now < best * .4 ? 'slow' : '';
        if (!kind || this.told || at - (this.said.get(key) || -Infinity) < 3600000) return null;
        this.told = true; this.said.set(key, at); if (this.said.size > 200) this.said.delete(this.said.keys().next().value); return { kind, now, best };
    }
}
