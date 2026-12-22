// Which classes (up to three) you are playing right now. EverQuest Legends lets
// you change classes and race at any time and writes no "you changed class"
// line that we know of, so this reads what does appear in the log:
//   your own /who line            – exact classes and race
//   "You have finished memorizing" – only a class of yours can memorize a spell
//   discipline and class-only melee lines, and spells cast (weaker: items cast too)
// A choice made in the picker counts like a /who. When a spell turns up that
// none of the known classes can use, a switch happened: the new class is kept,
// and the others are dropped until something confirms them (`complete` false).
export const CLASS_CODES = ['WAR', 'CLR', 'PAL', 'RNG', 'SHD', 'DRU', 'MNK', 'BRD', 'ROG', 'SHM', 'NEC', 'WIZ', 'MAG', 'ENC', 'BST', 'BER'];
const STORAGE_KEY = 'eye-of-zomm-classes-v1';
const STAMP = /^\[[^\]]+\]\s*/;
const RANK = /\s+(?:I{1,3}|IV|V|VI{1,3}|IX|X)$/;
// Attacks only one class has. Others (kick, bash, slash) are shared.
const MELEE_ONLY = [[/^You backstab /, 'ROG'], [/^You frenzy on /, 'BER'], [/^You (?:flying kick|tiger claw|eagle strike|round kick|dragon punch) /, 'MNK']];
const MAX_CLASSES = 3;
const clean = list => [...new Set((Array.isArray(list) ? list : []).map(value => String(value || '').trim().toUpperCase()).map(value => value === 'SK' ? 'SHD' : value).filter(value => CLASS_CODES.includes(value)))].slice(0, MAX_CLASSES);
const codesOf = mask => CLASS_CODES.filter((code, index) => mask >> index & 1);
const same = (left, right) => left.length === right.length && left.every(code => right.includes(code));

export class ClassTracker {
    constructor({ storage = null } = {}) {
        this.storage = storage; this.names = new Map(); this.character = '';
        this.reset();
    }
    reset() { this.classes = []; this.race = ''; this.complete = false; this.source = ''; this.at = 0; this.weak = new Map(); }
    setSpellNames(entries = []) {
        this.names = new Map((Array.isArray(entries) ? entries : []).filter(entry => Array.isArray(entry) && Number(entry[1])).map(([name, mask]) => [String(name).toLowerCase(), Number(mask)]));
    }
    setCharacter(name) {
        const next = String(name || '').trim().toLowerCase();
        if (!next || next === this.character) return;
        this.reset(); this.character = next;
        try {
            const saved = JSON.parse(this.storage?.getItem(STORAGE_KEY) || '{}')?.[next];
            if (saved) { this.classes = clean(saved.classes); this.race = String(saved.race || '').slice(0, 40); this.complete = saved.complete === true && this.classes.length > 0; this.source = 'saved'; this.at = Number(saved.at) || 0; }
        } catch { /* Unreadable choices are detected again. */ }
    }
    save() {
        if (!this.storage || !this.character) return;
        try {
            const all = JSON.parse(this.storage.getItem(STORAGE_KEY) || '{}') || {};
            delete all[this.character];
            const entries = Object.entries(all).slice(-19);
            this.storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries([...entries, [this.character, { classes:this.classes, race:this.race, complete:this.complete, at:this.at }]])));
        } catch { /* Detection still works for this session. */ }
    }
    // Exact: a /who line or your own choice. Returns true when something changed.
    set(classes, { race = this.race, source = 'who', at = Date.now() } = {}) {
        const next = clean(classes);
        if (!next.length) return false;
        const changed = !same(next, this.classes) || !this.complete || race !== this.race;
        this.classes = next; this.race = String(race || '').slice(0, 40); this.complete = true; this.source = source; this.at = at; this.weak.clear();
        if (changed) this.save();
        return changed;
    }
    maskOf(name) { const value = String(name || '').trim().toLowerCase(); return this.names.get(value) || this.names.get(value.replace(new RegExp(RANK, 'i'), '')) || 0; }

    consume(line, at = Date.now()) {
        // The picker or a newer /who is not undone by older lines read at startup.
        if (at < this.at) return false;
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, '').slice(0, 400);
        let match;
        if ((match = /^(?:AFK |LFG )*\[(\d+)\s+([A-Z]{3}(?:\/[A-Z]{3})*)\]\s+(\S+)\s+\(([^)]+)\)/.exec(message))) {
            return this.character && match[3].toLowerCase() === this.character ? this.set(match[2].split('/'), { race:match[4], at }) : false;
        }
        if ((match = /^You have finished memorizing (.+?)\.$/.exec(message))) return this.evidence(this.maskOf(match[1]), at);
        if ((match = /^You begin casting (.+?)\.$/.exec(message))) return this.hint(this.maskOf(match[1]), match[1], at);
        const melee = MELEE_ONLY.find(([pattern]) => pattern.test(message));
        return melee ? this.hint(1 << CLASS_CODES.indexOf(melee[1]), message.split(' ')[1] + Math.floor(at / 60000), at) : false;
    }
    // An item can cast another class's spell, so it takes two different ones.
    hint(mask, what, at) {
        const codes = codesOf(mask);
        if (codes.length !== 1 || this.classes.includes(codes[0])) return false;
        const seen = this.weak.get(codes[0]) || new Set();
        seen.add(String(what).replace(RANK, '')); this.weak.set(codes[0], seen);
        return seen.size >= 2 ? this.evidence(mask, at) : false;
    }
    discipline(mask, at = Date.now()) { return this.evidence(mask, at); }
    evidence(mask, at) {
        const codes = codesOf(mask);
        if (!codes.length || codes.some(code => this.classes.includes(code))) return false;
        if (codes.length > 1) return false; // Several classes share it: proves nothing alone.
        const code = codes[0];
        const switched = this.complete || this.classes.length >= MAX_CLASSES;
        this.classes = switched ? [code] : [...this.classes, code];
        this.complete = this.classes.length >= MAX_CLASSES;
        this.source = 'spells'; this.at = at; this.weak.delete(code);
        this.save();
        return true;
    }
    // Earlier log lines, oldest first, read after newer ones: worked out separately,
    // then used when they know more than we do. A newer exact answer always stays.
    learnFrom(lines) {
        const past = new ClassTracker(); past.names = this.names; past.character = this.character;
        for (const [line, at] of lines) past.consume(line, at);
        if (!past.classes.length || (this.complete && past.at <= this.at) || (!past.complete && this.classes.length >= past.classes.length)) return false;
        const changed = !same(past.classes, this.classes) || past.complete !== this.complete;
        Object.assign(this, { classes:past.classes, race:past.race || this.race, complete:past.complete, source:past.source, at:Math.max(past.at, this.at) });
        if (changed) this.save();
        return changed;
    }
    snapshot() { return { classes:[...this.classes], race:this.race, complete:this.complete, source:this.source }; }
}
