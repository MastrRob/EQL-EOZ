// The combat sections shown by the Triggers overlay and the alert board. Both
// draw the same grouping, and a section only exists while it has something to
// show, so the screens follow whatever classes you are playing.
const CONTROL = new Set(['mez', 'charm', 'root', 'stun', 'fear', 'lull']);
const KIND_WORD = { slow:'slow', snare:'snare', root:'root', stun:'stun', fear:'fear', lull:'calmed', charm:'charm', debuff:'', dot:'', mez:'' };
const key = value => String(value || '').trim().toLowerCase();
const number = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
export const LOW_MS = 10000;

export function clock(milliseconds) {
    const total = Math.ceil(number(milliseconds) / 1000), hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = String(total % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}
function live(list, elapsed) {
    return (Array.isArray(list) ? list : []).map(effect => ({ ...effect, left:effect.open ? Infinity : number(effect.remainingMs) - elapsed })).filter(effect => effect.left > 0).sort((a, b) => a.left - b.left);
}
function row(effect, { name = effect.name, note = '', tone = 'mine' } = {}) {
    const open = effect.left === Infinity, low = !open && effect.left <= LOW_MS;
    return { id:effect.id || '', name, note, tone:low && tone !== 'song' ? 'low' : tone, fresh:effect.fresh === true,
        value:open ? 'on' : `${effect.estimated || effect.ambiguous ? '~' : ''}${clock(effect.left)}`,
        fill:open ? 100 : number(effect.durationMs) ? Math.min(100, effect.left / number(effect.durationMs) * 100) : 0,
        title:effect.ambiguous && effect.alternatives?.length ? `One of: ${effect.alternatives.join(', ')}` : effect.name };
}

// Your own "Charm: <pet>" count-up trigger says what the pet bar already shows, so
// it is not drawn while the bar is up. The trigger itself keeps working.
export function isPetTimer(timer, pet) {
    return Boolean(timer?.countUp && pet?.status === 'active' && pet.name && /charm|pet/i.test(String(timer.label || '')) && key(timer.label).includes(key(pet.name)));
}

export function petBar(state, elapsed = 0, charm = null) {
    if (!state?.name) return null;
    const kind = state.kind === 'summoned' ? 'Summoned pet' : 'Charmed pet';
    if (state.status === 'active') {
        const left = charm && charm.left !== Infinity ? ` · up to ${clock(charm.left)} left` : '';
        return { lost:false, name:state.name, note:kind + left, value:clock(number(state.forMs) + elapsed), title:'Time since it became your pet' };
    }
    if (number(state.forMs) + elapsed > 45000) return null;
    return { lost:true, name:state.status === 'broke' ? 'Charm broke!' : 'Your pet died', note:state.name, value:`${Math.floor((number(state.forMs) + elapsed) / 1000)}s ago`, title:'' };
}

export function combatSections({ spells, fight, defense } = {}, elapsed = 0) {
    const settings = spells?.settings || {}, on = spells && spells.enabled !== false;
    const sections = [], add = (id, title, rows, side = '') => { if (rows.length) sections.push({ id, title, side, rows }); };
    const pet = fight?.petState || null, petName = pet?.status === 'active' ? key(pet.name) : '';
    const mine = on && settings.overlayMine !== false ? live(spells.mine, elapsed) : [], buffs = on ? live(spells.buffs, elapsed) : [];
    const charm = petName ? mine.find(effect => effect.kind === 'charm' && key(effect.target) === petName) : null;

    if (on && settings.overlayHarmful !== false) add('harmful', 'Harmful on you', live(spells.harmful, elapsed).map(effect => row(effect, { tone:'harmful' })));
    add('control', 'Crowd control', mine.filter(effect => CONTROL.has(effect.kind) && effect !== charm)
        .map(effect => row(effect, { name:effect.target, note:[effect.name, KIND_WORD[effect.kind]].filter(Boolean).join(' · ') })));

    // What you are fighting comes first; other mobs name themselves on the row.
    const target = key(fight?.fight?.target);
    const hostile = mine.filter(effect => !CONTROL.has(effect.kind) && !['buff', 'heal', 'song', 'pet', 'discipline'].includes(effect.kind));
    hostile.sort((a, b) => (key(b.target) === target) - (key(a.target) === target) || a.left - b.left);
    const targets = [...new Set(hostile.map(effect => key(effect.target)))];
    const shared = targets.length === 1 ? hostile[0].target : hostile.find(effect => key(effect.target) === target)?.target || '';
    add('debuffs', 'Damage and debuffs', hostile.map(effect => row(effect, { note:[KIND_WORD[effect.kind] || '', key(effect.target) === key(shared) ? '' : `→ ${effect.target}`].filter(Boolean).join(' ') })), shared);

    const heals = [...buffs.filter(effect => effect.kind === 'heal').map(effect => ({ effect, who:'on you' })), ...mine.filter(effect => effect.kind === 'heal').map(effect => ({ effect, who:`on ${effect.target}` }))];
    add('healing', 'Healing', heals.sort((a, b) => a.effect.left - b.effect.left).map(({ effect, who }) => row(effect, { note:who, tone:'heal' })));
    add('songs', 'Songs', buffs.filter(effect => effect.kind === 'song').map(effect => row(effect, { tone:'song' })));

    const active = buffs.filter(effect => effect.kind === 'discipline');
    const ready = (on && Array.isArray(spells.disciplines) ? spells.disciplines : []).filter(item => !active.some(effect => effect.name === item.name)).map(item => {
        const left = number(item.readyInMs) - elapsed;
        return { id:'', name:item.name.replace(/ Discipline$/, ''), note:left > 0 ? 'ready in' : '', tone:left > 0 ? 'wait' : 'heal', value:left > 0 ? clock(left) : 'ready', fill:left > 0 ? 0 : 100, title:item.name };
    });
    add('disciplines', 'Disciplines', [...active.map(effect => row(effect, { name:effect.name.replace(/ Discipline$/, ''), note:'active', tone:'discipline' })), ...ready]);

    // Abilities and long recasts, soonest first. A discipline already has its own row above.
    const timed = new Set((spells?.disciplines || []).map(item => key(item.name)));
    if (on && settings.overlayCooldowns !== false) add('cooldowns', 'Cooldowns', (Array.isArray(spells.cooldowns) ? spells.cooldowns : []).filter(item => !timed.has(key(item.name))).map(item => {
        const left = number(item.readyInMs) - elapsed, total = number(item.totalMs);
        return { id:'', name:item.name, note:'', tone:left > 0 ? 'wait' : 'heal', value:left > 0 ? `${item.spell ? '~' : ''}${clock(left)}` : 'ready', fill:left > 0 && total ? Math.max(0, Math.min(100, 100 - left / total * 100)) : 100, title:left > 0 ? `${item.name}: ready in ${clock(left)}` : `${item.name} is ready` };
    }));

    const others = mine.filter(effect => ['buff', 'song'].includes(effect.kind) || (effect.kind === 'pet'));
    const long = buffs.filter(effect => !['heal', 'song', 'discipline'].includes(effect.kind));
    return {
        pet:petBar(pet, elapsed, charm), sections,
        buffs:{ count:long.length, rows:long.map(effect => row(effect, { tone:'heal' })), shown:on && settings.overlayBuffs !== false, known:Boolean(on && (spells.primed || buffs.length)) },
        others:others.map(effect => row(effect, { note:`→ ${effect.target}`, tone:'heal' })),
        tanking:tanking(defense, { mode:settings.overlayTanking || 'auto', hasPet:Boolean(petName) })
    };
}

// With a pet out the pet takes the hits, so by default this waits until you do.
export function tanking(defense, { mode = 'auto', hasPet = false } = {}) {
    if (!defense || mode === 'off' || !number(defense.swings)) return null;
    if (mode !== 'always' && (hasPet || number(defense.swings) < 5)) return null;
    return { stance:defense.stance || '', rows:[['Damage taken', `${number(defense.takenPerSecond).toLocaleString()} per second`], ['Mobs missed you', `${number(defense.missedPercent)}%`],
        ['Dodge, parry, block, riposte', `${number(defense.avoidedPercent)}%`]] };
}
export function classLabel(classes) {
    const list = Array.isArray(classes?.classes) ? classes.classes : [];
    return list.length ? list.join(' · ') + (classes.complete ? '' : ' · ?') : 'Set classes';
}
