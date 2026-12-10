// Automatic spell timers. Reads live log lines and keeps three bounded lists:
//   harmful – detrimental spells that landed on you
//   buffs   – beneficial spells on you
//   mine    – your spells on other targets (mez, slow, tash, DoTs, charm)
// Durations come from the EQL wiki catalog (see spell-catalog-core.js) and
// from what this PC has actually observed, whichever is longer. A "worn off"
// line always ends a timer early. Nothing here sends input to the game.
import { buildSpellIndex, durationAt, foldMessage, baseSpellName } from './spell-catalog-core.js';

const MAX_EFFECTS = 40;
const CAST_WINDOW_MS = 15000;
const MAX_LEARNED = 600;
const SETTINGS_KEY = 'eye-of-zomm-spell-timers-v1';
const LEARNED_KEY = 'eye-of-zomm-spell-learned-v1';
const STAMP = /^\[[^\]]+\]\s*/;
const DEFAULT_SETTINGS = { enabled:true, announceHarmful:true, buffReminderSeconds:60, level:0 };
const text = (value, limit = 160) => String(value ?? '').slice(0, limit);

export function normalizeSpellSettings(raw = {}) {
    return {
        enabled:raw.enabled !== false, announceHarmful:raw.announceHarmful !== false,
        buffReminderSeconds:[0, 30, 60, 120].includes(Number(raw.buffReminderSeconds)) ? Number(raw.buffReminderSeconds) : 60,
        level:Math.max(0, Math.min(125, Math.round(Number(raw.level) || 0)))
    };
}

export class SpellTracker {
    constructor({ now = Date.now, storage = null } = {}) {
        this.now = now; this.storage = storage;
        this.index = buildSpellIndex([]); this.catalogInfo = { count:0, fetchedAt:0 };
        this.effects = new Map(); this.myCasts = []; this.otherCasts = []; this.cues = [];
        this.loggedLevel = 0; this.sequence = 0;
        // Landing times outlive the displayed timer, so a too-short wiki
        // duration can still be corrected when the real wear-off line arrives.
        this.landings = new Map();
        this.settings = normalizeSpellSettings(this.read(SETTINGS_KEY) || DEFAULT_SETTINGS);
        const learned = this.read(LEARNED_KEY);
        this.learned = new Map(Object.entries(learned && typeof learned === 'object' ? learned : {}).filter(([, ms]) => Number.isFinite(ms) && ms > 0 && ms < 4 * 3600000).slice(0, MAX_LEARNED));
    }

    read(key) { try { const raw = this.storage?.getItem(key); return raw && raw.length < 200000 ? JSON.parse(raw) : null; } catch { return null; } }
    write(key, value) { try { this.storage?.setItem(key, JSON.stringify(value)); } catch { /* Storage limits never stop parsing. */ } }

    setCatalog(spells = [], info = {}) {
        this.index = buildSpellIndex(Array.isArray(spells) ? spells : []);
        this.catalogInfo = { count:this.index.size, fetchedAt:Number(info.fetchedAt) || 0 };
    }
    setSettings(value = {}) { this.settings = normalizeSpellSettings({ ...this.settings, ...value }); this.write(SETTINGS_KEY, this.settings); if (!this.settings.enabled) this.clear(); return this.settings; }
    level() { return this.settings.level || this.loggedLevel || 0; }
    clear(groups = ['harmful', 'buffs', 'mine']) { for (const [key, effect] of this.effects) if (groups.includes(effect.group)) this.effects.delete(key); }

    // Longest of: the wiki value at this caster level, and the longest this
    // spell has actually lasted here (wiki pages are sometimes too short).
    duration(spell, mine) {
        const wiki = durationAt(spell.duration, mine ? this.level() : 0);
        return Math.max(wiki, this.learned.get(spell.name.toLowerCase()) || 0);
    }
    learn(effect, at) {
        const observed = at - effect.startedAt;
        if (observed < 3000 || observed > 4 * 3600000) return;
        const key = (effect.spell || effect.name).toLowerCase();
        if (observed <= (this.learned.get(key) || 0)) return;
        this.learned.set(key, observed);
        if (this.learned.size > MAX_LEARNED) this.learned.delete(this.learned.keys().next().value);
        this.write(LEARNED_KEY, Object.fromEntries(this.learned));
    }

