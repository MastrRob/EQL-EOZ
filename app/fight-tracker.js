// Current-fight summary for the XENEON board and the NPC overlay focus.
// Knows your charmed pet from the log ("<mob> has been charmed.", "<pet> told
// you, '… Master.'") so the pet is never reported as the thing you are
// fighting, and splits damage per second into You · Pet · Total.
// Charmed pets often share a name with the mobs they fight ("a drolvarg
// guardian" attacking "a drolvarg guardian"), so the target is taken from
// the direction of each hit, never from the name alone.
const QUIET_MS = 10000;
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
        this.lastCast = null;     // { name, at }
        this.sequence = 0;        // increments when the fight target changes
        this.character = '';
    }

    setCharacter(name) { this.character = key(name); }
    isYou(name) { const value = key(name); return value === 'you' || Boolean(this.character && value === this.character); }
    isPet(name) { return Boolean(this.pet && key(name) === key(this.pet.name)); }
    petName() { return this.pet?.name || ''; }

    // Raw log text: charm start/stop and pet speech.
    consumeText(line, at = this.now()) {
        const message = String(line || '').replace(STAMP, '').replace(/\r$/, '').slice(0, 600);
        let match;
        if ((match = /^You begin casting (.+?)\.$/.exec(message))) { this.lastCast = { name:match[1], at }; return false; }
        if ((match = /^(.+?) has been charmed\.$/i.exec(message))) {
            const spell = this.lastCast && at - this.lastCast.at < 20000 ? this.lastCast.name : '';
            this.pet = { name:text(match[1], 80), spell, at };
            if (this.fight && key(this.fight.target) === key(match[1])) this.endFight();
            return true;
        }
        if ((match = /^Your (.+?) spell has worn off of (.+?)\.$/.exec(message)) && this.isPet(match[2])) {
            const spell = key(match[1]);
            if ((this.pet.spell && key(this.pet.spell) === spell) || (!this.pet.spell && CHARM_SPELL.test(spell))) { this.pet = null; return true; }
            return false;
        }
        if ((match = /^(.+?) (?:told|tells) you, '(.*)'$/.exec(message)) && /\bMaster\b/.test(match[2])) {
            // Only a charmed or summoned pet calls you Master.
            if (!this.pet || key(this.pet.name) !== key(match[1])) this.pet = { name:text(match[1], 80), spell:this.pet?.spell || '', at };
            const attack = /^Attacking (.+?),? Master\.?$/i.exec(match[2]);
            if (attack) this.hit(attack[1], 'pet', 0, at);
            return true;
        }
        if (/^You have been slain by |^You have entered /.test(message)) { this.pet = /^You have entered /.test(message) ? null : this.pet; this.endFight(); return true; }
        return false;
    }

    // Parser events: your damage, the pet's damage, and hits on you or the pet.
    consumeEvent(event, at = this.now()) {
        if (!event || typeof event !== 'object') return false;
        if (event.type === 'damage' && event.victim && !this.isYou(event.victim)) return this.hit(event.victim, 'you', event.amount, at);
        if (event.type === 'taken' && event.attackerKnown !== false && event.attacker) return this.hit(event.attacker, 'none', 0, at);
        if (event.type === 'combatant-damage' && this.pet) {
            if (this.isPet(event.actor) && event.actorKnown !== false && event.target && !this.isYou(event.target)) return this.hit(event.target, 'pet', event.amount, at);
            if (this.isPet(event.target) && event.actorKnown !== false && event.actor && !this.isYou(event.actor)) return this.hit(event.actor, 'none', 0, at);
        }
        if (event.type === 'kill' && this.fight && key(event.victim) === key(this.fight.target)) { this.fight.lastAt = at; this.fight.ended = true; return true; }
        if (event.type === 'zone') { this.pet = null; this.endFight(); return true; }
        return false;
    }

    hit(target, who, amount, at) {
        target = text(String(target).trim(), 120);
        if (!target) return false;
        let fight = this.fight;
        if (!fight || fight.ended || at - fight.lastAt > QUIET_MS) fight = this.fight = { target:'', startedAt:at, lastAt:at, you:0, pet:0 };
        // Your own hits and your pet's hits decide the target; incoming hits only
        // name it while nothing better is known.
        // Your own target wins; the pet's target is used once you have not hit
        // anything for a few seconds (pet tanking an add while you nuke).
        const lead = who === 'you' || (who === 'pet' && at - (fight.youAt ?? -Infinity) > 6000) || !fight.target;
        if (lead && key(fight.target) !== key(target)) { this.sequence += 1; fight.target = target; }
        if (who === 'you') fight.youAt = at;
        if (who === 'you') fight.you += finite(amount);
        if (who === 'pet') fight.pet += finite(amount);
        fight.lastAt = Math.max(fight.lastAt, at);
        return true;
    }

    endFight() { if (this.fight) this.fight.ended = true; }

    // The mob to focus in the NPC overlay, or '' when not fighting.
    target(at = this.now()) {
        const fight = this.fight;
        return fight && !fight.ended && at - fight.lastAt <= QUIET_MS ? fight.target : '';
    }

    snapshot(at = this.now()) {
        const fight = this.fight;
        const active = Boolean(fight && fight.target && !fight.ended && at - fight.lastAt <= QUIET_MS);
        const recent = Boolean(fight && fight.target && at - fight.lastAt <= 30000);
        const seconds = fight ? Math.max(1, (fight.lastAt - fight.startedAt) / 1000) : 0;
        return {
            pet:this.pet ? text(this.pet.name, 80) : '',
            fight:recent ? { target:text(fight.target), active, seconds:Math.round(seconds),
                you:Math.round(fight.you), pet:Math.round(fight.pet),
                youDps:Math.round(fight.you / seconds), petDps:Math.round(fight.pet / seconds), totalDps:Math.round((fight.you + fight.pet) / seconds) } : null
        };
    }
}
