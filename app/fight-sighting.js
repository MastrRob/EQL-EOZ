// The mobs a combat log line names, for watch list alerts without tracking. Chat never counts.
const STAMP = /^\[[^\]]+\]\s*/, CHAT = /^(?:.{1,60}? (?:tells?|says?|shouts?|auctions?|told|say to your) ?|You (?:say|tell|told|shout|auction))/;
const VERB = '(?:hits?|slash(?:es)?|crush(?:es)?|pierces?|punch(?:es)?|kicks?|bash(?:es)?|bites?|claws?|gores?|stings?|mauls?|smash(?:es)?|slices?|strikes?|backstabs?|slams?|shoots?|sweeps?|rends?|burns?|reaves?|frenz(?:y|ies) on)';
const HIT = new RegExp(`^(.{1,80}?) ${VERB} (.{1,80}?) for \\d+ points? of `), MISS = new RegExp(`^(.{1,80}?) (?:tries|try) to ${VERB} (.{1,80}?), but `);
const clean = name => String(name || '').replace(/ - a rare creature -?\s*$/i, '').trim();
const isYou = name => /^(?:you|yourself)$/i.test(name);
/** { names, you } or null. you: the line is your own fight, or you looked at it. */
export function sighted(line) {
    const message = String(line || '').replace(STAMP, '').replace(/\r$/, ''); if (!message || message.includes("'") && CHAT.test(message)) return null;
    let match = HIT.exec(message) || MISS.exec(message);
    if (match) { const both = [clean(match[1]), clean(match[2])]; return { names:both.filter(name => name && !isYou(name)), you:both.some(isYou) }; }
    if ((match = /^(.{1,80}?) begins (?:casting|singing) .{2,80}\.$/.exec(message))) return { names:[clean(match[1])], you:false };
    if ((match = /^(.{1,80}?) has taken \d+ damage from (your)?/.exec(message))) return { names:[clean(match[1])], you:Boolean(match[2]) };
    // Considering it: "… scowls at you, ready to attack -- … (Lvl: 52)"
    if (/ -- .*\(Lvl: \d+\)$/.test(message) && (match = /^(.{1,80}?)(?: - a rare creature -)? (?:scowls|glares|glowers|looks|judges|regards|kindly|warmly) /.exec(message))) return { names:[clean(match[1])], you:true };
    return null;
}
