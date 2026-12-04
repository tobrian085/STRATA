const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../spacecad/ui/eclipse_math.js'),O=require('../spacecad/ui/orbit_math.js'),S=require('../spacecad/ui/solar_math.js');
const getMap=new Map();class Element{
 constructor(){this.textContent='';this.children=[];this.events={};this.clientWidth=0;this.clientHeight=0;}
 addEventListener(t,f){this.events[t]=f;}replaceChildren(){this.children=[];}append(e){this.children.push(e);}setAttribute(){}click(){this.events.click?.();}
}
const get=id=>{if(!getMap.has(id))getMap.set(id,new Element());return getMap.get(id);},doc={getElementById:get,createElement:()=>new Element()};
let sequence=0,seeks=[],downloads=[];const timers=new Map(),host={setTimeout:f=>{timers.set(++sequence,f);return sequence;},clearTimeout:id=>timers.delete(id)};
const context={SpaceEclipse:E,SpaceFiles:{download:(d,value,name)=>downloads.push({value,name})}};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../spacecad/ui/eclipse_view.js'),'utf8'),context);
const controller=context.SpaceEclipseView.createController(doc,host,{seek:t=>seeks.push(t)});
const c={altitude_km:500,inclination_deg:0,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z'},scene={part_mode:'orbit',part_position_km:[7000,0,0],sun_mode:'manual',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}};
const period=O.circularOrbit(c).period_s,light=S.solarScene(O.circularOrbit(c),scene);
controller.update(c,scene,period,0,light);const first=controller.getResult();assert.equal(first.interval_count,1);assert.equal(get('eclipse-events').children.length,1);
get('eclipse-events').children[0].children[3].children[0].click();assert.equal(seeks[0],first.intervals[0].start_s);
controller.update(c,scene,period,period/2,light);assert.equal(controller.getResult(),first,'Playback reuses intervals');assert.equal(get('eclipse-next-entry').textContent,'Already in eclipse');
controller.draw();assert.equal(controller.getResult(),first,'Camera/window/theme redraw never recalculates results');
get('export-eclipse').click();assert.equal(downloads[0].value,first);assert.equal(downloads[0].name,'STRATA-eclipse-results.json');
controller.update(c,scene,period,period,light);assert.equal(get('eclipse-next-entry').textContent,'None in remaining run');
controller.update({...c,argument_of_latitude_deg:180},scene,10,10,light);assert.equal(get('eclipse-next-exit').textContent,'Beyond selected run','A clipped endpoint is not an eclipse exit');
controller.update(c,scene,366*86400,0,light);assert.equal(get('eclipse-events').children.length,50);const firstEntry=get('eclipse-events').children[0].children[0].textContent;get('eclipse-next').click();assert.notEqual(get('eclipse-events').children[0].children[0].textContent,firstEntry);get('eclipse-prev').click();assert.equal(get('eclipse-events').children[0].children[0].textContent,firstEntry);
const dateScene={...scene,sun_mode:'date'};
controller.update(c,dateScene,366*86400,0,light);assert.ok(timers.size);assert.equal(controller.getResult(),null);assert.equal(get('export-eclipse').disabled,true);assert.equal(get('eclipse-total-dark').textContent,'—');
const stale=timers.values().next().value;controller.invalidate();assert.equal(timers.size,0);stale();assert.equal(controller.getResult(),null,'Cancelled background jobs cannot republish stale results');
controller.update(c,scene,period,0,light);assert.equal(controller.getResult().interval_count,1);stale();assert.equal(controller.getResult().interval_count,1);
controller.update(c,dateScene,2*86400,0,light);while(timers.size){const [id,fn]=timers.entries().next().value;timers.delete(id);fn();}assert.equal(controller.getResult().applicable,true);assert.equal(get('export-eclipse').disabled,false);
controller.update(c,{...scene,part_mode:'cartesian'},period,0,light);assert.equal(controller.getResult().applicable,false);assert.equal(get('eclipse-beta').textContent,'Not applicable');assert.equal(get('export-eclipse').disabled,true);
controller.invalidate();assert.equal(get('eclipse-current').textContent,'—');assert.equal(get('eclipse-events').children.length,0);
console.log('Eclipse results UI: cached playback/redraw, row seeking, export/pagination, background progress/cancellation, stale result suppression, invalid inputs and custom-position handling passed.');
