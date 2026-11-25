const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.resolve(__dirname,'../spacecad/ui/theme.js'),'utf8');
function harness({dark=false,saved,blocked=false}={}){
 const values=new Map(saved===undefined?[]:[['spacecad-theme',saved]]),events=[],dom={},mediaEvents={},selectEvents={};
 const select={value:'',addEventListener:(name,cb)=>selectEvents[name]=cb};
 const document={documentElement:{dataset:{}},readyState:'loading',getElementById:()=>select,addEventListener:(name,cb)=>dom[name]=cb};
 const media={matches:dark,addEventListener:(name,cb)=>mediaEvents[name]=cb};
 const sandbox={document,matchMedia:()=>media,module:{exports:{}},Event:class{constructor(type){this.type=type;}},
  dispatchEvent:event=>events.push(event.type),localStorage:{
   getItem:key=>{if(blocked)throw Error('Storage unavailable');return values.get(key)||null;},
   setItem:(key,value)=>{if(blocked)throw Error('Storage unavailable');values.set(key,value);}}};
 vm.runInNewContext(code,sandbox);dom.DOMContentLoaded();
 return {api:sandbox.module.exports,document,media,values,events,select,
  choose(value){select.value=value;selectEvents.change();},
  system(value){media.matches=value;mediaEvents.change();}};
}
const h=harness();assert.equal(h.api.getPreference(),'system');assert.equal(h.document.documentElement.dataset.theme,'light');
assert.equal(h.select.value,'system');h.system(true);assert.equal(h.api.getResolved(),'dark');
h.choose('light');assert.equal(h.api.getResolved(),'light');assert.equal(h.values.get('spacecad-theme'),'light');
const count=h.events.length;h.system(false);h.system(true);assert.equal(h.api.getResolved(),'light');assert.equal(h.events.length,count);
h.choose('dark');assert.equal(h.api.getResolved(),'dark');assert.equal(h.values.get('spacecad-theme'),'dark');
assert.equal(harness({saved:h.values.get('spacecad-theme'),dark:false}).api.getResolved(),'dark','Saved choice survives reload');
h.choose('system');h.system(false);assert.equal(h.api.getResolved(),'light');assert.equal(h.values.get('spacecad-theme'),'system');
assert.equal(harness({saved:'invalid',dark:true}).api.getPreference(),'system');
const privateWindow=harness({blocked:true});privateWindow.choose('dark');assert.equal(privateWindow.api.getResolved(),'dark');
assert.throws(()=>h.api.setPreference('blue'));assert.equal(h.api.getPreference(),'system');
for(const mode of ['dark','light']){
 h.api.setPreference(mode);const palette=h.api.palette();
 for(const [key,value] of Object.entries(palette))if(typeof value==='string'){
  assert.match(value,/^#[0-9a-f]{6}$/i,key);
  if(!key.startsWith('earth')&&key!=='sun'){
   assert.equal(value.slice(1,3),value.slice(3,5),key);assert.equal(value.slice(3,5),value.slice(5,7),key);
  }
 }
 assert.equal(palette.canvasRgb[0],palette.canvasRgb[1]);assert.equal(palette.canvasRgb[1],palette.canvasRgb[2]);
 assert.ok(palette.meshGray>0&&palette.meshGray<=1);
 assert.ok(parseInt(palette.earth1.slice(5,7),16)>parseInt(palette.earth1.slice(1,3),16),'Earth is blue');
 assert.ok(parseInt(palette.sun.slice(1,3),16)>parseInt(palette.sun.slice(5,7),16),'Sun is warm');
}
console.log('Themes: preferences, persistence, system changes, blocked storage, monochrome interface and colored Earth/Sun passed.');
