'use strict';
// Live mobs for the map: copies of the game's own map window and tracking window.
//
// The game's interface settings file says where those two windows are. A hidden
// PowerShell child copies just those two areas of the screen about twice a second and
// prints each dot as a color number; app/live-mobs.js does all the reading. It never
// reads EverQuest's memory, sends input or writes game files, keeps no pictures, and is
// off until you turn it on. The mouse position is only used to tell which map dot the
// name on screen belongs to.
const path = require('node:path');
const fsp = require('node:fs/promises');
const POLL_MS = 450, SETTINGS_MS = 3000, RESTART_DELAYS_MS = [2000, 5000, 15000, 30000, 60000], MAX_SIDE = 900;

const MOB_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
public static class EozMobs {
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hWnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hWnd, ref Pt point);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Pt point);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left; public int Top; public int Right; public int Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct Pt { public int X; public int Y; }
    static IntPtr Find() {
        foreach (Process p in Process.GetProcessesByName("eqgame")) {
            try { if (p.MainWindowHandle != IntPtr.Zero) return p.MainWindowHandle; } catch { } finally { p.Dispose(); }
        }
        return IntPtr.Zero;
    }
    public static byte Sort(int r, int g, int b) {
        int top = Math.Max(r, Math.Max(g, b));
        if (top < 8) return 10;
        if (top <= 110) return 0;
        bool rh = r * 10 >= top * 8, gh = g * 10 >= top * 8, bh = b * 10 >= top * 8;
        bool rl = r * 100 <= top * 45, gl = g * 100 <= top * 45, bl = b * 100 <= top * 45;
        if (rh && gh && bh) return (byte)(top < 170 ? 7 : 3);
        if (rh && gl && bl) return 1;
        if (rh && gh && bl) return 2;
        if (bh && rl && gl) return 4;
        if (gh && bh && rl) return 5;
        if (gh && rl && bl) return 6;
        return 9;
    }
    public static string Pack(Bitmap image) {
        int w = image.Width, h = image.Height;
        BitmapData data = image.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        byte[] px = new byte[data.Stride * h]; int stride = data.Stride;
        try { Marshal.Copy(data.Scan0, px, 0, px.Length); } finally { image.UnlockBits(data); }
        MemoryStream runs = new MemoryStream(); int kind = -1, length = 0;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            int i = y * stride + x * 4; byte next = Sort(px[i + 2], px[i + 1], px[i]);
            if (next == kind && length < 256) { length++; continue; }
            if (kind >= 0) { runs.WriteByte((byte)kind); runs.WriteByte((byte)(length - 1)); }
            kind = next; length = 1;
        }
        runs.WriteByte((byte)kind); runs.WriteByte((byte)(length - 1));
        return Convert.ToBase64String(runs.ToArray());
    }
    static string Copy(Pt at, Rect r, int[] area) {
        if (area[2] < 60 || area[3] < 60 || area[0] < 0 || area[1] < 0 || area[0] + area[2] > r.Right || area[1] + area[3] > r.Bottom) return "-";
        using (Bitmap image = new Bitmap(area[2], area[3], PixelFormat.Format32bppArgb)) {
            using (Graphics g = Graphics.FromImage(image)) g.CopyFromScreen(at.X + area[0], at.Y + area[1], 0, 0, new Size(area[2], area[3]), CopyPixelOperation.SourceCopy);
            return area[2] + "," + area[3] + "," + Pack(image);
        }
    }
    static void Say(string line) { Console.Out.WriteLine(line); Console.Out.Flush(); }
    public static void Run(int viewWidth, int viewHeight, int[] map, int[] list, int pollMs) {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
        IntPtr hwnd = IntPtr.Zero; int turn = 0; string lastList = "";
        while (true) {
            string line = "none";
            try {
                if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) hwnd = Find();
                Rect r; Pt at = new Pt(), mouse;
                if (hwnd != IntPtr.Zero && !IsIconic(hwnd) && GetClientRect(hwnd, out r) && ClientToScreen(hwnd, ref at)) {
                    if (r.Right != viewWidth || r.Bottom != viewHeight) line = "size\t" + r.Right + "\t" + r.Bottom;
                    else {
                        string cursor = GetCursorPos(out mouse) ? (mouse.X - at.X - map[0]) + "," + (mouse.Y - at.Y - map[1]) : "-";
                        string picture = Copy(at, r, map), names = turn++ % 2 == 0 ? Copy(at, r, list) : "=";
                        if (names != "=") { if (names == lastList && names != "-") names = "="; else lastList = names; }
                        line = "look\t" + cursor + "\t" + picture + "\t" + names;
                    }
                }
            } catch { line = "none"; }
            Say(line);
            System.Threading.Thread.Sleep(line == "none" ? 1500 : pollMs);
        }
    }
}
"@
[EozMobs]::Run(__VIEW_W__, __VIEW_H__, @(__MAP__), @(__LIST__), __POLL_MS__)
`;

// ---- where the two windows are ------------------------------------------------------
function readSections(text) {
    const sections = new Map(); let current = null;
    for (const line of String(text).split(/\r?\n/)) {
        const head = /^\[(.+)\]\s*$/.exec(line); if (head) { const key = head[1].toLowerCase(); current = sections.get(key) || new Map(); sections.set(key, current); continue; }
        const split = line.indexOf('='); if (current && split > 0) current.set(line.slice(0, split).trim().toLowerCase(), line.slice(split + 1).trim());
    }
    return sections;
}
// The settings file stores a place as a share of the game window, from an edge or the middle.
function windowRect(section, view) {
    if (!section) return null;
    const width = Number(section.get('width')), height = Number(section.get('height')), x = Number.parseFloat(section.get('xpos')) / 100, y = Number.parseFloat(section.get('ypos')) / 100;
    if (![width, height, x, y].every(Number.isFinite) || width < 60 || height < 60 || width > 6000 || height > 6000) return null;
    const place = (from, share, size, full) => from === 'right' || from === 'bottom' ? full - share * full - size : from === 'center' ? full / 2 + share * full / 2 - size / 2 : share * full;
    return { x:Math.round(place(section.get('xref'), x, width, view.width)), y:Math.round(place(section.get('yref'), y, height, view.height)), width:Math.round(width), height:Math.round(height) };
}
function inside(rect, view) {
    const x = Math.max(0, rect.x), y = Math.max(0, rect.y), right = Math.min(view.width, rect.x + rect.width), bottom = Math.min(view.height, rect.y + rect.height);
    return right - x >= 60 && bottom - y >= 60 ? [x, y, right - x, bottom - y] : null;
}
function gameWindows(text, view) {
    const sections = readSections(text), skin = sections.get('main')?.get('uiskin') || 'default', layout = Number(sections.get(skin.toLowerCase())?.get('mapviewwnd')) || 0;
    const name = layout > 0 ? `mapviewwnd_${layout}` : 'mapviewwnd', map = sections.get(name), list = sections.get('trackingwnd');
    const mapRect = windowRect(map, view), listRect = windowRect(list, view), areas = { map:null, list:null, shown:map?.get('show') !== '0', tooBig:false };
    if (mapRect) { areas.tooBig = mapRect.width > MAX_SIDE || mapRect.height > MAX_SIDE; if (!areas.tooBig) areas.map = inside(mapRect, view); }
    // Only the lines of names: not the color buttons above or the sort boxes below.
    if (listRect && listRect.height >= 260) areas.list = inside({ x:listRect.x, y:listRect.y + 50, width:listRect.width, height:listRect.height - 50 - 140 }, view);
    return areas;
}
async function newestInterfaceFile(root, character, server) {
    const wanted = `ui_${character}_${server}`.toLowerCase(); let best = null;
    for (const name of await fsp.readdir(root)) {
        if (!/^UI_.+\.ini$/i.test(name) || !name.toLowerCase().startsWith(wanted)) continue;
        const stat = await fsp.stat(path.join(root, name)).catch(() => null);
        if (stat && stat.size < 5e6 && (!best || stat.mtimeMs > best.mtimeMs)) best = { file:path.join(root, name), mtimeMs:stat.mtimeMs };
    }
    return best;
}

class MobReader {
    // getSource: async () => ({ root, character, server }) for the character being played.
    constructor({ platform = process.platform, spawn = require('node:child_process').spawn, getSource = async () => null, onLook = () => {}, onState = () => {}, warn = console.warn, readFile = fsp.readFile, find = newestInterfaceFile, setTimeout:setTimer = setTimeout, clearTimeout:clearTimer = clearTimeout } = {}) {
        Object.assign(this, { platform, spawn, getSource, onLook, onState, warn, readFile, find, setTimer, clearTimer });
        this.supported = platform === 'win32'; this.running = false; this.child = null; this.buffer = ''; this.failures = 0; this.restartTimer = null; this.checkTimer = null; this.generation = 0;
        this.view = null; this.areas = null; this.seen = ''; this.sorted = true; this.status = 'off';
    }
    getState() { return { supported:this.supported, enabled:this.running, status:this.status }; }
    setStatus(status) { if (status !== this.status) { this.status = status; this.onState(this.getState()); } }
    start() { if (!this.supported || this.running) return this.supported; this.running = true; this.view = { width:0, height:0 }; this.setStatus('looking'); this.launch(); void this.check(); return true; }
    // Follow the windows when they are moved, resized or switched to another layout.
    async check() {
        const owner = this.generation;
        try {
            const source = await this.getSource(), newest = source && await this.find(source.root, source.character, source.server);
            if (!this.running || owner !== this.generation) return;
            if (!newest) this.setStatus('no-settings');
            else if (this.view?.width) {
                const [text, client] = await Promise.all([this.readFile(newest.file, 'latin1'), this.readFile(path.join(source.root, 'eqclient.ini'), 'latin1').catch(() => '')]);
                if (!this.running || owner !== this.generation) return;
                this.sorted = !/^TrackSortType=(?!DISTANCE\s*$)/im.test(client);
                const areas = gameWindows(text, this.view), key = JSON.stringify([areas.map, areas.list]);
                this.areas = areas;
                if (!areas.map) this.setStatus(areas.tooBig ? 'too-big' : 'no-map');
                if (key !== this.seen) { this.seen = key; this.relaunch(); }
            }
        } catch (error) { if (this.running && owner === this.generation) this.setStatus('no-settings'); }
        if (!this.running || owner !== this.generation) return;
        this.checkTimer = this.setTimer(() => void this.check(), SETTINGS_MS); this.checkTimer?.unref?.();
    }
    relaunch() { const child = this.child; this.child = null; try { child?.kill(); } catch { /* already gone */ } if (this.restartTimer) { this.clearTimer(this.restartTimer); this.restartTimer = null; } this.launch(); }
    launch() {
        if (!this.running) return;
        const none = [0, 0, 0, 0], script = MOB_SCRIPT.replace('__VIEW_W__', String(this.view.width)).replace('__VIEW_H__', String(this.view.height)).replace('__MAP__', (this.areas?.map || none).join(',')).replace('__LIST__', (this.areas?.list || none).join(',')).replace('__POLL_MS__', String(POLL_MS));
        let child;
        try { child = this.spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide:true, stdio:['ignore', 'pipe', 'pipe'], shell:false }); }
        catch (error) { this.failed(error); return; }
        this.child = child; this.buffer = '';
        child.stdout?.setEncoding?.('utf8'); child.stdout?.on('data', chunk => { if (this.child === child) this.receive(chunk); });
        let errorText = ''; child.stderr?.on('data', chunk => { if (errorText.length < 2000) errorText += String(chunk); });
        child.once('error', error => { if (this.child === child) this.failed(error); });
        child.once('exit', code => { if (this.child !== child) return; this.child = null; if (this.running) this.failed(new Error(`Mob reader exited (${code}). ${errorText.trim().slice(0, 400)}`)); });
    }
    receive(chunk) {
        this.buffer += String(chunk);
        const lines = this.buffer.split('\n'); this.buffer = lines.pop();
        if (this.buffer.length > 3000000) this.buffer = '';
        let list; const ready = lines.map(value => value.trim()).filter(Boolean);
        // Only the newest picture matters, but keep a newer name list if it came first.
        for (const line of ready) if (line.startsWith('look\t')) { const part = line.split('\t')[3]; if (part && part !== '=') list = part; }
        if (ready.length) this.consume(ready.at(-1), list);
    }
    consume(line, newerList) {
        this.failures = 0;
        if (line === 'none') { this.setStatus('no-game'); return; }
        const parts = line.split('\t');
        if (parts[0] === 'size') {
            const width = Number(parts[1]), height = Number(parts[2]);
            if (!(width >= 400 && height >= 300 && width <= 12000 && height <= 12000)) return;
            // The game window's size, needed to turn the saved shares into places.
            if (width !== this.view.width || height !== this.view.height) { this.view = { width, height }; this.seen = ''; if (this.checkTimer) this.clearTimer(this.checkTimer); this.generation++; void this.check(); }
            return;
        }
        if (parts[0] !== 'look') return;
        const picture = value => { const found = /^(\d{2,4}),(\d{2,4}),([A-Za-z0-9+/=]+)$/.exec(value || ''); return found && Number(found[1]) <= 1200 && Number(found[2]) <= 4000 ? { width:Number(found[1]), height:Number(found[2]), data:found[3] } : null; };
        const cursor = /^(-?\d{1,6}),(-?\d{1,6})$/.exec(parts[1] || ''), map = picture(parts[2]), list = newerList || parts[3];
        if (map) this.setStatus('reading');
        this.onLook({ map, list:list === '=' ? undefined : picture(list), cursor:cursor ? { x:Number(cursor[1]), y:Number(cursor[2]) } : null, sorted:this.sorted });
    }
    failed(error) {
        this.child = null; if (!this.running) return;
        this.setStatus('unavailable');
        const delay = RESTART_DELAYS_MS[Math.min(this.failures, RESTART_DELAYS_MS.length - 1)]; this.failures += 1;
        if (this.failures === 1 || this.failures % 5 === 0) this.warn(`[Eye of Zomm] mob reader unavailable; retrying in ${delay / 1000}s. ${error?.message || error}`);
        this.restartTimer = this.setTimer(() => { this.restartTimer = null; this.launch(); }, delay); this.restartTimer?.unref?.();
    }
    stop() {
        this.running = false; this.generation++;
        for (const timer of [this.restartTimer, this.checkTimer]) if (timer) this.clearTimer(timer);
        this.restartTimer = this.checkTimer = null; const child = this.child; this.child = null; try { child?.kill(); } catch { /* already gone */ }
        this.areas = null; this.seen = ''; this.setStatus('off');
    }
}
module.exports = { MobReader, gameWindows, windowRect, readSections, newestInterfaceFile, MOB_SCRIPT };
