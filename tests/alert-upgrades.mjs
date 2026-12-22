import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { TimerEngine } from '../app/timer-engine.js';
import { matchTrigger } from '../app/trigger-match-core.js';
import { parseTriggerFile, renderLogCheck, renderSavedTimerDefinitions } from '../app/timer-settings.js';
import { createTimerAlerts } from '../app/timer-alerts.js';
import { timerRow, recentList, headline } from '../app/alert-board.js';
import { boardDisplayOptions } from '../app/alert-board-settings.js';

const require = createRequire(import.meta.url);
const { AlertBoardHost, boardSnapshot, normalizeBoardPreferences, ACK_SHORTCUT } = require('../desktop/alert-board-host.cjs');

// Synchronous stand-in for the bounded worker: same regex semantics.
const matcher = {
    calls:0,
    match:input => Promise.resolve(matchTrigger(input)),
    async batch(definitions, lines) {
        this.calls += 1;
        const results = [];
        for (const definition of definitions) for (const line of lines) {
            const result = matchTrigger({ pattern:definition.trigger, mode:'regex', line:line.text });
            if (result.matched || result.error) results.push({ lineId:line.id, definitionId:definition.id, result });
        }
        return { results };
    }
};
const flush = () => new Promise(resolve => setImmediate(resolve));
let clock = 1_000_000;
const engine = () => { clock = 1_000_000; return new TimerEngine({ now:() => clock, matcher }); };
const live = (e, text, at = clock) => e.consume({ text }, { live:true, at, text, lineId:`${at}-${text}` });

// --- Critical alerts: speak once, flash, clear on their own -------------------
{
    const e = engine();
    e.command('save-definition', { durationSeconds:30, label:'Charm break', type:'text', trigger:'Your Allure spell has worn off', match:'contains', timerEnabled:false,
        action:'speak', speech:'Charm broke!', priority:'critical' });
    assert.equal(e.definitions[0].repeatSeconds, 0, 'Voice repeat is off by default');
    assert.equal(e.definitions[0].alertSeconds, 8);
    live(e, 'Your Allure spell has worn off of a drolvarg guardian.');
    let cues = e.drainCues();
    assert.equal(cues.length, 1); assert.equal(cues[0].priority, 'critical'); assert.equal(cues[0].volume, 100, 'Urgent alerts play at full volume');
    let snap = e.snapshot();
    assert.equal(snap.alerts.length, 1); assert.equal(snap.alerts[0].label, 'Charm break'); assert.equal(snap.alerts[0].expiresAt, clock + 8000);
    assert.equal(snap.recent.at(-1).priority, 'critical');
    assert(!('cue' in snap.alerts[0]), 'Snapshots never expose internal cue templates');
    clock += 7000; assert.equal(e.snapshot().alerts.length, 1); assert.equal(e.drainCues().length, 0, 'Spoken once, no nagging');
    clock += 1000; assert.equal(e.snapshot().alerts.length, 0, 'Clears on its own, no tap needed');
    // Optional voice repeat and early clear still work when a trigger asks for them.
    e.command('save-definition', { ...e.definitions[0], alertSeconds:30, repeatSeconds:5 });
    live(e, 'Your Allure spell has worn off of a drolvarg sentry.'); e.drainCues();
    clock += 5000; e.snapshot(); assert.equal(e.drainCues()[0]?.kind, 'repeat');
    clock += 60000; e.snapshot(); assert.equal(e.drainCues().length, 0, 'Nothing repeats after it clears');
    live(e, 'Your Allure spell has worn off of a drolvarg sentry.'); e.drainCues();
    e.command('acknowledge', { id:e.snapshot().alerts[0].id });
    clock += 10000; assert.equal(e.snapshot().alerts.length, 0); assert.equal(e.drainCues().length, 0, 'Clearing early stops a repeat');
    live(e, 'Your Allure spell has worn off of a drolvarg sentry.', clock + 1); clock += 2;
    e.setEnabled(false); assert.equal(e.alerts.length, 0, 'Disabling triggers clears alerts');
}

