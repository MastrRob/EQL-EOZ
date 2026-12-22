'use strict';
// Watches which window is in the foreground on Windows and reports whether
// overlays should be on screen: EverQuest itself, or one of Eye of Zomm's own
// windows (main app or an overlay), counts as "the game is in use". Anything
// else (a browser, Outlook, the desktop) counts as "away from the game".
//
// It only asks Windows which window is in front, and where EverQuest's window is
// on screen (so alerts can appear over the game). It never reads EverQuest's
// memory, sends input or touches game files.
//
// Implementation: one long-lived, hidden PowerShell child compiles a tiny C#
// helper once, then polls GetForegroundWindow and prints "pid<TAB>name" only
// when the foreground process changes (or the game window moves). No native Node modules are needed, so
// the packaged app's dependency list is unchanged.

const GAME_PROCESS_NAMES = new Set(['eqgame']);
const DEFAULT_POLL_MS = 150;
const DEFAULT_HIDE_DELAY_MS = 300;
const RESTART_DELAYS_MS = [2000, 5000, 15000, 30000, 60000];

const POWERSHELL_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class EozForeground {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out Rect rect);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left; public int Top; public int Right; public int Bottom; }
    static string Bounds(IntPtr hwnd) {
        Rect r;
        if (!GetWindowRect(hwnd, out r)) return "";
        return r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top);
    }
    public static void Run(int pollMs) {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
        uint last = uint.MaxValue; string lastName = ""; string lastBounds = "";
        while (true) {
            uint pid = 0;
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd != IntPtr.Zero) GetWindowThreadProcessId(hwnd, out pid);
            string bounds = pid == last && lastName.ToLowerInvariant() == "eqgame" ? Bounds(hwnd) : lastBounds;
            if (pid != last || bounds != lastBounds) {
                last = pid;
                string name = "";
                if (pid != 0) { try { name = Process.GetProcessById((int)pid).ProcessName; } catch { name = ""; } }
                lastName = name;
                lastBounds = name.ToLowerInvariant() == "eqgame" ? Bounds(hwnd) : "";
                Console.Out.WriteLine(pid + "\t" + name + (lastBounds == "" ? "" : "\t" + lastBounds));
                Console.Out.Flush();
            }
            System.Threading.Thread.Sleep(pollMs);
        }
    }
}
"@
[EozForeground]::Run(__POLL_MS__)
`;

// Pure decision used by the watcher and the tests.
function isGameInUse({ pid, name }, { selfPids = [] } = {}) {
    const id = Number(pid);
    if (Number.isInteger(id) && id > 0 && selfPids.includes(id)) return true;
    const processName = String(name || '').trim().toLowerCase().replace(/\.exe$/, '');
    return GAME_PROCESS_NAMES.has(processName);
}

function parseForegroundLine(line) {
    const text = String(line || '').trim();
    if (!text) return null;
    const tab = text.indexOf('\t');
    const pidText = tab === -1 ? text : text.slice(0, tab);
    const pid = Number(pidText);
    if (!/^\d+$/.test(pidText) || !Number.isSafeInteger(pid)) return null;
    const [name = '', place = ''] = tab === -1 ? [] : text.slice(tab + 1).split('\t');
    const box = /^(-?\d{1,6}),(-?\d{1,6}),(\d{1,6}),(\d{1,6})$/.exec(place.trim());
    // A minimized window reports a tiny box far off screen.
    const bounds = box && Number(box[3]) >= 400 && Number(box[4]) >= 300 && Number(box[1]) > -30000 ? { x:Number(box[1]), y:Number(box[2]), width:Number(box[3]), height:Number(box[4]) } : null;
    return { pid, name: name.trim().slice(0, 260), ...(bounds ? { bounds } : {}) };
}

function encodePowerShell(script) { return Buffer.from(script, 'utf16le').toString('base64'); }

class GameFocusWatcher {
    constructor({ platform = process.platform, spawn = require('node:child_process').spawn, selfPids = () => [process.pid],
        onChange = () => {}, onGameBounds = () => {}, warn = console.warn, pollMs = DEFAULT_POLL_MS, hideDelayMs = DEFAULT_HIDE_DELAY_MS,
        setTimeout: setTimer = setTimeout, clearTimeout: clearTimer = clearTimeout } = {}) {
        this.platform = platform; this.spawn = spawn; this.selfPids = selfPids; this.onChange = onChange; this.onGameBounds = onGameBounds; this.warn = warn;
        this.pollMs = Math.max(50, Math.min(1000, Math.round(Number(pollMs) || DEFAULT_POLL_MS)));
        this.hideDelayMs = Math.max(0, Math.min(5000, Math.round(Number(hideDelayMs) || 0)));
        this.setTimer = setTimer; this.clearTimer = clearTimer;
        this.child = null; this.buffer = ''; this.focused = true; this.pendingHide = null; this.restartTimer = null;
        this.failures = 0; this.running = false; this.supported = platform === 'win32'; this.last = null;
    }

    start() {
        if (!this.supported || this.running) return this.supported;
        this.running = true;
        this.launch();
        return true;
    }

    launch() {
        if (!this.running) return;
        const script = POWERSHELL_SCRIPT.replace('__POLL_MS__', String(this.pollMs));
        let child;
        try {
            child = this.spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
                '-EncodedCommand', encodePowerShell(script)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
        } catch (error) { this.failed(error); return; }
        this.child = child; this.buffer = '';
        child.stdout?.setEncoding?.('utf8');
        child.stdout?.on('data', chunk => this.receive(chunk));
        let errorText = '';
        child.stderr?.on('data', chunk => { if (errorText.length < 2000) errorText += String(chunk); });
        child.once('error', error => { if (this.child === child) this.failed(error); });
        child.once('exit', (code, signal) => {
            if (this.child !== child) return;
            this.child = null;
            if (this.running) this.failed(new Error(`Focus watcher exited (${signal || code}). ${errorText.trim().slice(0, 400)}`));
        });
    }

    receive(chunk) {
        this.buffer += String(chunk);
        if (this.buffer.length > 65536) this.buffer = this.buffer.slice(-4096);
        let index;
        while ((index = this.buffer.indexOf('\n')) !== -1) {
            const line = this.buffer.slice(0, index); this.buffer = this.buffer.slice(index + 1);
            const entry = parseForegroundLine(line);
            if (!entry) continue;
            this.failures = 0;
            this.last = entry;
            if (entry.bounds) { try { this.onGameBounds(entry.bounds); } catch (error) { this.warn(error); } }
            this.update(isGameInUse(entry, { selfPids: this.selfPids() }));
        }
    }

    // Show immediately when the game (or Eye of Zomm) comes forward; hide after
    // a short delay so Alt+Tab flicking through windows does not strobe overlays.
    update(focused) {
        if (focused) {
            if (this.pendingHide) { this.clearTimer(this.pendingHide); this.pendingHide = null; }
            if (!this.focused) { this.focused = true; this.emit(true); }
            return;
        }
        if (!this.focused || this.pendingHide) return;
        if (!this.hideDelayMs) { this.focused = false; this.emit(false); return; }
        this.pendingHide = this.setTimer(() => { this.pendingHide = null; if (this.running && this.focused) { this.focused = false; this.emit(false); } }, this.hideDelayMs);
        this.pendingHide?.unref?.();
    }

    emit(focused) { try { this.onChange(focused); } catch (error) { this.warn(error); } }

    failed(error) {
        this.child = null;
        if (!this.running) return;
        // Never leave overlays stuck hidden because the watcher broke.
        this.update(true);
        const delay = RESTART_DELAYS_MS[Math.min(this.failures, RESTART_DELAYS_MS.length - 1)];
        this.failures += 1;
        if (this.failures === 1 || this.failures % 5 === 0) this.warn(`[Eye of Zomm] game focus watcher unavailable; retrying in ${delay / 1000}s. ${error?.message || error}`);
        this.restartTimer = this.setTimer(() => { this.restartTimer = null; this.launch(); }, delay);
        this.restartTimer?.unref?.();
    }

    stop() {
        this.running = false;
        if (this.pendingHide) { this.clearTimer(this.pendingHide); this.pendingHide = null; }
        if (this.restartTimer) { this.clearTimer(this.restartTimer); this.restartTimer = null; }
        const child = this.child; this.child = null;
        try { child?.kill(); } catch { /* already gone */ }
        if (!this.focused) { this.focused = true; this.emit(true); }
    }
}

module.exports = { GameFocusWatcher, isGameInUse, parseForegroundLine, GAME_PROCESS_NAMES, POWERSHELL_SCRIPT };
