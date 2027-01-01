import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { renderTarget, lootVerdict, sortLoot } from '../app/target-panel.js';
import { bannerView } from '../app/alert-banner.js';
import { isPetTimer } from '../app/combat-sections.js';
import { FightTracker } from '../app/fight-tracker.js';
const require = createRequire(import.meta.url);
const { AlertBannerHost, bannerAlert } = require('../desktop/alert-banner-host.cjs');
const { AlertBoardHost, boardSnapshot } = require('../desktop/alert-board-host.cjs');
const { parseForegroundLine, isGameInUse } = require('../desktop/game-focus-watcher.cjs');
const { screenBounds } = require('../desktop/screen-bounds.cjs');

// ---- verdicts
const up = { change:5, key:'AC' }, down = { change:-3, key:'WIS' };
assert.deepEqual([null, { gain:up }, { gain:up, review:true }, { gain:up, loss:down, review:true }, { loss:down }, { loss:down, review:true }, { review:true }, {}, { gain:up, locked:true }].map(lootVerdict),
    ['', 'upgrade', 'check', 'trade', 'skip', 'skip', 'check', 'skip', 'skip']);
assert.deepEqual(sortLoot([{ name:'a', verdict:'skip' }, { name:'b', verdict:'trade' }, { name:'c', verdict:'upgrade' }, { name:'d', verdict:'skip', wanted:true }]).map(row => row.name), ['d', 'c', 'b', 'a']);