    recentCast(list, candidates, at) {
        const names = new Set(candidates.map(spell => spell.name.toLowerCase()));
        for (let index = list.length - 1; index >= 0; index -= 1) {
            const cast = list[index];
            if (at - cast.at > CAST_WINDOW_MS) break;
            if (names.has(cast.name.toLowerCase()) || names.has(cast.base.toLowerCase())) return candidates.find(spell => spell.name.toLowerCase() === cast.name.toLowerCase() || spell.name.toLowerCase() === cast.base.toLowerCase());
        }
        return null;
    }

    put(effect) {
        this.effects.delete(effect.key);
        this.effects.set(effect.key, effect);
        if (!effect.ambiguous) { this.landings.delete(effect.key); this.landings.set(effect.key, { spell:effect.spell || effect.name, startedAt:effect.startedAt }); }
        while (this.landings.size > 300) this.landings.delete(this.landings.keys().next().value);
        while (this.effects.size > MAX_EFFECTS) this.effects.delete(this.effects.keys().next().value);
    }
    cue(textValue, priority, at) {
        this.cues.push({ id:`spell-${at}-${this.sequence += 1}`, kind:'spell', action:'speak', text:text(textValue, 200), priority, volume:priority === 'normal' ? 80 : 100, at });
        if (this.cues.length > 20) this.cues.splice(0, this.cues.length - 20);
    }
    drainCues() { const cues = this.cues; this.cues = []; return cues; }

