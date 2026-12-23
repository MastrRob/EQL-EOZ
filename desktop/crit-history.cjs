'use strict';
// What is usual for your crits: every hit and heal of yours in the log, counted per
// attack with the same rules the live window uses. Read-only, once per log.
const fs = require('node:fs');
const readline = require('node:readline');
class CritHistory {
    constructor({ rules = () => import('../app/crit-tracker.js') } = {}) { this.rules = rules; this.reading = new Map(); }
    read(file) {
        if (!this.reading.has(file)) this.reading.set(file, this.count(file).finally(() => this.reading.delete(file)));
        return this.reading.get(file);
    }
    async count(file) {
        const { parseHit, addHit } = await this.rules(), { size } = await fs.promises.stat(file), table = new Map(); let last = '';
        if (size) for await (const line of readline.createInterface({ input:fs.createReadStream(file, { encoding:'latin1', end:size - 1, highWaterMark:1 << 20 }), crlfDelay:Infinity })) {
            if (line.length < 40 || line.length > 400 || line[0] !== '[') continue;
            // Cheap checks first: most lines are someone else's.
            if (line.startsWith('You ', 27) ? !/ for [\d,]+/.test(line) : !line.includes(' damage from your ')) continue;
            const hit = parseHit(line.slice(27)); if (!hit) continue;
            last = line.slice(1, 25); addHit(table, hit, hit.crit ? Date.parse(last) || 0 : 0);
        }
        return { until:Date.parse(last) || 0, rows:[...table.values()].sort((a, b) => b.total - a.total).slice(0, 400) };
    }
}
module.exports = { CritHistory };
