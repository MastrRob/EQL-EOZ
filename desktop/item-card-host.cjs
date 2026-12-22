'use strict';
// Item card at the mouse: the full stats of a drop hovered in Current target,
// which is too small to hold them. One click-through window that follows the
// cursor while it stays over the panel. It only draws the item it is given.

const path = require('node:path');
const IPC_CARD = 'eye-of-zomm:item-card';
const CARD_EVENT = 'eye-of-zomm:item-card-state';
const FOLLOW_MS = 33, GAP = 16, WIDTH = 420;

// Below and right of the cursor; to its left, or up, where it would not fit.
function cardPosition(cursor, size, area) {
    const right = cursor.x + GAP, left = cursor.x - GAP - size.width;
    const x = right + size.width <= area.x + area.width ? right : left >= area.x ? left : Math.max(area.x, area.x + area.width - size.width);
    const y = Math.max(area.y, Math.min(cursor.y + GAP, area.y + area.height - size.height));
    return { x:Math.round(x), y:Math.round(y), width:size.width, height:size.height };
}
const inside = (point, box) => point.x >= box.x && point.x < box.x + box.width && point.y >= box.y && point.y < box.y + box.height;

class ItemCardHost {
    constructor({ electron, origin, warn = console.warn, setInterval:every = setInterval, clearInterval:stop = clearInterval }) {
        Object.assign(this, { electron, origin, warn, every, stop });
        this.window = null; this.ready = false; this.disposed = false; this.owner = null; this.state = { card:null, serial:0 }; this.size = null; this.timer = null;
    }
    pageUrl() { return `${this.origin}/item-card.html`; }
    initialize() {
        this.electron.ipcMain.handle(IPC_CARD, (event, action, value) => {
            const win = this.window;
            if (!win || win.isDestroyed() || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || event.senderFrame?.url !== this.pageUrl()) throw new Error('Item card request is unavailable.');
            if (action === 'get-state') return this.state;
            if (action === 'size') { this.measured(value); return { ok:true }; }
            throw new Error('Unknown item card action.');
        });
    }
    show(card, owner) {
        if (this.disposed) return;
        if (!card || !owner || owner.isDestroyed()) { this.hide(); return; }
        this.owner = owner; this.size = null; this.state = { card, serial:this.state.serial + 1 };
        if (!this.window) this.create();
        else if (this.ready) this.window.webContents.send(CARD_EVENT, this.state);
        if (this.timer === null) { this.timer = this.every(() => this.follow(), FOLLOW_MS); this.timer?.unref?.(); }
    }
    hide() {
        if (this.timer !== null) { this.stop(this.timer); this.timer = null; }
        this.owner = null; this.size = null;
        if (this.window && !this.window.isDestroyed()) this.window.hide();
    }
    // The page has drawn card `serial`: an answer about an earlier one is ignored.
    measured(value) {
        if (value?.serial !== this.state.serial || !this.owner || !(value.height > 0) || !(value.width > 0)) return;
        this.size = { width:Math.min(900, Math.ceil(value.width)), height:Math.min(1600, Math.ceil(value.height)) };
        this.follow(); if (this.size && !this.window.isDestroyed()) this.window.showInactive();
    }
    follow() {
        const { owner, window:win } = this;
        const cursor = this.electron.screen.getCursorScreenPoint();
        // Leaving the panel can go unreported while it ignores the mouse.
        if (!owner || owner.isDestroyed() || !owner.isVisible() || !inside(cursor, owner.getBounds())) { this.hide(); return; }
        if (!this.size || !win || win.isDestroyed()) return;
        const next = cardPosition(cursor, this.size, this.electron.screen.getDisplayNearestPoint(cursor).workArea), now = win.getBounds();
        if (Object.keys(next).some(key => next[key] !== now[key])) win.setBounds(next);
    }
    create() {
        const win = new this.electron.BrowserWindow({ width:WIDTH, height:600, show:false, frame:false, transparent:true, backgroundColor:'#00000000', title:'Eye of Zomm — Item', skipTaskbar:true,
            autoHideMenuBar:true, resizable:false, movable:false, focusable:false, maximizable:false, minimizable:false, fullscreenable:false, hasShadow:false, alwaysOnTop:true,
            webPreferences:{ preload:path.join(__dirname, 'item-card-preload.cjs'), sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true, backgroundThrottling:false, partition:'eoz-item-card' } });
        this.window = win; this.ready = false;
        win.setAlwaysOnTop(true, 'screen-saver');
        win.setIgnoreMouseEvents(true);
        win.webContents.setWindowOpenHandler(() => ({ action:'deny' }));
        win.webContents.on('will-navigate', (event, url) => { if (url !== this.pageUrl()) event.preventDefault(); });
        win.webContents.on('will-attach-webview', event => event.preventDefault());
        win.webContents.on('did-finish-load', () => { this.ready = true; win.webContents.send(CARD_EVENT, this.state); });
        win.webContents.on('render-process-gone', () => { this.hide(); if (!win.isDestroyed()) win.destroy(); });
        win.on('closed', () => { if (this.window === win) { this.window = null; this.ready = false; } });
        void win.loadURL(this.pageUrl()).catch(error => this.warn(error));
    }
    dispose() {
        if (this.disposed) return;
        this.hide(); this.disposed = true; this.electron.ipcMain.removeHandler(IPC_CARD);
        const win = this.window; this.window = null;
        if (win && !win.isDestroyed()) win.destroy();
    }
}
module.exports = { ItemCardHost, cardPosition, IPC_CARD, CARD_EVENT };
