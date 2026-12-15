const assert=require('node:assert/strict');
const {createManager,definitions}=require('../spacecad/ui/windows.js');
function harness({storage=new Map(),blocked=false,desktop=false}={}){
 let focused=null,notifications=0;
 class Element{
  constructor(id='',tag='DIV'){this.id=id;this.tagName=tag.toUpperCase();this.events={};this.style={};this.dataset={};this.classes=new Set();this.hidden=false;this.attrs={};this.children=[];this.parentNode=null;this.classList={toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k),add:k=>this.classes.add(k)};}
  set className(v){this.classes=new Set(v.split(' '));}get className(){return [...this.classes].join(' ');}
  append(...nodes){for(const n of nodes){n.remove();n.parentNode=this;this.children.push(n);}}
  insertBefore(n,before){n.remove();n.parentNode=this;const i=this.children.indexOf(before);if(i<0)this.children.push(n);else this.children.splice(i,0,n);}
  remove(){if(this.parentNode){const p=this.parentNode;p.children=p.children.filter(n=>n!==this);this.parentNode=null;}}
  addEventListener(t,f){(this.events[t]||=[]).push(f);}fire(t,e={}){for(const f of this.events[t]||[])f({target:this,preventDefault(){},...e});}
  setAttribute(k,v){this.attrs[k]=v;}focus(){focused=this;}click(){this.clicks=(this.clicks||0)+1;this.fire('click');}
  matches(selector){return selector.split(',').some(s=>{s=s.trim();if(s.startsWith('.'))return this.classes.has(s.slice(1));if(s==='[data-window-title]')return this.dataset.windowTitle!=null;if(s.includes('data-window-action="maximize"'))return this.dataset.windowAction==='maximize';return this.tagName===s.toUpperCase();});}
  closest(selector){for(let p=this;p;p=p.parentNode)if(p.matches(selector))return p;return null;}
  contains(node){for(let p=node;p;p=p.parentNode)if(p===this)return true;return false;}
  querySelector(s){for(const c of this.children){if(c.matches(s))return c;const found=c.querySelector(s);if(found)return found;}return null;}
  setPointerCapture(){}getBoundingClientRect(){if(this.id==='workspace-root')return {left:0,top:82,right:1280,bottom:872,width:1280,height:790};const left=parseFloat(this.style.left)||600,top=parseFloat(this.style.top)||100,width=parseFloat(this.style.width)||520,height=this.classes.has('dock-tabs')?30:parseFloat(this.style.height)||280;return {left,top,right:left+width,bottom:top+height,width,height};}
 }
 const all={},get=id=>all[id]||(all[id]=new Element(id));
 const body=new Element('body','BODY');
 const menus=['file-menu','edit-menu','view-menu','analysis-menu'].map(id=>{const n=get(id);n.tagName='DETAILS';n.append(new Element(id+'-summary','SUMMARY'));body.append(n);return n;});
 const buttons=[];
 for(const d of definitions){const panel=get(d.id+'-window'),bar=new Element('', 'DIV'),controls=new Element();bar.dataset.windowTitle=d.id;bar.className='preview-heading';controls.className='window-buttons';bar.append(controls);panel.append(bar);body.append(panel);
  for(const action of ['show','minimize','close','maximize']){const b=get(d.id+'-'+action);b.tagName='BUTTON';b.dataset={windowTarget:d.id,windowAction:action};buttons.push(b);if(action==='show'){get('tab-'+d.id).append(b);}else controls.append(b);}
 }
 const proxy=new Element('proxy','BUTTON');proxy.dataset.command='save';menus[0].append(proxy);
 const doc={body,events:{},getElementById:get,createElement:tag=>new Element('',tag),querySelectorAll:s=>s==='.application-menu'?menus:s==='[data-window-action]'?buttons:[proxy],addEventListener(t,f){(this.events[t]||=[]).push(f);},fire(t,e){for(const f of this.events[t]||[])f({preventDefault(){},...e});}};
 const host={events:{},location:{search:desktop?"?desktop=1":""},innerWidth:1280,innerHeight:900,Event:class{constructor(type){this.type=type;}},setTimeout:cb=>cb(),dispatchEvent:e=>{assert.equal(e.type,'spacecad:windowschange');notifications++;},addEventListener(t,f){this.events[t]=f;},localStorage:{getItem:k=>{if(blocked)throw Error('blocked');return storage.get(k);},setItem:(k,v)=>{if(blocked)throw Error('blocked');storage.set(k,v);}}};
 const api=createManager(doc,host);return {api,get,menus,doc,host,proxy,storage,focused:()=>focused,notifications:()=>notifications};
}
const h=harness();
assert.ok(Object.values(h.api.getState()).every(pane=>pane.state==='closed'));
assert.ok(definitions.every(d=>h.get(d.id+'-window').hidden));
assert.equal(h.get('viewport-grid').hidden,true);
assert.equal(h.get('window-tray').hidden,true);
assert.equal(h.get('workspace-empty').hidden,false);
assert.deepEqual(harness({storage:h.storage}).api.getState(),h.api.getState());
h.api.resetLayout();
h.api.dock('environment','top');
h.api.float('annual',{left:320,top:120,width:460,height:260});
h.api.minimize('annual');
const desktop=harness({storage:new Map(h.storage),desktop:true});
assert.ok(Object.values(desktop.api.getState()).every(pane=>pane.state==='closed'));
assert.equal(desktop.get('workspace-empty').hidden,false);
assert.equal(desktop.get('window-tray').hidden,true);
desktop.api.show('environment');
assert.equal(desktop.api.getState().environment.dock,'top');
desktop.api.show('annual');
assert.equal(desktop.get('annual-window').style.width,'460px');
desktop.api.resetLayout();
assert.equal(desktop.api.getState().thermal.state,'open');
assert.equal(desktop.api.getState().environment.dock,'right');
h.api.resetLayout();
for(const d of definitions){h.api.minimize(d.id);assert.equal(h.get('tab-'+d.id).hidden,false);assert.equal(h.get(d.id+'-window').hidden,true);assert.equal(h.get('workspace-empty').hidden,true);h.api.show(d.id);assert.equal(h.get(d.id+'-window').hidden,false);}
h.api.show('thermal');assert.equal(h.get('geometry-window').hidden,true);assert.equal(h.api.getState().geometry.state,'open','An inactive grouped tab remains open');
h.api.dock('geometry','right');assert.equal(h.get('environment-window').hidden,true);h.api.show('environment');assert.equal(h.get('geometry-window').hidden,true);
for(const d of definitions)h.api.close(d.id);assert.equal(h.get('workspace-empty').hidden,false);assert.equal(h.get('window-tray').hidden,true);
h.api.show('thermal');assert.equal(h.get('workspace-empty').hidden,true);assert.equal(h.get('viewport-grid').dataset.panels,'1');h.api.show('environment');assert.equal(h.get('viewport-grid').dataset.panels,'2');
h.api.float('annual',{left:600,top:100,width:520,height:280});const bar=h.get('annual-window').querySelector('[data-window-title]');
bar.fire('pointerdown',{button:0,pointerId:4,clientX:650,clientY:110});h.doc.fire('pointermove',{pointerId:4,clientX:10,clientY:400});h.doc.fire('pointercancel',{pointerId:4});assert.equal(h.api.getState().annual.dock,null);assert.equal(h.get('annual-window').style.left,'600px');
bar.fire('pointerdown',{button:0,pointerId:4,clientX:650,clientY:110});h.doc.fire('pointermove',{pointerId:4,clientX:10,clientY:400});h.doc.fire('pointerup',{pointerId:4});assert.equal(h.api.getState().annual.dock,'left');
h.api.maximize('annual');h.api.minimize('annual');h.api.show('annual');assert.equal(h.api.getState().annual.maximized,true);h.api.maximize('annual');
h.api.resetLayout();assert.equal(h.api.getState().geometry.state,'closed');assert.equal(h.api.getState().thermal.state,'open');assert.equal(h.api.getState().thermal.dock,'left');
h.menus[0].open=true;h.proxy.click();assert.equal(h.get('save').clicks,1);assert.equal(h.menus[0].open,false);
h.menus[1].open=true;h.doc.fire('keydown',{key:'Escape'});assert.equal(h.menus[1].open,false);
for(let i=0;i<100;i++)for(const d of definitions){h.api.dock(d.id,['left','right','top','bottom'][i%4]);h.api.minimize(d.id);h.api.show(d.id);h.api.close(d.id);h.api.float(d.id,{left:i*40,top:i*30,width:500,height:300});}
assert.ok(h.notifications()>3000);for(const d of definitions)assert.ok((Number(h.get(d.id+'-window').style.zIndex)||0)<60);
h.api.dock('thermal','right');h.api.dock('geometry','right');h.api.close('geometry');h.api.minimize('environment');const next=harness({storage:h.storage});assert.equal(next.api.getState().geometry.state,'closed');assert.equal(next.api.getState().environment.state,'minimized');assert.equal(next.api.getState().thermal.dock,'right');
const migration=harness({storage:new Map([['spacecad-workspace-windows-v1',JSON.stringify({geometry:'open',thermal:'closed',annual:'minimized'})]])});assert.equal(migration.api.getState().geometry.state,'closed');assert.equal(migration.api.getState().thermal.state,'open');assert.equal(migration.api.getState().annual.state,'minimized');
const closed=Object.fromEntries(definitions.map(d=>[d.id,'closed']));const allClosed=harness({storage:new Map([['spacecad-workspace-windows-v1',JSON.stringify(closed)]])});assert.equal(allClosed.get('workspace-empty').hidden,false);
for(const data of ['{','null','[]','{"version":2,"panes":{},"active":{"left":"bogus"}}']){const bad=harness({storage:new Map([['spacecad-workspace-layout-v2',data]])});assert.equal(bad.get('workspace-empty').hidden,false);}
const privateWindow=harness({blocked:true});assert.equal(privateWindow.get('workspace-empty').hidden,false);privateWindow.api.show('thermal');assert.equal(privateWindow.api.getState().thermal.state,'open');
assert.throws(()=>h.api.show('unknown'));assert.throws(()=>h.api.dock('thermal','bad'));
// Resize every edge/corner from a fixed rectangle; the opposite edge stays anchored.
const sized=harness(),start={left:400,top:180,width:500,height:400};
for(const edge of ['n','s','e','w','ne','nw','se','sw']){
 sized.api.float('annual',start);const grip=sized.get('annual-window').querySelector('.pane-resize-'+edge);assert.ok(grip);
 grip.fire('pointerdown',{button:0,pointerId:71,clientX:700,clientY:400});sized.doc.fire('pointermove',{pointerId:71,clientX:750,clientY:440});sized.doc.fire('pointerup',{pointerId:71});
 const p=sized.get('annual-window'),left=Number.parseFloat(p.style.left),top=Number.parseFloat(p.style.top),width=Number.parseFloat(p.style.width),height=Number.parseFloat(p.style.height);
 assert.equal(left,start.left+(edge.includes('w')?50:0));assert.equal(top,start.top+(edge.includes('n')?40:0));assert.equal(width,start.width+(edge.includes('e')?50:edge.includes('w')?-50:0));assert.equal(height,start.height+(edge.includes('s')?40:edge.includes('n')?-40:0));
}
sized.api.float('annual',start);const grip=sized.get('annual-window').querySelector('.pane-resize-se');
for(const cancel of ['pointercancel','escape']){grip.fire('pointerdown',{button:0,pointerId:72,clientX:900,clientY:580});sized.doc.fire('pointermove',{pointerId:72,clientX:1000,clientY:650});if(cancel==='escape')sized.doc.fire('keydown',{key:'Escape'});else sized.doc.fire('pointercancel',{pointerId:72});assert.equal(sized.get('annual-window').style.width,'500px');assert.equal(sized.get('annual-window').style.height,'400px');}
grip.fire('pointerdown',{button:0,pointerId:73,clientX:900,clientY:580});sized.doc.fire('pointermove',{pointerId:73,clientX:0,clientY:0});sized.doc.fire('pointerup',{pointerId:73});assert.equal(sized.get('annual-window').style.width,'240px');assert.equal(sized.get('annual-window').style.height,'160px');
grip.fire('keydown',{key:'ArrowRight'});grip.fire('keydown',{key:'ArrowDown',shiftKey:true});assert.equal(sized.get('annual-window').style.width,'250px');assert.equal(sized.get('annual-window').style.height,'200px');
const restoredSize=harness({storage:sized.storage});assert.equal(restoredSize.get('annual-window').style.width,'250px');assert.equal(restoredSize.get('annual-window').style.height,'200px');
sized.api.maximize('annual');grip.fire('pointerdown',{button:0,pointerId:74,clientX:900,clientY:580});sized.doc.fire('pointermove',{pointerId:74,clientX:1000,clientY:650});assert.equal(sized.get('annual-window').style.width,'250px');sized.api.maximize('annual');
sized.api.dock('annual','left');grip.fire('pointerdown',{button:0,pointerId:75,clientX:900,clientY:580});sized.doc.fire('pointermove',{pointerId:75,clientX:1000,clientY:650});assert.equal(sized.api.getState().annual.dock,'left');
console.log('Docking: empty first launch, restored preset, legacy migration, grouped tabs, four snap zones, cancel/restore, seven-pane lifecycle, 700 placement cycles, persistence, blocked/corrupt storage and bounded stacking passed.');
console.log('Floating resize: all eight directions, anchored opposite edges, minimum bounds, keyboard increments, exact Escape/pointer cancellation, persisted dimensions and docked/maximized guards passed.');
