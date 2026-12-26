// Reads the stats of the Zomm game skin: attributes and resists side by side in
// the Inventory, plus the number strip and the HP/mana/endurance bars that skin
// keeps on screen. Positions come from labels seen in the picture, sizes from the
// skin's own files. Anything unclear stays unread.
const clean = value => String(value ?? '').trim();
const letters = value => clean(value).toLowerCase().replace(/[^a-z]/g, '');
const number = value => Number(String(value).replace(/,/g, ''));
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
function near(a, b) { // edit distance
    let row = Array.from({ length:b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
}
const ATTRIBUTES = [['strength', 'str'], ['stamina', 'sta'], ['intelligence', 'int'], ['wisdom', 'wis'], ['agility', 'agi'], ['dexterity', 'dex'], ['charisma', 'cha']];
const RESISTS = [['magic', 'resistMagic'], ['fire', 'resistFire'], ['cold', 'resistCold'], ['disease', 'resistDisease'], ['poison', 'resistPoison'], ['void', 'resistCorruption']];
// Eight evenly spaced numbers. Weight is not a character stat, but its label helps to place the others.
const STRIP = [['ac', 'acMitigation'], ['evasion', 'acEvasion'], ['attack', 'attackOffense'], ['accuracy', 'attackAccuracy'], ['haste', 'haste'], ['hp', 'hpRegen'], ['mana', 'manaRegen'], ['weight', null]];
const ROW = 16; // height of one stat line, in skin pixels
const mid = box => (box.y0 + box.y1) / 2, center = box => (box.x0 + box.x1) / 2;
const boxed = words => (Array.isArray(words) ? words : []).filter(word => word?.bbox && clean(word.text));

/** Where the stat block is, from its row labels, or null. Two blocks in one picture are never mixed. */
export function zommStatPanel(input) {
    const words = boxed(input), labels = words.flatMap(word => { const text = letters(word.text), row = ATTRIBUTES.findIndex(([name]) => text.length > 4 && near(text, name) <= (name.length > 7 ? 2 : 1)); return row < 0 ? [] : [{ row, x:word.bbox.x0, y:mid(word.bbox) }]; });
    const found = [];
    for (const start of labels) {
        const column = labels.filter(label => Math.abs(label.x - start.x) <= 6);
        if (found.some(panel => Math.abs(panel.left - start.x) <= 6) || new Set(column.map(label => label.row)).size < 4) continue;
        const pitches = column.flatMap(a => column.filter(b => b.row > a.row && b.y > a.y).map(b => (b.y - a.y) / (b.row - a.row)));
        if (!pitches.length) continue;
        const pitch = median(pitches), top = median(column.map(label => label.y - label.row * pitch)), left = median(column.map(label => label.x)), unit = pitch / ROW;
        if (pitch < 10 || pitch > 80 || column.filter(label => Math.abs(label.y - top - label.row * pitch) < pitch * .3).length < 4) continue;
        // The Default and Default Modern layouts list resists below the attributes; only this skin puts them beside.
        const beside = words.filter(word => Math.abs(word.bbox.x0 - left - 171 * unit) <= 5 * unit && /^sv/i.test(clean(word.text)) && mid(word.bbox) > top - pitch * .4 && mid(word.bbox) < top + pitch * 5.4);
        if (beside.length >= 2) found.push({ left, top, unit });
    }
    return found.length === 1 ? found[0] : null;
}
function strip(input) {
    const words = boxed(input), found = [];
    const labels = words.flatMap(word => { const text = letters(word.text), at = STRIP.findIndex(([name]) => text === name || name.length > 4 && text.length > 3 && near(text, name) <= 1); return at < 0 ? [] : [{ at, box:word.bbox }]; });
    for (const seed of labels) {
        const row = labels.filter(label => Math.abs(mid(label.box) - mid(seed.box)) <= 5 && label.at !== 5 && label.at !== 6 && label.at !== 4);
        if (new Set(row.map(label => label.at)).size < 3 || new Set(row.map(label => label.at)).size !== row.length || found.some(value => Math.abs(value.y - mid(seed.box)) <= 5)) continue;
        const step = median(row.flatMap(a => row.filter(b => b.at > a.at).map(b => (center(b.box) - center(a.box)) / (b.at - a.at)))), first = median(row.map(label => center(label.box) - label.at * step));
        if (step < 40 || row.some(label => Math.abs(center(label.box) - first - label.at * step) > step * .12)) continue;
        found.push({ first, step, y:median(row.map(label => mid(label.box))) });
    }
    return found.length === 1 ? found[0] : null;
}
const CLASS_END = /(?:WAR|CLR|PAL|RNG|SHD|DRU|MNK|BRD|ROG|SHM|NEC|WIZ|MAG|ENC|BST|BER)$/;
/** The three bars: under the class line, with their percentages in a column at the right end. */
function bars(input, unit) {
    const words = boxed(input), found = [];
    for (const title of words.filter(word => CLASS_END.test(clean(word.text)))) {
        const y = mid(title.bbox), percents = words.filter(word => /^\d{1,3}[^\d]?$/.test(clean(word.text)) && word.bbox.x0 > title.bbox.x1 + 200 * unit && word.bbox.x0 < title.bbox.x1 + 420 * unit && mid(word.bbox) > y + 12 * unit && mid(word.bbox) < y + 76 * unit);
        if (percents.length < 2) continue;
        const right = median(percents.map(word => word.bbox.x0)) + 28 * unit;
        if (!found.some(value => Math.abs(value.right - right) < 20 * unit && Math.abs(value.y - y) < 20 * unit)) found.push({ right, y });
    }
    return found.length === 1 ? found[0] : null;
}
/** Your bars sit in a fixed spot beside the Inventory. A moved window is found by its class line instead; a target's bars can look the same, so that is second choice. */
function barPlaces(input, { left, top, unit:u }) {
    const home = { right:left + 889 * u, y:top - 267 * u }, seen = bars(input, u);
    return [home, ...(seen && (Math.abs(seen.right - home.right) > 20 * u || Math.abs(seen.y - home.y) > 12 * u) ? [seen] : [])].filter(place => place.y > 0 && place.right > 450 * u);
}
/** Close-up regions to read again, in at most two passes; empty when this is not the Zomm skin. */
export function zommStatRegions(words) {
    const panel = zommStatPanel(words); if (!panel) return [];
    const { left, top, unit:u } = panel, y = top - ROW * u * .55, numbers = strip(words), extra = [];
    if (numbers) extra.push({ column:'zomm-strip', x:numbers.first - numbers.step * .45, y:numbers.y + 6 * u, width:numbers.step * 7.9, height:21 * u });
    for (const hud of barPlaces(words, panel)) extra.push({ column:'zomm-bars', channel:'green', scale:3, x:hud.right - 450 * u, y:hud.y + 11 * u, width:180 * u, height:62 * u });
    const pass = tiles => ({ role:'character-stats', layout:'sparse', preprocessing:'inverted', scale:4, tiles });
    return [pass([{ column:'zomm-attributes', x:left - 2 * u, y, width:131 * u, height:ROW * 7.1 * u }, { column:'zomm-resists', x:left + 169 * u, y, width:140 * u, height:ROW * 6.1 * u }]), ...(extra.length ? [pass(extra)] : [])];
}
const PAIR = /^(\d[\d,]*)\/(\d[\d,]*)$/, sure = (word, least = 70) => Number(word.confidence) >= least;
/** Stat fields from the close-ups, or null when this is not the Zomm skin. */
export function zommStats(input = {}) {
    const panel = zommStatPanel(input.words); if (!panel) return null;
    const fields = [], raw = [], read = boxed((Array.isArray(input.refinements) ? input.refinements : []).flatMap(pass => pass?.words || [])), column = name => read.filter(word => word.column === name);
    const add = (key, value, word) => { if (Number.isSafeInteger(value) && !fields.some(field => field.key === key)) fields.push({ key, raw:`${key}: ${clean(word.text)}`, value, confidence:Number(word.confidence) }); };
    for (const [name, rows] of [['zomm-attributes', ATTRIBUTES], ['zomm-resists', RESISTS]]) {
        const pairs = rows.flatMap(([, key], row) => {
            const line = column(name).filter(word => Math.abs(mid(word.bbox) - panel.top - row * ROW * panel.unit) < ROW * panel.unit * .4 && /\d/.test(word.text)).sort((a, b) => a.bbox.x0 - b.bbox.x0);
            const match = line.length === 1 && sure(line[0]) && clean(line[0].text).match(PAIR); return match ? [{ key, value:number(match[1]), cap:number(match[2]), word:line[0] }] : [];
        });
        // Every line of a block has the same cap. A line that disagrees was misread.
        const cap = pairs.map(pair => pair.cap).find(value => pairs.filter(pair => pair.cap === value).length * 2 > pairs.length);
        if (pairs.length >= 3 && cap) for (const pair of pairs) if (pair.cap === cap && pair.value <= cap) add(pair.key, pair.value, pair.word);
    }
    const numbers = strip(input.words);
    if (numbers) STRIP.forEach(([, key], at) => { const cell = column('zomm-strip').filter(word => Math.abs(center(word.bbox) - numbers.first - at * numbers.step) < numbers.step * .35); if (key && cell.length === 1 && sure(cell[0]) && /^\d[\d,]*$/.test(clean(cell[0].text))) add(key, number(cell[0].text), cell[0]); });
    for (const hud of barPlaces(input.words, panel)) [['hp', 22], ['mana', 45], ['endurance', 64]].forEach(([key, down]) => {
        const line = column('zomm-bars').filter(word => word.bbox.x0 >= hud.right - 455 * panel.unit && word.bbox.x1 <= hud.right - 260 * panel.unit && Math.abs(mid(word.bbox) - hud.y - down * panel.unit) < 8 * panel.unit), match = line.length === 1 && sure(line[0]) && clean(line[0].text).match(PAIR);
        if (match && number(match[1]) <= number(match[2]) && !fields.some(field => field.key === `${key}Maximum`)) { add(`${key}Current`, number(match[1]), line[0]); add(`${key}Maximum`, number(match[2]), line[0]); }
    });
    for (const word of read) raw.push(clean(word.text));
    return { fields, text:raw.join(' ') };
}
