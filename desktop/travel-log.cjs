'use strict';
// Where Gate and Origin take you, and which ports you have cast, from your own log. Read-only.
const fs = require('node:fs');
const readline = require('node:readline');
class TravelLog {
    constructor() { this.last = null; }
    async read(file) {
        const { size, mtimeMs } = await fs.promises.stat(file), key = `${file}|${size}|${mtimeMs}`;
        if (this.last?.key === key) return this.last.data;
        const cast = new Set(); let zone = '', spell = '', at = 0, bind = '', origin = '', level = 0;
        if (size) for await (const line of readline.createInterface({ input:fs.createReadStream(file, { encoding:'latin1', end:size - 1, highWaterMark:1 << 20 }), crlfDelay:Infinity })) {
            if (!line.startsWith('You', 27)) continue;
            const text = line.slice(27);
            if (text.startsWith('You begin casting ')) { spell = text.slice(18).replace(/\.$/, ''); at = Date.parse(line.slice(1, 25)); cast.add(spell); }
            else if (text.startsWith('Your spell ') || text.startsWith('Your casting ')) { if (/interrupted|fizzles/.test(text)) spell = ''; }
            else if (text.startsWith('You have gained a level! Welcome to level ')) level = Number.parseInt(text.slice(42), 10) || level;
            else if (/^You have (?:gained the ability|improved) \"?Class Reincarnation: /.test(text)) level = 1;
            else if (text === 'You feel yourself bind to the area.') bind = zone || bind;
            else if (text.startsWith('You have entered ') && !text.startsWith('You have entered an area')) {
                zone = text.slice(17).replace(/\.$/, '').replace(/\s+\d+\s*\([^)]*\)$/, '');
                const soon = spell && Date.parse(line.slice(1, 25)) - at < 60000;
                if (soon && spell === 'Gate') bind = zone; else if (soon && spell === 'Origin') origin = zone;
                spell = '';
            }
        }
        const data = { bind, origin, level, cast:[...cast].slice(0, 2000) }; this.last = { key, data }; return data;
    }
}
module.exports = { TravelLog };
