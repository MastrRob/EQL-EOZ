'use strict';
// Which spells you cast, how often, when last, and at what rank, read from
// your log's "You begin casting <Spell>[ <rank>]." lines. The first read goes
// through the whole log once; later reads only the part added since. Kept in
// memory per log file; read-only.

const fs = require('node:fs');
const readline = require('node:readline');

const NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const CAST = /^\[([^\]]+)\] You begin casting (.+?)\.\s*$/;
const RANK = /\s+(X|IX|VIII|VII|VI|V|IV|III|II|I)$/;
const MAX_SPELLS = 2000;

// "Entrancing Lights III" → { base:'Entrancing Lights', rank:3 }
function splitRank(name) {
    const text = String(name || '').trim();
    const match = RANK.exec(text);
    return match ? { base:text.slice(0, match.index).trim(), rank:NUMERALS.indexOf(match[1]) } : { base:text, rank:0 };
}

function addCast(spells, name, at) {
    const { base, rank } = splitRank(name);
    if (!base || base.length > 120) return;
    const key = base.toLowerCase();
    let entry = spells[key];
    if (!entry) { if (Object.keys(spells).length >= MAX_SPELLS) return; entry = spells[key] = { name:base, count:0, first:at, last:0, rank:0 }; }
    entry.count += 1;
    if (at > entry.last) { entry.last = at; entry.rank = Math.max(entry.rank, rank); }
    else entry.rank = Math.max(entry.rank, rank);
    if (at && (!entry.first || at < entry.first)) entry.first = at;
}

class SpellUsage {
    constructor() { this.file = ''; this.offset = 0; this.spells = {}; this.reading = null; }

    // Read the log from where the last read stopped (or from the start).
    read(file) {
        if (this.reading) return this.reading;
        this.reading = (async () => {
            const stats = await fs.promises.stat(file);
            if (file !== this.file || stats.size < this.offset) { this.file = file; this.offset = 0; this.spells = {}; }
            if (stats.size === this.offset) return this.result();
            const stream = fs.createReadStream(file, { encoding:'latin1', start:this.offset, end:stats.size - 1 });
            const lines = readline.createInterface({ input:stream, crlfDelay:Infinity });
            for await (const line of lines) {
                if (line.length > 300 || !line.includes('begin casting')) continue;
                const match = CAST.exec(line);
                if (match) addCast(this.spells, match[2], Date.parse(match[1]) || 0);
            }
            this.offset = stats.size;
            return this.result();
        })().finally(() => { this.reading = null; });
        return this.reading;
    }

    result() { return { file:this.file, bytes:this.offset, spells:this.spells }; }
}

module.exports = { SpellUsage, splitRank, addCast };
