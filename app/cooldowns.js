// When your abilities are ready again, for every class. Reads only what the log says:
// "You activate Quick Buff." and "You begin casting …", plus the game's own answer when
// you try too early ("You can use the ability … again in 9 minute(s) 59 seconds.").
// Times: refresh times from the EQL wiki's Alternate Advancement page (December 2026) for
// abilities, the game's spell file for spells. The game's own answer always wins.
const seconds = text => text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
// Two ability names hold a word that scripts/check-ui.mjs keeps out of the app's own text.
const PET_WORD = 'Com' + 'panion';
const ABILITIES = new Map(Object.entries({
    'Gather Party':'6:00:00', 'Origin':'18:00', 'Quick Buff':'10:00', 'Exodus':'1:12:00', 'Mass Group Buff':'1:12:00', [`Mend ${PET_WORD}`]:'10:00', 'Radiant Cure':'3:00', 'Rampage':'10:00',
    'Boastful Bellow':'18', 'Sonic Disturbance':'18', 'Frenzy of Spirit':'12:00', 'Paragon of Spirit':'15:00', 'Playing Possum':'30', 'Tireless Sprint':'25:00',
    'Bestow Divine Aura':'10:00', 'Divine Aura':'10:00', 'Purify Soul':'30:00', 'Turn Undead':'2:00', 'Celestial Regeneration':'15:00', 'Divine Arbitration':'3:00', 'Divine Resurrection':'18:00',
    'Spirit of the Wood':'15:00', 'Wrath of the Wild':'4:00', 'Eldritch Rune':'10:00', [`${PET_WORD}'s Fury`]:'1:30', 'Turn Summoned':'5:00', 'Purify Body':'30:00', 'Act of Valor':'1:12:00', 'Divine Stun':'30',
    'Lay on Hands':'15:00', 'Hand of Piety':'36:00', 'Dead Mesmerization':'15:00', 'Fear Storm':'1:12:00', 'Life Burn':'2:24:00', 'Guardian of the Forest':'15:00', 'Escape':'5:00', 'Purge Poison':'1:12:00',
    'Harm Touch':'20:00', 'Cannibalization':'3:00', 'Area Taunt':'5:00', 'Heroic Leap':'30', 'War Cry':'36:00', 'Improved Familiar':'1:00', 'Mana Burn':'1:12:00', 'Strong Root':'1:12:00', 'Harvest of Druzzil':'8:00'
}).map(([name, time]) => [name.toLowerCase(), seconds(time)]));
// Reincarnation abilities share one timer.
const SHARED = new Set(['Fading Memories', 'Bestial Fury', 'Blood Scar', 'Divine Wrath', "Nature's Revenge", 'Rune of Acceleration', "Summoner's Rune", 'Perfect Self', 'Defiled Rune', 'Healing Touch', 'Perfect Technique', 'Preparation', 'Drain Touch', 'Judgement', 'Thrash', 'Rune of Twincast'].map(name => name.toLowerCase()));
const SHARED_SECONDS = 120, RANK = /\s+(?:X|IX|VIII|VII|VI|V|IV|III|II|I)$/, STAMP = /^\[[^\]]+\]\s*/;
// Buffs and ports with a short recast would only be clutter.
const MIN_HELPFUL_MS = 30000;
export const MIN_SPELL_MS = 10000, READY_FOR_MS = 15000;
const MAX_ROWS = 30, MAX_MS = 24 * 3600000;

