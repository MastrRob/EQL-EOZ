// "Check all" on the Contribute screen: asks the live wiki about each entry in turn. It only reads.
// Why a check could not answer, in plain words. Codes come from desktop/contribution-gap-verifier.cjs.
const TROUBLE = {
    login:'Log in to the wiki first. The button is at the top right.', sync:'The wiki login needs a refresh. Click Refresh account at the top right.',
    account:'The wiki account changed. Click Refresh account and try again.', clock:'The wiki turned the request down because this PC’s clock is off. Set the clock and try again.',
    address:'The wiki turned the request down because your internet address changed. Click Refresh account.', unsigned:'The wiki did not accept Zomm’s signature. Click Refresh account, then try again.',
    refused:'The wiki refused the request.', 'rate-limit':'The wiki asked Zomm to slow down. Try again in a few minutes.', 'too-many':'That was too many pages for one minute. Wait a minute and try again.',
    timeout:'The wiki took too long to answer. Try again.', network:'The wiki could not be reached. Check your connection.', 'wiki-error':'The wiki had an error. Try again later.',
    warnings:'The wiki changed how it answers, so Zomm cannot trust the reply yet.', 'bad-answer':'The wiki’s answer was not what Zomm expected.', 'too-large':'The page is too big for Zomm to read.',
    catalog:'Zomm’s own copy of the wiki data is not ready. Restart Zomm.', instance:'Choose Normal zone or Raid instance first.', layout:'The page is laid out in a way Zomm cannot read. Check it by hand.'
};
const STOP = new Set(['login', 'sync', 'account', 'clock', 'address', 'unsigned', 'refused', 'catalog', 'warnings']);
const WAIT = new Set(['rate-limit', 'too-many']);
export const troubleText = result => { const trouble = result?.trouble, text = TROUBLE[trouble?.code] || 'Zomm could not tell from the wiki.'; return trouble?.title && ['layout', 'bad-answer', 'too-large', 'timeout'].includes(trouble.code) ? `${text} (${trouble.title})` : text; };
export const checkNote = result => result?.state === 'missing' ? 'Checked: the wiki is missing this' : result?.state === 'covered' ? 'Checked: already on the wiki' : troubleText(result);

export function createCheckAll({ check, onNote = () => {}, onProgress = () => {}, sleep = ms => new Promise(done => setTimeout(done, ms)), maxWaitMs = 120000 } = {}) {
    let run = 0, running = false;
    const pause = async (ms, mine) => { for (let left = ms; left > 0 && mine === run; left -= 1000) await sleep(Math.min(1000, left)); };
    async function start(entries) {
        if (running) return null;
        running = true; const mine = ++run, total = entries.length, tally = { total, done:0, covered:0, missing:0, unsure:0, choice:0, stopped:'' }, say = (text = '') => onProgress({ ...tally, running:true, waiting:text });
        let offline = 0; say();
        try {
            for (const entry of entries) {
                if (mine !== run) { tally.stopped = 'stopped'; break; }
                if (entry.needsChoice) { tally.choice++; tally.done++; onNote(entry.id, { state:'unknown', trouble:{ code:'instance' } }); say(); continue; }
                let result = null;
                for (let turn = 0; turn < 3 && mine === run; turn++) {
                    result = await check(entry.id).catch(() => null);
                    const code = result?.state === 'unknown' ? result.trouble?.code : '';
                    if (!WAIT.has(code) || turn === 2) break;
                    const ms = Math.max(16000, Math.min(maxWaitMs, Number(result.trouble.retryAfterMs) || 61000));
                    say(code === 'rate-limit' ? 'The wiki asked for a pause' : 'Pausing so the wiki is not rushed'); await pause(ms, mine);
                }
                if (mine !== run) { tally.stopped = 'stopped'; break; }
                if (!result) { tally.done++; say(); continue; }   // the entry went away meanwhile
                const code = result.state === 'unknown' ? result.trouble?.code : '';
                onNote(entry.id, result); tally.done++;
                if (result.state === 'covered') tally.covered++; else if (result.state === 'missing') tally.missing++; else tally.unsure++;
                offline = code === 'network' || code === 'timeout' ? offline + 1 : 0;
                if (STOP.has(code) || offline >= 3 || code === 'rate-limit') { tally.stopped = troubleText(result); break; }
                say();
            }
        } finally { if (mine === run) run++; running = false; onProgress({ ...tally, running:false, waiting:'' }); }
        return tally;
    }
    return { start, stop() { run++; }, get running() { return running; } };
}
export function checkAllSummary(tally) {
    if (!tally) return '';
    if (tally.running) return `Checking ${Math.min(tally.done + 1, tally.total)} of ${tally.total}${tally.waiting ? ` · ${tally.waiting}` : ''}`;
    const parts = [`${tally.covered} already on the wiki`, `${tally.missing} missing`, tally.unsure && `${tally.unsure} not sure`, tally.choice && `${tally.choice} need Normal or Raid`].filter(Boolean).join(' · ');
    return `${tally.stopped && tally.stopped !== 'stopped' ? `Stopped: ${tally.stopped} ` : tally.stopped ? 'Stopped. ' : 'Done. '}${parts}`;
}

// Drops your drop reports send on their own; they need no page edit from you.
export const coveredByReports = candidate => candidate?.kind === 'item' && candidate.manual !== true && !candidate.planId && !candidate.attachment && !candidate.playerText &&
    (candidate.reasons || []).length > 0 && candidate.reasons.every(reason => reason === 'missing-source') && !(candidate.sources || []).some(source => source.edited || source.confirmed) &&
    !Object.values(candidate.fields || {}).some(field => field?.edited === true);