// ---- panel
const fight = { target:'Lord <Glorb>', active:true, seconds:54, youDps:79, petDps:168, totalDps:247 };
const target = { name:'Lord <Glorb>', found:true, compared:true, level:57, named:true, known:4, spellLabel:'Level 54 Spells', drops:[{ name:'Glorb Ring', verdict:'upgrade', gain:'+8 AC', loss:'' }, { name:'Glorb Mask', verdict:'skip', gain:'', loss:'−8 WIS' }] };
const html = renderTarget({ zone:'Test Zone', fight:{ pet:'a gnoll pup', fight }, target });
assert(html.includes('Lord &lt;Glorb&gt;') && !html.includes('<Glorb>')); assert.match(html, /Level 57 named/); assert.match(html, /<strong>247<\/strong>/);
assert(html.indexOf('a gnoll pup (pet)') < html.indexOf('>You '), 'Biggest first'); assert.match(html, /is-upgrade">Upgrade/); assert(!html.includes('Glorb Mask')); assert.match(html, /\+3 you would skip/); assert.match(html, /Level 54 Spells/);
assert.match(renderTarget({ fight:{ fight }, target:{ ...target, drops:[target.drops[1]], known:1 } }), /No drops you need/);
assert.match(renderTarget({ fight:{ fight }, target:{ ...target, compared:false, drops:[{ name:'Glorb Ring', verdict:'', slots:'FINGER' }] } }), /FINGER[\s\S]*Import your inventory/);
assert(!renderTarget({ fight:{ fight }, target:{ ...target, name:'someone else' } }).includes('Glorb Ring'), 'Never the last mob\'s drops');
assert.match(renderTarget({ fight:{ fight:{ ...fight, petDps:0, totalDps:79 } } }), /--share:100\.0%/);
const idle = renderTarget({ zone:'Test Zone', fight:{ last:{ target:'a gnoll', totalDps:90 } }, stats:{ active:true, xpPerHour:29, toLevelMinutes:207, killsPerHour:16, coinPerHour:276000 }, timers:{ recent:[{ label:'Mez <off>', at:1000, priority:'normal' }, { label:'Charm broke', at:2000, priority:'critical' }] } }, { now:62000 });
assert.match(idle, /This session[\s\S]*a gnoll · 90 DPS[\s\S]*29%[\s\S]*3h 27m[\s\S]*276p[\s\S]*is-high[\s\S]*Charm broke[\s\S]*Mez &lt;off&gt;/);
assert.match(renderTarget({}), /Waiting for combat/);
{ const f = new FightTracker(); f.consumeEvent({ type:'damage', victim:'a gnoll', amount:90, kind:'melee' }, 1000); assert.deepEqual([f.snapshot(130000).fight, f.snapshot(130000).last], [null, { target:'a gnoll', totalDps:90 }]); }
// A mob's last blow, logged after its death, does not start a new fight at 0 DPS. The same kind of mob a little later does.
{ const f = new FightTracker(), hitMe = at => f.consumeEvent({ type:'taken', attacker:'a gnoll', amount:5, kind:'melee' }, at); f.consumeEvent({ type:'damage', victim:'a gnoll', amount:90, kind:'melee' }, 1000); f.consumeEvent({ type:'kill', victim:'a gnoll' }, 2000); hitMe(2000); hitMe(3000);
    assert.deepEqual([f.snapshot(3000).fight.totalDps, f.snapshot(3000).fight.active], [90, false]); assert.equal(f.snapshot(20000).fight.kept, undefined); assert.equal(f.snapshot(60000).fight.kept, true);
    hitMe(6000); assert.deepEqual([f.snapshot(6000).fight.totalDps, f.snapshot(6000).fight.active], [0, true]); }
{ const f = new FightTracker(), swing = at => f.consumeEvent({ type:'damage', victim:'a gnoll', amount:40, kind:'melee' }, at); swing(1000); f.consumeEvent({ type:'kill', victim:'a gnoll' }, 1500); swing(1500); assert.equal(f.snapshot(1500).fight.active, true, 'your own swing starts the next one at once'); }
assert.match(renderTarget({ fight:{ fight:{ ...fight, active:false } }, stats:{ active:true, xpPerHour:29, toLevelMinutes:207 } }), /last fight[\s\S]*29% XP per hour[\s\S]*3h 27m/); assert(!renderTarget({ fight:{ fight }, stats:{ active:true, xpPerHour:29, toLevelMinutes:207 } }).includes('XP per hour'));

// ---- the pet bar replaces your own charm count-up, and only that
const pet = { name:'a gnoll pup', status:'active' };
assert(isPetTimer({ countUp:true, label:'Charm: A gnoll pup' }, pet)); assert(!isPetTimer({ countUp:true, label:'Charm: A gnoll pup' }, { ...pet, status:'broke' })); assert(!isPetTimer({ countUp:false, label:'Charm: a gnoll pup' }, pet)); assert(!isPetTimer({ countUp:true, label:'Camp time' }, pet));
assert.deepEqual(boardSnapshot({ session:{ fight:{ petState:pet }, timers:{ timers:[{ id:'1', label:'Charm: a gnoll pup', countUp:true, status:'running' }, { id:'2', label:'Camp', countUp:true, status:'running' }] } } }).timers.map(timer => timer.label), ['Camp']);

// ---- where the game is
assert.deepEqual(parseForegroundLine('42\teqgame\t5,5,2134,2102'), { pid:42, name:'eqgame', bounds:{ x:5, y:5, width:2134, height:2102 } });
assert.deepEqual(parseForegroundLine('42\teqgame\t-32000,-32000,160,28'), { pid:42, name:'eqgame' }, 'Minimized'); assert(isGameInUse(parseForegroundLine('42\teqgame\t5,5,2134,2102')));
const screen = new EventEmitter(); screen.getAllDisplays = () => [{ id:1, bounds:{ x:0, y:0, width:3840, height:2160 }, workArea:{ x:0, y:0, width:3840, height:2112 } }]; screen.getPrimaryDisplay = () => screen.getAllDisplays()[0];
assert.deepEqual(screenBounds(screen, { x:-10, y:5, width:2000, height:2200 }), { x:0, y:5, width:1990, height:2107 }); assert.equal(screenBounds(screen, { x:9000, y:0, width:800, height:600 }), null);

// ---- banner
assert.equal(bannerAlert({ alerts:[{ id:'1', label:'Old', count:1, expiresAt:5 }] }, 10), null);
assert.deepEqual(bannerAlert({ at:10, petState:{ name:'Gobanik', status:'died', forMs:1000 } }, 10), { id:'pet-Gobanik', label:'Your pet died', note:'Gobanik', expiresAt:7010 });
assert.equal(bannerAlert({ at:10, petState:{ name:'Gobanik', status:'active', forMs:1000 } }, 10), null);
assert.equal(bannerAlert({ at:10, alerts:[{ id:'1', label:'Charm broke: x', count:2, expiresAt:500 }], petState:{ name:'x', status:'broke', forMs:0 } }, 10).label, 'Charm broke: x ×2', 'Your own alert wins: one banner, not two');
assert.deepEqual(bannerView({ alert:{ id:'1', label:'Run', note:'+1 more', expiresAt:6000 } }, 1000), { id:'1', label:'Run', long:false, note:'+1 more · clears in 5s' });
{
    let clock = 1000, wanted = true; const timers = [], windows = [];
    class Win extends EventEmitter {
        constructor(options) { super(); this.options = options; this.visible = false; this.webContents = Object.assign(new EventEmitter(), { mainFrame:{}, sent:[], send:(...args) => this.webContents.sent.push(args), setWindowOpenHandler() {} }); windows.push(this); }
        isDestroyed() { return false; } setAlwaysOnTop() {} setIgnoreMouseEvents(value) { this.through = value; } setBounds(value) { this.bounds = value; } showInactive() { this.visible = true; } hide() { this.visible = false; } destroy() {}
        async loadURL(url) { this.webContents.mainFrame.url = url; }
    }
    const host = new AlertBannerHost({ electron:{ BrowserWindow:Win, screen, ipcMain:{ handle() {}, removeHandler() {} } }, origin:'http://x', isWanted:() => wanted, now:() => clock, setTimeout:callback => { timers.push(callback); return {}; }, clearTimeout() {} });
    host.initialize(); host.setGameBounds({ x:0, y:0, width:2000, height:2000 });
    host.update({ alerts:[] }); assert.equal(windows.length, 0, 'No window until there is an alert');
    const alert = { id:'1', label:'Charm broke', count:1, expiresAt:9000 };
    host.update({ alerts:[alert] }); const win = windows[0]; assert.equal(win.visible, false, 'Not before the page is ready');
    win.webContents.emit('did-finish-load'); assert(win.visible); assert.equal(win.through, true); assert.equal(win.options.focusable, false);
    assert.equal(win.bounds.x + win.bounds.width / 2, 1000, 'Centered on the game, not the screen');
    host.setGameFocus(false); assert(!win.visible, 'Away with the other overlays'); host.setGameFocus(true); assert(win.visible);
    wanted = false; host.refresh(); assert(!win.visible, 'The board shows it instead'); wanted = true; host.refresh(); assert(win.visible);
    clock = 9001; timers.at(-1)(); assert(!win.visible, 'Clears on time without a new snapshot'); host.dispose();
}
{   // auto: only while the board is off
    const board = new AlertBoardHost({ electron:{ screen }, origin:'http://x', getMainWindow() {}, showMain() {}, sendCommand() {}, readPreferences() {}, writePreferences() {} });
    const wants = value => { board.preferences = { ...board.preferences, ...value }; return board.bannerWanted(); };
    assert.deepEqual([wants({ bannerMode:'auto', enabled:false }), wants({ enabled:true, displayId:1 }), wants({ displayId:99 }), wants({ bannerMode:'always', displayId:1 }), wants({ bannerMode:'off', enabled:false })], [true, false, true, true, false]);
}
// ---- item card at the mouse
const { cardPosition, ItemCardHost } = require('../desktop/item-card-host.cjs');
const { itemCardMarkup } = await import('../app/item-card.js');
const area = { x:0, y:0, width:1920, height:1040 }, size = { width:400, height:300 };
assert.deepEqual(cardPosition({ x:100, y:100 }, size, area), { x:116, y:116, ...size });
assert.deepEqual(cardPosition({ x:1800, y:1000 }, size, area), { x:1384, y:740, ...size }, 'Left of the cursor and above the bottom edge');
const cardHtml = itemCardMarkup({ item:{ name:'Glorb <Ring>', stats:{ AC:8 }, slots:['FINGER'] }, versus:'Old & Ring', changes:[{ text:'+8 AC', gain:true }, { text:'−2 WIS', gain:false }], review:true });
assert(cardHtml.includes('Glorb &lt;Ring&gt;') && cardHtml.includes('Compared with Old &amp; Ring')); assert.match(cardHtml, /is-gain">\+8 AC[\s\S]*is-loss">−2 WIS[\s\S]*not counted/);
assert(!itemCardMarkup({ item:{ name:'Glorb Ring' } }).includes('Compared'), 'No inventory, no comparison'); assert.equal(itemCardMarkup(null), '');
{
    let tick = null, cursor = { x:50, y:50 }; const made = [];
    class Card extends EventEmitter { constructor() { super(); this.visible = false; this.bounds = { x:0, y:0, width:420, height:600 }; this.webContents = Object.assign(new EventEmitter(), { mainFrame:{}, sent:[], send:(...args) => this.webContents.sent.push(args), setWindowOpenHandler() {} }); made.push(this); }
        isDestroyed() { return false; } setAlwaysOnTop() {} setIgnoreMouseEvents(value) { this.through = value; } getBounds() { return this.bounds; } setBounds(value) { this.bounds = value; } showInactive() { this.visible = true; } hide() { this.visible = false; } destroy() {} async loadURL() {} }
    const owner = { isDestroyed:() => false, isVisible:() => true, getBounds:() => ({ x:0, y:0, width:340, height:300 }) };
    const host = new ItemCardHost({ electron:{ BrowserWindow:Card, ipcMain:{ handle() {}, removeHandler() {} }, screen:{ getCursorScreenPoint:() => cursor, getDisplayNearestPoint:() => ({ workArea:area }) } }, origin:'http://x', setInterval:callback => { tick = callback; return 1; }, clearInterval() { tick = null; } });
    host.initialize(); host.show({ item:{ name:'A' } }, owner); const win = made[0]; assert.equal(win.through, true); win.webContents.emit('did-finish-load');
    assert(!win.visible, 'Not before it is measured'); host.measured({ serial:1, width:400, height:200 }); assert(win.visible); assert.deepEqual(win.bounds, { x:66, y:66, width:400, height:200 });
    cursor = { x:80, y:90 }; tick(); assert.equal(win.bounds.x, 96, 'Follows the mouse');
    host.show({ item:{ name:'B' } }, owner); host.measured({ serial:1, width:400, height:999 }); assert.notEqual(win.bounds.height, 999, 'A late answer about the last item is ignored'); assert.equal(made.length, 1);
    cursor = { x:900, y:90 }; tick(); assert(!win.visible && tick === null, 'Gone when the mouse leaves the panel');
    host.show(null, owner); host.dispose();
}
// A pet that joins late also shows what it does once it is in.
{ let at = 0; const late = new FightTracker({ now:() => at }), mine = (amount, when) => { at = when; late.consumeEvent({ type:'damage', victim:'a test rat', amount, kind:'melee' }, when); }, bite = (amount, when) => { at = when; late.consumeEvent({ type:'combatant-damage', actor:'a test wolf', target:'a test rat', amount, kind:'melee' }, when); };
  late.pet = { name:'a test wolf', spell:'', at:0, kind:'charmed' }; mine(100, 1000); for (let n = 0; n <= 5; n++) bite(100, 11000 - 5000 + n * 1000); mine(100, 11000); const seen = late.snapshot(at).fight; assert.deepEqual([seen.youDps, seen.petDps, seen.petOwnDps, seen.petLate], [20, 60, 120, 5]);
  assert.match(renderTarget({ fight:late.snapshot(at) }), /75% · 120 once in/); const early = new FightTracker({ now:() => at }); early.pet = late.pet; early.consumeEvent({ type:'combatant-damage', actor:'a test wolf', target:'a test rat', amount:50, kind:'melee' }, 1000); assert.equal('petOwnDps' in early.snapshot(1000).fight, false); }

console.log('Current target: verdicts, drops, session, duplicate charm timer, game position and the alert banner passed.');
