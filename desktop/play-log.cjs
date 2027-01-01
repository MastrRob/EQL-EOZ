'use strict';
// How you play, from your own log: how much you hit for with weapons, direct spells and damage over time, what
// your pet hits for, what you heal and what hits you. Fed line by line by log-journal.cjs. Read-only.
const KINDS = ['melee', 'nuke', 'dot', 'pet', 'heal', 'taken'];
const HIT = /^(\S+) [a-z]+(?: on)? .{1,80}? for (\d{1,7}) points? of (\w+ )?(?:\w+ )?damage/;
const DOT = / has taken (\d{1,7}) (?:\w+ )?damage from your /, HEAL = /^You (?:have )?healed .{1,60}? for (\d{1,7})(?: \(\d+\))? hit points?/, TAKEN = / YOU for (\d{1,7}) points? of /;
const PET = /^(\S{2,40}) told you, '.*\bMaster\.'$/;
// Old fights count for half each time this much has gone by, so a change of style shows.
const FADE = 1000000, MAX_PETS = 200;

class PlayLog {
    constructor() { this.pets = new Set(); this.reset(); }
    reset() { this.sum = Object.fromEntries(KINDS.map(kind => [kind, 0])); this.total = 0; }
    add(kind, value) {
        const amount = Number(value) || 0; this.sum[kind] += amount; this.total += amount;
        if (this.total > FADE) { for (const key of KINDS) this.sum[key] /= 2; this.total /= 2; }
    }
    line(text) {
        if (text.endsWith("'")) { const pet = text.includes(" told you, '") && PET.exec(text); if (pet && this.pets.size < MAX_PETS) this.pets.add(pet[1]); return; }
        if (text.includes(' for ')) {
            if (text.startsWith('You healed ') || text.startsWith('You have healed ')) { const heal = HEAL.exec(text); if (heal) this.add('heal', heal[1]); return; }
            if (!text.includes(' damage') || text.includes('non-melee')) return;
            const taken = text.includes(' YOU for ') && TAKEN.exec(text); if (taken) { this.add('taken', taken[1]); return; }
            const space = text.indexOf(' '), who = text.slice(0, space); if (who !== 'You' && !this.pets.has(who)) return;
            const hit = HIT.exec(text); if (hit) this.add(who !== 'You' ? 'pet' : hit[3] ? 'nuke' : 'melee', hit[2]);
        } else if (text.includes(' damage from your ')) { const dot = DOT.exec(text); if (dot) this.add('dot', dot[1]); }
    }
    result() { return { total:Math.round(this.total), ...Object.fromEntries(KINDS.map(kind => [kind, Math.round(this.sum[kind])])) }; }
}
module.exports = { PlayLog };
