// Loads a character's newest /outputfile exports without being asked. This file
// only decides when; the Character screen does the import the same way its
// Import files button does.
export const AUTO_IMPORT_KEY = 'eye-of-zomm-auto-import-v1';
const time = value => Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
/** The saved switch, plus when each character's inventory was cleared by hand. */
export function autoImportPrefs(text) {
    let saved = {}; try { saved = JSON.parse(text || '{}') || {}; } catch { /* a damaged value counts as unset */ }
    const cleared = Object.fromEntries(Object.entries(saved.cleared && typeof saved.cleared === 'object' ? saved.cleared : {}).filter(([, at]) => time(at)).slice(-40));
    return { off:saved.off === true, quiet:saved.quiet === true, cleared };
}
/** Marks one exact pair of files, so a pair that failed is not tried over and over. */
export const exportsMark = (profileId, found) => [profileId, time(found?.inventory?.at), time(found?.achievements?.at)].join('|');
/**
 * True when both exports are there, finished writing, and at least one is newer
 * than what this character was loaded from.
 */
export function exportsDue({ found, snapshot, clearedAt = 0, now = Date.now() }) {
    const inventory = time(found?.inventory?.at), achievements = time(found?.achievements?.at);
    if (!inventory || !achievements || Math.max(inventory, achievements) > now - 3000 && Math.max(inventory, achievements) <= now + 60000) return false;
    // After "clear all inventory", only a new export brings it back.
    if (clearedAt && inventory <= clearedAt) return false;
    return inventory > time(snapshot?.inventoryExport?.file?.modifiedAt) || achievements > time(snapshot?.achievementExport?.file?.modifiedAt);
}
const when = at => new Date(at).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
const DAY = 86400000;
const midnight = at => new Date(at).setHours(0, 0, 0, 0);
function ran(name, at, now) {
    if (!time(at)) return `${name} has not been run`;
    const days = Math.round((midnight(now) - midnight(at)) / DAY), clock = new Date(at).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
    return `${name} last run ${days <= 0 ? `today at ${clock}` : days === 1 ? `yesterday at ${clock}` : `${days} days ago`}`;
}
/** When the two export commands were last run in game, from the files' own dates. */
export const exportsAge = (found, now = Date.now()) => found ? `${ran('Inventory Log', found.inventory?.at, now)} · ${ran('Achieve Log', found.achievements?.at, now)}` : '';
/** The reminder to show, or '' while both are less than a day old. */
export function exportsStale(found, now = Date.now()) {
    const old = [['Inventory Log', found?.inventory?.at], ['Achieve Log', found?.achievements?.at]].filter(([, at]) => !time(at) || now - at >= DAY);
    return found && old.length ? `Time to run ${old.map(([name]) => name).join(' and ')} again: ${old.map(([name, at]) => ran(name, at, now).replace(`${name} `, old.length > 1 ? `${name} ` : '')).join(', ')}.` : '';
}
/** The line under the Equipment heading. */
export function exportsNote({ snapshot, off }) {
    const inventory = time(snapshot?.inventoryExport?.file?.modifiedAt), achievements = time(snapshot?.achievementExport?.file?.modifiedAt);
    if (!inventory) return '';
    return `Inventory from ${when(inventory)}${achievements ? `, achievements from ${when(achievements)}` : ''}.${off ? '' : ' Run /outputfile inventory or /outputfile achievements in game and Zomm loads it within about 15 seconds.'}`;
}
