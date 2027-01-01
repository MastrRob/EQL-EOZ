import { floorGrid, followFloor, groundAt, levelAmount, lightLine, lineStrength, onFloorAmount, onTheMap, shadeLine } from './map-floor.js';
import { drawExits, edgeExits, exitBoxes, exitLeadsTo, exitName, mapExits, placeExits } from './map-exits.js';
import { worldToClientMap, formatWorldLocationForPlayer } from './coordinate-system.js';
import { mountMapOverlay3D } from './map-overlay-3d.js';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Logged movement estimates a trajectory, not the character's actual facing.
// Panning/zooming and duplicate session snapshots do not supply new samples.
export function createMapHeadingTracker({minStep=.75,teleportDistance=800}={}) {
    let previous=null,heading=null,scope=null;
    function reset(nextScope=scope){previous=null;heading=null;scope=nextScope;}
    return {reset,sample(location,nextScope=''){
        if(nextScope!==scope)reset(nextScope);
        const valid=value=>(typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value));
        if(!location||!valid(location.x)||!valid(location.y)){reset(nextScope);return null;}
        const current={x:Number(location.x),y:Number(location.y)};
        if(!previous){previous=current;return null;}
        const dx=current.x-previous.x,dy=current.y-previous.y,distance=Math.hypot(dx,dy);
        if(distance>=teleportDistance){previous=current;heading=null;}
        else if(distance>=minStep){heading={x:dx/distance,y:dy/distance};previous=current;}
        return heading?{...heading}:null;
    }};
}
export function mapPlayerArrow(point,heading,size=11){
    if(!heading||![point?.x,point?.y,heading.x,heading.y].every(Number.isFinite))return null;
    const length=Math.hypot(heading.x,heading.y);if(!length)return null;
    // The client map negates both world axes. Its canvas Y increases downward.
    const forward={x:-heading.x/length,y:-heading.y/length},right={x:-forward.y,y:forward.x};
    return [[size,0],[-size*.55,size*.6],[-size*.3,0],[-size*.55,-size*.6]].map(([along,across])=>({x:point.x+forward.x*along+right.x*across,y:point.y+forward.y*along+right.y*across}));
}
export function drawMapPlayerMarker(context,point,heading){
    const arrow=mapPlayerArrow(point,heading);context.fillStyle='#77d8f1';context.strokeStyle='#07101a';context.lineWidth=2;context.lineJoin='round';context.beginPath();
    if(arrow){context.moveTo(arrow[0].x,arrow[0].y);for(const vertex of arrow.slice(1))context.lineTo(vertex.x,vertex.y);context.closePath();}
    else context.arc(point.x,point.y,5,0,Math.PI*2);
    context.fill();context.stroke();
}
const mapNpcColor = npc => npc.live&&!npc.upgrade?MOB_COLORS[npc.color]||'#eef2f7':npc.selected?'#fff0ad':npc.raidInstance?'#e79b9b':npc.upgrade?'#86dca0':'#d8b75c';
// "4m" since you last killed it; blank once it is old news.
export const killedAgo = (at,now=Date.now()) => { const minutes=(now-Number(at))/60000; return Number(at)>0&&minutes>=0&&minutes<60?minutes<1?'just killed':`killed ${Math.floor(minutes)}m ago`:''; };
// Where you have walked, thinned to one point every few steps.
export function addTrailPoint(trail,location,{step=8,jump=300,limit=500}={}){
    if(!location||![location.x,location.y].every(Number.isFinite))return trail;
    const last=trail.at(-1),distance=last?Math.hypot(location.x-last.x,location.y-last.y):Infinity;
    if(distance<step)return trail;
    trail.push({x:location.x,y:location.y,z:location.z,start:!last||distance>jump});if(trail.length>limit)trail.splice(0,trail.length-limit);
    return trail;
}
// With live mobs showing, a hollow ring is only the usual spot; solid dots are really there.
export function drawMapNpcMarker(context,npc){
    context.save();context.globalAlpha=npc.dim ? .35 : npc.defeated===true||npc.track==='away' ? .42 : 1;context.fillStyle=context.strokeStyle=mapNpcColor(npc);
    context.beginPath();context.arc(npc.screen.x,npc.screen.y,npc.selected?5:3,0,Math.PI*2);if(npc.hollow){context.lineWidth=1.2;context.stroke();}else context.fill();context.restore();
}
export function drawMapNpcLabel(context,label,fontScale=1){
    context.save();context.globalAlpha=label.dim ? .35 : label.defeated===true||label.track==='away' ? .42 : 1;context.fillStyle=mapNpcColor(label);context.fillText(label.text,label.x,label.y);
    if(label.defeated===true){context.strokeStyle=context.fillStyle;context.lineWidth=Math.max(1,fontScale);context.beginPath();context.moveTo(label.x,label.y+label.height*.45);context.lineTo(label.x+label.width,label.y+label.height*.45);context.stroke();}
    context.restore();
}
// The same colors the game uses for how tough a mob is to you.
const MOB_COLORS={red:'#f4574d',yellow:'#f4e04a',white:'#eef2f7',blue:'#5a86ff',lightblue:'#4fdce6',green:'#57c96a',gray:'#8d97a5'};
export function drawLiveMob(context,mob){
    const {x,y}=mob.screen;context.save();context.fillStyle=MOB_COLORS[mob.color]||'#eef2f7';context.strokeStyle='#07101a';context.lineWidth=1;
    context.beginPath();context.arc(x,y,mob.named?4.5:3,0,Math.PI*2);context.fill();context.stroke();
    if(mob.watched){context.strokeStyle='#e58bff';context.lineWidth=2;context.beginPath();context.arc(x,y,11,0,Math.PI*2);context.stroke();}
    if(mob.named){context.strokeStyle=mob.upgrade?'#86dca0':'#d8b75c';context.lineWidth=1.6;context.beginPath();context.arc(x,y,8,0,Math.PI*2);context.stroke();}
    context.restore();
}
export const liveMobName=mob=>mob?.name?`${mob.name}${mob.sure?'':'?'}${mob.goal?` · ${mob.goal}`:''}`:'';
export function mapBounds(lines) {
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for (const line of lines || []) for (const index of [0,3]) { minX=Math.min(minX,line[index]);maxX=Math.max(maxX,line[index]);minY=Math.min(minY,line[index+1]);maxY=Math.max(maxY,line[index+1]); }
    return Number.isFinite(minX) ? {minX,minY,maxX,maxY} : {minX:-500,minY:-500,maxX:500,maxY:500};
}
export const knownMapZ = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value));
export const loggedMapSliceCenter=(autoZ,current,location)=>autoZ&&knownMapZ(location?.z)?Number(location.z):current;
// Hate's high ceiling obscures its playable floor in an unfiltered initial
// view. This is a presentation default, never a change to source/collision data.
export function defaultMapSliceCenter(zone, viewerZone = '') {
    const identity = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return [zone, viewerZone].some(value => ['planeofhate', 'hateplane'].includes(identity(value))) ? 120 : null;
}
export function mapElevationBounds(lines = [],npcs = [],location = null) {
    let low=Infinity,high=-Infinity;
    const include=value=>{if(knownMapZ(value)){low=Math.min(low,Number(value));high=Math.max(high,Number(value));}};
    for(const line of lines){include(line[2]);include(line[5]);}for(const npc of npcs)include(npc.loc?.[2]);include(location?.z);
    const min = Number.isFinite(low) ? Math.floor(low) : -1,max = Number.isFinite(high) ? Math.ceil(high) : 1;
    return min === max ? {min:min-1,max:max+1} : {min,max};
}
export const mapSliceContainsZ = (z,center,tolerance = 25) => !knownMapZ(z) || Math.abs(Number(z)-center)<=tolerance;
export function clipMapSegmentToSlice(start,end,center,tolerance = 25) {
    if (!knownMapZ(start.z) || !knownMapZ(end.z)) return [start,end];
    const from = Number(start.z),to = Number(end.z),delta = to-from;
    if (!delta) return mapSliceContainsZ(from,center,tolerance) ? [start,end] : null;
    const crossings = [(center-tolerance-from)/delta,(center+tolerance-from)/delta].sort((a,b)=>a-b);
    const low = Math.max(0,crossings[0]),high = Math.min(1,crossings[1]);
    if (low>high) return null;
    const at = t => ({x:start.x+(end.x-start.x)*t,y:start.y+(end.y-start.y)*t,z:from+delta*t});
    return [at(low),at(high)];
}
const normalizedLabel = value => String(value || '').normalize('NFKC').replace(/_/g,' ').replace(/’/g,"'").replace(/\s+/g,' ').trim().toLocaleLowerCase();
const overlaps = (a,b) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
// Screen-space labels are expendable; source markers and their hit targets are
// not. Reserve selected names first, then try alternate quadrants around each
// remaining anchor instead of painting text on top of another name or marker.
export function layoutMapLabels({npcs = [],npcNames = npcs.map(npc => npc.name),labels = [],width,height,measureText = text => String(text).length*6,blocked = [],fontScale = 1} = {}) {
    const names = new Set(npcNames.map(normalizedLabel).filter(Boolean));
    const occupied = [...blocked,...npcs.map(npc => ({x:npc.screen.x-6,y:npc.screen.y-6,width:12,height:12}))];
    const placed = {npcs:[],labels:[]};
    const candidates = [...npcs.map((npc,index) => ({...npc,text:String(npc.name || ''),kind:'npcs',index})).sort((a,b) => Number(Boolean(b.selected))-Number(Boolean(a.selected))),
        ...labels.filter(label => !names.has(normalizedLabel(label.label))).map((label,index) => ({...label,text:String(label.label || ''),kind:'labels',index}))];
    for (const candidate of candidates) {
        const point = candidate.screen;
        if (!candidate.text || !point || point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
        const textWidth = Math.ceil(measureText(candidate.text,candidate.kind)),textHeight = Math.ceil((candidate.kind === 'npcs' ? 13 : 12)*Math.max(.5,Math.min(3,Number(fontScale)||1)));
        const positions = [[point.x+8,point.y-6-textHeight],[point.x-textWidth-8,point.y+6],[point.x+8,point.y+6],[point.x-textWidth-8,point.y-6-textHeight]];
        const first = candidate.selected ? 0 : candidate.index%positions.length;
        for (let offset=0;offset<positions.length;offset++) {
            const [x,y] = positions[(first+offset)%positions.length],box = {x:x-2,y:y-1,width:textWidth+4,height:textHeight+2};
            if (box.x < 1 || box.y < 1 || box.x+box.width > width-1 || box.y+box.height > height-1 || occupied.some(other => overlaps(box,other))) continue;
            occupied.push(box); placed[candidate.kind].push({...candidate,x,y,width:textWidth,height:textHeight}); break;
        }
    }
    return placed;
}
export const NATIVE_MAP_MODES = ['map','top','first'];
export const nextNativeMapMode = mode => NATIVE_MAP_MODES[(NATIVE_MAP_MODES.indexOf(mode)+1)%NATIVE_MAP_MODES.length];
export const mapNpcKey = npc => String(npc.id || JSON.stringify([npc.name,Boolean(npc.raidInstance)]));
export function mapNpcHitTargets(markers = [],placedLabels = []) {
    const labels = new Map(placedLabels.map(label => [mapNpcKey(label),label]));
    return markers.map(marker => {
        const label = labels.get(mapNpcKey(marker));
        return {marker,label:label ? {x:label.x-2,y:label.y-1,width:label.width+4,height:label.height+2} : null};
    });
}
export function hitMapNpc(point,targets = []) {
    if (!point || ![point.x,point.y].every(Number.isFinite)) return null;
    const names = targets.filter(({label}) => label && point.x>=label.x && point.x<=label.x+label.width && point.y>=label.y && point.y<=label.y+label.height);
    const hits = names.length ? names : targets.filter(({marker}) => Math.hypot(marker.screen.x-point.x,marker.screen.y-point.y)<=12);
    hits.sort((a,b) => Math.hypot(a.marker.screen.x-point.x,a.marker.screen.y-point.y)-Math.hypot(b.marker.screen.x-point.x,b.marker.screen.y-point.y) ||
        Number(Boolean(b.marker.selected))-Number(Boolean(a.marker.selected)));
    return hits[0]?.marker || null;
}
export function mountMapOverlay({ root, bridge, getSession, document = globalThis.document } = {}) {
    if (!root) return {render(){},setVisible(){},dispose(){}};
    root.innerHTML = `<style>
.native-map{height:100%;display:flex;flex-direction:column;min-height:0}
.native-map-header{display:grid!important;grid-template-columns:26px minmax(28px,1fr) auto max(18px,calc(18px * var(--font-scale)));grid-template-rows:minmax(max(38px,calc(28px * var(--font-scale))),auto) auto;column-gap:4px;row-gap:0;height:auto!important;min-height:38px!important;outline-offset:-1px;-webkit-app-region:no-drag!important}
.native-map-header .native-map-title{grid-column:2;grid-row:1;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:max(38px,calc(28px * var(--font-scale)));-webkit-app-region:no-drag}
.native-map-drag-grip{grid-column:1;grid-row:1;align-self:center;display:block;margin-left:14px;width:12px;height:28px;line-height:28px;text-align:center;color:#8d9aa9;cursor:grab;-webkit-app-region:no-drag;touch-action:none}
.is-locked .native-map-drag-grip{opacity:.35;cursor:default;-webkit-app-region:no-drag}
.native-map-header>.hover-menu{grid-column:4;grid-row:1;align-self:center;margin:0}
.native-map-tools{grid-column:3;grid-row:1;display:flex;flex-wrap:nowrap;gap:3px;align-items:center;min-width:0;max-width:0;visibility:hidden;opacity:0;overflow:hidden;pointer-events:none;padding:0;font-size:calc(11px * var(--font-scale,1));-webkit-app-region:no-drag}
.native-map-header:is(:hover,:focus-visible,.is-controls-open) .native-map-tools,.native-map-header:has(:focus-visible) .native-map-tools{max-width:min(250px,calc(100vw - 92px - 18px * max(1,var(--font-scale))));visibility:visible;opacity:1;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;pointer-events:auto}
.native-map-tools::-webkit-scrollbar{display:none}
.native-map-tools::after{content:"";flex:0 0 6px;height:1px}
.native-map [hidden]{display:none!important}
.native-map-tools button{flex:0 0 auto;min-width:20px;font-size:calc(11px * var(--font-scale,1));line-height:calc(18px * var(--font-scale));padding:1px 3px;white-space:nowrap}.native-map-tools>[data-map-action=mode]{min-width:30px;max-width:max(78px,5.5em);overflow:hidden;text-overflow:ellipsis}
.native-map-slice{grid-column:1/-1;grid-row:2;display:flex;align-items:center;gap:5px;min-width:0;max-height:0;visibility:hidden;opacity:0;overflow:hidden;pointer-events:none;font-size:calc(11px * var(--font-scale,1));-webkit-app-region:no-drag}
.native-map-header:is(:hover,:focus-visible,.is-controls-open) .native-map-slice,.native-map-header:has(:focus-visible) .native-map-slice{max-height:max(34px,calc(28px * var(--font-scale)));visibility:visible;opacity:1;overflow:visible;pointer-events:auto;padding:0 0 5px}
.native-map-slice input[type=range]{flex:1 1 0;min-width:12px;accent-color:#d8b75c}.native-map-slice output{flex:0 1 72px;font-size:calc(10px * var(--font-scale,1));min-width:0;overflow:hidden;text-overflow:ellipsis;color:#d8c895;white-space:nowrap}.native-map-slice label{display:flex;align-items:center;gap:3px;color:#9ba8b8}.native-map-slice input[type=number]{width:46px;padding:2px 3px;font-size:calc(10px * var(--font-scale,1))}
.native-map-slice.is-floors output{flex:1 1 auto}
.native-map-slice.is-floors :is(input[type=range],label:not(.native-map-crawl)){display:none}.native-map-slice .native-map-crawl{flex:0 0 auto;margin-left:auto;white-space:nowrap}.native-map-crawl input{margin:0;accent-color:#d8b75c}
.native-map-slice button{flex:0 0 auto;font:inherit;padding:2px 4px;white-space:nowrap}.native-map-slice button[aria-pressed=true]{color:#f0d77f;border-color:#c9ae60;background:#4b421f}
@media(max-width:360px){.native-map-tools{gap:2px}.native-map-tools button{font-size:calc(10px * var(--font-scale,1));padding:1px 2px}.native-map-tools>[data-map-action=mode]{max-width:48px}.native-map-header .native-map-title{font-size:calc(11px * var(--font-scale,1))}}
@media(max-width:360px){.native-map-slice{gap:3px}.native-map-slice input[type=number]{width:32px}}
.native-map-stage{position:relative;min-height:0;flex:1;overflow:hidden;border:1px solid #ffffff14;border-radius:4px;touch-action:none}.native-map-stage canvas{display:block;width:100%;height:100%;cursor:grab}.native-map-stage canvas:active{cursor:grabbing}
.native-map-3d-stage{position:absolute;inset:0;min-height:0;opacity:var(--panel-opacity,.85)}.native-map-3d-stage iframe{width:100%;height:100%;border:0}
.native-map-message{position:absolute;inset:15px;pointer-events:none;color:#a6b4c8;font-size:calc(12px * var(--font-scale,1));line-height:1.5}
.native-map-note,.native-map-3d-status,.native-map-action-status{font-size:calc(10px * var(--font-scale,1));color:#9ba8b8;padding:5px 0 1px;overflow-wrap:anywhere;flex:0 0 auto}.native-map-3d-status:empty,.native-map-action-status:empty{display:none}.native-map-mobs-note{color:#f1b36a;font-size:calc(11px * var(--font-scale,1));padding:4px 0 0;overflow-wrap:anywhere;flex:0 0 auto}.native-map-mobs-note:empty{display:none}.native-map-route{color:#e8d18b;font-size:calc(11px * var(--font-scale,1));overflow-wrap:anywhere;flex:0 0 auto}
.native-map-npc-links{position:absolute;inset:0;pointer-events:none}.native-map-npc-link{position:absolute;opacity:0;pointer-events:none;padding:0!important;border:0!important;font:calc(11px * var(--font-scale)) var(--ui-font-family,"Segoe UI",sans-serif);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.native-map-npc-link:focus-visible{opacity:1;background:#101722!important;color:#fff0ad;outline:1px solid #f0d77f;min-width:24px;width:max-content!important;max-width:100%;z-index:2}
.native-map-npc-link.is-defeated{text-decoration:line-through}.native-map-npc-link.is-defeated:focus-visible{color:#a39f8c}
</style><div class="native-map"><div class="native-map-local-header"><div class="native-map-tools" role="toolbar" aria-label="Map controls"><button data-map-action="reset" title="Reset to Map, follow player, default zoom and Z slice">Reset</button><button data-map-action="follow" aria-pressed="true">Follow</button><button data-map-action="clear-trail" title="Erase the line showing where you have walked and start fresh from here">Clear trail</button><button data-map-action="zoom-in" aria-label="Zoom in">+</button><button data-map-action="zoom-out" aria-label="Zoom out">−</button><button data-map-action="mode" aria-label="Map view: Map; switch to Top 3D">Map</button><div class="native-map-slice"><output data-map-slice-label for="native-map-z">Z ±25</output><input id="native-map-z" data-map-z type="range" min="-1" max="1" step="1" value="0" aria-label="Map Z slice"><label title="Show known elevations within this distance of the selected Z">± <input data-map-tolerance type="number" min="1" max="250" step="1" value="25" aria-label="Map Z tolerance"></label></div></div></div><div class="native-map-stage"><canvas aria-label="Current zone map"></canvas><div class="native-map-npc-links" role="group" aria-label="Named map destinations"></div><div class="native-map-3d-stage" hidden></div><div class="native-map-message"></div><input type="search" class="native-map-search" data-map-search placeholder="Find on map" aria-label="Find a mob or place on the map; press Enter to go to it"></div><div class="native-map-route"></div><div class="native-map-mobs-note" role="status"></div><div class="native-map-note"></div><div class="native-map-3d-status" role="status"></div></div>`;
    const tools=root.querySelector('.native-map-tools'),slice=tools.querySelector('.native-map-slice');
    const $=selector=>root.querySelector(selector)||tools.querySelector(selector)||slice.querySelector(selector),canvas=$('canvas'),context=canvas.getContext('2d');
    const shell=root.closest?.('.overlay-shell') || root;
    const outerHeader=shell.querySelector?.('#overlay-header');
    const header=outerHeader || $('.native-map-local-header');
    const title=header.querySelector('#overlay-title')||document.createElement('span');
    const previousTabindex=header.getAttribute('tabindex'),previousLabel=header.getAttribute('aria-label'),previousTitle=title.getAttribute('title');
    header.classList.add('native-map-header');header.tabIndex=0;header.setAttribute('aria-label','Map window; hover the zone title or focus this header for map controls');shell.classList.add('native-map-host');title.classList.add('native-map-title');
    if(!outerHeader){title.textContent='Map';header.prepend(title);}
    const dragGrip=document.createElement('span');dragGrip.className='native-map-drag-grip';dragGrip.textContent='⠿';dragGrip.title='Drag Map window when unlocked';dragGrip.setAttribute('aria-hidden','true');header.prepend(dragGrip);
    if(outerHeader){outerHeader.insertBefore(tools,outerHeader.querySelector('.hover-menu'));$('.native-map-local-header').hidden=true;}
    header.append(slice);
    for(const button of tools.querySelectorAll('button'))if(!button.title)button.title=button.getAttribute('aria-label')||button.textContent;
    const actionStatus=document.createElement('div');actionStatus.className='native-map-action-status';actionStatus.setAttribute('role','status');$('.native-map').append(actionStatus);
    const autoZButton=document.createElement('button');autoZButton.type='button';autoZButton.textContent='My floor';autoZButton.dataset.mapAutoZ='1';autoZButton.setAttribute('aria-label','Follow logged player elevation automatically');slice.insertBefore(autoZButton,slice.firstChild);
    // My floor follows the ground from your feet; All shows everything; By height is the old slider.
    const allButton=document.createElement('button'),heightButton=document.createElement('button');allButton.type=heightButton.type='button';allButton.textContent='All';heightButton.textContent='By height';allButton.dataset.mapFloors='all';heightButton.dataset.mapFloors='height';allButton.title='Show every floor at full strength';heightButton.title='Pick a height yourself';autoZButton.after(allButton,heightButton);
    const crawlLabel=document.createElement('label');crawlLabel.className='native-map-crawl';crawlLabel.title='Mark defeated monsters during this crawl';
    const crawlInput=document.createElement('input');crawlInput.type='checkbox';crawlInput.dataset.mapCrawl='1';crawlInput.setAttribute('aria-label','Crawl mode');crawlLabel.append(crawlInput,document.createTextNode('Crawl'));slice.append(crawlLabel);
    let data=null,session={},zone='',dataVersion=null,generation=0,disposed=false,follow=true,autoZ=true,lastKnownPlayerZ=null,sliceCenter=null,sliceTolerance=25,zoom=1,center={x:0,y:0},baseScale=1,drag=null,targets=[],mode='map',three=null,threeMode=null,modeSerial=0,visible=true,lastFocus='',pendingFocus=null,playerHeading=null;
    const headingTracker=createMapHeadingTracker();let zoomed=false,allFloors=false,floor=null,floorLines=null,floorFor='',grid=null,gridOf=null,colors=null,trail=[],query='',liveMarks=[],mouse=null;
    const listeners=[],npcButtons=new Map();let headerCloseTimer=null;
    const listen=(node,event,callback,options)=>{node.addEventListener(event,callback,options);listeners.push(()=>node.removeEventListener(event,callback,options));};
    const headerKeyboardFocus=()=>header.matches(':focus-visible')||Boolean(header.querySelector(':focus-visible'));
    const revealHeader=()=>{clearTimeout(headerCloseTimer);headerCloseTimer=null;header.classList.add('is-controls-open');};
    const deferHeaderClose=()=>{clearTimeout(headerCloseTimer);headerCloseTimer=setTimeout(()=>{headerCloseTimer=null;if(!disposed&&!header.matches(':hover')&&!headerKeyboardFocus())header.classList.remove('is-controls-open');},180);};
    listen(header,'pointerenter',revealHeader);listen(header,'pointerleave',deferHeaderClose);listen(header,'focusin',()=>{if(headerKeyboardFocus())revealHeader();});listen(header,'focusout',event=>{if(!header.contains(event.relatedTarget))deferHeaderClose();});
    const modes={map:'Map',top:'Top 3D',first:'First Person'};
    // The floor under you, worked out again when you have moved a few steps.
    function updateFloor(player){
        if(gridOf!==data?.lines){gridOf=data?.lines;grid=gridOf?.length?floorGrid(gridOf):null;colors=gridOf?gridOf.map(line=>{const light=lightLine(line[6],line[7],line[8]);return [0,1,2,3,4].map(strength=>`rgb(${shadeLine(light,strength).join()})`);}):null;floor=floorLines=null;floorFor='';}
        if(!autoZ||allFloors||!grid||!player||!knownMapZ(sliceCenter)){floor=floorLines=null;floorFor='';return;}
        const key=[Math.round(player.x/grid.size),Math.round(player.y/grid.size),Math.round(sliceCenter/3)].join();if(key===floorFor)return;
        floorFor=key;floor=followFloor(grid,{x:player.x,y:player.y,z:Number(sliceCenter)});floorLines=floor?Float32Array.from(gridOf,line=>lineStrength(floor,line)):null;
    }
    const activeSlice=()=>{const elevations=mapElevationBounds(data?.lines,session.map?.npcs,session.map?.location);return sliceCenter??(elevations.min+elevations.max)/2;};
    const isVisible=()=>visible&&!document.hidden;
    // A focus request belongs to one camera action. Snapshots retain it for
    // other consumers, so never replay an already consumed request into a new
    // iframe after Reset, a manual mode change, or a hidden-window restore.
    const sessionFor3D=()=>({...session,map:{...session.map,focus:pendingFocus}});
    function fit({resetZoom=true,resetCenter=true}={}) {
        const bounds=mapBounds(data?.lines);
        if(resetCenter)center={x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2};
        const rect=canvas.getBoundingClientRect();baseScale=Math.min(rect.width/Math.max(1,bounds.maxX-bounds.minX+80),rect.height/Math.max(1,bounds.maxY-bounds.minY+80));
        if(resetZoom){zoom=closeZoom(rect);zoomed=zoom>1;}
    }
    // While your position is live, open close in around you rather than on the whole zone.
    function closeZoom(rect){return session.map?.live&&session.map?.location&&follow?Math.max(1,Math.min(12,Math.min(rect.width,rect.height)/900/baseScale)):1;}
    function release3D(){modeSerial++;three?.dispose();three=null;threeMode=null;$('.native-map-3d-status').textContent='';}
    function update3D(){
        canvas.hidden=mode!=='map';$('.native-map-npc-links').hidden=mode!=='map';$('.native-map-message').hidden=mode!=='map';$('.native-map-3d-stage').hidden=mode==='map';
        if(mode==='map'||!isVisible()){if(three)release3D();return;}
        if(!three)three=mountMapOverlay3D({root:$('.native-map-3d-stage'),getSession:sessionFor3D,onStatus:message=>{if(!disposed)$('.native-map-3d-status').textContent=String(message||'');},onSelectNpc:selectNpc,onFocusApplied:(focus,result)=>{if(pendingFocus?.sequence!==focus?.sequence||pendingFocus?.zone!==focus?.zone)return;pendingFocus=null;if(knownMapZ(result?.cameraFloorZ)){sliceCenter=Number(result.cameraFloorZ);draw();}},onFollowChange:value=>{follow=Boolean(value);$('[data-map-action="follow"]').setAttribute('aria-pressed',String(follow));}});
        three.render(sessionFor3D());three.setFollow?.(follow);three.setSlice?.({center:activeSlice(),tolerance:sliceTolerance});
        if(threeMode!==mode){threeMode=mode;const owner=++modeSerial;void Promise.resolve(three.setMode(mode)).catch(()=>{if(!disposed&&owner===modeSerial)$('.native-map-3d-status').textContent='This 3D view is unavailable. Choose Map or check the selected game folder.';});}
    }
    function setMode(next){const previous=mode;mode=NATIVE_MAP_MODES.includes(next)?next:'map';
        if((previous==='map')!==(mode==='map'))void Promise.resolve(bridge?.action?.('map-view',mode!=='map')).catch(()=>{});
        const button=$('[data-map-action="mode"]');button.textContent=modes[mode];button.setAttribute('aria-label',`Map view: ${modes[mode]}; switch to ${modes[nextNativeMapMode(mode)]}`);button.title=button.getAttribute('aria-label');if(mode==='map'&&previous!==mode){update3D();fit({resetZoom:false,resetCenter:false});}draw();}
    async function selectNpc(npc){if(!npc)return;actionStatus.textContent='';try{await bridge.action('session:select-npc',{id:npc.id,npc:npc.plainName||npc.name,zone:npc.zone||zone,raidInstance:!!npc.raidInstance});}catch(error){if(!disposed)actionStatus.textContent=error?.message||'This destination is no longer available. Choose a current map marker.';}}
    function renderNpcButtons(){
        const keys=new Set();
        for(const target of targets){const npc=target.marker,key=mapNpcKey(npc);keys.add(key);let button=npcButtons.get(key);
            if(!button){button=document.createElement('button');button.type='button';button.className='native-map-npc-link';button.dataset.mapNpc=key;npcButtons.set(key,button);$('.native-map-npc-links').append(button);}
            const box=target.label||{x:npc.screen.x-12,y:npc.screen.y-12,width:24,height:24};
            button.textContent=npc.name;button.classList.toggle('is-defeated',npc.defeated===true);button.setAttribute('aria-label',`${npc.name}${npc.raidInstance?' · Raid Zone':' · Normal Zone'}${npc.defeated===true?' · defeated':''}; select destination`);button.setAttribute('aria-pressed',String(Boolean(npc.selected)));
            Object.assign(button.style,{left:`${box.x}px`,top:`${box.y}px`,width:`${box.width}px`,height:`${box.height}px`});
        }
        for(const [key,button]of npcButtons)if(!keys.has(key)){button.remove();npcButtons.delete(key);}
    }
    const screen=(point,width,height)=>({x:(point.x-center.x)*baseScale*zoom+width/2,y:(point.y-center.y)*baseScale*zoom+height/2});
    function draw(){
        if(disposed)return;
        title.title=title.textContent||'Map';
        syncCrawlControl();
        $('[data-map-action="follow"]').setAttribute('aria-pressed',String(follow));
        const map=session.map||{},player=map.location?worldToClientMap(map.location):null,elevations=mapElevationBounds(data?.lines,map.npcs,map.location);
        if(knownMapZ(map.location?.z))lastKnownPlayerZ=Number(map.location.z);
        sliceCenter=loggedMapSliceCenter(autoZ,sliceCenter,{z:lastKnownPlayerZ});autoZButton.setAttribute('aria-pressed',String(autoZ));autoZButton.title=autoZ?'Follow the latest known logged player Z; unknown height keeps the current slice.':'Manual Z slice. Enable Auto Z to follow your latest known elevation.';
        if(sliceCenter===null&&(knownMapZ(map.location?.z)||data?.status==='ready'))sliceCenter=knownMapZ(map.location?.z)?Number(map.location.z):(elevations.min+elevations.max)/2;
        const activeZ=activeSlice(),zInput=$('[data-map-z]');zInput.min=String(Math.min(elevations.min,Math.floor(activeZ)));zInput.max=String(Math.max(elevations.max,Math.ceil(activeZ)));zInput.value=String(activeZ);
        updateFloor(player);const sliceText=allFloors?'Every floor':floor?`Your floor, Z ${Math.round(activeZ)}`:`Z ${Number(activeZ.toFixed(1))} ±${sliceTolerance}`;slice.classList.toggle('is-floors',allFloors||Boolean(floor));autoZButton.setAttribute('aria-pressed',String(autoZ&&!allFloors));allButton.setAttribute('aria-pressed',String(allFloors));heightButton.setAttribute('aria-pressed',String(!autoZ&&!allFloors));$('[data-map-slice-label]').textContent=sliceText;zInput.setAttribute('aria-valuetext',sliceText);zInput.title='Approximate floor slice; mobs without a known Z stay visible';
        $('.native-map-route').textContent=map.route?.message||map.travel?.text||map.selectedNpcName||'';
        const mobsNote=String(map.mobsNote||'').slice(0,160);if($('.native-map-mobs-note').textContent!==mobsNote)$('.native-map-mobs-note').textContent=mobsNote;
        $('.native-map-note').textContent=[data?.sourceLabel,player?formatWorldLocationForPlayer(map.location,1):'',map.location?.at&&Date.now()-map.location.at>15000?'Last logged position':''].filter(Boolean).join(' · ');
        update3D();if(mode!=='map'||!context)return;
        const rect=canvas.getBoundingClientRect(),width=rect.width,height=rect.height,dpr=globalThis.devicePixelRatio||1;if(!width||!height)return;
        if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
        // The shell owns the user's background opacity. An opaque canvas fill
        // would hide the desktop even when that surrounding window is faded.
        context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,width,height);
        // The first live position in a zone brings the view in close, unless you already zoomed.
        if(!zoomed&&data&&player&&closeZoom(rect)>1){zoomed=true;if(zoom===1)zoom=closeZoom(rect);}
        if(follow&&player)center={x:player.x,y:player.y};const onFloor=(z,x,y)=>allFloors||(floor&&knownMapZ(z)&&Number.isFinite(x)?onFloorAmount(floor,x,y,Number(z))>0:mapSliceContainsZ(z,activeZ,sliceTolerance));context.lineWidth=1;
        // Other floors stay as nearly black lines, since live mobs can be on any of them.
        const lines=data?.lines||[],away=(a,b)=>(a.x<0&&b.x<0)||(a.x>width&&b.x>width)||(a.y<0&&b.y<0)||(a.y>height&&b.y>height);
        const stroke=(from,to)=>{const a=screen(from,width,height),b=screen(to,width,height);if(away(a,b))return;context.moveTo(a.x,a.y);context.lineTo(b.x,b.y);};
        if(!allFloors&&(floorLines||Array.isArray(map.mobs)&&map.mobs.length)){context.save();context.strokeStyle='#131920';context.beginPath();lines.forEach((line,index)=>{if(floorLines?floorLines[index]===0:!(onFloor(line[2])&&onFloor(line[5])))stroke({x:line[0],y:line[1]},{x:line[3],y:line[4]});});context.stroke();context.restore();}
        // One stroke per color and strength: a big map has a few thousand lines.
        const strokes=new Map(),strength=index=>floorLines?Math.ceil(floorLines[index]*4):4;
        lines.forEach((line,index)=>{const level=allFloors?4:strength(index);if(!level)return;const key=`${level}${colors?.[index]?.[level]||'#9cb2d2'}`;let list=strokes.get(key);if(!list)strokes.set(key,list=[]);list.push(line);});
        for(const [key,list] of [...strokes].sort((a,b)=>Number(a[0][0])-Number(b[0][0]))){context.strokeStyle=key.slice(1);context.beginPath();
            for(const line of list){const from={x:line[0],y:line[1],z:line[2]},to={x:line[3],y:line[4],z:line[5]},clipped=allFloors||floorLines?[from,to]:clipMapSegmentToSlice(from,to,activeZ,sliceTolerance);if(clipped)stroke(clipped[0],clipped[1]);}context.stroke();}
        context.globalAlpha=1;
        if(map.route?.points?.length>1){context.strokeStyle='#f0d77f';context.lineWidth=3;for(let index=1;index<map.route.points.length;index++){const clipped=allFloors||floor?[map.route.points[index-1],map.route.points[index]]:clipMapSegmentToSlice(map.route.points[index-1],map.route.points[index],activeZ,sliceTolerance);if(!clipped)continue;const a=screen(worldToClientMap(clipped[0]),width,height),b=screen(worldToClientMap(clipped[1]),width,height);context.beginPath();context.moveTo(a.x,a.y);context.lineTo(b.x,b.y);context.stroke();}}
        const computed=document.defaultView.getComputedStyle(canvas),fontScale=Number.parseFloat(document.defaultView.getComputedStyle(document.documentElement).getPropertyValue('--font-scale'))||1;
        const npcFont=`${11*fontScale}px ${computed.fontFamily}`,labelFont=`${10*fontScale}px ${computed.fontFamily}`;
        const matches=name=>!query||normalizedLabel(name).includes(query);
        if(trail.length>1){context.save();context.strokeStyle='#77d8f1';context.globalAlpha=.35;context.lineWidth=2;context.beginPath();let open=false;for(const point of trail){const flat=worldToClientMap(point);if(!onFloor(point.z,flat.x,flat.y)){open=false;continue;}const at=screen(worldToClientMap(point),width,height);if(open&&!point.start)context.lineTo(at.x,at.y);else context.moveTo(at.x,at.y);open=true;}context.stroke();context.restore();}
        const markers=[],live=Array.isArray(map.mobs)?map.mobs:null,liveNames=new Set((live||[]).filter(mob=>mob.named).map(mob=>normalizedLabel(mob.name)));context.font=npcFont;
        for(const npc of map.npcs||[]){if(!Array.isArray(npc.loc)||npc.loc.length<2)continue;const spot=worldToClientMap({x:npc.loc[0],y:npc.loc[1]});if(!onFloor(npc.loc[2],spot.x,spot.y))continue;const point=screen(worldToClientMap({x:npc.loc[0],y:npc.loc[1]}),width,height);if(point.x<0||point.x>width||point.y<0||point.y>height)continue;if(!matches(npc.name)&&map.selectedNpcId!==npc.id)continue;const ago=npc.track==='up'?'':npc.due||killedAgo(npc.killedAt),marker={...npc,name:ago?`${npc.name} · ${ago}`:npc.name,plainName:npc.name,screen:point,selected:map.selectedNpcId===npc.id,defeated:session.crawl?.enabled===true&&npc.defeated===true,hollow:Boolean(live),dim:!allFloors&&Boolean(floor)&&map.selectedNpcId!==npc.id&&levelAmount(floor,knownMapZ(npc.loc[2])?Number(npc.loc[2]):groundAt(floor,spot.x,spot.y))<.6};
            // Its live dot carries the name instead.
            if(live&&!marker.selected&&liveNames.has(normalizedLabel(npc.name)))continue;
            if(npc.track==='away'&&!ago)marker.name=`${npc.name} · not up`;
            // The spot on the wiki is outside every room of this map: wrong, or the map lacks that room.
            if(!onTheMap(grid,spot.x,spot.y)){marker.name+=' · place unsure';marker.dim=marker.dim||!marker.selected;}markers.push(marker);}
        markers.sort((a,b)=>Number(a.dim)-Number(b.dim));for(const marker of markers)drawMapNpcMarker(context,marker);
        liveMarks=[];for(const mob of live||[]){const point=screen(worldToClientMap(mob),width,height);if(point.x<0||point.x>width||point.y<0||point.y>height||(query&&!matches(mob.name)))continue;liveMarks.push({...mob,screen:point});}
        liveMarks.sort((a,b)=>Number(a.named)-Number(b.named));for(const mob of liveMarks)drawLiveMob(context,mob);
        const pointed=mouse&&liveMarks.map(mob=>({mob,far:Math.hypot(mob.screen.x-mouse.x,mob.screen.y-mouse.y)})).sort((a,b)=>a.far-b.far)[0],under=pointed?.far<=9?pointed.mob:null;
        const liveLabels=liveMarks.filter(mob=>mob.name&&(mob.named||mob.watched||mob.sure||query||mob===under)).map(mob=>({id:`live-${mob.id}`,name:liveMobName(mob),raw:mob.name,upgrade:mob.upgrade,live:true,color:mob.color,selected:mob===under,screen:mob.screen}));
        const playerScreen=player?screen(player,width,height):null;
        const playerBox=playerScreen?[{x:playerScreen.x-13,y:playerScreen.y-13,width:26,height:26}]:[];
        const exitFont=`600 ${11*fontScale}px ${computed.fontFamily}`;context.font=exitFont;
        const allExits=mapExits(data?.labels).filter(exit=>matches(exit.name))
            .map(exit=>({...exit,next:Boolean(map.travel?.names?.length)&&exitLeadsTo(exit.name,map.travel.names),screen:screen(exit,width,height)})).sort((a,b)=>Number(b.next)-Number(a.next));
        const measureExit=text=>context.measureText(text).width,inView=placeExits(allExits,{width,height,measure:measureExit,line:11*fontScale,floor:activeZ,tolerance:sliceTolerance,blocked:playerBox});
        const exits=[...inView,...edgeExits(allExits,{width,height,measure:measureExit,line:11*fontScale,player:playerScreen,scale:baseScale*zoom,boxes:[...playerBox,...exitBoxes(inView)]})];
        const placed=layoutMapLabels({npcs:[...liveLabels.filter(mark=>mark.selected||liveNames.has(normalizedLabel(mark.raw))),...markers,...liveLabels.filter(mark=>!mark.selected&&!liveNames.has(normalizedLabel(mark.raw)))],npcNames:(map.npcs||[]).map(npc=>npc.name),labels:(data?.labels||[]).filter(label=>!exitName(label.label)&&onFloor(label.z,label.x,label.y)&&matches(label.label)).map(label=>({...label,screen:screen(label,width,height)})),width,height,fontScale,blocked:[...exitBoxes(exits),...playerBox],measureText:(text,kind)=>{context.font=kind==='npcs'?npcFont:labelFont;return context.measureText(text).width;}});
        context.textBaseline='top';for(const label of placed.labels){context.font=labelFont;context.fillStyle='#8595aa';context.globalAlpha=!allFloors&&floor&&levelAmount(floor,label.z)<.6?.3:1;context.fillText(label.text,label.x,label.y);}context.globalAlpha=1;for(const label of placed.npcs){context.font=npcFont;drawMapNpcLabel(context,label,fontScale);}context.textBaseline='alphabetic';drawExits(context,exits,exitFont);
        targets=mapNpcHitTargets(markers,placed.npcs.filter(label=>!label.live));renderNpcButtons();
        if(map.corpse&&onFloor(map.corpse.z,worldToClientMap(map.corpse).x,worldToClientMap(map.corpse).y)){const at=screen(worldToClientMap(map.corpse),width,height);context.save();context.strokeStyle='#f0938c';context.fillStyle='#f0938c';context.lineWidth=2.5;context.beginPath();context.moveTo(at.x,at.y-8);context.lineTo(at.x,at.y+7);context.moveTo(at.x-5,at.y-3);context.lineTo(at.x+5,at.y-3);context.stroke();context.font=labelFont;context.fillText('Your corpse',at.x+9,at.y+4);context.restore();}
        if(player)drawMapPlayerMarker(context,screen(player,width,height),playerHeading);
        $('.native-map-message').textContent=!zone?'Waiting for a logged zone.':!data?'Loading local map…':data.status!=='ready'?data.message||'No map line data.':!player?map.live?'Looking for your position. Keep the compass showing (Alt+D).':'Type /loc in game, or turn on Live position in Settings, to show where you are.':'';
    }
    async function load(nextZone){const owner=++generation,previousFocus=lastFocus;data=null;draw();try{const result=await bridge.action('session:map-data',{zone:nextZone});if(disposed||owner!==generation)return;data=result;fit({resetCenter:previousFocus===lastFocus});draw();}catch(error){if(disposed||owner!==generation)return;data={status:'error',message:error.message||'Unable to load this map.',lines:[],labels:[]};draw();}}
    function render(next){session=next||getSession?.()||{};const nextZone=session.map?.zone||session.zone||'',nextVersion=session.map?.dataVersion??0;
        const trailScope=JSON.stringify([nextZone,nextVersion]);if(trail.scope!==trailScope){trail=[];trail.scope=trailScope;}addTrailPoint(trail,session.map?.location);
        playerHeading=headingTracker.sample(session.map?.location,JSON.stringify([nextZone,nextVersion]));
        if(nextZone!==zone||nextVersion!==dataVersion){const changedZone=nextZone!==zone;zone=nextZone;dataVersion=nextVersion;data=null;targets=[];pendingFocus=null;lastKnownPlayerZ=null;if(changedZone){zoom=1;zoomed=false;follow=follow||session.map?.live===true;autoZ=true;sliceCenter=defaultMapSliceCenter(zone,session.map?.viewerZone);sliceTolerance=25;$('[data-map-tolerance]').value='25';}generation++;release3D();if(zone)void load(zone);}
        const focus=session.map?.focus;
        if(focus&&focus.zone===zone&&focus.sequence!==undefined){
            const key=JSON.stringify([zone,focus.sequence]);
            if(key!==lastFocus){
                lastFocus=key;follow=false;autoZ=false;
                if(knownMapZ(focus.loc?.[2]))sliceCenter=Number(focus.loc[2]);
                if(mode==='map')center=worldToClientMap({x:focus.loc[0],y:focus.loc[1]});
                else pendingFocus=focus;
            }
        }
        draw();
    }
    function reset(){pendingFocus=null;follow=true;autoZ=true;allFloors=false;sliceCenter=defaultMapSliceCenter(zone,session.map?.viewerZone);sliceTolerance=25;$('[data-map-tolerance]').value='25';fit();setMode('map');}
    listen(tools,'click',event=>{const action=event.target.closest?.('[data-map-action]')?.dataset.mapAction;if(!action)return;event.stopPropagation();
        if(action==='reset')reset();if(action==='clear-trail'){const scope=trail.scope;trail=[];trail.scope=scope;addTrailPoint(trail,session.map?.location);}if(action==='follow'){follow=!follow;three?.setFollow?.(follow);}if(action==='zoom-in'||action==='zoom-out'){const factor=action==='zoom-in'?1.4:1/1.4;if(mode==='map')zoom=Math.max(.25,Math.min(40,zoom*factor));else three?.zoomBy?.(factor);}if(action==='mode'){pendingFocus=null;setMode(nextNativeMapMode(mode));}draw();});
    listen(tools,'focusin',event=>{
        const button=event.target.closest?.('[data-map-action]');if(!button)return;
        const reveal=()=>{if(disposed||document.activeElement!==button)return;const area=tools.getBoundingClientRect(),bounds=button.getBoundingClientRect(),left=area.left+tools.clientLeft+2,right=area.left+tools.clientLeft+tools.clientWidth-2;const delta=bounds.right>right?Math.ceil(bounds.right-right):bounds.left<left?Math.floor(bounds.left-left):0;if(delta)tools.scrollLeft=Math.max(0,Math.min(tools.scrollWidth-tools.clientWidth,tools.scrollLeft+delta));};
        reveal();queueMicrotask(reveal);
    });
    listen(root,'click',event=>{const key=event.target.closest?.('[data-map-npc]')?.dataset.mapNpc;if(key)selectNpc(targets.find(target=>mapNpcKey(target.marker)===key)?.marker);});
    const search=$('[data-map-search]');
    listen(search,'input',()=>{query=normalizedLabel(search.value).slice(0,60);search.classList.toggle('has-text',Boolean(query));draw();});
    listen(search,'keydown',event=>{
        event.stopPropagation();
        if(event.key==='Escape'){search.value=query='';search.classList.remove('has-text');search.blur();draw();return;}
        if(event.key!=='Enter'||!query)return;
        const npc=(session.map?.npcs||[]).find(entry=>Array.isArray(entry.loc)&&normalizedLabel(entry.name).includes(query)),label=npc?null:(data?.labels||[]).find(entry=>normalizedLabel(entry.label).includes(query));
        if(!npc&&!label){actionStatus.textContent='Nothing on this map has that name.';return;}
        follow=false;autoZ=false;allFloors=false;center=npc?worldToClientMap({x:npc.loc[0],y:npc.loc[1]}):{x:label.x,y:label.y};const z=npc?npc.loc[2]:label.z;if(knownMapZ(z))sliceCenter=Number(z);
        actionStatus.textContent='';if(npc)selectNpc(npc);draw();
    });
    listen(autoZButton,'click',()=>{autoZ=allFloors||!autoZ;allFloors=false;draw();});
    listen(crawlInput,'change',async event=>{const enabled=event.target.checked;syncCrawlControl();actionStatus.textContent='';try{await bridge.action('session:crawl-mode',{enabled});}catch(error){if(!disposed)actionStatus.textContent=error?.message||'Crawl mode could not be changed.';}finally{if(!disposed)syncCrawlControl();}});
    function syncCrawlControl(){crawlInput.checked=session.crawl?.enabled===true;}
    listen(allButton,'click',()=>{allFloors=!allFloors;draw();});listen(heightButton,'click',()=>{allFloors=false;autoZ=false;draw();});
    listen($('[data-map-z]'),'input',event=>{autoZ=false;allFloors=false;sliceCenter=Number(event.target.value);draw();});listen($('[data-map-tolerance]'),'change',event=>{sliceTolerance=Math.max(1,Math.min(250,Number(event.target.value)||25));event.target.value=String(sliceTolerance);draw();});
    listen(canvas,'wheel',event=>{event.preventDefault();zoom=Math.max(.25,Math.min(40,zoom*(event.deltaY<0?1.2:1/1.2)));draw();},{passive:false});
    const pointerPoint=event=>{const rect=canvas.getBoundingClientRect();return{x:event.clientX-rect.left,y:event.clientY-rect.top};};
    listen(canvas,'pointerdown',event=>{drag={x:event.clientX,y:event.clientY,center:{...center},moved:false,target:hitMapNpc(pointerPoint(event),targets)};canvas.setPointerCapture?.(event.pointerId);});
    listen(canvas,'pointermove',event=>{if(drag){const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(Math.hypot(dx,dy)>4)drag.moved=true;if(drag.moved){follow=false;center={x:drag.center.x-dx/(baseScale*zoom),y:drag.center.y-dy/(baseScale*zoom)};canvas.style.cursor='grabbing';draw();return;}}mouse=pointerPoint(event);if(liveMarks.length)draw();canvas.style.cursor=hitMapNpc(pointerPoint(event),targets)?'pointer':'grab';});
    listen(canvas,'pointerup',event=>{if(!drag)return;if(!drag.moved)selectNpc(drag.target);drag=null;canvas.style.cursor=hitMapNpc(pointerPoint(event),targets)?'pointer':'grab';});
    listen(canvas,'pointercancel',()=>{drag=null;canvas.style.cursor='grab';});listen(canvas,'pointerleave',()=>{mouse=null;if(!drag)canvas.style.cursor='grab';});
    listen(document,'visibilitychange',()=>{if(!isVisible())release3D();else update3D();});
    const observer=globalThis.ResizeObserver?new ResizeObserver(()=>{if(data&&mode==='map'){fit({resetZoom:false,resetCenter:false});draw();}}):null;observer?.observe($('.native-map-stage'));
    render(getSession?.());
    return {render,setVisible(value){visible=Boolean(value);if(!isVisible())release3D();else update3D();},dispose(){disposed=true;generation++;clearTimeout(headerCloseTimer);release3D();listeners.forEach(remove=>remove());observer?.disconnect();tools.remove();slice.remove();dragGrip.remove();header.classList.remove('native-map-header','is-controls-open');title.classList.remove('native-map-title');shell.classList.remove('native-map-host');if(previousTitle===null)title.removeAttribute('title');else title.setAttribute('title',previousTitle);if(previousLabel===null)header.removeAttribute('aria-label');else header.setAttribute('aria-label',previousLabel);if(previousTabindex===null)header.removeAttribute('tabindex');else header.setAttribute('tabindex',previousTabindex);}};
}
