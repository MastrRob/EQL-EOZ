'use strict';
// Alert board: an opaque, full-screen status page pinned to a chosen monitor
// (for example a Corsair XENEON EDGE). It shows the shared session's alerts,
// countdowns and recent trigger fires. Like the overlays, it only presents a
// bounded snapshot from the one main-renderer session; it has no parser,
// timer engine, log reader or file access of its own. Its single command is
// "acknowledge", which is forwarded to that session.

const path = require('node:path');

const IPC_BOARD = 'eye-of-zomm:alert-board';
const IPC_CONTROL = 'eye-of-zomm:alert-board-control';
const STATE_EVENT = 'eye-of-zomm:alert-board-state';
const ACK_SHORTCUT = 'CommandOrControl+Alt+A';
const MAX_TIMERS = 12;
const text = (value, limit = 240) => String(value ?? '').slice(0, limit);
const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const color = value => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '';

function normalizeBoardPreferences(raw) {
    const displayId = Number(raw?.displayId);
    return { schemaVersion:1, enabled:raw?.enabled === true, displayId:Number.isSafeInteger(displayId) ? displayId : null,
        fontScale:Math.max(0.75, Math.min(2, Number(raw?.fontScale) || 1)),
        // Alerts over the game: auto = while the board is off.
        bannerMode:['auto', 'always', 'off'].includes(raw?.bannerMode) ? raw.bannerMode : 'auto' };
}

function displayLabel(display, index) {
    const { width, height } = display.size || display.bounds || {};
    return `${text(display.label || `Display ${index + 1}`, 80)} (${width}×${height})${display.internal ? ' · built-in' : ''}`;
}

// The page receives only what it draws: names, deadlines, counts. No log
// lines, paths, character sheets or parse event feeds cross this boundary.
function effects(list, limit) {
    return (Array.isArray(list) ? list : []).slice(0, limit).map(effect => ({ id:text(effect.id, 100), name:text(effect.name, 80), target:text(effect.target, 80),
        remainingMs:number(effect.remainingMs), durationMs:number(effect.durationMs), estimated:effect.estimated === true, ambiguous:effect.ambiguous === true, fresh:effect.fresh === true, open:effect.open === true,
        kind:text(effect.kind, 16), harmful:effect.harmful === true, alternatives:(Array.isArray(effect.alternatives) ? effect.alternatives : []).slice(0, 4).map(name => text(name, 80)) }));
}

// Your own "Charm: <pet>" count-up says what the pet bar already shows. Same rule
// as isPetTimer in app/combat-sections.js.
function isPetTimer(timer, pet) {
    return Boolean(timer?.countUp && pet?.status === 'active' && pet.name && /charm|pet/i.test(String(timer.label || '')) && String(timer.label).toLowerCase().includes(String(pet.name).toLowerCase()));
}

