// Current-fight summary for the XENEON board and the NPC overlay focus.
// Knows your charmed pet from the log ("<mob> has been charmed.", "<pet> told
// you, '… Master.'") so the pet is never reported as the thing you are
// fighting, and splits damage per second into You · Pet · Total.
// Charmed pets often share a name with the mobs they fight ("a drolvarg
// guardian" attacking "a drolvarg guardian"), so the target is taken from
// the direction of each hit, never from the name alone.
const QUIET_MS = 10000;
// The log often writes a mob's last blow (or your thorns answering it) just after its death.
const LAST_BLOW_MS = 2000;
// How long a finished fight stays on show for the Current target overlay.
const KEEP_MS = 120000;
// Only your swings and direct spells say what you are targeting. Damage
// shields hit whoever hits you, and DoTs keep ticking on the last mob.
const LEAD_KINDS = new Set(['melee', 'spell']);
// Hits that land on whoever is near you, not on your target: Legends cleave
// splash, ripostes against attackers, rampage and flurry spillover.
const SPLASH_SKILLS = new Set(['cleave', 'cleaves']);
const SPLASH_TEXT = /\((?:[^)]*\b)?(?:riposte|rampage|wild rampage)\b[^)]*\)\s*$/i;
const STAMP = /^\[[^\]]+\]\s*/;
const CHARM_SPELL = /charm|allure|beguil|cajol|dictat|agacer|befriend|karana|tunare|enslave|thrall|domination|compel/i;
const key = value => String(value || '').trim().toLowerCase();
const text = (value, limit = 120) => String(value ?? '').slice(0, limit);
const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export class FightTracker {
    constructor({ now = Date.now } = {}) {
        this.now = now;
        this.pet = null;          // { name, spell, at }
        this.fight = null;        // { target, startedAt, lastAt, you, pet }
        this.lostPet = null;      // { name, kind, reason:'broke'|'died', at }
        this.lastCast = null;     // { name, at }
        this.sequence = 0;        // increments when the fight target changes
        this.character = '';
    }

    setCharacter(name) {
        const next = key(name);
        // Another character's log: that pet and fight are not yours.
        if (this.character && next && next !== this.character) { this.pet = null; this.endFight(); }
        this.character = next;
    }
    isYou(name) { const value = key(name); return value === 'you' || Boolean(this.character && value === this.character); }
    isPet(name) { return Boolean(this.pet && key(name) === key(this.pet.name)); }
    petName() { return this.pet?.name || ''; }

    // Raw log text: charm start/stop and pet speech.
    consumeText(line, at = this.now()) {
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, '').slice(0, 600);
        let match;
        this.lastText = message;
        if ((match = /^You begin casting (.+?)\.$/.exec(message))) { this.lastCast = { name:match[1], at }; return false; }
        if ((match = /^(.+?) has been charmed\.$/i.exec(message))) {
            const spell = this.lastCast && at - this.lastCast.at < 20000 ? this.lastCast.name : '';
            this.pet = { name:text(match[1], 80), spell, at, kind:'charmed' }; this.lostPet = null;
            if (this.fight && key(this.fight.target) === key(match[1])) this.endFight();
            return true;
        }
        if ((match = /^Your (.+?) spell has worn off of (.+?)\.$/.exec(message)) && this.isPet(match[2])) {
            const spell = key(match[1]);
            if ((this.pet.spell && key(this.pet.spell) === spell) || (!this.pet.spell && CHARM_SPELL.test(spell))) { this.losePet('broke', at); return true; }
            return false;
        }
        if ((match = /^(.+?) (?:told|tells) you, '(.*)'$/.exec(message)) && /\bMaster\b/.test(match[2])) {
            // Only a charmed or summoned pet calls you Master.
            // Summoned pets have one made-up name (Xibarer); charmed mobs keep theirs.
            if (!this.pet || key(this.pet.name) !== key(match[1])) this.pet = { name:text(match[1], 80), spell:'', at, kind:/^[A-Z][a-z'`]+$/.test(match[1]) ? 'summoned' : 'charmed' };
            this.lostPet = null;
            const attack = /^Attacking (.+?),? Master\.?$/i.exec(match[2]);
            if (attack) this.hit(attack[1], 'pet', 0, at);
            return true;
        }
        // A summoned pet's name is its own. A charmed mob often shares its name with
        // the mobs around it, so only a differently named mob killing one counts.
        if (this.pet && (match = /^(.+?) has been slain by (.+?)!$/.exec(message)) && this.isPet(match[1]) &&
            (this.pet.kind !== 'charmed' || (/\s/.test(match[2]) && !this.isPet(match[2]) && !this.isYou(match[2])))) { this.losePet('died', at); return false; }
        // "You have entered an area where levitation is not allowed" is a rule notice, not a zone.
        if (/^You have entered an? area where\b/i.test(message)) return false;
        if (/^You have been slain by |^You died\.$|^You have entered /.test(message)) { if (/^You have entered /.test(message)) { this.pet = null; this.lostPet = null; } this.endFight(); return true; }
        return false;
    }

    // Lines from before the app started (or read late) say who your pet is, but
    // are never counted as a fight. Without this, starting the app while a mob
    // is already charmed showed no pet damage until the next charm.
    learnPet(line, at = this.now()) {
        const { fight, sequence, lastText } = this;
        this.fight = null;
        try { return this.consumeText(line, at); }
        finally { Object.assign(this, { fight, sequence, lastText }); }
    }

    // Parser events: your damage, the pet's damage, and hits on you or the pet.
    consumeEvent(event, at = this.now()) {
        if (!event || typeof event !== 'object') return false;
        if (event.type === 'damage' && event.victim && !this.isYou(event.victim)) {
            const splash = SPLASH_SKILLS.has(String(event.skill || '').toLowerCase()) || SPLASH_TEXT.test(this.lastText || '');
            return this.hit(event.victim, LEAD_KINDS.has(event.kind) && !splash ? 'you' : 'you-passive', event.amount, at);
        }
        // Being hit keeps a fight going, but not a damage-over-time tick: a long
        // DoT (Rabies) would otherwise hold a fight open for minutes. Your
        // charmed pet is never the fight, even if an old DoT of its still ticks.
        if (event.type === 'taken' && event.attackerKnown !== false && event.attacker && event.kind !== 'dot' && !this.isPet(event.attacker)) return this.hit(event.attacker, 'none', 0, at);
        // Warders and other pets named after you ("Tester`s warder").
        const owned = event.type === 'combatant-damage' && event.actorKnown !== false && this.character ? /^(.+?)[`'’]s? (?:warder|pet|familiar)$/i.exec(event.actor || '') : null;
        if (owned && this.isYou(owned[1]) && !this.isPet(event.actor)) { this.pet = { name:text(event.actor, 80), spell:'', at, kind:'summoned' }; this.lostPet = null; }
        if (event.type === 'combatant-damage' && this.pet) {
            if (this.isPet(event.actor) && event.actorKnown !== false && event.target && !this.isYou(event.target)) return this.hit(event.target, 'pet', event.amount, at);
            if (this.isPet(event.target) && event.actorKnown !== false && event.actor && !this.isYou(event.actor)) return this.hit(event.actor, 'none', 0, at);
        }
        if (event.type === 'kill' && this.fight && key(event.victim) === key(this.fight.target)) { this.fight.lastAt = at; this.fight.ended = true; return true; }
        if (event.type === 'zone') { this.pet = null; this.lostPet = null; this.endFight(); return true; }
        return false;
    }

    hit(target, who, amount, at) {
        target = text(String(target).trim(), 120);
        if (!target) return false;
        let fight = this.fight;
        if (fight?.ended && who !== 'you' && at - fight.lastAt <= LAST_BLOW_MS && key(fight.target) === key(target)) return false;
        if (!fight || fight.ended || at - fight.lastAt > QUIET_MS) fight = this.fight = { target:'', startedAt:at, lastAt:at, you:0, pet:0 };
        // Your own hits and your pet's hits decide the target; incoming hits only
        // name it while nothing better is known.
        // Your own target always wins. Your pet's target, your DoTs, damage
        // shield hits and mobs hitting you only name the fight until you swing
        // or cast at something yourself.
        const lead = who === 'you' || (!fight.target && !fight.youAt);
        if (lead && key(fight.target) !== key(target)) { this.sequence += 1; fight.target = target; }
        if (who === 'you') fight.youAt = at;
        if (who === 'you' || who === 'you-passive') fight.you += finite(amount);
        if (who === 'pet') { fight.pet += finite(amount); if (finite(amount) > 0) { fight.petFrom ??= at; fight.petTo = Math.max(fight.petTo || 0, at); } }
        // DPS is measured from the first to the last damage you or your pet did,
        // not from the first hit you took or the last swing that missed.
        if (who !== 'none' && finite(amount) > 0) { fight.damageFrom ??= at; fight.damageTo = Math.max(fight.damageTo || 0, at); }
        fight.lastAt = Math.max(fight.lastAt, at);
        return true;
    }

    losePet(reason, at) { this.lostPet = { name:this.pet.name, kind:this.pet.kind, reason, at }; this.pet = null; }

    endFight() { if (this.fight) this.fight.ended = true; }

    // The mob to focus in the NPC overlay, or '' when not fighting.
    target(at = this.now()) {
        const fight = this.fight;
        return fight && !fight.ended && at - fight.lastAt <= QUIET_MS ? fight.target : '';
    }

    snapshot(at = this.now()) {
        const fight = this.fight;
        const active = Boolean(fight && fight.target && !fight.ended && at - fight.lastAt <= QUIET_MS);
        const since = fight?.target ? at - fight.lastAt : Infinity, recent = since <= 30000;
        // A pet often joins seconds after your first hit, so its share of the whole fight reads low. This is what it
        // does once it is in, given only when it came late enough to matter.
        const late = fight?.pet > 0 ? fight.petFrom - (fight.damageFrom ?? fight.petFrom) : 0, petSeconds = fight?.pet > 0 ? (fight.petTo - fight.petFrom) / 1000 : 0;
        const seconds = fight ? Math.max(1, ((fight.damageTo ?? fight.lastAt) - (fight.damageFrom ?? fight.startedAt)) / 1000) : 0;
        return {
            pet:this.pet ? text(this.pet.name, 80) : '',
            petState:this.pet ? { name:text(this.pet.name, 80), kind:this.pet.kind, status:'active', forMs:Math.max(0, at - this.pet.at) }
                : this.lostPet && at - this.lostPet.at <= 45000 ? { name:text(this.lostPet.name, 80), kind:this.lostPet.kind, status:this.lostPet.reason, forMs:Math.max(0, at - this.lostPet.at) } : null,
            last:fight?.target && fight.you + fight.pet > 0 ? { target:text(fight.target), totalDps:Math.round((fight.you + fight.pet) / seconds) } : null,
            fight:since <= KEEP_MS ? { target:text(fight.target), active, ...(recent ? {} : { kept:true }), seconds:Math.round(seconds),
                you:Math.round(fight.you), pet:Math.round(fight.pet),
                youDps:Math.round(fight.you / seconds), petDps:Math.round(fight.pet / seconds), totalDps:Math.round((fight.you + fight.pet) / seconds),
                ...(late >= 2000 && petSeconds >= 4 ? { petOwnDps:Math.round(fight.pet / petSeconds), petLate:Math.round(late / 1000) } : {}) } : null
        };
    }
}