// --- Spam collapse: speak once, but never hide what or whom -------------------
{
    const e = engine();
    e.command('save-definition', { durationSeconds:30, label:'Spell wore off', displayLabel:'{1} off {2}', type:'text', match:'regex',
        trigger:'^Your (Entrancing Lights)(?: [IVX]+)? spell has worn off of (.+)\\.', timerEnabled:false, action:'speak', speech:'{1} off {2}', collapseSeconds:6 });
    live(e, 'Your Entrancing Lights spell has worn off of a drolvarg guardian.'); await flush();
    let cues = e.drainCues();
    assert.equal(cues.length, 1); assert.equal(cues[0].text, 'Entrancing Lights off a drolvarg guardian', 'Speech says what wore off and from whom');
    assert.equal(e.snapshot().notifications.at(-1).label, 'Entrancing Lights off a drolvarg guardian');
    clock += 1000; live(e, 'Your Entrancing Lights III spell has worn off of a drolvarg sentry.'); await flush();
    clock += 1000; live(e, 'Your Entrancing Lights spell has worn off of a drolvarg guardian.'); await flush();
    assert.equal(e.drainCues().length, 0, 'The rest of a burst is silent');
    const snap = e.snapshot();
    assert.deepEqual(snap.notifications.map(item => item.label), ['Entrancing Lights off a drolvarg guardian ×2', 'Entrancing Lights off a drolvarg sentry'],
        'Each target keeps its own line; repeats on the same target count up');
    assert.deepEqual(snap.recent.map(item => item.label), ['Entrancing Lights off a drolvarg guardian ×2', 'Entrancing Lights off a drolvarg sentry']);
    clock += 7000; live(e, 'Your Entrancing Lights spell has worn off of a drolvarg captain.'); await flush();
    assert.equal(e.drainCues().length, 1, 'After the window, the next break speaks again');
}

// --- Stops, count-up and the 256-trigger cap ----------------------------------
{
    const e = engine();
    e.command('save-definition', { durationSeconds:30, label:'Charm held', type:'text', trigger:'has been charmed', durationSeconds:1500, countUp:true });
    e.command('save-definition', { durationSeconds:30, label:'Charm break', type:'text', trigger:'Your Allure spell has worn off', timerEnabled:false, stops:'Charm held' });
    live(e, 'a drolvarg guardian has been charmed.');
    clock += 30000;
    let timers = e.snapshot().timers; assert.equal(timers.length, 1); assert.equal(timers[0].countUp, true);
    live(e, 'Your Allure spell has worn off of a drolvarg guardian.');
    timers = e.snapshot().timers; assert.equal(timers.length, 0, 'A charm break ends the charm timer');
    const big = engine();
    for (let i = 0; i < 256; i += 1) big.command('save-definition', { label:`T${i}`, type:'manual', durationSeconds:5 });
    assert.throws(() => big.command('save-definition', { label:'One more', type:'manual', durationSeconds:5 }), /256/);
}

// --- Import / export ----------------------------------------------------------
{
    const e = engine();
    e.command('save-definition', { durationSeconds:30, label:'Tell', type:'text', trigger:'tells you', speech:'old' });
    const exported = e.exportDefinitions();
    assert.equal(exported.format, 'eye-of-zomm-triggers'); assert.equal(exported.triggers.length, 1);
    assert(!('id' in exported.triggers[0]) && !('error' in exported.triggers[0]), 'Exports carry no local IDs or errors');
    const keptId = e.definitions[0].id;
    e.command('import-definitions', { definitions:[{ ...exported.triggers[0], label:'TELL', speech:'new' }, { label:'Ding', type:'text', trigger:'gained a level' }] });
    assert.equal(e.definitions.length, 2);
    assert.equal(e.definitions[0].id, keptId, 'Same-named triggers update in place and keep their ID');
    assert.equal(e.definitions[0].speech, 'new');
    assert.deepEqual(e.snapshot().lastImport, { added:1, updated:1, total:2 });
    assert.throws(() => e.command('import-definitions', { definitions:[{ label:'', type:'text', trigger:'x' }] }), /Trigger 1/);
    assert.equal(e.definitions.length, 2, 'An invalid file changes nothing');
    assert.throws(() => e.command('import-definitions', { definitions:[] }), /no triggers/);
    e.command('import-definitions', { definitions:[{ label:'Only', type:'manual', durationSeconds:3 }], replace:true });
    assert.deepEqual(e.definitions.map(item => item.label), ['Only']);
    // File parsing accepts the export envelope or a bare list.
    assert.equal(parseTriggerFile(JSON.stringify(exported)).length, 1);
    assert.equal(parseTriggerFile('[{"label":"x"}]').length, 1);
    assert.throws(() => parseTriggerFile('{nope'), /not valid JSON/);
    assert.throws(() => parseTriggerFile('{"format":"other","triggers":[]}'), /not an Eye of Zomm/);
}

