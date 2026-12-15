/* Display-only docking: pane layout never receives a model, camera or clock. */
(function(root){
"use strict";
const definitions=[
 {id:"thermal",label:"Simulated geometry",presetState:"open",dock:"left"},
 {id:"geometry",label:"Decoded geometry",presetState:"closed",dock:"left"},
 {id:"environment",label:"Earth, part & Sun",presetState:"open",dock:"right"},
 {id:"playback",label:"Playback & timeline",presetState:"open",dock:"bottom"},
 {id:"annual",label:"Annual context",presetState:"open",dock:null},
 {id:"eclipse",label:"Eclipse results",presetState:"closed",dock:null,menu:"analysis-menu"},
 {id:"settings",label:"Properties",presetState:"closed",dock:null}];
const slots=["left","right","top","bottom"],key="spacecad-workspace-layout-v2",validStates=["open","minimized","closed"];
function createManager(doc,host){
 const get=id=>doc.getElementById(id),menus=Array.from(doc.querySelectorAll(".application-menu")),grid=get("viewport-grid"),workspace=get("workspace-root");
 const make=(tag,cls)=>{const node=doc.createElement(tag);if(cls)node.className=cls;return node;};
 let saved=null,legacy={},drag=null,sizing=null,suppressClick=null;
 try{
  const value=JSON.parse(host.localStorage.getItem(key)||"null");
  if(value?.version===2&&value.panes&&typeof value.panes==="object")saved=value;
  else{legacy=JSON.parse(host.localStorage.getItem("spacecad-workspace-windows-v1")||"{}");if(!legacy||typeof legacy!=="object")legacy={};
   if(!legacy.annual){const old=host.localStorage.getItem("spacecad-annual-window");if(validStates.includes(old))legacy.annual=old;}
   if(legacy.geometry==="open"){legacy.geometry="closed";legacy.thermal="open";}
  }
 }catch{}
 // Desktop starts with an empty workspace, keeping any saved pane placement.
 const startClosed=host.location?.search==="?desktop=1";
 const hasSavedLayout=definitions.some(d=>validStates.includes(saved?.panes[d.id]?.state)||validStates.includes(legacy[d.id]));
 const cleanRect=r=>r&&[r.left,r.top,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0?{left:r.left,top:r.top,width:r.width,height:r.height}:null;
 const entries=Object.fromEntries(definitions.map(d=>{
  const stored=saved?.panes[d.id],fallbackState=hasSavedLayout?d.presetState:"closed";
  const state=validStates.includes(stored?.state)?stored.state:validStates.includes(legacy[d.id])?legacy[d.id]:fallbackState;
  return [d.id,{...d,panel:get(d.id+"-window"),state:startClosed?"closed":state,
   dock:stored&&(stored.dock===null||slots.includes(stored.dock))?stored.dock:d.dock,maximized:false,floatRect:cleanRect(stored?.floatRect)}];
 }));
 const active=Object.fromEntries(slots.map(slot=>[slot,typeof saved?.active?.[slot]==="string"?saved.active[slot]:null]));
 const groups={};
 for(const slot of slots){
  const panel=make("section","dock-slot"),tabs=make("div","dock-tabs"),body=make("div","dock-body");panel.dataset.dockSlot=slot;panel.id="dock-"+slot;
  panel.setAttribute("aria-label",slot+" dock");tabs.setAttribute("role","tablist");tabs.setAttribute("aria-label",slot+" window tabs");panel.append(tabs,body);grid.append(panel);groups[slot]={panel,tabs,body};
 }
 const preview=make("div","dock-preview"),previewText=make("span");preview.hidden=true;preview.setAttribute("aria-hidden","true");preview.append(previewText);doc.body.append(preview);
 const hints=make("div","dock-hints");hints.hidden=true;hints.setAttribute("aria-hidden","true");
 for(const slot of slots){const hint=make("div","dock-hint dock-hint-"+slot);hint.textContent="Dock "+slot;hints.append(hint);}doc.body.append(hints);
 const live=make("div","sr-only");live.setAttribute("role","status");live.setAttribute("aria-live","polite");doc.body.append(live);
 function entry(id){if(!entries[id])throw Error("Unknown workspace pane.");return entries[id];}
 function dismissMenus(){for(const menu of menus)menu.open=false;}
 function notify(){host.dispatchEvent(new host.Event("spacecad:windowschange"));}
 function persist(){try{host.localStorage.setItem(key,JSON.stringify({version:2,panes:Object.fromEntries(Object.values(entries).map(e=>[e.id,{state:e.state,dock:e.dock,floatRect:e.floatRect}])),active}));}catch{}}
 function bring(e){
  if(e.dock&&!e.maximized)return;
  const order=Object.values(entries).filter(item=>item!==e&&(!item.dock||item.maximized)).sort((a,b)=>(Number(a.panel.style.zIndex)||40)-(Number(b.panel.style.zIndex)||40));
  order.push(e);order.forEach((item,i)=>{item.panel.style.zIndex=String(40+i);});
 }
 function clearRect(panel){for(const k of ["left","top","right","width","height","zIndex"])panel.style[k]="";}
 function clampRect(r){const width=Math.max(Math.min(240,host.innerWidth-16),Math.min(r.width,host.innerWidth-16)),height=Math.max(Math.min(160,host.innerHeight-110),Math.min(r.height,host.innerHeight-110));
  return {width,height,left:Math.max(8,Math.min(r.left,Math.max(8,host.innerWidth-width-8))),top:Math.max(82,Math.min(r.top,Math.max(82,host.innerHeight-height-28)))};
 }
 function placeFloat(e,r){e.floatRect=clampRect(r);for(const k of ["left","top","width","height"])e.panel.style[k]=e.floatRect[k]+"px";e.panel.style.right="auto";}
 function sizeRect(r,edge,dx,dy){
  let left=r.left,top=r.top,right=r.left+r.width,bottom=r.top+r.height;const width=Math.min(240,host.innerWidth-16),height=Math.min(160,host.innerHeight-110);
  if(edge.includes('w'))left=Math.max(8,Math.min(r.left+dx,right-width));
  if(edge.includes('e'))right=Math.min(host.innerWidth-8,Math.max(right+dx,left+width));
  if(edge.includes('n'))top=Math.max(82,Math.min(r.top+dy,bottom-height));
  if(edge.includes('s'))bottom=Math.min(host.innerHeight-28,Math.max(bottom+dy,top+height));
  return {left,top,width:right-left,height:bottom-top};
 }
 function beginSize(e,edge,event){
  if(e.dock||e.maximized||e.state!=='open'||event.button!==0||drag||sizing)return;event.preventDefault();event.stopPropagation?.();bring(e);e.panel.focus?.({preventScroll:true});
  const rect=cleanRect(e.panel.getBoundingClientRect());placeFloat(e,rect);sizing={id:e.id,edge,pointer:event.pointerId,x:event.clientX,y:event.clientY,rect};doc.body.setPointerCapture?.(event.pointerId);doc.body.classList.toggle('pane-resizing',true);
 }
 function endSize(event,cancel=false){
  if(!sizing||sizing.pointer!==event.pointerId)return;const data=sizing;sizing=null;
  if(cancel)placeFloat(entry(data.id),data.rect);if(doc.body.hasPointerCapture?.(data.pointer))doc.body.releasePointerCapture(data.pointer);doc.body.classList.toggle('pane-resizing',false);persist();notify();
 }
 function render(){
  for(const slot of slots){const open=Object.values(entries).filter(e=>e.dock===slot&&e.state==="open");if(!open.some(e=>e.id===active[slot]))active[slot]=open[0]?.id||null;groups[slot].panel.hidden=!open.length;}
  for(const e of Object.values(entries)){
   const target=e.dock?groups[e.dock].body:doc.body;if(e.panel.parentNode!==target)target.append(e.panel);
   if(e.dock){const tabs=groups[e.dock].tabs;if(e.tab.parentNode!==tabs)tabs.append(e.tab);}else if(e.tab.parentNode)e.tab.remove();
   e.tab.hidden=e.state!=="open";e.tab.setAttribute("aria-selected",String(active[e.dock]===e.id));e.tab.tabIndex=active[e.dock]===e.id?0:-1;
   e.panel.hidden=e.state!=="open"||(!!e.dock&&active[e.dock]!==e.id);e.panel.classList.toggle("pane-docked",!!e.dock);e.panel.classList.toggle("pane-floating",!e.dock);e.panel.classList.toggle("window-maximized",e.maximized);
   e.panel.dataset.dock=e.dock||"floating";e.placement.value=e.dock||"floating";
   e.panel.setAttribute("role",e.dock?"tabpanel":"dialog");e.panel.setAttribute("aria-label",e.label);
   get("tab-"+e.id).hidden=e.state!=="minimized";
   get("status-"+e.id).textContent=e.state==="open"?(e.dock?"Docked "+e.dock:"Floating"):e.state==="minimized"?"Minimized":"Closed";
   const button=e.panel.querySelector('[data-window-action="maximize"]');if(button){button.textContent=e.maximized?"▣":"□";button.setAttribute("aria-label",(e.maximized?"Restore ":"Maximize ")+e.label);}
  }
  const values=Object.values(entries),left=!groups.left.panel.hidden,right=!groups.right.panel.hidden,top=!groups.top.panel.hidden,bottom=!groups.bottom.panel.hidden,main=left||right;
  grid.hidden=!(main||top||bottom);grid.dataset.panels=String(Number(left)+Number(right));grid.dataset.columns=left&&right?"both":left?"left":"right";
  grid.style.gridTemplateRows=[top?(main?"minmax(120px,.35fr)":"minmax(0,1fr)"):"0px",main?"minmax(0,1fr)":"0px",bottom?(main?"minmax(155px,.25fr)":"minmax(0,1fr)"):"0px"].join(" ");
  get("window-tray").hidden=!values.some(e=>e.state==="minimized");get("workspace-empty").hidden=!values.every(e=>e.state==="closed");
  persist();notify();
 }
 function stopDrag(){if(sizing)endSize({pointerId:sizing.pointer},true);const pointer=drag?.pointer;drag=null;if(pointer!=null&&doc.body.hasPointerCapture?.(pointer))doc.body.releasePointerCapture(pointer);preview.hidden=true;hints.hidden=true;doc.body.classList.toggle("pane-dragging",false);}
 function show(id){const e=entry(id);e.state="open";if(e.dock)active[e.dock]=id;dismissMenus();bring(e);render();e.panel.focus?.({preventScroll:true});}
 function minimize(id){const e=entry(id);if(drag?.id===id||sizing?.id===id)stopDrag();e.state="minimized";render();get("tab-"+id).querySelector("button").focus();}
 function close(id){const e=entry(id);if(drag?.id===id||sizing?.id===id)stopDrag();e.state="closed";render();get(e.menu||"view-menu").querySelector("summary").focus();}
 function closeAll(){
  stopDrag();
  for(const pane of Object.values(entries)){pane.state="closed";pane.maximized=false;}
  dismissMenus();
  render();
 }
 function maximize(id){const e=entry(id);if(drag?.id===id||sizing?.id===id)stopDrag();e.maximized=!e.maximized;if(e.dock)active[e.dock]=id;bring(e);render();}
 function dock(id,slot){if(!slots.includes(slot))throw Error("Unknown dock position.");const e=entry(id);
  if(sizing?.id===id)stopDrag();
  if(!e.dock&&!e.maximized)e.floatRect=cleanRect(e.panel.getBoundingClientRect());e.dock=slot;e.state="open";e.maximized=false;clearRect(e.panel);active[slot]=id;render();live.textContent=e.label+" docked "+slot+". Drag its tab to move it.";
 }
 function float(id,rect){if(sizing?.id===id)stopDrag();const e=entry(id),old=cleanRect(e.panel.getBoundingClientRect());e.dock=null;e.state="open";e.maximized=false;clearRect(e.panel);
  placeFloat(e,rect||e.floatRect||{left:(old?.left||16)+24,top:(old?.top||90)+24,width:Math.min(old?.width||600,760),height:Math.min(old?.height||440,600)});bring(e);render();live.textContent=e.label+" is floating.";
 }
 function resetLayout(){stopDrag();for(const e of Object.values(entries)){e.state=e.presetState;e.dock=definitions.find(d=>d.id===e.id).dock;e.maximized=false;e.floatRect=null;clearRect(e.panel);}for(const slot of slots)active[slot]=null;dismissMenus();render();}
 function targetAt(x,y){
  const r=workspace.getBoundingClientRect();if(x<r.left||x>r.right||y<r.top||y>r.bottom||r.width<=0||r.height<=0)return null;
  const edge=Math.min(64,r.height*.18),side=Math.min(72,r.width*.18);
  if(y<=r.top+edge)return "top";if(y>=r.bottom-edge)return "bottom";if(x<=r.left+side)return "left";if(x>=r.right-side)return "right";
  for(const slot of slots){const g=groups[slot];if(g.panel.hidden)continue;const q=g.tabs.getBoundingClientRect();if(x>=q.left&&x<=q.right&&y>=q.top&&y<=q.bottom)return slot;}
  return null;
 }
 function showTarget(slot){
  if(!slot){preview.hidden=true;return;}
  const r=workspace.getBoundingClientRect(),part=slot==="left"?{left:r.left,top:r.top,width:r.width/2,height:r.height}:slot==="right"?{left:r.left+r.width/2,top:r.top,width:r.width/2,height:r.height}:slot==="top"?{left:r.left,top:r.top,width:r.width,height:r.height*.3}:{left:r.left,top:r.top+r.height*.7,width:r.width,height:r.height*.3};
  for(const [k,v] of Object.entries(part))preview.style[k]=v+"px";previewText.textContent="Release to dock "+slot;preview.hidden=false;
 }
 function begin(e,event,handle){
  if(event.button!==0||event.target.closest("select,input,a")||event.target.closest(".window-buttons")||(!handle.matches(".dock-tab")&&event.target.closest("button")))return;
  if(drag)return;event.preventDefault();bring(e);
  drag={id:e.id,pointer:event.pointerId,x:event.clientX,y:event.clientY,moved:false,target:null,origin:{dock:e.dock,maximized:e.maximized,floatRect:e.floatRect?{...e.floatRect}:null,active:{...active}}};
 }
 function move(event){
  if(sizing){if(sizing.pointer===event.pointerId){placeFloat(entry(sizing.id),sizeRect(sizing.rect,sizing.edge,event.clientX-sizing.x,event.clientY-sizing.y));notify();}return;}
  if(!drag||drag.pointer!==event.pointerId)return;const e=entry(drag.id),dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<6)return;
  if(!drag.moved){drag.moved=true;doc.body.setPointerCapture?.(event.pointerId);const r=e.panel.getBoundingClientRect();drag.startRect=cleanRect(r);
   if(e.dock||e.maximized){float(e.id,{left:event.clientX-Math.min(180,r.width/2),top:event.clientY-16,width:Math.min(r.width,760),height:Math.min(r.height,600)});
    drag.offset={x:event.clientX-parseFloat(e.panel.style.left),y:event.clientY-parseFloat(e.panel.style.top)};
   }else drag.offset={x:drag.x-r.left,y:drag.y-r.top};
   hints.hidden=false;doc.body.classList.toggle("pane-dragging",true);
  }
  const r=e.panel.getBoundingClientRect();placeFloat(e,{left:event.clientX-drag.offset.x,top:event.clientY-drag.offset.y,width:r.width,height:r.height});
  drag.target=targetAt(event.clientX,event.clientY);showTarget(drag.target);
 }
 function release(event,cancel=false){
  if(sizing){endSize(event,cancel);return;}
  if(!drag||drag.pointer!==event.pointerId)return;const data=drag,e=entry(data.id);stopDrag();
  if(!data.moved)return;suppressClick=e.id;host.setTimeout(()=>{suppressClick=null;},0);
  if(cancel){e.dock=data.origin.dock;e.maximized=data.origin.maximized;e.floatRect=data.origin.floatRect;Object.assign(active,data.origin.active);clearRect(e.panel);if(!e.dock&&e.floatRect)placeFloat(e,e.floatRect);render();}
  else if(data.target)dock(e.id,data.target);else{render();live.textContent=e.label+" is floating.";}
 }
 for(const e of Object.values(entries)){
  const title=e.panel.querySelector("[data-window-title]")||e.panel.querySelector(".preview-heading");title.dataset.windowTitle=e.id;title.classList.add("pane-titlebar");title.title="Drag to dock or float; double-click to maximize";
  const tab=make("button","dock-tab");tab.type="button";tab.id="dock-tab-"+e.id;tab.dataset.pane=e.id;tab.textContent=e.label;tab.setAttribute("role","tab");tab.setAttribute("aria-controls",e.panel.id);tab.title="Drag to move "+e.label;e.tab=tab;
  e.panel.setAttribute("tabindex","-1");
  const placement=make("select","pane-placement");placement.setAttribute("aria-label","Position of "+e.label);
  for(const [value,label] of [["floating","Floating"],["left","Dock left"],["right","Dock right"],["top","Dock top"],["bottom","Dock bottom"]]){const option=make("option");option.value=value;option.textContent=label;placement.append(option);}
  placement.addEventListener("change",()=>placement.value==="floating"?float(e.id):dock(e.id,placement.value));
  title.insertBefore(placement,title.querySelector(".window-buttons"));e.placement=placement;
  tab.addEventListener("click",()=>{if(suppressClick===e.id){suppressClick=null;return;}show(e.id);});
  tab.addEventListener("keydown",event=>{const list=Object.values(entries).filter(p=>p.dock===e.dock&&p.state==="open"),i=list.indexOf(e);let next;
   if(["ArrowRight","ArrowDown"].includes(event.key))next=list[(i+1)%list.length];else if(["ArrowLeft","ArrowUp"].includes(event.key))next=list[(i+list.length-1)%list.length];else if(event.key==="Home")next=list[0];else if(event.key==="End")next=list.at(-1);
   if(next){event.preventDefault();show(next.id);next.tab.focus();}
  });
  for(const handle of [title,tab]){
   handle.addEventListener("pointerdown",event=>{suppressClick=null;begin(e,event,handle);});
   handle.addEventListener("dblclick",event=>{if(!event.target.closest(".window-buttons,select,input,button:not(.dock-tab)"))maximize(e.id);});
  }
  for(const edge of ['n','s','e','w','ne','nw','se','sw']){const handle=make('div','pane-resize-handle pane-resize-'+edge);handle.dataset.resizeEdge=edge;handle.title='Drag to resize '+e.label;
   if(edge==='se'){handle.tabIndex=0;handle.setAttribute('role','button');handle.setAttribute('aria-label','Resize '+e.label+'; arrow keys resize, Shift for larger steps');handle.addEventListener('keydown',event=>{if(e.dock||e.maximized||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopPropagation?.();const amount=event.shiftKey?40:10;placeFloat(e,sizeRect(cleanRect(e.panel.getBoundingClientRect()),'se',event.key==='ArrowLeft'?-amount:event.key==='ArrowRight'?amount:0,event.key==='ArrowUp'?-amount:event.key==='ArrowDown'?amount:0));persist();notify();});}else handle.setAttribute('aria-hidden','true');
   handle.addEventListener('pointerdown',event=>beginSize(e,edge,event));e.panel.append(handle);
  }
  e.panel.addEventListener("pointerdown",()=>bring(e));
  if(!e.dock&&e.floatRect)placeFloat(e,e.floatRect);
 }
 doc.addEventListener("pointermove",move);doc.addEventListener("pointerup",event=>release(event));doc.addEventListener("pointercancel",event=>release(event,true));doc.addEventListener("lostpointercapture",event=>release(event,true));
 for(const button of doc.querySelectorAll("[data-window-action]"))button.addEventListener("click",()=>({show,minimize,close,maximize})[button.dataset.windowAction](button.dataset.windowTarget));
 get("window-layout-reset").addEventListener("click",resetLayout);
 for(const button of doc.querySelectorAll("[data-command]"))button.addEventListener("click",()=>{dismissMenus();get(button.dataset.command).click();});
 for(const button of doc.querySelectorAll("#file-menu button, #file-menu a"))button.addEventListener("click",dismissMenus);
 for(const menu of menus)menu.addEventListener("toggle",()=>{if(menu.open)for(const other of menus)if(other!==menu)other.open=false;});
 doc.addEventListener("click",event=>{if(!menus.some(menu=>menu.contains(event.target)))dismissMenus();});
 doc.addEventListener("keydown",event=>{if(event.key!=="Escape")return;if(sizing){event.preventDefault();endSize({pointerId:sizing.pointer},true);return;}if(drag){event.preventDefault();release({pointerId:drag.pointer},true);return;}const menu=menus.find(m=>m.open);if(menu){event.preventDefault();dismissMenus();menu.querySelector("summary").focus();}});
 host.addEventListener("resize",()=>{if(sizing)endSize({pointerId:sizing.pointer},true);for(const e of Object.values(entries))if(!e.dock&&e.state==="open"&&!e.maximized)placeFloat(e,e.panel.getBoundingClientRect());persist();notify();});
 render();return {show,minimize,close,closeAll,maximize,dock,float,resetLayout,getState:()=>Object.fromEntries(Object.values(entries).map(e=>[e.id,{state:e.state,dock:e.dock,maximized:e.maximized}]))};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createManager,definitions};else root.SpaceWindows=createManager(document,root);
})(typeof globalThis!=="undefined"?globalThis:this);