function boardSnapshot(snapshot, now = Date.now()) {
    const session = snapshot?.session || {};
    const timers = session.timers || {};
    const parse = session.parse || {};
    const active = (parse.encounters || []).find(encounter => encounter.active);
    return {
        at:now, available:Boolean(snapshot), character:text(session.character, 80), zone:text(session.zone, 120),
        alerts:(timers.alerts || []).slice(-8).map(alert => ({ id:text(alert.id, 100), label:text(alert.label), count:Math.max(1, Math.round(number(alert.count))), createdAt:number(alert.createdAt), expiresAt:number(alert.expiresAt) })),
        timers:(timers.timers || []).filter(timer => timer.visible !== false && timer.status !== 'ended' && !isPetTimer(timer, session.fight?.petState)).slice(0, MAX_TIMERS).map(timer => ({
            id:text(timer.id, 100), label:text(timer.label), status:timer.status === 'paused' ? 'paused' : 'running',
            durationMs:number(timer.durationSeconds) * 1000, remainingMs:number(timer.remainingMs), countUp:timer.countUp === true,
            warningMs:number(timer.warningSeconds) * 1000, lowMs:number(timer.lowSeconds ?? 5) * 1000,
            color:color(timer.color), warningColor:color(timer.warningColor), lowColor:color(timer.lowColor) })),
        notifications:(timers.notifications || []).slice(-4).map(item => ({ id:text(item.id, 100), label:text(item.label), expiresAt:number(item.expiresAt) })),
        recent:(timers.recent || []).slice(-10).reverse().map(item => ({ id:text(item.id, 100), label:text(item.label), priority:['high', 'critical'].includes(item.priority) ? item.priority : 'normal', at:number(item.at) })),
        // The fight tracker knows your charmed pet and names the mob you are
        // actually hitting; the parser's encounter is only a fallback.
        fight:session.fight?.fight && !session.fight.fight.kept ? { name:text(session.fight.fight.target, 120), active:session.fight.fight.active === true, duration:Math.round(number(session.fight.fight.seconds)),
            youDps:Math.round(number(session.fight.fight.youDps)), petDps:Math.round(number(session.fight.fight.petDps)), dps:Math.round(number(session.fight.fight.totalDps)), ...(number(session.fight.fight.petOwnDps) > 0 ? { petOwnDps:Math.round(number(session.fight.fight.petOwnDps)) } : {}),
            damage:Math.round(number(session.fight.fight.you) + number(session.fight.fight.pet)) }
            : active ? { name:text(active.name, 120), active:true, duration:Math.round(number(active.duration)), youDps:Math.round(number(active.dps)), petDps:0, dps:Math.round(number(active.dps)), damage:Math.round(number(active.damage)) } : null,
        pet:text(session.fight?.pet, 80),
        petState:session.fight?.petState ? { name:text(session.fight.petState.name, 80), kind:session.fight.petState.kind === 'summoned' ? 'summoned' : 'charmed',
            status:['active', 'broke', 'died'].includes(session.fight.petState.status) ? session.fight.petState.status : 'active', forMs:number(session.fight.petState.forMs) } : null,
        classes:{ classes:(Array.isArray(session.classes?.classes) ? session.classes.classes : []).slice(0, 3).map(code => text(code, 3)), complete:session.classes?.complete === true, race:text(session.classes?.race, 40) },
        defense:session.defense ? { stance:text(session.defense.stance, 40), swings:number(session.defense.swings), takenPerSecond:number(session.defense.takenPerSecond),
            missedPercent:number(session.defense.missedPercent), avoidedPercent:number(session.defense.avoidedPercent) } : null,
        disciplines:(Array.isArray(session.spells?.disciplines) ? session.spells.disciplines : []).slice(0, 12).map(item => ({ name:text(item.name, 80), readyInMs:number(item.readyInMs) })),
        cooldowns:session.spells?.settings?.overlayCooldowns === false ? [] : (Array.isArray(session.spells?.cooldowns) ? session.spells.cooldowns : []).slice(0, 12).map(item => ({ name:text(item.name, 80), readyInMs:number(item.readyInMs), totalMs:number(item.totalMs), spell:item.spell === true })),
        tankingMode:['auto', 'always', 'off'].includes(session.spells?.settings?.overlayTanking) ? session.spells.settings.overlayTanking : 'auto',
        buffsKnown:session.spells?.primed === true,
        onYou:{ harmful:effects(session.spells?.harmful, 12), buffs:effects(session.spells?.buffs, 30) }, mine:effects(session.spells?.mine, 24),
        spellsReady:Number(session.spells?.catalog?.count) > 0,
        stats:session.stats ? { xpPerHour:number(session.stats.xpPerHour), toLevelMinutes:session.stats.toLevelMinutes === null ? null : Math.round(number(session.stats.toLevelMinutes)),
            toLevelKnown:session.stats.toLevelKnown === true, killsPerHour:Math.round(number(session.stats.killsPerHour)), coinPerHour:Math.round(number(session.stats.coinPerHour)), active:session.stats.active === true } : null,
        lastTell:session.stats?.lastTell ? { from:text(session.stats.lastTell.from, 40), text:text(session.stats.lastTell.text, 200), at:number(session.stats.lastTell.at) } : null,
        sessionDps:Math.round(number(parse.sessionDps))
    };
}

class AlertBoardHost {
    constructor({ electron, origin, getMainWindow, showMain, sendCommand, readPreferences, writePreferences, warn = console.warn, now = Date.now, onState = () => {} }) {
        Object.assign(this, { onState, electron, origin, getMainWindow, showMain, sendCommand, readPreferences, writePreferences, warn, now });
        this.preferences = normalizeBoardPreferences({});
        this.window = null; this.ready = false; this.state = boardSnapshot(null, now()); this.disposed = false;
        this.writeQueue = Promise.resolve(); this.shortcutRegistered = false;
        this.onDisplaysChanged = () => this.place();
    }