    consume(line, at = this.now()) {
        if (!this.settings.enabled) return false;
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, '').slice(0, 600);
        if (!message) return false;
        let match;
        if ((match = /^Welcome to level (\d+)!?$/i.exec(message)) || (match = /You have gained a level! Welcome to level (\d+)!/i.exec(message))) { this.loggedLevel = Number(match[1]); return true; }
        if ((match = /^You begin casting (.+?)\.$/.exec(message))) { this.myCasts.push({ name:match[1], base:baseSpellName(match[1]), at }); this.myCasts = this.myCasts.slice(-6); return true; }
        if ((match = /^(.+?) begins casting (.+?)\.$/.exec(message))) { this.otherCasts.push({ caster:match[1], name:match[2], base:baseSpellName(match[2]), at }); this.otherCasts = this.otherCasts.slice(-12); return false; }
        if ((match = /^Your (.+?) spell has worn off of (.+?)\.$/.exec(message))) return this.endMine(match[1], match[2], at);
        if (/^You have been slain by /.test(message)) { this.clear(['harmful', 'buffs']); return true; }
        if (/^You have entered /.test(message)) { this.clear(['mine']); return true; }
        if (!this.index.size) return false;
        const folded = foldMessage(message);
        const landed = this.index.byYou.get(folded);
        if (landed) return this.landOnYou(landed, folded, at);
        const faded = this.index.byWearOff.get(folded);
        if (faded) return this.fadeOnYou(faded, at);
        return this.landOnOther(message, folded, at);
    }

    landOnYou(candidates, folded, at) {
        const mine = this.recentCast(this.myCasts, candidates, at);
        const theirs = mine ? null : this.recentCast(this.otherCasts, candidates, at);
        const spell = mine || theirs || candidates[0];
        const names = [...new Set(candidates.map(item => item.name))];
        const ambiguous = !mine && !theirs && names.length > 1;
        const group = spell.harmful ? 'harmful' : 'buffs';
        const durationMs = this.duration(spell, Boolean(mine));
        if (!durationMs) return false;
        // Ambiguous messages share one slot so a re-cast refreshes, not duplicates.
        const key = ambiguous ? `you:msg:${folded}` : `you:${spell.name.toLowerCase()}`;
        this.put({ key, id:`effect-${at}-${this.sequence += 1}`, group, name:spell.name, target:'You', startedAt:at, endsAt:at + durationMs, durationMs,
            estimated:!mine, ambiguous, alternatives:ambiguous ? names.slice(0, 4) : [], reminded:false, message:folded });
        if (group === 'harmful' && this.settings.announceHarmful) this.cue(`${spell.name} on you`, 'high', at);
        return true;
    }

    fadeOnYou(candidates, at) {
        const names = new Set(candidates.map(spell => spell.name.toLowerCase()));
        const folds = new Set(candidates.map(spell => foldMessage(spell.castOnYou)));
        let ended = false;
        for (const [key, effect] of this.effects) {
            if (effect.target !== 'You') continue;
            if (names.has(effect.name.toLowerCase()) || folds.has(effect.message)) { this.effects.delete(key); ended = true; }
        }
        for (const [key, landing] of this.landings) {
            if (!key.startsWith('you:') || !names.has(landing.spell.toLowerCase())) continue;
            this.learn(landing, at); this.landings.delete(key);
        }
        return ended;
    }

    landOnOther(message, folded, at) {
        // Only check your own recent casts: their "cast on other" text tells
        // us the target, e.g. "a drolvarg guardian glances nervously about."
        for (let index = this.myCasts.length - 1; index >= 0; index -= 1) {
            const cast = this.myCasts[index];
            if (at - cast.at > CAST_WINDOW_MS) break;
            const spell = this.index.byName.get(cast.name.toLowerCase()) || this.index.byName.get(cast.base.toLowerCase());
            const suffix = spell && foldMessage(spell.castOnOther);
            if (!suffix || suffix.length < 6 || !folded.endsWith(suffix)) continue;
            const target = message.slice(0, Math.max(0, message.length - spell.castOnOther.length)).trim().replace(/[.!]+$/, '').trim() ||
                message.slice(0, message.toLowerCase().lastIndexOf(suffix.split(' ')[0])).trim();
            if (!target || target.length > 80 || /^you$/i.test(target)) continue;
            const durationMs = this.duration(spell, true);
            if (!durationMs) return false;
            this.put({ key:`mine:${baseSpellName(spell.name).toLowerCase()}:${target.toLowerCase()}`, id:`effect-${at}-${this.sequence += 1}`, group:'mine',
                name:cast.name, spell:spell.name, target, startedAt:at, endsAt:at + durationMs, durationMs, estimated:false, ambiguous:false, alternatives:[], reminded:true, message:'' });
            return true;
        }
        return false;
    }

    endMine(spellName, target, at) {
        const key = `mine:${baseSpellName(spellName).toLowerCase()}:${String(target).toLowerCase()}`;
        const landing = this.landings.get(key);
        if (landing) { this.learn(landing, at); this.landings.delete(key); }
        return this.effects.delete(key);
    }

    snapshot(at = this.now()) {
        const groups = { harmful:[], buffs:[], mine:[] };
        for (const [key, effect] of this.effects) {
            if (effect.endsAt <= at) { this.effects.delete(key); continue; }
            const remainingMs = effect.endsAt - at;
            const reminder = this.settings.buffReminderSeconds * 1000;
            if (effect.group === 'buffs' && reminder && !effect.reminded && remainingMs <= reminder && effect.durationMs > reminder * 2) {
                effect.reminded = true; this.cue(`${effect.name} fading`, 'normal', at);
            }
            groups[effect.group].push({ id:effect.id, name:text(effect.name, 80), target:text(effect.target, 80), remainingMs, durationMs:effect.durationMs,
                estimated:effect.estimated, ambiguous:effect.ambiguous, alternatives:effect.alternatives.map(name => text(name, 80)), fresh:at - effect.startedAt < 6000 });
        }
        for (const list of Object.values(groups)) list.sort((left, right) => left.remainingMs - right.remainingMs);
        return { enabled:this.settings.enabled, settings:{ ...this.settings }, level:this.level(), catalog:{ ...this.catalogInfo }, ...groups };
    }
}
