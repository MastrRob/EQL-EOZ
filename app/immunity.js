// Which mobs charm, mez and the rest will not work on, for any class. The game says so in
// two lines: "This NPC cannot be charmed." and then, naming the mob, "A kobold noble
// resisted your Allure VIII!". Only a mob named that way is remembered.
const STAMP = /^\[[^\]]+\]\s*/, RANK = /\s+(?:X|IX|VIII|VII|VI|V|IV|III|II|I)$/;
// [what the game says, kind, true when it is about this one spell or your level, not every spell]
const RULES = [
    [/^This NPC cannot be charmed\.$/, 'charm', false], [/^Your target is too high of a level for your charm spell\.$/, 'charm', true],
    [/^Your target cannot be mesmerized\.$/, 'mez', false], [/^Your target cannot be mesmerized \(with this spell\)\.$/, 'mez', true],
    [/^Your target is immune to fear spells\.$/, 'fear', false], [/^Your target is too high of a level for your fear spell\.$/, 'fear', true],
    [/^Your target is immune to root spells\.$/, 'root', false], [/^Your target is immune to snare spells\.$/, 'snare', false], [/^Your target is immune to changes in its attack speed\.$/, 'slow', false]
];
export const KINDS = ['charm', 'mez', 'root', 'snare', 'slow', 'fear'];
const MAX_MOBS = 1000, MAX_SPELLS = 12, QUIET_MS = 30000, LOOK_QUIET_MS = 180000;
const plain = name => String(name || '').replace(/ - a rare creature -?\s*$/i, '').trim();
export const mobKey = name => plain(name).toLowerCase().replace(/^(?:an?|the)\s+/, '').replace(/[`’]/g, "'");
// "A kobold noble resisted" starts a sentence; the mob is "a kobold noble".
const inSentence = name => name.replace(/^(An?|The)(?= [a-z])/, word => word.toLowerCase());

export class Immunities {
    // saved: rows from list(). onChange(rows) is called when something new was learned.
    constructor({ saved = [], onChange = () => {} } = {}) { this.mobs = new Map(); this.waiting = null; this.said = new Map(); this.onChange = onChange; this.adopt(saved, true); }
    row(name) { const key = mobKey(name); let row = this.mobs.get(key); if (!row) { row = { name:plain(name).slice(0, 100), never:new Set(), spells:new Map() }; this.mobs.set(key, row); while (this.mobs.size > MAX_MOBS) this.mobs.delete(this.mobs.keys().next().value); } return row; }
    mark(name, kind, spell) {
        const row = this.row(name); if (!spell) { if (row.never.has(kind)) return false; row.never.add(kind); return true; }
        if (row.spells.has(spell) || row.spells.size >= MAX_SPELLS) return false; row.spells.set(spell, kind); return true;
    }
    list() { return [...this.mobs.values()].map(row => ({ name:row.name, never:[...row.never], spells:Object.fromEntries(row.spells) })); }
    adopt(rows, quiet = false) {
        let changed = false;
        for (const row of Array.isArray(rows) ? rows.slice(-MAX_MOBS) : []) {
            if (typeof row?.name !== 'string' || !mobKey(row.name)) continue;
            for (const kind of Array.isArray(row.never) ? row.never : []) if (KINDS.includes(kind)) changed = this.mark(row.name, kind) || changed;
            for (const [spell, kind] of Object.entries(row.spells && typeof row.spells === 'object' ? row.spells : {})) if (KINDS.includes(kind) && spell.length < 80) changed = this.mark(row.name, kind, spell) || changed;
        }
        if (changed && !quiet) this.onChange(this.list()); return changed;
    }
    quiet(id, at, time) { if (at - (this.said.get(id) ?? -Infinity) < time) return true; this.said.set(id, at); if (this.said.size > 300) this.said.delete(this.said.keys().next().value); return false; }
    /** One log line in order. Returns what to say, or ''. */
    consume(line, at = 0) {
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, ''), first = message[0];
        if (first === 'T' || first === 'Y') { const rule = RULES.find(([pattern]) => pattern.test(message)); if (rule) { this.waiting = { kind:rule[1], limited:rule[2], lines:2 }; return ''; } }
        if (this.waiting) {
            const { kind, limited } = this.waiting, match = /^(.{1,100}?) resisted your (.{1,80})!$/.exec(message);
            if (match) {
                this.waiting = null; const name = inSentence(plain(match[1])), spell = match[2].replace(RANK, ''); if (this.mark(name, kind, limited ? spell : '')) this.onChange(this.list());
                return this.quiet(`${kind}|${mobKey(name)}`, at, QUIET_MS) ? '' : limited ? `${spell} can't ${kind} ${name}` : `Can't ${kind} ${name}`;
            }
            if (--this.waiting.lines <= 0) this.waiting = null;
        }
        // It worked after all: another mob by that name was the exception, or the game changed.
        if (message.endsWith('.') && message.includes(' has been ')) { const match = /^(.{1,100}?) has been (charmed|mesmerized)\.$/.exec(message), row = match && this.mobs.get(mobKey(match[1])); if (row?.never.delete(match[2] === 'charmed' ? 'charm' : 'mez')) this.onChange(this.list()); return ''; }
        // Considering a mob you already know about.
        if (message.endsWith(')') && / -- .*\(Lvl: \d+\)$/.test(message)) {
            const match = /^(.{1,100}?)(?: - a rare creature -)? (?:scowls|glares|glowers|looks|judges|regards|kindly|warmly) /.exec(message), row = match && this.mobs.get(mobKey(match[1])), kinds = row ? ['charm', 'mez'].filter(kind => row.never.has(kind)) : [];
            if (kinds.length && !this.quiet(`look|${mobKey(match[1])}`, at, LOOK_QUIET_MS)) return `Can't ${kinds.join(' or ')} ${inSentence(plain(match[1]))}`;
        }
        return '';
    }
    /** Short labels for the target overlay: ["No charm", "Dazzle won't mez"]. */
    notes(name) {
        const row = this.mobs.get(mobKey(name)); if (!row) return [];
        return [...KINDS.filter(kind => row.never.has(kind)).map(kind => `No ${kind}`), ...[...row.spells].filter(([, kind]) => !row.never.has(kind)).map(([spell, kind]) => `${spell} won't ${kind}`)].slice(0, 6);
    }
}