    pageUrl() { return `${this.origin}/alert-board.html`; }

    async initialize() {
        try { this.preferences = normalizeBoardPreferences(await this.readPreferences()); } catch { this.preferences = normalizeBoardPreferences({}); }
        this.electron.ipcMain.handle(IPC_BOARD, (event, action, value) => this.handleBoardRequest(event, action, value));
        this.electron.ipcMain.handle(IPC_CONTROL, (event, action, value) => this.handleControlRequest(event, action, value));
        for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) this.electron.screen.on(name, this.onDisplaysChanged);
        // A global hotkey acknowledges critical alerts without leaving the game.
        // It only reaches Eye of Zomm; nothing is sent to EverQuest.
        try { this.shortcutRegistered = this.electron.globalShortcut.register(ACK_SHORTCUT, () => this.acknowledge('')) === true; }
        catch { this.shortcutRegistered = false; }
        this.place();
        return this.getControlState();
    }

    displays() { return this.electron.screen.getAllDisplays(); }
    targetDisplay() {
        const displays = this.displays();
        return displays.find(display => display.id === this.preferences.displayId) || null;
    }

    getControlState() {
        const primary = this.electron.screen.getPrimaryDisplay?.()?.id;
        return { ...this.preferences, shortcut:ACK_SHORTCUT.replace('CommandOrControl', 'Ctrl'), shortcutRegistered:this.shortcutRegistered,
            showing:Boolean(this.window && !this.window.isDestroyed() && this.window.isVisible()),
            displays:this.displays().map((display, index) => ({ id:display.id, label:displayLabel(display, index), primary:display.id === primary })) };
    }

    isMain(event) {
        const main = this.getMainWindow();
        return Boolean(main && !main.isDestroyed() && event.sender === main.webContents && event.senderFrame === main.webContents.mainFrame &&
            event.senderFrame?.url === `${this.origin}/`);
    }
    isBoard(event) {
        const win = this.window;
        return Boolean(win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame &&
            event.senderFrame?.url === this.pageUrl());
    }

    async handleControlRequest(event, action, value) {
        if (!this.isMain(event)) throw new Error('Alert board control is unavailable.');
        if (action === 'get-state') return this.getControlState();
        if (action === 'set') {
            if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid alert board settings.');
            const next = { ...this.preferences };
            if (typeof value.enabled === 'boolean') next.enabled = value.enabled;
            if (value.displayId !== undefined) {
                if (!this.displays().some(display => display.id === value.displayId)) throw new Error('That display is not connected.');
                next.displayId = value.displayId;
            }
            if (value.fontScale !== undefined) next.fontScale = value.fontScale;
            if (value.bannerMode !== undefined) next.bannerMode = value.bannerMode;
            this.preferences = normalizeBoardPreferences(next);
            this.place(); this.push(); await this.save();
            return this.getControlState();
        }
        if (action === 'test') { this.flashTest(); return this.getControlState(); }
        throw new Error('Unknown alert board action.');
    }

    async handleBoardRequest(event, action, value) {
        if (!this.isBoard(event)) throw new Error('Alert board request is unavailable.');
        if (action === 'get-state') return this.payload();
        if (action === 'acknowledge') {
            const id = typeof value === 'string' ? value.slice(0, 100) : '';
            this.acknowledge(id); return { ok:true };
        }
        if (action === 'show-main') { this.showMain(); return { ok:true }; }
        throw new Error('Unknown alert board action.');
    }

    acknowledge(id) {
        // Clear locally at once so a tap feels instant; the session confirms
        // on its next snapshot.
        this.state = { ...this.state, alerts:id ? this.state.alerts.filter(alert => alert.id !== id) : [] };
        this.push();
        try { this.sendCommand({ action:'timer:acknowledge', payload:id ? { id } : {} }); } catch (error) { this.warn(error); }
    }

    flashTest() {
        this.state = { ...this.state, alerts:[...this.state.alerts, { id:`test-${this.now()}`, label:'Test alert', count:1, createdAt:this.now(), expiresAt:this.now() + 8000 }].slice(-8) };
        this.push();
    }

    update(snapshot) {
        if (this.disposed) return;
        const next = boardSnapshot(snapshot, this.now());
        // Keep a pending local test alert until it is tapped.
        const tests = this.state.alerts.filter(alert => alert.id.startsWith('test-') && alert.expiresAt > this.now());
        next.alerts = [...next.alerts, ...tests].slice(-8);
        this.state = next;
        this.push();
    }
    markUnavailable() { this.state = { ...boardSnapshot(null, this.now()), alerts:[] }; this.push(); }

    payload() { return { ...this.state, fontScale:this.preferences.fontScale, shortcut:ACK_SHORTCUT.replace('CommandOrControl', 'Ctrl') }; }
    // The board is on and its monitor is connected.
    boardShown() { return Boolean(this.preferences.enabled && this.targetDisplay()); }
    bannerWanted() { return this.preferences.bannerMode === 'always' || (this.preferences.bannerMode === 'auto' && !this.boardShown()); }
    push() { try { this.onState(this.state, { fontScale:this.preferences.fontScale }); } catch (error) { this.warn(error); } const win = this.window; if (win && !win.isDestroyed() && this.ready) win.webContents.send(STATE_EVENT, this.payload()); }

    place() {
        if (this.disposed) return;
        const display = this.preferences.enabled ? this.targetDisplay() : null;
        if (!display) { if (this.window && !this.window.isDestroyed()) this.window.hide(); return; }
        const win = this.window && !this.window.isDestroyed() ? this.window : this.create(display);
        const bounds = display.bounds;
        if (win.isFullScreen?.()) win.setFullScreen(false);
        win.setBounds({ x:bounds.x, y:bounds.y, width:bounds.width, height:bounds.height });
        if (this.ready) { win.showInactive(); win.setFullScreen(true); }
    }

    create(display) {
        const { x, y, width, height } = display.bounds;
        const win = new this.electron.BrowserWindow({ x, y, width, height, show:false, frame:false, backgroundColor:'#05080c',
            title:'Eye of Zomm — Alert board', skipTaskbar:true, autoHideMenuBar:true, resizable:false, maximizable:false, minimizable:false,
            fullscreenable:true, hasShadow:false,
            webPreferences:{ preload:path.join(__dirname, 'alert-board-preload.cjs'), sandbox:true, contextIsolation:true, nodeIntegration:false,
                webSecurity:true, backgroundThrottling:false, partition:'eoz-alert-board' } });
        this.window = win; this.ready = false;
        win.webContents.setWindowOpenHandler(() => ({ action:'deny' }));
        win.webContents.on('will-navigate', (event, url) => { if (url !== this.pageUrl()) event.preventDefault(); });
        win.webContents.on('will-attach-webview', event => event.preventDefault());
        win.webContents.on('did-finish-load', () => { this.ready = true; this.place(); this.push(); });
        win.webContents.on('render-process-gone', () => { this.ready = false; });
        // Closing the board (Alt+F4) turns it off rather than leaving a hidden window.
        win.on('close', event => { if (!this.disposed) { event.preventDefault(); this.preferences = normalizeBoardPreferences({ ...this.preferences, enabled:false }); win.hide(); void this.save().catch(this.warn); } });
        win.on('closed', () => { if (this.window === win) { this.window = null; this.ready = false; } });
        void win.loadURL(this.pageUrl()).catch(error => this.warn(error));
        return win;
    }

    save() {
        const preferences = { ...this.preferences };
        this.writeQueue = this.writeQueue.catch(() => {}).then(() => this.writePreferences(preferences));
        return this.writeQueue;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.electron.ipcMain.removeHandler(IPC_BOARD); this.electron.ipcMain.removeHandler(IPC_CONTROL);
        for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) this.electron.screen.removeListener?.(name, this.onDisplaysChanged);
        if (this.shortcutRegistered) { try { this.electron.globalShortcut.unregister(ACK_SHORTCUT); } catch { /* shutting down */ } }
        const win = this.window; this.window = null;
        if (win && !win.isDestroyed()) win.destroy();
    }
}

module.exports = { AlertBoardHost, boardSnapshot, normalizeBoardPreferences, ACK_SHORTCUT, IPC_BOARD, IPC_CONTROL, STATE_EVENT };
