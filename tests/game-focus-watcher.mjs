import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { GameFocusWatcher, isGameInUse, parseForegroundLine, POWERSHELL_SCRIPT } = require('../desktop/game-focus-watcher.cjs');

// Pure classification
assert.equal(isGameInUse({ pid:42, name:'eqgame' }), true, 'EverQuest is the game');
assert.equal(isGameInUse({ pid:42, name:'EQGame.exe' }), true, 'Case and .exe do not matter');
assert.equal(isGameInUse({ pid:7, name:'eqlwiki - eye of zomm' }, { selfPids:[7] }), true, 'Eye of Zomm windows keep overlays up');
assert.equal(isGameInUse({ pid:9, name:'OUTLOOK' }, { selfPids:[7] }), false);
assert.equal(isGameInUse({ pid:0, name:'' }), false, 'No foreground window (desktop) counts as away');
assert.equal(isGameInUse({ pid:9, name:'eqgame-launcher' }), false, 'Only the exact game process matches');

// Line parsing
assert.deepEqual(parseForegroundLine('1234\teqgame\r'), { pid:1234, name:'eqgame' });
assert.deepEqual(parseForegroundLine('0\t'), { pid:0, name:'' });
assert.equal(parseForegroundLine('not a pid\tx'), null);
assert.equal(parseForegroundLine(''), null);

// The helper is read-only: it asks Windows which window is in front, nothing else.
assert.match(POWERSHELL_SCRIPT, /GetForegroundWindow/);
assert.doesNotMatch(POWERSHELL_SCRIPT, /SendInput|keybd_event|mouse_event|WriteProcessMemory|ReadProcessMemory|OpenProcess|PostMessage|SendMessage/,
    'The watcher never sends input or touches game memory');

class FakeChild extends EventEmitter {
    constructor() { super(); this.stdout = new EventEmitter(); this.stdout.setEncoding = () => {}; this.stderr = new EventEmitter(); this.killed = false; }
    kill() { this.killed = true; }
}
function harness({ platform = 'win32', hideDelayMs = 300 } = {}) {
    const children = [], spawned = [], changes = [], warnings = [], timers = [];
    const watcher = new GameFocusWatcher({ platform, selfPids:() => [7], hideDelayMs,
        spawn:(command, args, options) => { spawned.push({ command, args, options }); const child = new FakeChild(); children.push(child); return child; },
        onChange:focused => changes.push(focused), warn:message => warnings.push(String(message)),
        setTimeout:(fn, ms) => { const timer = { fn, ms, cleared:false }; timers.push(timer); return timer; },
        clearTimeout:timer => { if (timer) timer.cleared = true; } });
    const say = (text, child = children.at(-1)) => child.stdout.emit('data', text);
    const runTimers = () => { for (const timer of timers.splice(0)) if (!timer.cleared) timer.fn(); };
    return { watcher, children, spawned, changes, warnings, timers, say, runTimers };
}

// Off Windows it does nothing.
{ const h = harness({ platform:'linux' }); assert.equal(h.watcher.start(), false); assert.equal(h.spawned.length, 0); }

// Spawns a hidden PowerShell with no shell and an encoded script.
{
    const h = harness(); h.watcher.start();
    assert.equal(h.spawned.length, 1);
    assert.equal(h.spawned[0].command, 'powershell.exe');
    assert.equal(h.spawned[0].options.windowsHide, true);
    assert.equal(h.spawned[0].options.shell, false);
    assert(h.spawned[0].args.includes('-EncodedCommand'));
    const encoded = h.spawned[0].args.at(-1);
    assert.match(Buffer.from(encoded, 'base64').toString('utf16le'), /\[EozForeground\]::Run\(150\)/);

    // Switching away hides only after the delay; coming back shows at once and cancels a pending hide.
    h.say('500\tOUTLOOK\n');
    assert.deepEqual(h.changes, [], 'No immediate hide (Alt+Tab flicks do not strobe)');
    h.say('42\teqgame\n');
    h.runTimers();
    assert.deepEqual(h.changes, [], 'Returning before the delay cancels the hide');
    h.say('500\tOUTLOOK\n'); h.runTimers();
    assert.deepEqual(h.changes, [false], 'Away from the game hides overlays');
    h.say('7\tEQLWiki - Eye of Zomm\n');
    assert.deepEqual(h.changes, [false, true], 'Clicking Eye of Zomm shows them immediately');
    h.say('9\tchr'); h.say('ome\n'); h.runTimers();
    assert.deepEqual(h.changes, [false, true, false], 'Partial lines are joined');

    // If the helper dies, overlays come back and it restarts.
    h.children.at(-1).emit('exit', 1, null);
    assert.deepEqual(h.changes, [false, true, false, true], 'A broken watcher never leaves overlays hidden');
    assert.equal(h.warnings.length, 1);
    h.runTimers();
    assert.equal(h.spawned.length, 2, 'The watcher restarts after a delay');

    h.watcher.stop();
    assert.equal(h.children.at(-1).killed, true, 'Stopping kills the helper');
    h.children.at(-1).emit('exit', null, 'SIGTERM');
    h.runTimers();
    assert.equal(h.spawned.length, 2, 'No restart after stop');
}

// Spawn failure falls back to always-visible.
{
    const watcher = new GameFocusWatcher({ platform:'win32', spawn:() => { throw new Error('powershell missing'); },
        onChange:() => assert.fail('focus never changed'), warn:() => {}, setTimeout:() => ({}), clearTimeout:() => {} });
    watcher.start();
    assert.equal(watcher.focused, true);
    watcher.stop();
}

console.log('Game focus watcher: classification, parsing, read-only helper, debounce, restart and fail-visible checks passed.');
