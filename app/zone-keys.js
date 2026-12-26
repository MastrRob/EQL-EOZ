// Zones you need a key or a finished quest to enter. The names in `key` are the game's own key achievements.
// `soft` means there is another way in.
export const ZONE_KEYS = [
    { zones:['old sebilis', 'the ruins of sebilis', 'ruins of sebilis'], key:'Trakanon Idol' },
    { zones:['howling stones (charasis)', 'howling stones', 'the howling stones', 'charasis'], key:'Key to Charasis' },
    { zones:['nektropos castle'], key:'Be Our Guest', say:'Retainer Ozval’s quest' },
    { zones:["veeshan's peak"], key:'Key of Veeshan' },
    { zones:['the hole', 'hole'], key:'Hole Key', soft:true }
];
// What each of the game's keys opens.
export const KEY_OPENS = {
    'Bone Crafted Key':'The lift into the city of Paineel', 'Hole Key':'The Hole, through the boulder in Paineel. You can also drop in through the waterfall, which can kill you',
    'Islands of Sky Keys':'The next island in the Plane of Sky', "Efreeti's Key":'The quest room in the Plane of Sky', 'Trakanon Idol':'Old Sebilis', 'Key to Charasis':'Howling Stones (Charasis)',
    'Hand of Glory':'Doors inside Howling Stones. The wiki says most are already unlocked in this game', 'Palace of Ghiosk Key':'A door inside the City of Mist', 'Key of Veeshan':"Veeshan's Peak", 'Be Our Guest':'Nektropos Castle'
};
const plain = value => String(value || '').toLowerCase().replace(/[`’]/g, "'").trim();
// null when the zone is open to all; otherwise the key and whether you have it (null: not known yet).
export function zoneLock(zone, have = () => null) {
    const found = ZONE_KEYS.find(entry => entry.zones.includes(plain(zone)));
    return found ? { key:found.key, say:found.say || found.key, soft:found.soft === true, have:have(found.key) } : null;
}