// --- Check my log -------------------------------------------------------------
{
    const e = engine();
    e.command('save-definition', { durationSeconds:30, label:'Charm break', type:'text', match:'regex', trigger:'^Your (Allure|Beguile)(?: [IVX]+)? spell has worn off of (.+)\\.' });
    e.command('save-definition', { durationSeconds:30, label:'Old wording', type:'text', match:'contains', trigger:'Your charm spell has worn off.' });
    e.command('save-definition', { durationSeconds:30, label:'Tell', type:'text', match:'contains', trigger:'tells you,' });
    e.command('save-definition', { durationSeconds:30, label:'Manual', type:'manual', durationSeconds:5 });
    const log = [
        '[Tue Dec 08 23:22:52 2026] Your Allure V spell has worn off of a drolvarg guardian.',
        '[Tue Dec 08 23:30:00 2026] Zuuluu tells you, \'hi\'',
        '[Tue Dec 08 23:37:18 2026] Your Allure spell has worn off of a drolvarg guardian.',
        ''];
    const before = e.drainCues().length;
    matcher.calls = 0;
    const report = await e.scanLines(log, { chunk:2 });
    assert.equal(report.lines, 3); assert.equal(report.from, 'Tue Dec 08 23:22:52 2026');
    const by = Object.fromEntries(report.triggers.map(item => [item.label, item]));
    assert.equal(by['Charm break'].count, 2); assert.match(by['Charm break'].last, /^Your Allure spell/);
    assert.equal(by['Old wording'].count, 0, 'Wording that never appears is reported');
    assert.equal(by.Tell.count, 1);
    assert(!('Manual' in by), 'Only log-text triggers are checked');
    assert(matcher.calls >= 2, 'Regular expressions are checked in bounded chunks');
    assert.equal(e.drainCues().length + before, before, 'Checking the log never speaks or fires');
    assert.equal(e.snapshot().timers.length, 0);
    const html = renderLogCheck(report);
    assert.match(html, /1 never matched/); assert.match(html, /3 log lines checked/);
    const unsafe = renderLogCheck({ lines:1, triggers:[{ id:'"x', label:'<b>', count:1, last:'<script>', lastStamp:'' }] });
    assert(!unsafe.includes('<script>') && !unsafe.includes('<b>'), 'Report text is escaped');
}

// --- List badge ---------------------------------------------------------------
assert.match(renderSavedTimerDefinitions([{ id:'a', label:'Charm', priority:'critical', type:'text', trigger:'x' }]), /priority-badge critical/);

// --- Alert playback -----------------------------------------------------------
{
    const spoken = [], cancelled = [];
    class Utterance { constructor(text) { this.text = text; } }
    const voices = [{ name:'Default', localService:true, default:true }, { name:'Second', localService:true }];
    const speech = { getVoices:() => voices, speak:u => spoken.push(u), cancel:() => cancelled.push(1) };
    const alerts = createTimerAlerts({ AudioContext:null, speech, Utterance });
    alerts.play([{ id:'1', action:'speak', text:'normal', volume:80, priority:'normal' }, { id:'2', action:'speak', text:'critical', volume:100, priority:'critical' }]);
    assert.equal(spoken[0].voice.name, 'Default'); assert.equal(spoken[1].voice.name, 'Second', 'Critical alerts use a distinct voice');
    assert.equal(cancelled.length, 1, 'Critical speech cuts ahead of queued routine speech');
}

