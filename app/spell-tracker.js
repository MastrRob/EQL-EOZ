// Automatic spell timers. Reads live log lines and keeps three bounded lists:
//   harmful – detrimental spells that landed on you
//   buffs   – beneficial spells on you
//   mine    – your spells on other targets (mez, slow, tash, DoTs, charm)
// Durations come from the EQL wiki catalog (see spell-catalog-core.js) and
// from what this PC has actually observed, whichever is longer. A "worn off"
// line always ends a timer early. Nothing here sends input to the game.
import { buildSpellIndex, durationAt, foldMessage, baseSpellName, similarity, squashName, stems } from './spell-catalog-core.js';
import { Cooldowns } from './cooldowns.js';
import { Immunities } from './immunity.js';
import { isBeneficial, spellAt, splitRank, durationTicksAt, durationRatePct, ticksAtRank, TICK_MS, PERMANENT_TICKS } from './spellbook-core.js';

const MAX_EFFECTS = 40;
const CAST_WINDOW_MS = 15000;
const MAX_LEARNED = 600;
const SETTINGS_KEY = 'eye-of-zomm-spell-timers-v1';
const LEARNED_KEY = 'eye-of-zomm-spell-learned-v1';
const IMMUNE_KEY = 'eye-of-zomm-immune-v1';
const COOLDOWN_KEY = 'eye-of-zomm-cooldowns-v1';
const MESSAGES_KEY = 'eye-of-zomm-spell-messages-v1';
const MAX_MESSAGES = 400;
const FUZZY_CAST_MS = 8000;
const FADE_LINE = /^(?:your|the) .*\b(?:fades?|leaves you|returns? to normal|departs?|falls? away|come into focus|wears? off)\.?$/i;
const STAMP = /^\[[^\]]+\]\s*/;
const OPEN_MS = 3 * 3600000;
// Mez and charm can sit on a mob with the same name as the one that just died.
const KEEP_ON_KILL = /mesmer|entranc|dazzl|enthrall|glamou?r|raptur|fascinat|mez|allure|charm|beguil|cajol|dictat|agacer|befriend|lull|pacify|calm/i;
// Kinds come from the game's spell file (desktop/game-spells.cjs spellKind).
// The wiki list has none, so there the name decides as before.
export const CONTROL_KINDS = new Set(['mez', 'charm', 'root', 'stun', 'fear', 'lull']);
const KEEP_KINDS = new Set(['mez', 'charm', 'lull']);
export function kindOf(spell, name = spell?.name || '') {
    if (spell?.kind) return spell.kind;
    if (/allure|charm|beguil|cajol|dictat|agacer|befriend/i.test(name)) return 'charm';
    if (/lull|pacify|calm/i.test(name)) return 'lull';
    if (KEEP_ON_KILL.test(name)) return 'mez';
    return spell && !spell.harmful ? 'buff' : 'debuff';
}
const stemKey = value => { const list = [...stems(value)].sort(); return list.length >= 2 ? list.join(' ') : ''; };       // "Permanent" buffs: shown as on, capped.
const QUICK_BUFF_MS = 30000;       // Legends Quick Buff casts with no "You begin casting" line.
// Lines that look like a spell landing on you or fading, for Check my log.
const SPELLISH = /^(?:you feel|you are (?!(?:no longer )?(?:hungry|thirsty|stunned|out of|too|not|now (?:a|the|in|on|sitting|standing)))|your (?!target|spell|.*\bspell\b|faction|location|corpse|inventory|pet\b)|you begin to (?!cast)|you have stopped|you stagger|you sense)/i;
const NOT_SPELL = /damage|points? of|experience|\bcoins?\b|platinum|loot|tells|says|told|auction|\bguild\b|skill|\bhit\b|\bmiss|slain|level|faction|\(|https?:/i;
const DEFAULT_SETTINGS = { enabled:true, announceHarmful:true, buffReminderSeconds:60, level:0, overlayHarmful:true, overlayBuffs:true, overlayMine:true, overlayCooldowns:true, announceReady:false, announceImmune:true, announceControl:true, overlayTanking:'auto' };
const text = (value, limit = 160) => String(value ?? '').slice(0, limit);

export function normalizeSpellSettings(raw = {}) {
    return {
        enabled:raw.enabled !== false, announceHarmful:raw.announceHarmful !== false,
        buffReminderSeconds:[0, 30, 60, 120].includes(Number(raw.buffReminderSeconds)) ? Number(raw.buffReminderSeconds) : 60,
        level:Math.max(0, Math.min(125, Math.round(Number(raw.level) || 0))),
        // Which groups also appear in the Triggers overlay (the board always has all three).
        overlayHarmful:raw.overlayHarmful !== false, overlayBuffs:raw.overlayBuffs !== false, overlayMine:raw.overlayMine !== false,
        overlayCooldowns:raw.overlayCooldowns !== false, announceReady:raw.announceReady === true, announceImmune:raw.announceImmune !== false,
        announceControl:raw.announceControl !== false, overlayTanking:['auto', 'always', 'off'].includes(raw.overlayTanking) ? raw.overlayTanking : 'auto'
    };
}

export class SpellTracker {
    constructor({ now = Date.now, storage = null } = {}) {
        this.now = now; this.storage = storage;
        this.index = buildSpellIndex([]); this.catalogInfo = { count:0, fetchedAt:0 };
        this.effects = new Map(); this.myCasts = []; this.otherCasts = []; this.mentions = []; this.cues = [];
        this.loggedLevel = 0; this.sequence = 0; this.quickBuffAt = -Infinity;
        // Landing times outlive the displayed timer, so a too-short wiki
        // duration can still be corrected when the real wear-off line arrives.
        this.landings = new Map(); this.disciplines = new Map(); this.cooldowns = new Cooldowns();
        // Game wording that differs from the wiki, learned on this PC:
        // folded log line → spell name, for landings and for wear-offs.
        const messages = this.read(MESSAGES_KEY) || {};
        const learnedMap = value => new Map(Object.entries(value && typeof value === 'object' ? value : {}).filter(([key, name]) => typeof name === 'string' && key.length < 300).slice(0, MAX_MESSAGES));
        this.messages = { you:learnedMap(messages.you), off:learnedMap(messages.off) };
        this.settings = normalizeSpellSettings(this.read(SETTINGS_KEY) || DEFAULT_SETTINGS);
        this.cooldowns = new Cooldowns({ learned:this.read(COOLDOWN_KEY) || {}, onLearn:value => this.write(COOLDOWN_KEY, value) });
        this.immune = new Immunities({ saved:this.read(IMMUNE_KEY) || [], onChange:rows => this.write(IMMUNE_KEY, rows) });
        const learned = this.read(LEARNED_KEY);
        this.learned = new Map(Object.entries(learned && typeof learned === 'object' ? learned : {}).filter(([, ms]) => Number.isFinite(ms) && ms > 0 && ms < 4 * 3600000).slice(0, MAX_LEARNED));
    }

    read(key) { try { const raw = this.storage?.getItem(key); return raw && raw.length < 200000 ? JSON.parse(raw) : null; } catch { return null; } }
    write(key, value) { try { this.storage?.setItem(key, JSON.stringify(value)); } catch { /* Storage limits never stop parsing. */ } }

    setCatalog(spells = [], info = {}) {
        this.index = buildSpellIndex(Array.isArray(spells) ? spells : []);
        // Same words, different glue ("resistant to cold" in game vs the
        // wiki's "resistant from cold"): matched when every word agrees.
        this.stemYou = new Map(); this.stemOff = new Map();
        for (const [map, source] of [[this.stemYou, this.index.byYou], [this.stemOff, this.index.byWearOff]]) {
            for (const list of source.values()) { const k = stemKey(list[0].castOnYou && source === this.index.byYou ? list[0].castOnYou : list[0].wearsOff); if (k && !map.has(k)) map.set(k, list); else if (k && map.get(k) !== list) map.set(k, null); }
        }
        this.catalogInfo = { count:this.index.size, fetchedAt:Number(info.fetchedAt) || 0, source:info.source === 'game' ? 'game' : 'wiki' };
    }
    setSettings(value = {}) { this.settings = normalizeSpellSettings({ ...this.settings, ...value }); this.write(SETTINGS_KEY, this.settings); if (!this.settings.enabled) this.clear(); return this.settings; }
    level() { return this.settings.level || this.loggedLevel || 0; }
    clear(groups = ['harmful', 'buffs', 'mine']) { for (const [key, effect] of this.effects) if (groups.includes(effect.group)) this.effects.delete(key); }

    // Longest of: the wiki value at this caster level, and the longest this
    // spell has actually lasted here (wiki pages are sometimes too short).
    // castName carries the rank ("Entrancing Lights III"). Game-file spells
    // use the game's duration formula at your level plus the exact per-rank
    // tick rule; wiki spells use the wiki time. The longest time seen in your
    // log wins either way.
    duration(spell, mine, castName = '') {
        const { base, rank } = splitRank(castName);
        const r = rank && base.toLowerCase() === spell.name.toLowerCase() ? rank : 0;
        const level = (mine && this.level()) || 65;
        const bookSpell = this.book?.get(spell.name.toLowerCase()) || null;
        let ms = 0;
        const formula = spell.duration?.formula !== undefined ? spell.duration : bookSpell && !spell.duration?.minMs ? { formula:bookSpell.durationFormula, ticks:bookSpell.durationTicks, rate:durationRatePct(bookSpell) } : null;
        if (formula) {
            const ticks = durationTicksAt(formula.formula, formula.ticks, level);
            if (ticks && ticks < PERMANENT_TICKS) ms = ticksAtRank(ticks, r, formula.rate ?? 10) * TICK_MS;
        } else {
            ms = durationAt(spell.duration, mine ? this.level() : 0);
            if (ms && r) ms = Math.round(ms * (1 + r * (bookSpell ? durationRatePct(bookSpell) : 10) / 100));
        }
        return Math.max(ms, this.learned.get(spell.name.toLowerCase()) || 0);
    }
    setBook(book) {
        const map = new Map();
        for (const spell of Object.values(book?.spells || {})) if (spell?.name) map.set(String(spell.name).toLowerCase(), spell);
        this.book = map.size ? map : null;
    }
    // Cast and recast of a spell you know, at the rank in its name.
    castTimes(name) { const { base, rank } = splitRank(name), spell = this.book?.get(base.toLowerCase()) || this.book?.get(String(name).toLowerCase()); return spell ? { ...spellAt(spell, { level:this.level() || 60, rank }), helpful:isBeneficial(spell) } : null; }
    spellNamed(name) { return this.index.byName.get(String(name || '').toLowerCase()) || this.index.bySquash?.get(squashName(name)) || null; }
    castSpell(cast) { return this.spellNamed(cast.name) || this.spellNamed(cast.base); }
    learn(effect, at) {
        const observed = at - effect.startedAt;
        if (observed < 3000 || observed > 4 * 3600000) return;
        const key = (effect.spell || effect.name).toLowerCase();
        if (observed <= (this.learned.get(key) || 0)) return;
        this.learned.set(key, observed);
        if (this.learned.size > MAX_LEARNED) this.learned.delete(this.learned.keys().next().value);
        this.write(LEARNED_KEY, Object.fromEntries(this.learned));
    }

    mention(name, at) { this.mentions.push({ name:String(name).trim().slice(0, 120), at }); this.mentions = this.mentions.slice(-12); }
    // A candidate a nearby line named (within 6 s before the landing).
    recentMention(candidates, at) {
        for (let index = this.mentions.length - 1; index >= 0; index -= 1) {
            const mention = this.mentions[index];
            if (at - mention.at > 6000) break;
            const found = candidates.find(spell => spell.name.toLowerCase() === mention.name.toLowerCase());
            if (found) return found;
        }
        return null;
    }
    // A DoT tick names the spell: fix an effect that was announced under another
    // spell with the same landing text, and give it that spell's duration.
    relabel(name, at) {
        const spell = this.spellNamed(name);
        if (!spell?.castOnYou) return false;
        const folded = foldMessage(spell.castOnYou);
        for (const [key, effect] of this.effects) {
            if (effect.target !== 'You' || effect.message !== folded || effect.name.toLowerCase() === spell.name.toLowerCase()) continue;
            const durationMs = this.duration(spell, false) || effect.durationMs;
            this.effects.delete(key);
            const landing = this.landings.get(key);
            if (landing) { this.landings.delete(key); landing.spell = spell.name; this.landings.set(`you:${spell.name.toLowerCase()}`, landing); }
            this.effects.set(`you:${spell.name.toLowerCase()}`, { ...effect, key:`you:${spell.name.toLowerCase()}`, name:spell.name, durationMs, endsAt:effect.startedAt + durationMs,
                ambiguous:false, alternatives:[], group:spell.harmful ? 'harmful' : 'buffs', kind:kindOf(spell), harmful:Boolean(spell.harmful) });
            return true;
        }
        return false;
    }

    recentCast(list, candidates, at) {
        const names = new Set(candidates.map(spell => spell.name.toLowerCase()));
        for (let index = list.length - 1; index >= 0; index -= 1) {
            const cast = list[index];
            if (at - cast.at > CAST_WINDOW_MS) break;
            if (names.has(cast.name.toLowerCase()) || names.has(cast.base.toLowerCase())) this.matchedCast = cast.name;
            if (names.has(cast.name.toLowerCase()) || names.has(cast.base.toLowerCase())) return candidates.find(spell => spell.name.toLowerCase() === cast.name.toLowerCase() || spell.name.toLowerCase() === cast.base.toLowerCase());
        }
        return null;
    }

    put(effect) {
        const spell = this.spellNamed(effect.spell || effect.name);
        effect.kind = kindOf(spell, effect.spell || effect.name); effect.harmful = Boolean(spell?.harmful);
        if (effect.kind === 'discipline' && effect.target === 'You') this.disciplines.set(effect.name, { name:effect.name, readyAt:effect.startedAt + (spell?.reuseSeconds || 0) * 1000 });
        while (this.disciplines.size > 12) this.disciplines.delete(this.disciplines.keys().next().value);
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
        this.cooldowns.consume(message, at, name => this.castTimes(name));
        const immune = this.immune.consume(message, at); if (immune && this.settings.announceImmune) this.cue(immune, 'high', at);
        let match;
        if ((match = /^Welcome to level (\d+)!?$/i.exec(message)) || (match = /You have gained a level! Welcome to level (\d+)!/i.exec(message))) { this.loggedLevel = Number(match[1]); return true; }
        if (/^You have (?:gained the ability|improved) \"?Class Reincarnation: /.test(message)) { this.loggedLevel = 1; return true; }
        if ((match = /^You begin casting (.+?)\.$/.exec(message))) { this.myCasts.push({ name:match[1], base:baseSpellName(match[1]), at }); this.myCasts = this.myCasts.slice(-6); return true; }
        if (/^You activate Quick Buff\.?$/i.test(message)) { this.quickBuffAt = at; return true; }
        // Lines that name the spell hitting you. Several spells print the same
        // landing text (Choking and Gasping Embrace both "You feel a shortness of
        // breath."), so these decide which one it was.
        if ((match = /^You have taken \d+ damage from (.+?) by .+?\.$/.exec(message))) { this.mention(match[1], at); return this.relabel(match[1], at); }
        if ((match = /^.+? hit you for \d+ points? of .+? by (.+?)\.$/.exec(message)) || (match = /^You resist .+?'s (.+?)!$/.exec(message))) { this.mention(match[1], at); return false; }
        if ((match = /^(.+?) begins casting (.+?)\.$/.exec(message))) { this.otherCasts.push({ caster:match[1], name:match[2], base:baseSpellName(match[2]), at }); this.otherCasts = this.otherCasts.slice(-12); return false; }
        if ((match = /^Your (.+?) spell has worn off of (.+?)\.$/.exec(message))) return this.endMine(match[1], match[2], at);
        // DoTs like Drifting Death often log no landing line, only their ticks.
        if ((match = /^(.+?) has taken \d+ damage from your (.+?)\.$/.exec(message))) return this.dotTick(match[1], match[2], at);
        if ((match = /^You have slain (.+?)!$/.exec(message)) || (match = /^(.+?) has been slain by .+!$/.exec(message))) return this.died(match[1]);
        // Dying clears everything on you. A kill by a DoT logs only "You died."
        if (/^You have been slain by |^You died\.$/.test(message)) { this.clear(['harmful', 'buffs']); return true; }
        if (/^You have entered /.test(message)) { this.clear(['mine']); return true; }
        if (!this.index.size) return false;
        const folded = foldMessage(message);
        const landed = this.index.byYou.get(folded) || this.learnedSpell(this.messages.you.get(folded));
        if (landed) return this.landOnYou(landed, folded, at);
        const faded = this.index.byWearOff.get(folded) || this.learnedSpell(this.messages.off.get(folded));
        if (faded) return this.fadeOnYou(faded, at);
        return this.landOnOther(message, folded, at) || this.fuzzyFade(message, folded, at) || this.fuzzyLand(message, folded, at) || this.stemMatch(message, folded, at);
    }

    learnedSpell(name) { const spell = name && this.index.byName.get(name.toLowerCase()); return spell ? [spell] : null; }
    remember(kind, folded, name) {
        const map = this.messages[kind];
        if (map.get(folded) === name) return;
        map.delete(folded); map.set(folded, name);
        while (map.size > MAX_MESSAGES) map.delete(map.keys().next().value);
        this.write(MESSAGES_KEY, { you:Object.fromEntries(this.messages.you), off:Object.fromEntries(this.messages.off) });
    }

    // You cast a spell and, within a few seconds, a "You…/Your…" line arrives
    // that is close to the wiki's wording but not identical (e.g. "resistant
    // to fire" vs the wiki's "resistant from fire"). Accept and remember it.
    fuzzyLand(message, folded, at) {
        if (!/^you(?:r)?\b/i.test(message) || FADE_LINE.test(message) || /\(\w+\)|damage|hit points|healed/i.test(message)) return false;
        for (let index = this.myCasts.length - 1; index >= 0; index -= 1) {
            const cast = this.myCasts[index];
            if (at - cast.at > FUZZY_CAST_MS) break;
            const spell = this.castSpell(cast);
            if (!spell?.castOnYou || similarity(message, spell.castOnYou) < 0.6) continue;
            this.remember('you', folded, spell.name);
            return this.landOnYou([spell], folded, at);
        }
        return false;
    }

    // A "…fades." line the wiki words differently: pick the active effect on
    // you whose wiki wear-off text or name shares the most words with it.
    fuzzyFade(message, folded, at) {
        if (!FADE_LINE.test(message)) return false;
        let best = null, score = 0;
        for (const effect of this.effects.values()) {
            if (effect.target !== 'You') continue;
            const spell = this.index.byName.get((effect.spell || effect.name).toLowerCase());
            const value = Math.max(similarity(message, spell?.wearsOff || ''), similarity(message.replace(FADE_LINE, ''), effect.name), similarity(message, effect.name));
            if (value > score) { score = value; best = spell; }
        }
        // Only a strong match is used and remembered; a wrong guess would stick.
        if (!best || score < 0.75) return false;
        this.remember('off', folded, best.name);
        return this.fadeOnYou([best], at);
    }

    stemMatch(message, folded, at) {
        if (!/^you(?:r)?\b/i.test(message) || /\(\w+\)|damage|hit points|healed/i.test(message)) return false;
        const k = stemKey(message);
        if (!k) return false;
        const off = FADE_LINE.test(message) ? this.stemOff?.get(k) : null;
        if (off) { this.remember('off', folded, off[0].name); return this.fadeOnYou(off, at); }
        const on = !FADE_LINE.test(message) ? this.stemYou?.get(k) : null;
        if (on) { this.remember('you', folded, on[0].name); return this.landOnYou(on, folded, at); }
        return false;
    }

    dotTick(target, spellName, at) {
        const spell = this.spellNamed(spellName) || this.spellNamed(baseSpellName(spellName));
        if (!spell || /^you$/i.test(target)) return false;
        const key = `mine:${baseSpellName(spell.name).toLowerCase()}:${target.toLowerCase()}`;
        if (this.effects.has(key)) return false;
        // Started at the cast when we saw it, otherwise at this first tick.
        const cast = [...this.myCasts].reverse().find(item => at - item.at <= CAST_WINDOW_MS && (this.castSpell(item) === spell));
        const startedAt = cast ? cast.at : at;
        const durationMs = this.duration(spell, true, cast?.name || spellName);
        if (!durationMs || startedAt + durationMs <= at) return false;
        this.put({ key, id:`effect-${at}-${this.sequence += 1}`, group:'mine', name:spellName, spell:spell.name, target, startedAt, endsAt:startedAt + durationMs, durationMs,
            estimated:!cast, ambiguous:false, alternatives:[], reminded:true, message:'' });
        return true;
    }

    died(target) {
        const name = String(target || '').toLowerCase();
        let changed = false;
        for (const [key, effect] of this.effects) {
            if (effect.group !== 'mine' || effect.target.toLowerCase() !== name || KEEP_KINDS.has(effect.kind || kindOf(null, effect.spell || effect.name))) continue;
            this.effects.delete(key); this.landings.delete(key); changed = true;
        }
        return changed;
    }

    landOnYou(candidates, folded, at) {
        this.matchedCast = '';
        const mine = this.recentCast(this.myCasts, candidates, at);
        const theirs = mine ? null : this.recentCast(this.otherCasts, candidates, at);
        // Quick Buff lands your own buffs without "You begin casting" lines.
        const quick = !mine && !theirs && at - this.quickBuffAt <= QUICK_BUFF_MS ? candidates.find(item => !item.harmful) : null;
        // A message an instant spell also uses is only trusted with a cast to back it.
        const named = !mine && !theirs ? this.recentMention(candidates, at) : null;
        if (!mine && !theirs && !quick && !named && this.index.instantYou?.has(folded)) return false;
        // With nothing naming it, a harmful effect on you is most likely a mob's
        // spell, not one of the player spells that print the same text.
        const guess = candidates.find(item => item.harmful && item.player === false) || candidates[0];
        const spell = mine || theirs || named || quick || guess;
        const names = [...new Set(candidates.map(item => item.name))];
        const ambiguous = !mine && !theirs && !named && !quick && names.length > 1;
        const group = spell.harmful ? 'harmful' : 'buffs';
        const known = this.duration(spell, Boolean(mine || quick), mine ? this.matchedCast : '');
        const open = !known && spell.open === true;
        const durationMs = known || (open ? OPEN_MS : 0);
        if (!durationMs) return false;
        // Ambiguous messages share one slot so a re-cast refreshes, not duplicates.
        const key = ambiguous ? `you:msg:${folded}` : `you:${spell.name.toLowerCase()}`;
        this.put({ key, id:`effect-${at}-${this.sequence += 1}`, group, name:spell.name, target:'You', startedAt:at, endsAt:at + durationMs, durationMs, open,
            estimated:!mine && !quick, ambiguous, alternatives:ambiguous ? names.slice(0, 4) : [], reminded:false, message:folded });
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
            const spell = this.castSpell(cast);
            const suffix = spell && foldMessage(spell.castOnOther);
            if (!suffix || suffix.length < 6 || !folded.endsWith(suffix)) continue;
            const target = message.slice(0, Math.max(0, message.length - spell.castOnOther.length)).trim().replace(/[.!]+$/, '').trim() ||
                message.slice(0, message.toLowerCase().lastIndexOf(suffix.split(' ')[0])).trim();
            if (!target || target.length > 80 || /^you$/i.test(target)) continue;
            const known = this.duration(spell, true, cast.name), open = !known && spell.open === true, durationMs = known || (open ? OPEN_MS : 0);
            if (!durationMs) return false;
            this.put({ key:`mine:${baseSpellName(spell.name).toLowerCase()}:${target.toLowerCase()}`, id:`effect-${at}-${this.sequence += 1}`, group:'mine',
                name:cast.name, spell:spell.name, target, startedAt:at, endsAt:at + durationMs, durationMs, open, estimated:false, ambiguous:false, alternatives:[], reminded:true, message:'' });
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

    // Is this line one the tracker knows (landing, fade, instant spell, or a
    // learned game wording)? Used by Check my log to list what is missing.
    knows(message) {
        const folded = foldMessage(String(message || '').replace(STAMP, ''));
        if (this.index.byYou.has(folded) || this.index.byWearOff.has(folded) || this.index.instantYou?.has(folded)) return true;
        return this.messages.you.has(folded) || this.messages.off.has(folded);
    }
    unrecognized(lines = [], limit = 30) {
        const counts = new Map();
        for (const line of lines) {
            const message = String(line || '').replace(STAMP, '').replace(/\r$/, '').trim();
            if (!message || message.length > 140 || !SPELLISH.test(message) || NOT_SPELL.test(message) || this.knows(message)) continue;
            const entry = counts.get(message) || { line:message, count:0 };
            entry.count += 1; counts.set(message, entry);
            if (counts.size > 2000) break;
        }
        return [...counts.values()].sort((a, b) => b.count - a.count || a.line.localeCompare(b.line)).slice(0, limit);
    }

    // Effects from before the app started: replay earlier log lines in a separate
    // tracker (so nothing is spoken or stored) and take over what is still running.
    prime(lines = [], at = this.now()) {
        if (!this.settings.enabled || !this.index.size) return 0;
        const past = new SpellTracker({ now:() => at });
        Object.assign(past, { index:this.index, stemYou:this.stemYou, stemOff:this.stemOff, book:this.book, loggedLevel:this.loggedLevel,
            learned:new Map(this.learned), messages:{ you:new Map(this.messages.you), off:new Map(this.messages.off) }, settings:{ ...this.settings } });
        for (const line of lines) {
            const when = Date.parse(String(line).slice(1, 25));
            if (Number.isFinite(when) && when <= at) past.consume(line, when);
        }
        let added = 0;
        for (const [key, effect] of past.effects) {
            if (effect.endsAt <= at || this.effects.has(key) || this.landings.has(key)) continue;
            this.put({ ...effect, reminded:effect.reminded || effect.endsAt - at <= this.settings.buffReminderSeconds * 1000 }); added += 1;
        }
        for (const [name, item] of past.disciplines) if (!this.disciplines.has(name)) this.disciplines.set(name, item);
        this.cooldowns.adopt(past.cooldowns); this.immune.adopt(past.immune.list());
        this.loggedLevel ||= past.loggedLevel; this.primed = true;
        return added;
    }

    snapshot(at = this.now()) {
        const groups = { harmful:[], buffs:[], mine:[] };
        for (const [key, effect] of this.effects) {
            if (effect.endsAt <= at) { this.effects.delete(key); continue; }
            const remainingMs = effect.endsAt - at;
            if (effect.open) { groups[effect.group].push({ id:effect.id, name:text(effect.name, 80), target:text(effect.target, 80), remainingMs:OPEN_MS * 2, durationMs:0, open:true, kind:effect.kind, harmful:effect.harmful,
                estimated:false, ambiguous:effect.ambiguous, alternatives:effect.alternatives.map(name => text(name, 80)), fresh:at - effect.startedAt < 6000 }); continue; }
            if (effect.group === 'mine' && effect.kind === 'mez' && this.settings.announceControl && !effect.warned && remainingMs <= 10000 && effect.durationMs >= 20000) {
                effect.warned = true; this.cue(`${baseSpellName(effect.name)} breaking on ${effect.target}`, 'high', at);
            }
            const reminder = this.settings.buffReminderSeconds * 1000;
            if (effect.group === 'buffs' && effect.kind !== 'song' && reminder && !effect.reminded && remainingMs <= reminder && effect.durationMs > reminder * 2) {
                effect.reminded = true; this.cue(`${effect.name} fading`, 'normal', at);
            }
            groups[effect.group].push({ id:effect.id, name:text(effect.name, 80), target:text(effect.target, 80), remainingMs, durationMs:effect.durationMs, kind:effect.kind, harmful:effect.harmful,
                estimated:effect.estimated, ambiguous:effect.ambiguous, alternatives:effect.alternatives.map(name => text(name, 80)), fresh:at - effect.startedAt < 6000 });
        }
        const ready = this.cooldowns.justReady(at); if (this.settings.announceReady) for (const name of ready) this.cue(`${name} ready`, 'normal', at);
        for (const list of Object.values(groups)) list.sort((left, right) => left.remainingMs - right.remainingMs);
        return { enabled:this.settings.enabled, settings:{ ...this.settings }, level:this.level(), catalog:{ ...this.catalogInfo }, primed:this.primed === true, cooldowns:this.cooldowns.snapshot(at),
            disciplines:[...this.disciplines.values()].filter(item => at - item.readyAt < 600000).map(item => ({ name:text(item.name, 80), readyInMs:Math.max(0, item.readyAt - at) })), ...groups };
    }
}
