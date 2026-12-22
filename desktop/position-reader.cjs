'use strict';
// Live position for the map, read off the screen.
//
// The Zomm interface shows X, Y and Z in small white text beside the compass. This
// looks at the top strip of EverQuest's window a few times a second and reads those
// numbers, the same way a person would. It never reads EverQuest's memory, sends
// input or touches game files, keeps no pictures, and is off until you turn it on.
//
// A hidden PowerShell child copies the strip from the screen and prints it as black
// and white dots; all reading happens here. If anything else covers the compass the
// numbers are simply not found and the last position stays.
const { GLYPHS, HEIGHT } = require('./position-glyphs.cjs');
const STRIP_HEIGHT = 72, POLL_MS = 350, LOST_AFTER_MS = 5000, RESTART_DELAYS_MS = [2000, 5000, 15000, 30000, 60000];

const POSITION_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class EozPosition {
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hWnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hWnd, ref Pt point);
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
    public static string Pack(Bitmap image) {
        int w = image.Width, h = image.Height, row = (w + 7) / 8;
        BitmapData data = image.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        byte[] px = new byte[data.Stride * h];
        try { Marshal.Copy(data.Scan0, px, 0, px.Length); } finally { image.UnlockBits(data); }
        byte[] bits = new byte[row * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            int i = y * data.Stride + x * 4;
            if (px[i] > 135 || px[i + 1] > 135 || px[i + 2] > 135) bits[y * row + x / 8] |= (byte)(128 >> (x % 8));
        }
        return Convert.ToBase64String(bits);
    }
    static void Say(string line) { Console.Out.WriteLine(line); Console.Out.Flush(); }
    public static void Run(int height, int pollMs) {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
        IntPtr hwnd = IntPtr.Zero; string last = ""; int quiet = 0;
        Bitmap image = null;
        while (true) {
            string line = "none";
            try {
                if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) hwnd = Find();
                Rect r; Pt at = new Pt();
                if (hwnd != IntPtr.Zero && !IsIconic(hwnd) && GetClientRect(hwnd, out r) && ClientToScreen(hwnd, ref at) && r.Right >= 400 && r.Bottom >= 300) {
                    int width = Math.Min(r.Right, 8000), tall = Math.Min(height, r.Bottom);
                    if (image == null || image.Width != width || image.Height != tall) { if (image != null) image.Dispose(); image = new Bitmap(width, tall, PixelFormat.Format32bppArgb); }
                    using (Graphics g = Graphics.FromImage(image)) g.CopyFromScreen(at.X, at.Y, 0, 0, new Size(width, tall), CopyPixelOperation.SourceCopy);
                    line = width + "\t" + tall + "\t" + Pack(image);
                }
            } catch { line = "none"; }
            if (line != last) { last = line; quiet = 0; Say(line); }
            else if (++quiet * pollMs >= 2000) { quiet = 0; Say("same"); }
            System.Threading.Thread.Sleep(line == "none" ? 1500 : pollMs);
        }
    }
}
"@
[EozPosition]::Run(__HEIGHT__, __POLL_MS__)
`;

// ---- reading (pure, tested without Windows) ---------------------------------
function unpack(width, height, bytes) {
    const row = Math.ceil(width / 8), dots = new Uint8Array(width * height);
    if (bytes.length < row * height) return null;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (bytes[y * row + (x >> 3)] & (128 >> (x & 7))) dots[y * width + x] = 1;
    return { width, height, dots };
}
const templates = Object.entries(GLYPHS).map(([character, rows]) => ({ character, width:rows[0].length, dots:new Set(rows.flatMap((row, y) => [...row].flatMap((cell, x) => cell === '#' ? [y * 32 + x] : []))) }));
// Which character a shape is, or '' when it is not clearly one of them.
function readShape(shape) {
    let best = null, second = Infinity;
    for (const template of templates) {
        if (Math.abs(template.width - shape.width) > 1) continue;
        let score = Infinity;
        for (const shift of [-1, 0, 1]) {
            let same = 0;
            for (const dot of shape.dots) if (template.dots.has(dot + shift)) same++;
            score = Math.min(score, shape.dots.length + template.dots.size - 2 * same);
        }
        if (!best || score < best.score) { if (best) second = Math.min(second, best.score); best = { character:template.character, score }; }
        else second = Math.min(second, score);
    }
    return best && best.score <= 9 && second - best.score >= 3 ? best.character : '';
}
// Joined groups of lit dots, ignoring anything too big to be a character.
function shapes(image, area) {
    const { width, dots } = image, x0 = Math.max(0, area.x), y0 = Math.max(0, area.y), x1 = Math.min(width, area.x + area.width), y1 = Math.min(image.height, area.y + area.height);
    const seen = new Uint8Array(dots.length), found = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const start = y * width + x;
        if (!dots[start] || seen[start]) continue;
        const stack = [start], cells = []; seen[start] = 1;
        let left = x, right = x, top = y, bottom = y;
        while (stack.length) {
            const at = stack.pop(), cx = at % width, cy = (at - cx) / width;
            if (cells.length < 130) cells.push(at);
            if (cx < left) left = cx; if (cx > right) right = cx; if (cy < top) top = cy; if (cy > bottom) bottom = cy;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const nx = cx + dx, ny = cy + dy, next = ny * width + nx;
                if (nx >= x0 && nx < x1 && ny >= y0 && ny < y1 && dots[next] && !seen[next]) { seen[next] = 1; stack.push(next); }
            }
        }
        const w = right - left + 1, h = bottom - top + 1;
        if (w <= 10 && h <= HEIGHT + 1) found.push({ x:left, y:top, width:w, height:h, dots:cells.map(at => (Math.floor(at / width) - top) * 32 + at % width - left) });
    }
    return found;
}
function readPosition(image, near = null) {
    if (!image) return null;
    const area = near ? { x:near.x - 14, y:near.y - 14, width:270, height:70 } : { x:0, y:0, width:image.width, height:image.height };
    const all = shapes(image, area), letters = [], dashes = [];
    for (const shape of all) {
        if (Math.abs(shape.height - HEIGHT) <= 1 && shape.width >= 3) { const character = readShape(shape); if (character) letters.push({ ...shape, character }); }
        else if (shape.height <= 2 && shape.width >= 2 && shape.width <= 5) dashes.push(shape);
    }
    // The number that starts just right of a label and runs without a real gap.
    const numberAfter = label => {
        const row = letters.filter(item => Math.abs(item.y - label.y) <= 1 && item.x > label.x + label.width && /\d/.test(item.character)).sort((a, b) => a.x - b.x);
        let text = '', end = null, start = null;
        for (const item of row) {
            if (end === null ? item.x - label.x > 40 : item.x - end > 6) break;
            text += item.character; end = item.x + item.width; if (start === null) start = item.x;
        }
        if (!text || text.length > 5) return null;
        const minus = dashes.some(dash => dash.x > label.x + label.width - 1 && dash.x < start && start - (dash.x + dash.width) <= 5 && dash.y - label.y >= 4 && dash.y - label.y <= 8);
        return Number(text) * (minus ? -1 : 1);
    };
    for (const first of letters.filter(item => item.character === 'X')) {
        // Beside each other (the Zomm interface) or one under another.
        const beside = (character, low, high) => letters.find(item => item.character === character && Math.abs(item.y - first.y) <= 1 && item.x - first.x >= low && item.x - first.x <= high);
        const below = (character, step) => letters.find(item => item.character === character && Math.abs(item.x - first.x) <= 2 && Math.abs(item.y - first.y - step) <= 1);
        const second = beside('Y', 40, 110) || below('Y', 18), third = beside('Z', 90, 220) || below('Z', 36);
        if (!second || !third) continue;
        const values = [first, second, third].map(numberAfter);
        if (values.every(Number.isFinite) && values.every(value => Math.abs(value) <= 30000)) return { x:values[0], y:values[1], z:values[2], at:{ x:first.x, y:first.y } };
    }
    return null;
}
function parseStrip(line) {
    const [width, height, data = ''] = String(line || '').split('\t');
    if (!/^\d{3,4}$/.test(width) || !/^\d{1,3}$/.test(height) || !data || data.length > 400000) return null;
    return unpack(Number(width), Number(height), Buffer.from(data, 'base64'));
}

class PositionReader {
    constructor({ platform = process.platform, spawn = require('node:child_process').spawn, onPosition = () => {}, onState = () => {}, warn = console.warn, now = Date.now, setTimeout:setTimer = setTimeout, clearTimeout:clearTimer = clearTimeout } = {}) {
        Object.assign(this, { platform, spawn, onPosition, onState, warn, now, setTimer, clearTimer });
        this.supported = platform === 'win32'; this.running = false; this.child = null; this.buffer = ''; this.failures = 0; this.restartTimer = null;
        this.near = null; this.last = null; this.pending = null; this.readAt = 0; this.startedAt = 0; this.status = 'off';
    }
    getState() { return { supported:this.supported, enabled:this.running, status:this.status }; }
    setStatus(status) { if (status !== this.status) { this.status = status; this.onState(this.getState()); } }
    start() { if (!this.supported || this.running) return this.supported; this.running = true; this.startedAt = this.now(); this.setStatus('looking'); this.launch(); return true; }
    launch() {
        if (!this.running) return;
        const script = POSITION_SCRIPT.replace('__HEIGHT__', String(STRIP_HEIGHT)).replace('__POLL_MS__', String(POLL_MS));
        let child;
        try { child = this.spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide:true, stdio:['ignore', 'pipe', 'pipe'], shell:false }); }
        catch (error) { this.failed(error); return; }
        this.child = child; this.buffer = '';
        child.stdout?.setEncoding?.('utf8'); child.stdout?.on('data', chunk => this.receive(chunk));
        let errorText = ''; child.stderr?.on('data', chunk => { if (errorText.length < 2000) errorText += String(chunk); });
        child.once('error', error => { if (this.child === child) this.failed(error); });
        child.once('exit', code => { if (this.child !== child) return; this.child = null; if (this.running) this.failed(new Error(`Position reader exited (${code}). ${errorText.trim().slice(0, 400)}`)); });
    }
    receive(chunk) {
        this.buffer += String(chunk);
        const lines = this.buffer.split('\n'); this.buffer = lines.pop();
        if (this.buffer.length > 500000) this.buffer = '';
        // Only the newest strip matters if several arrived together.
        const line = lines.map(value => value.trim()).filter(Boolean).pop();
        if (line) this.consume(line);
    }
    consume(line) {
        const time = this.now(); this.failures = 0;
        if (line === 'none') { this.near = null; this.setStatus('no-game'); return; }
        if (line === 'same') { if (this.last && this.status === 'reading') { this.readAt = time; this.onPosition({ ...this.last, at:time }); } else if (time - Math.max(this.readAt, this.startedAt) > LOST_AFTER_MS) this.setStatus('not-found'); return; }
        const image = parseStrip(line), found = (this.near && readPosition(image, this.near)) || readPosition(image);
        if (!found) { if (this.status !== 'not-found' && time - Math.max(this.readAt, this.startedAt) > LOST_AFTER_MS) { this.near = null; this.setStatus('not-found'); } return; }
        this.near = found.at;
        const next = { x:found.x, y:found.y, z:found.z };
        // One odd reading (a number caught mid-change) must not throw the arrow
        // across the zone; a real teleport or zone line reads the same way twice.
        const far = this.last && Math.hypot(next.x - this.last.x, next.y - this.last.y, next.z - this.last.z) > 150;
        if (far && !(this.pending && Math.hypot(next.x - this.pending.x, next.y - this.pending.y, next.z - this.pending.z) <= 150)) { this.pending = next; return; }
        this.pending = null; this.last = next; this.readAt = time; this.setStatus('reading');
        this.onPosition({ ...next, at:time });
    }
    failed(error) {
        this.child = null; if (!this.running) return;
        this.setStatus('unavailable');
        const delay = RESTART_DELAYS_MS[Math.min(this.failures, RESTART_DELAYS_MS.length - 1)]; this.failures += 1;
        if (this.failures === 1 || this.failures % 5 === 0) this.warn(`[Eye of Zomm] position reader unavailable; retrying in ${delay / 1000}s. ${error?.message || error}`);
        this.restartTimer = this.setTimer(() => { this.restartTimer = null; this.launch(); }, delay); this.restartTimer?.unref?.();
    }
    stop() {
        this.running = false; if (this.restartTimer) { this.clearTimer(this.restartTimer); this.restartTimer = null; }
        const child = this.child; this.child = null; try { child?.kill(); } catch { /* already gone */ }
        this.near = this.last = this.pending = null; this.setStatus('off');
    }
}
module.exports = { PositionReader, readPosition, readShape, parseStrip, unpack, POSITION_SCRIPT, STRIP_HEIGHT };