// --- Alert board snapshot boundary --------------------------------------------
{
    const snapshot = { session:{ character:'Zasrner', zone:'Karnor', logPath:'C:/secret', parse:{ sessionDps:123.4, encounters:[{ active:true, name:'a drolvarg', dps:456.7, damage:900, duration:12, events:[{ text:'private' }] }] },
        timers:{ alerts:[{ id:'alert-1', label:'Charm break', count:2, createdAt:5, cue:{ speech:'x' } }],
            timers:[{ id:'t1', label:'Charm held', status:'running', durationSeconds:1500, remainingMs:1470000, countUp:true, visible:true },
                { id:'t2', label:'Elsewhere', status:'running', durationSeconds:10, remainingMs:5000, visible:false },
                { id:'t3', label:'Done', status:'ended', durationSeconds:10, remainingMs:0, visible:true }],
            recent:[{ id:'r1', label:'Tell from Bob', priority:'normal', at:1 }, { id:'r2', label:'Charm break', priority:'critical', at:2 }], notifications:[] } } };
    const board = boardSnapshot(snapshot, 10);
    assert.deepEqual(board.timers.map(timer => timer.label), ['Charm held'], 'Only visible, unfinished timers');
    assert.equal(board.alerts[0].count, 2); assert(!('cue' in board.alerts[0]));
    assert.equal(board.recent[0].label, 'Charm break', 'Newest first');
    assert.deepEqual(board.fight, { name:'a drolvarg', active:true, duration:12, youDps:457, petDps:0, dps:457, damage:900 }, 'Parser encounter is the fallback');
    const tracked = boardSnapshot({ session:{ ...snapshot.session, fight:{ pet:'a drolvarg guardian', fight:{ target:'a drolvarg sentry', active:true, seconds:10, you:300, pet:700, youDps:30, petDps:70, totalDps:100 } } } }, 10);
    assert.deepEqual(tracked.fight, { name:'a drolvarg sentry', active:true, duration:10, youDps:30, petDps:70, dps:100, damage:1000 }, 'Fight tracker wins over the encounter name');
    assert.equal(tracked.pet, 'a drolvarg guardian');
    assert.equal(headline({ available:true, character:'Zasrner', fight:tracked.fight }).fight, 'a drolvarg sentry · You 30 · Pet 70 · Total 100 DPS · 0:10');
    assert(!JSON.stringify(board).includes('secret') && !JSON.stringify(board).includes('private'), 'No paths or log events reach the board');
    assert.equal(boardSnapshot(null).available, false);
    assert.deepEqual(normalizeBoardPreferences({ enabled:'yes', displayId:'x', fontScale:9 }), { schemaVersion:1, enabled:false, displayId:null, fontScale:2, bannerMode:'auto' });
    // Renderers escape and format.
    assert.match(timerRow({ label:'<x>', status:'running', durationMs:60000, remainingMs:30000, countUp:true }), /\+0:30/);
    assert(!timerRow({ label:'<x>', status:'running', durationMs:60000, remainingMs:30000 }).includes('<x>'));
    assert.match(recentList([{ label:'<b>', priority:'critical', at:0 }], 65000), /class="critical"><span>&lt;b&gt;<\/span><span>1m/);
    assert.equal(headline({ available:false }).who, 'Waiting for Eye of Zomm…');
    assert.match(boardDisplayOptions({ displays:[{ id:7, label:'XENEON EDGE (2560×720)' }], displayId:null }), /Choose a display/);
}

