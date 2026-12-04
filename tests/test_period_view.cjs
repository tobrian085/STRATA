const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('../spacecad/ui/period_math.js');
class Element{constructor(){this.textContent='';this.events={};this.children=[];this.clientWidth=0;this.clientHeight=0;}addEventListener(t,f){this.events[t]=f;}replaceChildren(){this.children=[];}append(...e){this.children.push(...e);}click(){this.events.click?.();}}
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
const doc={getElementById:get,createElement:()=>new Element()},timers=new Map(),downloads=[];let counter=0;
const host={setTimeout:f=>{timers.set(++counter,f);return counter;},clearTimeout:k=>timers.delete(k)};
const sandbox={SpacePeriod:P,SpaceFiles:{download:(d,value,name,type)=>downloads.push({value,name,type})}};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../spacecad/ui/period_view.js'),'utf8'),sandbox);
const api=sandbox.SpacePeriodView.createController(doc,host),c={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z',j2:true},sc={part_mode:'orbit',part_position_km:[7000,0,0],sun_mode:'manual',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}};
function drain(){while(timers.size){const [id,fn]=timers.entries().next().value;timers.delete(id);fn();}}
api.update(c,sc,null,{name:'A'});assert.equal(api.getResult(),null);assert.equal(get('range-export-json').disabled,true);
api.update(c,sc,'2026-01-03T00:00:00Z',{name:'A'});assert.ok(timers.size);const stale=timers.values().next().value;
api.update(c,sc,'2026-01-01T00:00:01Z',{name:'B'});drain();const current=api.getResult();assert.equal(current.duration_s,1);assert.equal(current.model_reference.name,'B');stale();assert.equal(api.getResult(),current);
get('range-export-json').click();get('range-export-csv').click();assert.equal(downloads[0].name,'STRATA-date-range-report.json');assert.equal(downloads[1].name,'STRATA-date-range-samples.csv');assert.ok(downloads[1].value.startsWith('time_utc,'));
api.update(c,sc,'2026-01-01T00:00:01Z',{name:'B'});assert.equal(api.getResult(),current,'Same physical range reuses data');api.draw();assert.equal(api.getResult(),current);
api.update(c,sc,'2026-01-03T00:00:00Z',{name:'A'});assert.equal(get('range-export-json').disabled,true);assert.equal(get('range-summary').children.length,0);api.invalidate();assert.equal(timers.size,0);assert.equal(api.getResult(),null);
api.update(c,sc,'2025-01-01T00:00:00Z',{name:'A'});assert.ok(get('range-report-status').textContent.includes('Could not calculate'));assert.equal(get('range-export-csv').disabled,true);
console.log('Date-range report UI: unavailable/pending/error states, caching, cancellation/stale jobs, model identity, summaries and JSON/CSV exports passed.');