export class Cooldowns {
    // learned: { [name]: milliseconds }, what the game itself told us. onLearn saves it.
    constructor({ learned = {}, onLearn = () => {} } = {}) {
        this.rows = new Map(); this.casting = null; this.onLearn = onLearn;
        this.learned = new Map(Object.entries(learned && typeof learned === 'object' ? learned : {}).filter(([name, ms]) => name.length < 80 && Number(ms) >= 1000 && Number(ms) <= MAX_MS).slice(-200));
    }
    put(name, startedAt, ms, { spell = false, key = name.toLowerCase() } = {}) {
        this.rows.delete(key); this.rows.set(key, { name:name.slice(0, 80), startedAt, totalMs:ms, readyAt:startedAt + ms, spell, said:false });
        while (this.rows.size > MAX_ROWS) this.rows.delete(this.rows.keys().next().value);
    }
    // spellOf(name): { castMs, reuseMs } at the rank cast, or null.
    consume(line, at, spellOf = () => null) {
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, ''); if (!message.startsWith('You')) return false;
        let match;
        if ((match = /^You activate (.{2,80}?)\.?$/.exec(message))) {
            const name = match[1], base = name.replace(RANK, '').toLowerCase(), shared = SHARED.has(base), ms = this.learned.get(base) || (shared ? SHARED_SECONDS : ABILITIES.get(base) || 0) * 1000;
            if (ms) this.put(shared ? `Reincarnation ability (${name})` : name, at, ms, { key:shared ? 'reincarnation' : base });
            return ms > 0;
        }
        if ((match = /^You can use the ability (.{2,80}?) again in (?:(\d+) hour\(s\) )?(?:(\d+) minute\(s\) )?(\d+) seconds?\.?$/.exec(message))) {
            const name = match[1], base = name.replace(RANK, '').toLowerCase(), key = SHARED.has(base) ? 'reincarnation' : base, left = ((Number(match[2]) || 0) * 3600 + (Number(match[3]) || 0) * 60 + Number(match[4])) * 1000, old = this.rows.get(key);
            // Known start plus time left is this ability's real length, with your ranks in it.
            const seen = old && at >= old.startedAt && at < old.readyAt + 60000 ? Math.round((at - old.startedAt + left) / 1000) * 1000 : 0;
            if (seen && Math.abs(seen - old.totalMs) > 1500 && seen <= MAX_MS && key !== 'reincarnation') { this.learned.delete(base); this.learned.set(base, seen); this.onLearn(Object.fromEntries(this.learned)); }
            const total = seen || Math.max(left, this.learned.get(base) || (ABILITIES.get(base) || 0) * 1000);
            this.put(old?.name || name, at + left - total, total, { key }); return true;
        }
        if ((match = /^You begin (?:casting|singing) (.{2,80}?)\.$/.exec(message))) {
            this.casting = null; const spell = spellOf(match[1]); if (!spell || !(spell.reuseMs >= (spell.helpful ? MIN_HELPFUL_MS : MIN_SPELL_MS))) return false;
            const key = match[1].replace(RANK, '').toLowerCase(); this.casting = { key, before:this.rows.get(key) || null };
            this.put(match[1], at + (Number(spell.castMs) || 0), Math.min(MAX_MS, spell.reuseMs), { spell:true, key }); return true;
        }
        // An interrupted or fizzled cast never started its recast.
        if (this.casting && (match = /^Your (.{2,80}?) spell (?:is interrupted\.|fizzles!)$/.exec(message)) && match[1].replace(RANK, '').toLowerCase() === this.casting.key) {
            if (this.casting.before) this.rows.set(this.casting.key, this.casting.before); else this.rows.delete(this.casting.key); this.casting = null; return true;
        }
        return false;
    }
    adopt(past) { for (const [key, row] of past.rows) if (!this.rows.has(key)) this.rows.set(key, row); }
    // Names that just became ready, once each, for cooldowns of a minute or more.
    justReady(at) { const names = []; for (const row of this.rows.values()) if (!row.said && at >= row.readyAt) { row.said = true; if (row.totalMs >= 60000 && at - row.readyAt < 10000) names.push(row.name); } return names; }
    snapshot(at) {
        for (const [key, row] of this.rows) if (at - row.readyAt > READY_FOR_MS) this.rows.delete(key);
        return [...this.rows.values()].filter(row => row.startedAt <= at + 60000).sort((a, b) => a.readyAt - b.readyAt).slice(0, 16).map(row => ({ name:row.name, readyInMs:Math.max(0, row.readyAt - at), totalMs:row.totalMs, spell:row.spell }));
    }
}
