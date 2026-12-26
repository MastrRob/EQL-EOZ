// Loads a character's newest /outputfile exports without being asked. This file
// only decides when; the Character screen does the import the same way its
// Import files button does.
export const AUTO_IMPORT_KEY = 'eye-of-zomm-auto-import-v1';
const time = value => Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
/** The saved switch, plus when each character's inventory was cleared by hand. */
export function autoImportPrefs(text) {
    let saved = {}; try { saved = JSON.parse(text || '{}') || {}; } catch { /* a damaged value counts as unset */ }
    const cleared = Object.fromEntries(Object.entries(saved.cleared && typeof saved.cleared === 'object' ? saved.cleared : {}).filter(([, at]) => time(at)).slice(-40));
    return { off:saved.off === true, cleared };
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
/** The line under the Equipment heading. */
export function exportsNote({ snapshot, off }) {
    const inventory = time(snapshot?.inventoryExport?.file?.modifiedAt), achievements = time(snapshot?.achievementExport?.file?.modifiedAt);
    if (!inventory) return '';
    return `Inventory from ${when(inventory)}${achievements ? `, achievements from ${when(achievements)}` : ''}.${off ? '' : ' Run /outputfile inventory or /outputfile achievements in game and Zomm loads it within about 15 seconds.'}`;
}