// --- Alert board host: authorization, acknowledge, display choice --------------
{
    class Contents extends EventEmitter { constructor() { super(); this.mainFrame = { url:'' }; this.sent = []; } send(...args) { this.sent.push(args); } setWindowOpenHandler() {} }
    class Win extends EventEmitter {
        constructor(options = {}) { super(); this.options = options; this.webContents = new Contents(); this.visible = false; this.full = false; this.destroyed = false; }
        isDestroyed() { return this.destroyed; } setBounds(bounds) { this.bounds = bounds; } isFullScreen() { return this.full; } setFullScreen(value) { this.full = value; }
        showInactive() { this.visible = true; } hide() { this.visible = false; } isVisible() { return this.visible; } destroy() { this.destroyed = true; this.emit('closed'); }
        async loadURL(url) { this.webContents.mainFrame.url = url; queueMicrotask(() => this.webContents.emit('did-finish-load')); }
    }
    const handlers = new Map(), commands = [], writes = [], windows = [];
    const screen = new EventEmitter(); screen.getAllDisplays = () => [{ id:1, label:'Main', size:{ width:3840, height:2160 }, bounds:{ x:0, y:0, width:3840, height:2160 } }, { id:2, label:'XENEON EDGE', size:{ width:2560, height:720 }, bounds:{ x:0, y:2160, width:2560, height:720 } }];
    screen.getPrimaryDisplay = () => ({ id:1 });
    let shortcut;
    const electron = { screen, ipcMain:{ handle:(name, fn) => handlers.set(name, fn), removeHandler:name => handlers.delete(name) },
        globalShortcut:{ register:(name, fn) => { assert.equal(name, ACK_SHORTCUT); shortcut = fn; return true; }, unregister() {} },
        BrowserWindow:class extends Win { constructor(options) { super(options); windows.push(this); } } };
    const main = new Win(); main.webContents.mainFrame.url = 'http://127.0.0.1:9/';
    const host = new AlertBoardHost({ electron, origin:'http://127.0.0.1:9', getMainWindow:() => main, showMain() {}, sendCommand:command => commands.push(command),
        readPreferences:async () => ({}), writePreferences:async value => writes.push(value), warn() {}, now:() => 50 });
    await host.initialize();
    const control = handlers.get('eye-of-zomm:alert-board-control'), boardIpc = handlers.get('eye-of-zomm:alert-board');
    const mainEvent = { sender:main.webContents, senderFrame:main.webContents.mainFrame };
    await assert.rejects(control({ sender:{}, senderFrame:{} }, 'get-state'), /unavailable/, 'Only the main window controls the board');
    const state = await control(mainEvent, 'get-state');
    assert.equal(state.displays.length, 2); assert.equal(state.enabled, false); assert.equal(windows.length, 0, 'No window until enabled');
    await assert.rejects(control(mainEvent, 'set', { displayId:99 }), /not connected/);
    await control(mainEvent, 'set', { displayId:2, enabled:true });
    await flush(); await flush();
    assert.equal(windows.length, 1); const win = windows[0];
    assert.deepEqual(win.bounds, { x:0, y:2160, width:2560, height:720 }, 'Placed on the chosen display');
    assert.equal(win.visible, true); assert.equal(win.full, true);
    assert.equal(win.options.webPreferences.sandbox, true); assert.equal(win.options.webPreferences.contextIsolation, true);
    assert.equal(writes.at(-1).displayId, 2);
    const boardEvent = { sender:win.webContents, senderFrame:win.webContents.mainFrame };
    await assert.rejects(boardIpc(mainEvent, 'acknowledge', 'x'), /unavailable/, 'Only the board page may use the board channel');
    host.update({ session:{ timers:{ alerts:[{ id:'alert-9', label:'Charm break', count:1, createdAt:1, expiresAt:8001 }] } } });
    assert.equal(win.webContents.sent.at(-1)[1].alerts[0].expiresAt, 8001, 'The board receives the clear time');
    assert.equal(win.webContents.sent.at(-1)[1].alerts.length, 1);
    await boardIpc(boardEvent, 'acknowledge', 'alert-9');
    assert.deepEqual(commands.at(-1), { action:'timer:acknowledge', payload:{ id:'alert-9' } });
    assert.equal(win.webContents.sent.at(-1)[1].alerts.length, 0, 'Tap clears immediately');
    shortcut(); assert.deepEqual(commands.at(-1), { action:'timer:acknowledge', payload:{} }, 'The hotkey acknowledges all');
    await control(mainEvent, 'set', { enabled:false }); assert.equal(win.visible, false);
    host.dispose(); assert.equal(handlers.size, 0);
}

console.log('Alert upgrades: critical repeat/acknowledge, collapse, stops/count-up, 256 cap, import/export, Check my log, playback priority, board boundary and host authorization passed.');
