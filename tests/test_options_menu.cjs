const assert=require('node:assert/strict');
const {createSettings}=require('../spacecad/ui/options_menu.js');
const ids=['orbit-settings','sun-settings','playback-settings','appearance-settings','reading-settings','limits-settings','model-settings','date-settings','range-report-settings','thermal-settings','validation-settings','sun-response-settings'];
let focused=null;const shown=[];
function element(id){return {id,tagName:'DETAILS',hidden:false,events:{},addEventListener(t,f){this.events[t]=f;},focus(){focused=this;},querySelector(){return this.input;}};}
const all=Object.fromEntries(ids.map(id=>[id,element(id)]));
for(const id of ['settings-title','edit-start-date','range-edit-start','data-range-report','data-sun-response','epoch'])all[id]=element(id);
for(const id of ids)all[id].input=element(id+'-first');
const buttons=ids.map(id=>({...element(id+'-command'),dataset:{settingsTarget:id}}));
const doc={getElementById:id=>all[id],querySelectorAll:s=>s==='[data-settings-section]'?ids.map(id=>all[id]):buttons};
const api=createSettings(doc,{SpaceWindows:{show:id=>shown.push(id)}});
assert.equal(api.getSelected(),'orbit-settings');assert.equal(shown.length,0);
for(let i=0;i<ids.length;i++){
 buttons[i].events.click();assert.equal(api.getSelected(),ids[i]);assert.equal(shown.at(-1),'settings');
 for(const id of ids)assert.equal(all[id].hidden,id!==ids[i]);assert.equal(focused,all[ids[i]].input);
}
all['edit-start-date'].events.click();assert.equal(api.getSelected(),'orbit-settings');assert.equal(focused,all.epoch);
all['range-edit-start'].events.click();assert.equal(api.getSelected(),'orbit-settings');assert.equal(focused,all.epoch);
all['data-range-report'].disabled=true;api.select('range-report-settings');assert.equal(api.getSelected(),'orbit-settings','An unavailable date-range report cannot be opened through the router');
all['data-sun-response'].disabled=true;api.select('sun-response-settings');assert.equal(api.getSelected(),'orbit-settings');
assert.throws(()=>api.select('unknown'));
console.log('Top-menu properties: all Edit/View sections, exclusive visibility, focus, date shortcut and unknown-section rejection passed.');
