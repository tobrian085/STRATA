/* Real controller and physics, with deterministic DOM/time/frame adapters. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const SpaceOrbit=require('../spacecad/ui/orbit_math.js'),SpaceScene=require('../spacecad/ui/scene_math.js'),SpaceTime=require('../spacecad/ui/time_math.js');
const SpaceSolar=require('../spacecad/ui/solar_math.js');
class Element{
 constructor(){this.events={};this.style={};this.dataset={};this.classList={toggle(){}};this.validity={valid:true};this._value='';this.children=[];}
 set value(v){this._value=String(v);this.valueWrites=(this.valueWrites||0)+1;}get value(){return this._value;}
 set disabled(v){this._disabled=v;this.disabledWrites=(this.disabledWrites||0)+1;}get disabled(){return this._disabled||false;}
 addEventListener(t,cb){this.events[t]=cb;}fire(t){return this.events[t]({target:this,preventDefault(){}});}
 setAttribute(n,v){this[n]=v;}removeAttribute(n){delete this[n];}
 focus(){document.activeElement=this;}replaceChildren(...v){this.children=v;}append(...v){this.children.push(...v);}click(){}remove(){}
}
const orbit={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-11-16T00:00:00Z'};
const testModel={schema_version:1,units:'m',source:{name:'part.sldprt',sha256:'abc'},components:[{id:'a',name:'test part',material:{name:null},surface:{solar_absorptance:null,infrared_emittance:null},triangles:[[[0,0,0],[1,0,0],[0,1,0]]]}]};
const elements={},get=id=>elements[id]||(elements[id]=new Element());
get('bootstrap').textContent=JSON.stringify({model:testModel,model_name:'part.sldprt',model_sha256:'abc',triangles:1,
 geometry:{dimensions_mm:[1,2,3],triangles:[[[0,0,0],[1,0,0],[0,1,0]]]},
 initial_setup:SpaceOrbit.circularOrbit(orbit),initial_scene:SpaceScene.DEFAULT_SCENE});
let ms=0,sequence=0,lastScene,lastDraw,savedBlob,geometryCreations=0,geometryDisposals=0,closedWorkspaces=0;const shownPanes=[];const frames=new Map(),documentEvents={},windowEvents={};
for(const [name,value] of Object.entries({yaw:71,pitch:32,zoom:140}))get('geometry-'+name).value=value;
const geometryCamera=['yaw','pitch','zoom'].map(name=>get('geometry-'+name).value);
const document={getElementById:get,createElement:()=>new Element(),body:new Element(),hidden:false,
 addEventListener:(t,cb)=>documentEvents[t]=cb};
const window={SpaceWindows:{show:id=>shownPanes.push(id),closeAll:()=>closedWorkspaces++},addEventListener:(t,cb)=>windowEvents[t]=cb,
 requestAnimationFrame:cb=>{const id=++sequence;frames.set(id,cb);return id;},cancelAnimationFrame:id=>frames.delete(id)};
const sandbox={
 document,window,performance:{now:()=>ms},SpaceOrbit,SpaceScene,SpaceTime,SpaceSolar,
 SpaceSceneCamera:{createController:()=>({getView:()=>({rotation:[0,0,0,1],logZoom:0,pan:[0,0]})})},
 SpaceEclipseView:{createController:()=>({draw(){},update(){},invalidate(){}})},
 SpacePeriodView:{createController:()=>({draw(){},update(){},invalidate(){}})},
 SpaceThermal:require('../spacecad/ui/thermal_math.js'),
 SpaceThermalUI:{createController:()=>({draw(){},setModel(){},getSetup:()=>null,loadSetup(){},checkContext(){},updateLive(){},invalidate(){}})},
 SpaceGeometry:{createViewer:(canvas,triangles,controls)=>{assert.deepEqual(Object.keys(controls).sort(),['reset','wire']);geometryCreations++;return {renderer:'webgl',dispose:()=>geometryDisposals++,draw(){}};}},
 SpaceSceneView:{draw:(canvas,state,light)=>{lastScene=light;lastDraw=state;},drawSeason:(canvas,light)=>assert.equal(light,lastScene)},Blob,
 URL:{createObjectURL:blob=>{savedBlob=blob;return 'blob:test';},revokeObjectURL(){}},setTimeout:cb=>cb()};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../spacecad/ui/file_io.js'),'utf8'),sandbox);
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../spacecad/ui/sun_response_view.js'),'utf8'),sandbox);
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../spacecad/ui/playback_setup.js'),'utf8'),sandbox);
const edit=(id,v,type='input')=>{
 if(id==='time-slider')v=Number(v)/(Number(get('time-elapsed').max))*1000000;
 get(id).value=v;return get(id).fire(type);
};
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,a+' != '+b);
function frame(delta){ms+=delta;const [id,callback]=frames.entries().next().value||[];assert.ok(callback,'Expected pending frame');frames.delete(id);callback(ms);}
const play=()=>get('time-play').fire('click'),reset=()=>get('reset').fire('click');
async function load(value){get('file').files=[{size:5000,text:async()=>JSON.stringify(value)}];await get('file').fire('change');}
async function run(){
 assert.equal(get('data-sun-response').disabled,false);
 assert.equal(get('time-state').textContent,'Paused');assert.equal(frames.size,0);
 for(const duration of [5676.9780285258585,0.001,1,12345678.9012345,31622400]){
  edit('time-duration',duration/3600);
  get('time-slider').value=1000000;get('time-slider').fire('input');
  assert.equal(get('time-state').textContent,'Complete');assert.equal(get('time-slider').disabled,false);
  get('time-reset').fire('click');assert.equal(get('time-slider').value,'0');
  get('time-slider').fire('pointerdown');get('time-slider').value=250000;
  const writes=[get('time-slider').valueWrites,get('time-slider').disabledWrites];
  get('time-slider').fire('input');
  assert.deepEqual([get('time-slider').valueWrites,get('time-slider').disabledWrites],writes,'Scrubbing cannot rewrite native drag state');
  near(lastScene.elapsed_s,Number(get('time-elapsed').max)/4,1e-7);
  assert.equal(get('time-slider').disabled,false);assert.equal(frames.size,0);
 }
 reset();

 // Starting position changes reset elapsed time, never the full-orbit span.
 const fullPeriod=SpaceOrbit.circularOrbit(orbit).period_s;
 // Real keystrokes, including clearing, may never be overwritten by the controller.
 for(const text of ['', '4', '48', '48.', '48.5', '8', '87', '878', '8784']){
  get('time-duration').value=text;const writes=get('time-duration').valueWrites;
  get('time-duration').fire('input');assert.equal(get('time-duration').value,text);
  assert.equal(get('time-duration').valueWrites,writes,'Input and caret must remain owned by the user');
 }
 edit('time-duration',2);near(Number(get('time-elapsed').max),fullPeriod);assert.equal(get('time-duration').value,'2');
 edit('phase',135);assert.equal(get('time-duration').value,'2','Scene edits keep the requested range');
 get('save').fire('click');const requestedSaved=JSON.parse(await savedBlob.text());assert.equal(requestedSaved.requested_range_hours,2);
 reset();await load(requestedSaved);assert.equal(get('time-duration').value,'2');near(Number(get('time-elapsed').max),fullPeriod);
 reset();

 for(const requested of [.001,1,3600,86399,86400]){
  edit('time-duration',requested/3600);near(Number(get('time-elapsed').max),fullPeriod);
  for(const phase of [0,1,90,179.99,270,359.999,360]){
   edit('phase-slider',phase);near(Number(get('time-elapsed').max),fullPeriod);
   get('time-slider').value=1000000;get('time-slider').fire('input');near(lastScene.elapsed_s,fullPeriod);
   near(lastDraw.orbit.argument_of_latitude_deg,phase===360?0:phase);
  }
 }
 reset();edit('altitude',100000);const highPeriod=SpaceOrbit.circularOrbit({...orbit,altitude_km:100000}).period_s;
 assert.ok(highPeriod>86400);near(Number(get('time-elapsed').max),highPeriod);
 edit('phase',230);near(Number(get('time-elapsed').max),highPeriod);
 get('save').fire('click');const highSaved=JSON.parse(await savedBlob.text());assert.equal(highSaved.timeline_span,'orbit');
 reset();await load(highSaved);edit('altitude',200000);near(Number(get('time-elapsed').max),SpaceOrbit.circularOrbit({...orbit,altitude_km:200000}).period_s);
 reset();edit('time-duration',48);
 for(const phase of [0,45,180,359.9,360]){edit('phase',phase);near(Number(get('time-elapsed').max),172800);}
 edit('altitude',800);near(Number(get('time-elapsed').max),172800);
 get('save').fire('click');const longSaved=JSON.parse(await savedBlob.text());assert.equal(longSaved.timeline_span,'date-range');
 reset();await load(longSaved);edit('phase',120);near(Number(get('time-elapsed').max),172800);
 get('time-one-orbit').fire('click');near(Number(get('time-elapsed').max),SpaceOrbit.circularOrbit({...orbit,altitude_km:800}).period_s);
 reset();
 edit('phase-slider',180);assert.equal(get('phase').value,'180');
 edit('phase',90);assert.equal(get('phase-slider').value,'90');reset();
 play();assert.equal(frames.size,1);frame(1000);near(lastScene.elapsed_s,60);
 ms+=500;edit('time-rate',120);near(lastScene.elapsed_s,90);frame(1000);near(lastScene.elapsed_s,210);
 const stale=frames.values().next().value;play();assert.equal(frames.size,0);ms+=100000;stale();near(lastScene.elapsed_s,210);
 play();frame(1000);near(lastScene.elapsed_s,330);edit('time-slider',500);assert.equal(frames.size,0);near(lastScene.elapsed_s,500);
 play();document.activeElement=get('time-elapsed');get('time-elapsed').fire('focus');assert.equal(frames.size,0);
 edit('time-elapsed',650.125);near(lastScene.elapsed_s,650.125);document.activeElement=null;
 edit('time-duration',600/3600);near(Number(get('time-elapsed').max),SpaceOrbit.circularOrbit(orbit).period_s);
 get('time-slider').value=1000000;get('time-slider').fire('input');assert.equal(get('time-state').textContent,'Complete');
 edit('time-rate',10000);play();near(lastScene.elapsed_s,0);frame(1000);near(lastScene.elapsed_s,SpaceOrbit.circularOrbit(orbit).period_s);
 assert.equal(frames.size,0);assert.equal(get('time-play').textContent,'Replay');
 edit('time-rate','');assert.equal(get('time-play').disabled,true);assert.equal(get('save').disabled,true);
 edit('time-rate',60);assert.equal(get('time-play').disabled,false);
 edit('time-duration',0);assert.equal(get('save').disabled,true);edit('time-duration',2);assert.equal(get('save').disabled,false);
 edit('time-elapsed',7201);assert.equal(get('time-play').disabled,true);edit('time-elapsed',200);assert.equal(get('time-play').disabled,false);
 play();frame(1000);document.hidden=true;documentEvents.visibilitychange();const hiddenTime=lastScene.elapsed_s;
 assert.equal(frames.size,0);ms+=600000;document.hidden=false;documentEvents.visibilitychange();near(lastScene.elapsed_s,hiddenTime);
 play();frame(1000);const visibleTime=lastScene.elapsed_s;frame(5001);near(lastScene.elapsed_s,visibleTime);assert.equal(frames.size,0);
 play();frame(1000);edit('altitude',700);near(lastScene.elapsed_s,0);assert.equal(frames.size,0);
 document.activeElement=get('time-elapsed');get('time-elapsed').value=999;
 edit('part-mode','cartesian','change');assert.equal(get('time-play').disabled,true);assert.equal(get('time-slider').disabled,true);
 assert.equal(get('time-elapsed').value,'0','Scene reset must also replace a focused elapsed field');document.activeElement=null;
 play();assert.equal(frames.size,0);edit('part-x',-7000);near(lastScene.part_position_km[0],-7000);
 assert.equal(get('phase-slider').disabled,true);edit('phase-slider',270);near(lastScene.part_position_km[0],-7000);
 edit('part-mode','orbit','change');assert.equal(get('time-play').disabled,false);
 reset();edit('sun-ra',180);edit('sun-dec',0);assert.equal(lastScene.earth_blocks_sun_center,true);
 const period=SpaceOrbit.circularOrbit(orbit).period_s;edit('time-slider',period/2);assert.equal(lastScene.earth_blocks_sun_center,false);
 near(Number(get('phase').value),0);get('save').fire('click');const saved=JSON.parse(await savedBlob.text());
 near(saved.orbit.argument_of_latitude_deg,0);near(saved.playback.elapsed_s,period/2);
 assert.equal(saved.playback.rate,60);assert.equal(frames.size,0);
 reset();await load({...saved,state_at_time:{position_km:[999,999,999]},illumination:{direct_irradiance_w_m2:999999}});
 near(lastScene.elapsed_s,period/2);assert.equal(get('time-state').textContent,'Paused');assert.equal(frames.size,0);
 near(lastDraw.initial_position_km[0],-SpaceOrbit.circularOrbit(orbit).radius_km,1e-6);
 assert.notEqual(lastScene.direct_irradiance_w_m2,999999);
 const unchanged=JSON.stringify(lastScene);
 for(const playback of [{...saved.playback,elapsed_s:period+1},{...saved.playback,rate:Infinity},{...saved.playback,running:true}]){
  await load({...saved,playback});assert.equal(JSON.stringify(lastScene),unchanged,'Invalid load must be transactional');
 }
 for(const timeline_span of ['invalid','date-range']){
  await load({...saved,timeline_span});assert.equal(JSON.stringify(lastScene),unchanged,'Invalid timeline mode must be transactional');
 }
 await load({...saved,timeline_span:undefined,playback:{duration_s:100,elapsed_s:50,rate:60}});
 near(lastScene.elapsed_s,50);near(Number(get('time-elapsed').max),period);
 await load(SpaceOrbit.circularOrbit(orbit));near(lastScene.elapsed_s,0);assert.equal(get('sun-ra').value,'45');
 edit('epoch','2028-02-28T23:59:59');edit('time-duration',48);edit('time-slider',86401);
 assert.equal(get('time-utc').textContent,'2028-03-01T00:00:00.000Z');
 edit('epoch','9999-12-31T23:59:59');assert.equal(get('time-play').disabled,true);assert.equal(get('save').disabled,true);
 reset();edit('sun-ra',127);edit('sun-dec',-23);edit('sun-distance',2);
 edit('sun-mode','date','change');assert.equal(get('manual-sun').hidden,true);assert.equal(get('sun-ra').disabled,true);
 const firstSun=[...lastScene.sun_position_km];edit('time-duration',8784);edit('time-slider',182*86400);
 assert.ok(Math.hypot(...lastScene.sun_position_km.map((v,k)=>v-firstSun[k]))>290000000,'Sun must follow elapsed date');
 assert.equal(lastScene.sun_ephemeris.time_utc,'2027-05-17T00:00:00.000Z');
 get('save').fire('click');const dated=JSON.parse(await savedBlob.text());
 assert.equal(dated.scene.sun_mode,'date');near(dated.orbit.argument_of_latitude_deg,0);
 reset();await load({...dated,illumination:{sun_ephemeris:{position_km:[1,2,3]}}});
 near(lastScene.elapsed_s,182*86400);assert.equal(get('sun-mode').value,'date');assert.equal(get('time-state').textContent,'Paused');
 edit('sun-mode','manual','change');near(lastScene.elapsed_s,0);assert.equal(get('sun-ra').value,'127');assert.equal(get('sun-ra').disabled,false);
 near(lastScene.sun_position_km[2],2*SpaceScene.AU_KM*Math.sin(-23*Math.PI/180),1e-6);
 edit('time-duration',2);edit('epoch','2049-12-31T00:00:00');edit('sun-mode','date','change');assert.equal(get('save').disabled,false);
 edit('time-duration',48);assert.equal(get('save').disabled,true,'Entire run must stay inside ephemeris coverage');
 edit('time-duration',2);assert.equal(get('save').disabled,false);
 edit('epoch','1799-12-31T00:00:00');assert.equal(get('save').disabled,true);
 edit('sun-mode','manual','change');assert.equal(get('save').disabled,false,'Manual Sun must retain wider calendar support');
 await load(SpaceOrbit.circularOrbit(orbit));assert.equal(get('sun-mode').value,'manual','Legacy files must not silently acquire date-based Sun');
 reset();play();frame(100);
 const playingBeforeWindows=JSON.stringify(lastScene),pendingBeforeWindows=frames.size;
 windowEvents['spacecad:windowschange']();
 assert.equal(JSON.stringify(lastScene),playingBeforeWindows,'Window actions cannot advance or reset simulation');
 assert.equal(frames.size,pendingBeforeWindows);assert.equal(get('time-play').textContent,'Pause','Window actions cannot pause playback');
 frame(100);near(lastScene.elapsed_s,12);windowEvents.pagehide();assert.equal(frames.size,0);
 const stateBeforeTheme=JSON.stringify(lastScene);windowEvents['spacecad:themechange']();
 assert.equal(JSON.stringify(lastScene),stateBeforeTheme,'Theme changes must not advance or reset simulation state');
 assert.equal(geometryCreations,1,'Scene edits and playback must not recreate the inspection viewer');
 assert.deepEqual(['yaw','pitch','zoom'].map(name=>get('geometry-'+name).value),geometryCamera,'Simulation inputs must not alter the inspection camera');
 assert.equal(get('geometry-view').style.opacity,undefined,'Simulation errors must not dim the inspection preview');
 // Full project export/import preserves geometry, appearance and saved simulation time.
 get('export-project').fire('click');const project=JSON.parse(await savedBlob.text());
 assert.equal(project.format,'strata-project');assert.deepEqual(project.model,testModel);
 const replacement=JSON.parse(JSON.stringify(testModel));replacement.source.name='replacement.SLDASM';replacement.source.sha256='new';replacement.components[0].appearance={color_rgb:[0,1,0],source:'test'};
 const imported={...project,model:replacement};
 get('import-file').files=[{name:'test.spacecad.json',size:1000,text:async()=>JSON.stringify(imported)}];await get('import-file').fire('change');
 assert.equal(get('model-name').textContent,'replacement.SLDASM');assert.equal(geometryDisposals,1);assert.equal(shownPanes.at(-1),'thermal');
 const nameBefore=get('model-name').textContent,creationsBefore=geometryCreations;
 get('import-file').files=[{name:'bad.spacecad.json',size:1000,text:async()=>JSON.stringify({...imported,setup:{...project.setup,reference_frame:'wrong'}})}];await get('import-file').fire('change');
 assert.equal(get('model-name').textContent,nameBefore);assert.equal(geometryCreations,creationsBefore,'Invalid project cannot replace the active model');
 get('export-project').fire('click');assert.equal(JSON.parse(await savedBlob.text()).model.source.name,'replacement.SLDASM');
 // Explicit end dates supersede the <=24-hour one-orbit policy, are persisted,
 // and gate the Data action. Clearing them restores legacy span behavior.
 reset();assert.equal(get('data-range-report').disabled,true);
 edit('end-date','2026-11-16T01:00');near(Number(get('time-elapsed').max),3600);assert.equal(get('data-range-report').disabled,false);assert.equal(get('time-duration').disabled,true);
 edit('phase',136.8);near(Number(get('time-elapsed').max),3600);
 get('j2-enabled').checked=true;get('j2-enabled').fire('change');get('save').fire('click');const exact=JSON.parse(await savedBlob.text());assert.equal(exact.timeline_span,'end-date');assert.equal(exact.end_date_utc,'2026-11-16T01:00:00Z');assert.equal(exact.orbit.j2,true);
 reset();assert.equal(get('end-date').value,'');await load(exact);near(Number(get('time-elapsed').max),3600);assert.equal(get('j2-enabled').checked,true);assert.equal(get('data-range-report').disabled,false);
 const exactBefore=JSON.stringify(lastScene);await load({...exact,end_date_utc:'2026-11-16T02:00:00Z'});assert.equal(JSON.stringify(lastScene),exactBefore,'Mismatched saved end dates are transactional');
 edit('end-date','2026-11-15T23:59');assert.equal(get('data-range-report').disabled,true);assert.equal(get('save').disabled,true);
 get('clear-end-date').fire('click');assert.equal(get('data-range-report').disabled,true);assert.equal(get('time-duration').disabled,false);near(Number(get('time-elapsed').max),SpaceOrbit.circularOrbit(orbit).period_s);
 edit('end-date','2026-11-18T00:00');near(Number(get('time-elapsed').max),172800);edit('time-slider',172800);assert.ok(Math.abs(Number(get('node-drift').textContent.replace('°','')))>1);near(Number(get('altitude').value),500);
 get('time-reset').fire('click');get('time-slider').value=250000;get('time-slider').fire('input');near(lastScene.elapsed_s,43200);
 reset();assert.equal(get('j2-enabled').checked,false,'Legacy boot fixtures preserve disabled J2');assert.equal(get('data-range-report').disabled,true);
 // Closing a model invalidates an import whose file read has not finished.
 let finishRead;
 const delayedRead=new Promise(resolve=>{finishRead=resolve;});
 get('import-file').files=[{name:'late.strata.json',size:1000,text:()=>delayedRead}];
 const pendingImport=get('import-file').fire('change');
 assert.equal(get('workspace-import').disabled,true);
 const modelReport=get('desktop-report');
 modelReport.open=true;modelReport.dataset.reportKind='model';
 modelReport.close=()=>{modelReport.open=false;};
 get('close-model').fire('click');
 assert.equal(modelReport.open,false,'The active model report must close with the file');
 assert.equal(get('model-name').textContent,'');
 assert.equal(get('model-mesh').textContent,'');
 assert.equal(get('file-status').textContent,'');
 assert.equal(get('data-sun-response').disabled,true);
 assert.equal(get('sun-response-save').disabled,true);
 assert.equal(closedWorkspaces,1);
 assert.equal(geometryDisposals,2);
 assert.equal(get('model-strip').hidden,true);
 assert.equal(get('workspace-import').disabled,false);
 assert.equal(document.activeElement,get('workspace-import'));
 finishRead(JSON.stringify(imported));
 await pendingImport;
 assert.equal(get('model-name').textContent,'');
 assert.equal(geometryCreations,creationsBefore);
 get('save').fire('click');
 const unloadedSetup=JSON.parse(await savedBlob.text());
 assert.ok(!('model_reference' in unloadedSetup),'Setup-only export must not reference a closed model');
 console.log('Playback controls: clock/timeline regressions, J2 toggle and state, exact short/long end dates, Data gating, transactional end-date save/load, clearing/reset, custom locks and legacy/calendar behavior passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
