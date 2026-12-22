'use strict';
// Alert banner: a click-through red banner over the game for people without a
// second screen. It shows the same critical alerts as the alert board, plus a
// broken charm or dead pet, and nothing when there is no alert. It only draws a
// bounded state pushed from this process; it has no commands of its own.

const path = require('node:path');
const { screenBounds } = require('./screen-bounds.cjs');
const IPC_BANNER = 'eye-of-zomm:alert-banner';
const BANNER_EVENT = 'eye-of-zomm:alert-banner-state';
const PET_ALERT_MS = 8000;

function bannerAlert(state, now = Date.now()) {
    const alerts = (state?.alerts || []).filter(alert => !alert.expiresAt || alert.expiresAt > now), alert = alerts.at(-1);
    if (alert) return { id:alert.id, label:alert.label + (alert.count > 1 ? ` ×${alert.count}` : ''), note:alerts.length > 1 ? `+${alerts.length - 1} more` : '', expiresAt:alert.expiresAt || 0 };
    const pet = state?.petState, age = pet ? Number(pet.forMs) + Math.max(0, now - Number(state.at || now)) : Infinity;
    if (pet && pet.status !== 'active' && age < PET_ALERT_MS) return { id:`pet-${pet.name}`, label:pet.status === 'broke' ? 'Charm broke' : 'Your pet died', note:pet.name, expiresAt:now + PET_ALERT_MS - age };
    return null;
}

class AlertBannerHost {
    constructor({ electron, origin, isWanted = () => true, warn = console.warn, now = Date.now, setTimeout:setTimer = setTimeout, clearTimeout:clearTimer = clearTimeout }) {
        Object.assign(this, { electron, origin, isWanted, warn, now, setTimer, clearTimer });
        this.window = null; this.ready = false; this.disposed = false; this.focused = true; this.gameBounds = null; this.state = null; this.alert = null; this.timer = null; this.fontScale = 1;
    }
    pageUrl() { return `${this.origin}/alert-banner.html`; }
    initialize() {
        this.electron.ipcMain.handle(IPC_BANNER, (event, action) => {
            const win = this.window;
            if (!win || win.isDestroyed() || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || event.senderFrame?.url !== this.pageUrl() || action !== 'get-state') throw new Error('Alert banner request is unavailable.');
            return this.payload();
        });
    }
    setGameFocus(focused) { this.focused = focused !== false; this.refresh(); }
    setGameBounds(bounds) { this.gameBounds = bounds ? { ...bounds } : null; if (this.alert) this.refresh(); }
    // `state` is the board's bounded state (see boardSnapshot).
    update(state, { fontScale = 1 } = {}) { this.state = state; this.fontScale = fontScale; this.refresh(); }
    payload() { return { alert:this.alert, fontScale:this.fontScale }; }
    refresh() {
        if (this.disposed) return;
        this.clearTimer(this.timer); this.timer = null;
        const wanted = this.isWanted();
        this.alert = wanted ? bannerAlert(this.state, this.now()) : null;
        if (this.alert && !this.window) this.create();
        const win = this.window;
        if (!win || win.isDestroyed()) return;
        if (!this.alert || !this.focused) { win.hide(); }
        else { win.setBounds(this.place()); if (this.ready) { win.webContents.send(BANNER_EVENT, this.payload()); win.showInactive(); } }
        if (this.alert?.expiresAt) { this.timer = this.setTimer(() => this.refresh(), Math.max(50, this.alert.expiresAt - this.now())); this.timer?.unref?.(); }
    }
    // Centered near the top of the game window, or of the main screen.
    place() {
        const area = screenBounds(this.electron.screen, this.gameBounds) || (this.electron.screen.getPrimaryDisplay?.() || this.electron.screen.getAllDisplays()[0]).workArea;
        const width = Math.round(Math.min(720 * this.fontScale, area.width * 0.8)), height = Math.round(130 * this.fontScale);
        return { x:Math.round(area.x + (area.width - width) / 2), y:Math.round(area.y + area.height * 0.08), width, height };
    }
    create() {
        const win = new this.electron.BrowserWindow({ ...this.place(), show:false, frame:false, transparent:true, backgroundColor:'#00000000', title:'Eye of Zomm — Alert banner',
            skipTaskbar:true, autoHideMenuBar:true, resizable:false, movable:false, focusable:false, maximizable:false, minimizable:false, fullscreenable:false, hasShadow:false, alwaysOnTop:true,
            webPreferences:{ preload:path.join(__dirname, 'alert-banner-preload.cjs'), sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true, backgroundThrottling:false, partition:'eoz-alert-banner' } });
        this.window = win; this.ready = false;
        win.setAlwaysOnTop(true, 'screen-saver');
        win.setIgnoreMouseEvents(true); // Every click goes to the game.
        win.webContents.setWindowOpenHandler(() => ({ action:'deny' }));
        win.webContents.on('will-navigate', (event, url) => { if (url !== this.pageUrl()) event.preventDefault(); });
        win.webContents.on('will-attach-webview', event => event.preventDefault());
        win.webContents.on('did-finish-load', () => { this.ready = true; this.refresh(); });
        win.webContents.on('render-process-gone', () => { this.ready = false; if (!win.isDestroyed()) win.destroy(); });
        win.on('closed', () => { if (this.window === win) { this.window = null; this.ready = false; } });
        void win.loadURL(this.pageUrl()).catch(error => this.warn(error));
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true; this.clearTimer(this.timer); this.electron.ipcMain.removeHandler(IPC_BANNER);
        const win = this.window; this.window = null;
        if (win && !win.isDestroyed()) win.destroy();
    }
}
module.exports = { AlertBannerHost, bannerAlert, IPC_BANNER, BANNER_EVENT };
