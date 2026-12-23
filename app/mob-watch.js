// The watch list and respawn times behind the map's rings and countdowns.
const text = value => String(value ?? '');
export const watchKey = name => text(name).toLowerCase().replace(/['’‘`]/g, '').replace(/[_\s]+/g, ' ').trim();
// "The Ruins of Old Guk 4 (Refined)" and "Nagafen's Lair - Solo" are the same place.
export const baseZone = name => text(name).replace(/\s+\d+\s*\([^)]*\)$/, '').replace(/\s*\([^)]*\)$/, '').replace(/\s+-\s+(?:Solo|Group|Raid)(?:\s+\d+)?$/i, '').trim();
const load = (storage, key, empty) => { try { return JSON.parse(storage?.getItem(key) || 'null') || empty; } catch { return empty; } };

// Mobs you asked to hear about. A few letters match any mob whose name contains them.
export class MobWatch {
    constructor({ storage = null, key = 'eye-of-zomm-watch-v1' } = {}) { this.storage = storage; this.key = key; const saved = load(storage, key, []); this.rows = (Array.isArray(saved) ? saved : []).filter(row => row && typeof row.name === 'string' && watchKey(row.name)).slice(0, 200).map(row => ({ name:row.name.slice(0, 80), zone:text(row.zone).slice(0, 80), on:row.on !== false })); }
    save() { try { this.storage?.setItem(this.key, JSON.stringify(this.rows)); } catch { /* full storage never stops the map */ } }
    add(name, zone = '') { name = text(name).trim().replace(/\s+/g, ' ').slice(0, 80); if (watchKey(name).length < 3 || this.rows.length >= 200 || this.rows.some(row => watchKey(row.name) === watchKey(name) && row.zone === zone)) return false; this.rows.push({ name, zone, on:true }); this.save(); return true; }
    remove(index) { this.rows.splice(index, 1); this.save(); }
    toggle(index, on) { if (this.rows[index]) { this.rows[index].on = on === true; this.save(); } }
    match(name, zone, sameZone = (a, b) => a === b) { const key = watchKey(name); return key ? this.rows.find(row => row.on && (!row.zone || sameZone(row.zone, zone)) && key.includes(watchKey(row.name))) || null : null; }
}

// How long a named mob takes to come back: the shortest wait seen between your kill and
// its next appearance on the tracking list, while the list was being read the whole time.
// A time you type in always wins.
const WATCH_GAP_MS = 20000, MAX_SECONDS = 7 * 86400;
export class Respawns {
    constructor({ storage = null, key = 'eye-of-zomm-respawns-v1', now = Date.now } = {}) { this.storage = storage; this.key = key; this.now = now; const saved = load(storage, key, {}); this.rows = new Map(Object.entries(saved && typeof saved === 'object' ? saved : {}).filter(([, row]) => row && typeof row.name === 'string').slice(-2000)); this.waiting = new Map(); this.watchedAt = 0; }
    save() { try { this.storage?.setItem(this.key, JSON.stringify(Object.fromEntries([...this.rows].slice(-2000)))); } catch { /* as above */ } }
    id(name, zone) { return `${watchKey(baseZone(zone))}|${watchKey(name)}`; }
    row(name, zone) { const id = this.id(name, zone); if (!this.rows.has(id)) this.rows.set(id, { name, zone:baseZone(zone), seconds:0, seen:0, manual:0, killedAt:0 }); return this.rows.get(id); }
    get(name, zone) { return this.rows.get(this.id(name, zone)) || null; }
    killed(name, zone, at = this.now()) { this.row(name, zone).killedAt = at; this.waiting.set(this.id(name, zone), { at, gone:false, steady:true }); this.save(); }
    setManual(name, zone, seconds) { const row = this.row(name, zone); row.manual = seconds > 0 && seconds <= MAX_SECONDS ? Math.round(seconds) : 0; this.save(); }
    // names: Set of keys on the tracking list in this look.
    look(names, zone, at = this.now()) {
        const steady = at - this.watchedAt <= WATCH_GAP_MS; this.watchedAt = at;
        for (const [id, wait] of this.waiting) {
            const [where, who] = id.split('|'); if (where !== watchKey(baseZone(zone))) { this.waiting.delete(id); continue; }
            if (!steady && at - wait.at > WATCH_GAP_MS) wait.steady = false;
            if (!names.has(who)) { wait.gone = true; continue; }
            if (!wait.gone) continue;
            const seconds = Math.round((at - wait.at) / 1000), row = this.rows.get(id);
            if (wait.steady && seconds >= 20 && row) { row.seconds = row.seconds ? Math.min(row.seconds, seconds) : seconds; row.seen = (row.seen || 0) + 1; }
            if (row) row.killedAt = 0;
            this.waiting.delete(id); this.save();
        }
    }
    // { left } in ms (0 or less = due), or null when nothing is known.
    due(name, zone, at = this.now()) { const row = this.get(name, zone), seconds = row?.manual || row?.seconds; if (!row?.killedAt || !seconds) return null; const left = row.killedAt + seconds * 1000 - at; return left < -Math.max(1800000, seconds * 1000) ? null : { left, seconds, manual:Boolean(row.manual), killedAt:row.killedAt }; }
}
export const clock = ms => { const seconds = Math.max(0, Math.ceil(ms / 1000)), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60); return `${hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes}:${String(seconds % 60).padStart(2, '0')}`; };
export const dueText = due => !due ? '' : due.left > 0 ? `back in ${due.manual ? '' : '~'}${clock(due.left)}` : 'due now';
// "6:40", "22m" or "1:10:00" to seconds; 0 when it makes no sense.
export function readClock(value) {
    const clean = text(value).trim().toLowerCase(), parts = /^\d{1,3}(?::[0-5]?\d){1,2}$/.test(clean) ? clean.split(':').map(Number) : null;
    if (parts) return parts.reduce((sum, part) => sum * 60 + part, 0);
    const worded = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/.exec(clean); if (worded && clean) return (Number(worded[1]) || 0) * 3600 + (Number(worded[2]) || 0) * 60 + (Number(worded[3]) || 0);
    return /^\d{1,3}$/.test(clean) ? Number(clean) * 60 : 0;
}
