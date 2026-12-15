(function(){
"use strict";
const boot=JSON.parse(document.getElementById("bootstrap").textContent),byId=id=>document.getElementById(id);
const inputs={altitude_km:byId("altitude"),inclination_deg:byId("inclination"),raan_deg:byId("raan"),
  argument_of_latitude_deg:byId("phase"),epoch_utc:byId("epoch")};
const sunInputs={right_ascension_deg:byId("sun-ra"),declination_deg:byId("sun-dec"),distance_au:byId("sun-distance")};
const sunMode=byId("sun-mode");
const positionInputs=["part-x","part-y","part-z"].map(byId),partMode=byId("part-mode");
const feedback=byId("feedback"),canvas=byId("orbit-view"),phaseSlider=byId("phase-slider");
const now=()=>performance.now(),initial=SpaceOrbit.circularOrbit(boot.initial_setup.orbit);
const clock=SpaceTime.createClock({duration_s:initial.period_s,rate:60,now});
let reference=null,sceneConfig=null,current=null,illumination=null,timeState=null;
let sceneValid=false,controlsValid=false,retainedPosition=[...boot.initial_scene.part_position_km];
let retainedManualSun={...boot.initial_scene.sun};
let activeModel=boot.model||null,activeInspection=boot.inspection||null,modelName=boot.model_name??null,modelHash=boot.model_sha256??null,reportUrl=null,importGeneration=0,pendingImportSelection=null,pickerRequested=false;
let selectedEndUtc=null;
let orbitSpan=true; // Follow the full period until an explicit range exceeds one day.
let pendingFrame=null,generation=0,lastFrameStamp=0,lastRenderedElapsed=0;
byId("time-duration").value=initial.period_s/3600;byId("time-rate").value=60;
function createGeometryViewer(triangles,groups){
 return SpaceGeometry.createViewer(byId("geometry-view"),triangles,{
  wire:byId("geometry-wire"),reset:byId("geometry-reset")
 },groups);
}
let geometryViewer=activeModel?createGeometryViewer(boot.geometry.triangles||activeModel.components.flatMap(c=>c.triangles),boot.geometry.groups):null;
function updateModelDisplay(dimensions,triangleCount){
 byId("model-strip").hidden=!activeModel;
 byId("geometry-link").hidden=!activeModel;
 byId("close-model").disabled=!activeModel;
 byId("geometry-view").hidden=!activeModel;
 byId("export-project").disabled=!activeModel;
 byId("export-model").disabled=!activeModel;
 byId("geometry-wire").disabled=!activeModel;
 byId("geometry-reset").disabled=!activeModel;
 if(!activeModel){
  for(const id of ["model-name","model-mesh","geometry-dimensions"])byId(id).textContent="";
  byId("geometry-view").removeAttribute("data-renderer");
  byId("geometry-render-status").textContent="Import a CAD model to inspect its geometry.";
  return;
 }
 const count=activeModel.components.length;
 byId("model-name").textContent=modelName;
 byId("model-mesh").textContent=triangleCount.toLocaleString()+" decoded triangles · "+count+(count===1?" component":" components");
 byId("geometry-dimensions").textContent=dimensions.map(x=>x.toFixed(2)).join(" × ")+" mm";
 byId("geometry-render-status").textContent=geometryViewer.renderer==="webgl"?
  "Neutral preview lighting with smooth surfaces and preserved sharp edges. Analysis mesh is unchanged.":
  "Neutral preview lighting in compatibility mode; some faceting may remain. Analysis mesh is unchanged.";
}
updateModelDisplay(boot.geometry?.dimensions_mm,boot.triangles);
const environmentCamera=SpaceSceneCamera.createController(canvas,byId("environment-reset"),draw);
const periodReport=SpacePeriodView.createController(document,window);
const sunResponse=SpaceSunResponseView.createController(document,window,{workerRevision:boot.thermal_worker_revision});
const eclipseResults=SpaceEclipseView.createController(document,window,{seek:value=>{if(sceneValid&&controlsValid)seek(value);},onComplete:()=>updatePeriodReport()});
const thermal=SpaceThermalUI.createController(document,window,{getContext:()=>({valid:sceneValid&&controlsValid,orbit:reference?.orbit,scene:sceneConfig,duration_s:clock.state().duration_s,eclipses:eclipseResults.getResult?.(),worker_revision:boot.thermal_worker_revision}),onComputed:()=>draw(),onImport:beginImport,onTogglePlayback:()=>{window.SpaceWindows.show('playback');byId('time-play').click();}});
function optionsMessage(text,error){byId("options-feedback").textContent=text;byId("options-feedback").classList.toggle("error",error);}
function message(text,error=false){feedback.textContent=text;feedback.classList.toggle("error",error);optionsMessage(text,error);}
function timeMessage(text,error=false){byId("time-feedback").textContent=text;byId("time-feedback").classList.toggle("error",error);optionsMessage(text,error);}
function fill(c){byId("j2-enabled").checked=!!c.j2;for(const [name,input] of Object.entries(inputs))input.value=name==="epoch_utc"?c[name].replace(/Z$/,""):c[name];}
function fillScene(c){
 partMode.value=c.part_mode;retainedPosition=[...c.part_position_km];
 sunMode.value=c.sun_mode||"manual";retainedManualSun={...c.sun};
 positionInputs.forEach((input,k)=>input.value=c.part_position_km[k]);
 for(const [name,input] of Object.entries(sunInputs))input.value=c.sun[name];
 byId("custom-position").hidden=c.part_mode!=="cartesian";
 syncSunMode();
}
function syncSunMode(){
 const automatic=sunMode.value==="date";
 byId("manual-sun").hidden=automatic;byId("date-sun").hidden=!automatic;
 for(const input of Object.values(sunInputs))input.disabled=automatic;
 byId("sun-mode-label").textContent=automatic?"Date-based Sun · approximate":"Manual Sun";
}
function check(input,label){
 input.removeAttribute("aria-invalid");
 if(input.value.trim()===""||!input.validity.valid){input.setAttribute("aria-invalid","true");throw Error("Check "+label+".");}
 return Number(input.value);
}
function read(){
 const c={};for(const [name,input] of Object.entries(inputs)){
  check(input,name==="epoch_utc"?"the UTC start date and time":name.replaceAll("_"," "));
  c[name]=name==="epoch_utc"?(input.value.length===16?input.value+":00Z":input.value+"Z"):Number(input.value);
 }c.j2=!!byId("j2-enabled").checked;return c;
}
function readScene(){
 const sun=sunMode.value==="date"?{...retainedManualSun}:{};
 if(sunMode.value!=="date")for(const [name,input] of Object.entries(sunInputs))sun[name]=check(input,"Sun "+name.replaceAll("_"," "));
 return {part_mode:partMode.value,part_position_km:partMode.value==="cartesian"?
  positionInputs.map((input,k)=>check(input,"part "+"XYZ"[k])):retainedPosition,sun,sun_mode:sunMode.value};
}
function syncPositionSlider(){
 const custom=partMode.value==="cartesian",value=Number(inputs.argument_of_latitude_deg.value);
 phaseSlider.disabled=custom;
 if(inputs.argument_of_latitude_deg.value.trim()!==""&&Number.isFinite(value)&&value>=0&&value<=360){
  phaseSlider.value=value;byId("phase-slider-value").textContent=value.toLocaleString(undefined,{maximumFractionDigits:6})+"°";
 }else byId("phase-slider-value").textContent="—";
 byId("phase-slider-help").textContent=custom?"Choose On the circular orbit to set a starting angle. Custom coordinates are kept.":
  "Sets the position at time zero. Changing it pauses playback and resets elapsed time. Use Timeline to inspect the moving position.";
}
function stop(){
 generation++;
 if(pendingFrame!==null){window.cancelAnimationFrame(pendingFrame);pendingFrame=null;}
 return clock.pause();
}
function playbackFor(orbit,scene,config){
 const p=SpaceTime.validatePlayback(config,orbit);
 SpaceSolar.validateRange(scene,orbit.epoch_utc,SpaceTime.utcAtTime(orbit,p.duration_s));return p;
}
function readEnd(orbit){
 const input=byId("end-date"),value=input.value.trim();input.removeAttribute("aria-invalid");if(!value){if(input.validity.badInput)throw Error("Complete the end date or clear it.");return null;}
 check(input,"the simulation end date");return SpaceTime.validateEndDate(orbit,(value.length===16?value+":00":value)+"Z");
}
function readPlayback(orbit,elapsed,scene=sceneConfig){
 const end=readEnd(orbit);if(end)return playbackFor(orbit,scene,{elapsed_s:elapsed,duration_s:end.duration_s,rate:check(byId("time-rate"),"playback speed")});
 const requested=check(byId("time-duration"),"date range length")*3600;
 if(!Number.isFinite(requested)||requested<=0||requested>SpaceTime.MAX_ELAPSED_S)throw Error("Date range length must be positive and at most 366 days.");
 return playbackFor(orbit,scene,{elapsed_s:elapsed,duration_s:orbitSpan?SpaceOrbit.circularOrbit(orbit).period_s:requested,
  rate:check(byId("time-rate"),"playback speed")});
}
function clockControls(s){
 if(!sceneValid||!controlsValid){eclipseResults.invalidate();periodReport.invalidate();thermal.invalidate('Check the simulation inputs, then run thermal screening again.');}
 const rangeEnabled=sceneValid&&controlsValid&&!!selectedEndUtc;byId("data-range-report").disabled=!rangeEnabled;byId("open-range-report").disabled=!rangeEnabled;
 byId("data-range-report").title=rangeEnabled?"Data for the selected start and end dates":"Select a valid end date in Orbit & part";
 byId("time-duration").disabled=!!byId("end-date").value.trim();
 byId("date-feedback").textContent=rangeEnabled?"Exact endpoint: "+selectedEndUtc:byId("end-date").value.trim()?"Check the selected dates and simulation inputs.":"No end date selected. Date-range reporting is unavailable.";
 const custom=partMode.value==="cartesian",enabled=sceneValid&&controlsValid&&!custom;
 thermal.setPlaybackState?.({enabled,running:s.running,valid:sceneValid&&controlsValid});
 byId("time-play").disabled=!enabled;
 // Reassigning native range state during a drag can cancel the browser's gesture.
 if(byId("time-slider").disabled!==!enabled)byId("time-slider").disabled=!enabled;
 byId("time-elapsed").disabled=!enabled;
 byId("time-one-orbit").disabled=!sceneValid||custom||!!selectedEndUtc;byId("time-reset").disabled=!sceneValid;
 byId("save").disabled=!(sceneValid&&controlsValid);
 byId("time-play").textContent=s.running?"Pause":s.elapsed_s>=s.duration_s?"Replay":"Play";
 byId("time-state").textContent=!sceneValid||!controlsValid?"Check inputs":custom?"Static location":
  s.running?"Playing":s.elapsed_s>=s.duration_s?"Complete":"Paused";
 byId("time-elapsed").max=s.duration_s;
 byId("time-help").textContent=custom?
  "Playback is paused and disabled for custom coordinates because no velocity has been assigned. Select On the circular orbit to animate.":
  (reference?.orbit.j2?"Circular motion with J2 node drift. ":"Two-body circular motion. ")+(sceneConfig&&sceneConfig.sun_mode==="date"?"The Sun follows simulation UTC; body orientation stays fixed.":"The manual Sun and body orientation stay fixed.")+" Editing the scene restarts time; hiding the app pauses playback.";
}
function durationLabel(seconds){
 const ms=Math.floor(seconds*1000),days=Math.floor(ms/86400000),h=Math.floor(ms/3600000)%24,m=Math.floor(ms/60000)%60;
 const s=Math.floor(ms/1000)%60;
 return (days?days+"d ":"")+[h,m,s].map(v=>String(v).padStart(2,"0")).join(":")+"."+String(ms%1000).padStart(3,"0");
}
function updatePeriodReport(){if(reference&&sceneConfig&&sceneValid&&controlsValid)periodReport.update(reference.orbit,sceneConfig,selectedEndUtc,activeModel?{name:modelName,sha256:modelHash,triangles:activeModel.components.reduce((sum,c)=>sum+c.triangles.length,0)}:null,eclipseResults.getResult?.());}
function draw(){periodReport.draw();thermal.draw();if(current&&illumination){SpaceSceneView.draw(canvas,current,illumination,environmentCamera.getView());SpaceSceneView.drawSeason(byId("season-view"),illumination);}eclipseResults.draw();}
function render(s,updateWarnings=false,syncTimeline=true){
 if(!reference||!sceneConfig)return;
 const sample=SpaceThermal.sceneAtTime(reference.orbit,sceneConfig,s.elapsed_s);timeState=sample.state;current=sample.current;illumination=sample.light;
 const custom=sceneConfig.part_mode==="cartesian";
 byId("period-label").textContent=custom?"Reference orbit period":reference.orbit.j2?"Kepler reference period":"Circular period";
 byId("speed-label").textContent=custom?"Reference orbit speed":reference.orbit.j2?"Modeled speed":"Circular speed";
 byId("period").textContent=(reference.period_s/60).toFixed(2);byId("speed").textContent=(custom?reference.circular_speed_km_s:Math.hypot(...timeState.velocity_km_s)).toFixed(4);
 byId("current-raan").textContent=timeState.raan_deg.toFixed(6)+"°";byId("node-rate").textContent=reference.dynamics.raan_rate_deg_day.toFixed(6)+" °/day";byId("node-drift").textContent=timeState.raan_drift_deg.toFixed(6)+"°";
 byId("radius").textContent=illumination.part_radius_km.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
 byId("position").textContent=illumination.part_position_km.map(x=>x.toFixed(3)).join(", ");
 byId("velocity").textContent=custom?"Not assigned at this custom location":timeState.velocity_km_s.map(x=>x.toFixed(6)).join(", ");
 byId("sun-position").textContent=illumination.sun_position_km.map(x=>x.toFixed(3)).join(", ");
 byId("sun-vector").textContent=illumination.sun_direction_body.map(x=>x.toFixed(6)).join(", ");
 byId("sun-visibility").textContent=illumination.earth_blocks_sun_center?"Earth-blocked":"Clear center ray";
 byId("sun-flux").textContent=illumination.direct_irradiance_w_m2.toLocaleString(undefined,{maximumFractionDigits:2});
 byId("sun-range").textContent=(illumination.part_sun_distance_km/SpaceScene.AU_KM).toFixed(6);
 byId("sun-start-date").textContent=reference.orbit.epoch_utc.replace("T"," ").replace("Z","")+" UTC";
 byId("range-start-date").textContent=byId("sun-start-date").textContent;
 const ephemeris=illumination.sun_ephemeris;
 byId("sun-auto-ra").textContent=ephemeris?ephemeris.right_ascension_deg.toFixed(5)+"°":"—";
 byId("sun-auto-dec").textContent=ephemeris?ephemeris.declination_deg.toFixed(5)+"°":"—";
 byId("sun-auto-distance").textContent=ephemeris?ephemeris.distance_au.toFixed(8)+" AU":"—";
 byId("sun-auto-time").textContent=ephemeris?ephemeris.time_utc:"—";
 if(syncTimeline)byId("time-slider").value=Math.round(s.elapsed_s/s.duration_s*1000000);
 byId("time-slider").setAttribute("aria-valuetext",durationLabel(s.elapsed_s)+" of "+durationLabel(s.duration_s));
 if(updateWarnings||document.activeElement!==byId("time-elapsed"))byId("time-elapsed").value=Number(s.elapsed_s.toFixed(3));
 byId("time-elapsed-label").textContent=durationLabel(s.elapsed_s);
 byId("time-span-label").textContent=(selectedEndUtc?"Start → end":orbitSpan?(reference.orbit.j2?"One reference orbit":"One full orbit"):"Date range")+" · "+durationLabel(s.duration_s);
 byId("time-span-help").textContent=selectedEndUtc?"The selected end date sets the exact timeline endpoint. Clear it under Edit → Orbit & part to use hours or one orbit.":"Up to 24 hours uses one complete orbit from the chosen starting position. Longer ranges use the full requested duration.";
 byId("time-utc").textContent=timeState.time_utc;
 byId("time-angle").textContent=custom?"Not applicable":timeState.argument_of_latitude_deg.toFixed(3)+"°";
 if(updateWarnings){
  const list=byId("assumptions");list.replaceChildren();
  const warnings=[reference.orbit.j2?"Cartesian J2 gravity from the fixed epoch, including short-period motion. The displayed mean node rate is an estimate; actual node drift comes from the propagated state.":"Analytic two-body circular motion from the fixed epoch. J2 is disabled.",
   "UTC display uses calendar arithmetic; leap seconds and astronomical time-scale conversions are not modeled.",
   ...reference.warnings.filter(w=>!w.startsWith("Circular orbit definition only")),
   ...illumination.warnings];
  for(const text of warnings){const li=document.createElement("li");li.textContent=text;list.append(li);}
 }
 eclipseResults.update(reference.orbit,sceneConfig,s.duration_s,s.elapsed_s,illumination);updatePeriodReport();
 thermal.checkContext({orbit:reference.orbit,scene:sceneConfig,duration_s:s.duration_s});thermal.updateLive(s.elapsed_s,illumination,{running:s.running,enabled:sceneValid&&controlsValid&&sceneConfig.part_mode==='orbit',valid:sceneValid&&controlsValid});
 byId('validation-current').textContent=reference.orbit.j2?'Current setup: Cartesian J2. The year-long GMAT gate passed for the recorded reference orbit; other setups are not independently qualified.':'Current setup: two-body. The recorded year-long gate covers the reference orbit below, not every possible setup.';
 draw();lastRenderedElapsed=s.elapsed_s;clockControls(s);
}
function update(options={}){
 stop();syncPositionSlider();sceneValid=false;controlsValid=false;selectedEndUtc=null;
 try{
  const ref=SpaceOrbit.circularOrbit(read()),sc=SpaceSolar.validateScene(readScene());
  const p=options.playback?playbackFor(ref.orbit,sc,options.playback):readPlayback(ref.orbit,0,sc);
  const end=readEnd(ref.orbit);if(end&&Math.abs(end.duration_s-p.duration_s)>1e-6)throw Error("The playback span must match the selected end date.");
  const sample=SpaceTime.stateAtTime(ref.orbit,p.elapsed_s);
  SpaceSolar.solarScene({...ref,initial_position_km:sample.position_km},sc,sample.time_utc);
  reference=ref;sceneConfig=sc;selectedEndUtc=end?.end_date_utc||null;clock.setDuration(p.duration_s);clock.setRate(p.rate);clock.seek(p.elapsed_s);
  byId("time-rate").value=p.rate;
  if(sc.part_mode==="cartesian")retainedPosition=[...sc.part_position_km];
  if(sc.sun_mode!=="date")retainedManualSun={...sc.sun};
  sceneValid=true;controlsValid=true;canvas.style.opacity="1";byId("season-view").style.opacity="1";
  render(clock.state(),true);message("Scene ready. Changes to the scene restart elapsed time at zero.");
  timeMessage(sc.part_mode==="cartesian"?"Static location. Choose On the circular orbit to enable playback.":
   options.loaded?"Setup loaded paused at its saved simulation time.":"Ready. Press Play or scrub the timeline.");
  return true;
 }catch(error){
  eclipseResults.invalidate();clock.reset();canvas.style.opacity=".35";byId("season-view").style.opacity=".35";clockControls(clock.state());
  message(error.message+" The simulation preview shows the last valid scene.",true);return false;
 }
}
function schedule(){
 const token=generation;
 pendingFrame=window.requestAnimationFrame(()=>{
  if(token!==generation)return;
  pendingFrame=null;
  try{
   const stamp=now();
   if(stamp-lastFrameStamp>5000){
    stop();clock.seek(lastRenderedElapsed);render(clock.state());timeMessage("Paused after a long update gap. Press Play to resume.");return;
   }
   lastFrameStamp=stamp;const s=clock.state();render(s);
   if(s.running)schedule();else timeMessage("Reached the end of the run. Replay starts from zero.");
  }catch(error){stop();controlsValid=false;clockControls(clock.state());timeMessage(error.message,true);}
 });
}
byId("time-play").addEventListener("click",()=>{
 if(!sceneValid||!controlsValid||partMode.value!=="orbit"||document.hidden)return;
 if(clock.state().running){render(stop());timeMessage("Paused.");return;}
 clock.play();lastFrameStamp=now();render(clock.state());timeMessage("Playing at "+clock.state().rate+"×.");schedule();
});
function seek(value,fromTimeline=false){
 stop();
 try{
  const duration=clock.state().duration_s;
  const s=clock.state();
  const p=fromTimeline?playbackFor(reference.orbit,sceneConfig,{elapsed_s:value,duration_s:s.duration_s,rate:s.rate}):readPlayback(reference.orbit,value);
  if(p.duration_s!==duration)clock.setDuration(p.duration_s);
  clock.setRate(p.rate);clock.seek(p.elapsed_s);controlsValid=true;render(clock.state(),false,!fromTimeline);timeMessage("Paused at the selected time.");
 }catch(error){controlsValid=false;clockControls(clock.state());timeMessage(error.message,true);}
}
byId("time-slider").addEventListener("input",()=>{
 if(sceneValid&&partMode.value==="orbit"){
  const tick=Number(byId("time-slider").value),duration=clock.state().duration_s;
  // Integer range endpoints map to the exact clock bounds, without a decimal DOM round trip.
  seek(tick>=1000000?duration:tick<=0?0:tick/1000000*duration,true);
 }
});
byId("time-slider").addEventListener("pointerdown",()=>{
 if(sceneValid&&controlsValid&&partMode.value==="orbit")render(stop(),false,false);
});
byId("time-elapsed").addEventListener("focus",()=>{if(sceneValid)render(stop());});
byId("time-elapsed").addEventListener("input",()=>{
 if(!sceneValid||partMode.value!=="orbit")return;
 try{seek(check(byId("time-elapsed"),"elapsed seconds"));}catch(error){stop();controlsValid=false;clockControls(clock.state());timeMessage(error.message,true);}
});
byId("time-rate").addEventListener("input",()=>{
 if(!sceneValid)return;
 try{
  const s=clock.state(),p=readPlayback(reference.orbit,s.elapsed_s);
  clock.setRate(p.rate);controlsValid=true;render(clock.state());timeMessage("Playback speed set to "+p.rate+"×.");
 }catch(error){stop();controlsValid=false;clockControls(clock.state());timeMessage(error.message,true);}
});
byId("time-duration").addEventListener("input",()=>{
 if(!sceneValid||byId("end-date").value.trim())return;
 const previous=stop();
 try{
  const requested=check(byId("time-duration"),"date range length")*3600;
  if(!Number.isFinite(requested)||requested<=0||requested>SpaceTime.MAX_ELAPSED_S)throw Error("Date range length must be positive and at most 366 days.");
  const followOrbit=requested<=86400,duration=followOrbit?reference.period_s:requested;
  const p=playbackFor(reference.orbit,sceneConfig,{elapsed_s:Math.min(previous.elapsed_s,duration),duration_s:duration,rate:check(byId("time-rate"),"playback speed")});
  // Keep the user's requested text and caret intact, including short ranges
  // whose effective timeline is a complete orbit. Never rewrite while typing.
  orbitSpan=followOrbit;clock.setDuration(p.duration_s);clock.setRate(p.rate);
  controlsValid=true;render(clock.state());timeMessage(followOrbit?"Timeline covers one full orbit; playback is paused.":"Timeline covers the requested date range; playback is paused.");
 }catch(error){controlsValid=false;clockControls(clock.state());timeMessage(error.message,true);}
});
byId("time-reset").addEventListener("click",()=>{
 if(!sceneValid)return;
 stop();clock.reset();try{readPlayback(reference.orbit,0);controlsValid=true;}catch{controlsValid=false;}
 render(clock.state());timeMessage("Elapsed time reset; the scene inputs were kept.");
});
byId("time-one-orbit").addEventListener("click",()=>{
 if(!sceneValid||partMode.value!=="orbit")return;
 orbitSpan=true;
 byId("time-duration").value=reference.period_s/3600;
 update({playback:{elapsed_s:0,duration_s:reference.period_s,rate:clock.state().rate}});
});
byId("j2-enabled").addEventListener("change",()=>update());
byId("end-date").addEventListener("input",()=>{if(!byId("end-date").value.trim())orbitSpan=Number(byId("time-duration").value)<=24;update();});
byId("clear-end-date").addEventListener("click",()=>{byId("end-date").value="";orbitSpan=Number(byId("time-duration").value)<=24;update();});
document.addEventListener("visibilitychange",()=>{
 if(!document.hidden)recoverPickerSelection();
 if(document.hidden&&clock.state().running){render(stop());timeMessage("Paused while the app was hidden. Press Play to resume.");}
});
window.addEventListener("pagehide",()=>{stop();});
byId("orbit-form").addEventListener("submit",event=>event.preventDefault());
phaseSlider.addEventListener("input",()=>{
 if(partMode.value!=="orbit")return;
 inputs.argument_of_latitude_deg.value=phaseSlider.value;update();
});
[...Object.values(inputs),...Object.values(sunInputs),...positionInputs].forEach(input=>input.addEventListener("input",()=>update()));
partMode.addEventListener("change",()=>{byId("custom-position").hidden=partMode.value!=="cartesian";update();});
sunMode.addEventListener("change",()=>{syncSunMode();update();});
byId("copy-orbit-position").addEventListener("click",()=>{
 try{const ref=SpaceOrbit.circularOrbit(read());positionInputs.forEach((input,k)=>input.value=ref.initial_position_km[k]);update();}
 catch(error){message(error.message,true);}
});
byId("reset").addEventListener("click",()=>{
 orbitSpan=true;byId("end-date").value="";
 fill(boot.initial_setup.orbit);fillScene(boot.initial_scene);
 byId("time-duration").value=initial.period_s/3600;byId("time-rate").value=60;update();
});
function savedSetup(){
 if(!sceneValid||!controlsValid)throw Error("Check the simulation inputs before exporting.");
 const s=stop();render(s);
 const playback=playbackFor(reference.orbit,sceneConfig,{elapsed_s:s.elapsed_s,duration_s:s.duration_s,rate:s.rate});
 return {...reference,scene:sceneConfig,playback,timeline_span:selectedEndUtc?"end-date":orbitSpan?"orbit":"date-range",...(selectedEndUtc?{end_date_utc:selectedEndUtc}:{}),
  requested_range_hours:selectedEndUtc?playback.duration_s/3600:check(byId("time-duration"),"date range length"),illumination,state_at_time:timeState,
  ...(activeModel?{model_reference:{name:modelName,sha256:modelHash}}:{}),thermal_setup:thermal.getSetup()};
}
byId("save").addEventListener("click",()=>{
 try{SpaceFiles.download(document,savedSetup(),"STRATA-simulation-setup.json");message("Simulation setup exported. It reopens paused at the saved time.");}
 catch(error){message(error.message,true);}
});
byId("load").addEventListener("click",()=>{if(sceneValid)render(stop());byId("file").click();});
function preparedSetup(value,prospectiveModel=activeModel){
  if(value.schema_version!==1||value.kind!=="circular-earth-orbit"||value.reference_frame!=="J2000-equatorial")
   throw Error("Choose a supported workspace setup file.");
  const c=SpaceOrbit.validateOrbit(value.orbit),sc=SpaceSolar.validateScene(value.scene||{...boot.initial_scene,sun_mode:"manual"});
  const ref=SpaceOrbit.circularOrbit(c);
  const stored=playbackFor(c,sc,value.playback||{elapsed_s:0,duration_s:ref.period_s,rate:60});
  if(value.timeline_span!==undefined&&!["orbit","date-range","end-date"].includes(value.timeline_span))throw Error("Unsupported timeline span.");
  const hasEnd=value.end_date_utc!=null;
  if(hasEnd!==(value.timeline_span==="end-date"))throw Error("An explicit end date requires the end-date timeline mode.");
  const end=hasEnd?SpaceTime.validateEndDate(c,value.end_date_utc):null;
  if(end&&Math.abs(stored.duration_s-end.duration_s)>1e-6)throw Error("Saved end date does not match the playback span.");
  const followOrbit=!hasEnd&&(value.timeline_span==="orbit"||(value.timeline_span===undefined&&(stored.duration_s<=86400||Math.abs(stored.duration_s-ref.period_s)<1e-6)));
  if(!followOrbit&&!hasEnd&&stored.duration_s<=86400)throw Error("A date range must be longer than one day.");
  const duration=end?end.duration_s:followOrbit?ref.period_s:stored.duration_s;
  const requested=value.requested_range_hours===undefined?duration/3600:value.requested_range_hours;
  if(typeof requested!=="number"||!Number.isFinite(requested)||requested<=0||requested>8784)throw Error("Invalid requested date range.");
  if(!followOrbit&&!hasEnd&&Math.abs(requested*3600-duration)>1e-6)throw Error("Requested date range does not match the saved timeline.");
  const p=playbackFor(c,sc,{...stored,duration_s:duration,elapsed_s:Math.min(stored.elapsed_s,duration)});
  const sample=SpaceTime.stateAtTime(c,p.elapsed_s);
  SpaceSolar.solarScene({...ref,initial_position_km:sample.position_km},sc,sample.time_utc);
  const thermalSetup=value.thermal_setup==null?null:SpaceThermal.validateDraft(prospectiveModel,value.thermal_setup);
  return {value,c,sc,p,stored,followOrbit,requested,end,thermalSetup};
}
function applySetup(packet){
 const {value,c,sc,p,stored,followOrbit,requested}=packet;
  stop();orbitSpan=followOrbit;byId("end-date").value=packet.end?packet.end.end_date_utc.slice(0,-1):"";fill(c);fillScene(sc);byId("time-duration").value=requested;byId("time-rate").value=p.rate;
  update({playback:p,loaded:true});
  thermal.loadSetup(packet.thermalSetup);
  message(Math.abs(stored.elapsed_s-p.elapsed_s)>1e-6?"Saved short run adjusted to one full orbit; elapsed time was limited to its endpoint.":
   Math.abs(stored.duration_s-p.duration_s)>1e-6?"Saved run adjusted to one full orbit; elapsed time was kept.":
   value.playback?"Playback setup loaded and recalculated; playback is paused.":"Older setup loaded at time zero; playback is paused.");
  if(c.j2&&value.dynamics?.model==='j2-node-drift')message('Older J2 setup loaded with the improved Cartesian J2 model. Previous plane-only results are recalculated; playback is paused.');

}
byId("file").addEventListener("change",async event=>{
 const file=event.target.files[0];if(!file)return;
 try{if(file.size>1000000)throw Error("Setup files must be smaller than 1 MB.");applySetup(preparedSetup(JSON.parse(await file.text())));}
 catch(error){message("Could not load setup: "+error.message,true);}finally{event.target.value="";}
});
function modelComponents(model){
 const nodes=[];
 for(const component of model.components){
  const row=document.createElement("div");row.className="component-row";
  const swatch=document.createElement("span");swatch.className="component-swatch";
  const rgb=component.appearance?.color_rgb;swatch.style.background=rgb?"rgb("+rgb.map(x=>Math.round(x*255)).join(",")+")":"var(--muted)";
  const text=document.createElement("span");text.textContent=component.name+" · "+component.triangles.length.toLocaleString()+" triangles";
  row.append(swatch,text);nodes.push(row);
 }
 return nodes;
}
function closeModelReport(){
 const report=byId("desktop-report");
 if(report.open&&report.dataset.reportKind==="model")report.close();
}
function applyModel(model,inspection,fileName){
 const geometry=SpaceFiles.geometry(model),rows=modelComponents(model);
 const nextReport=URL.createObjectURL(new Blob([SpaceFiles.reportHtml(model,inspection)],{type:"text/html"}));
 let nextViewer;
 try{nextViewer=createGeometryViewer(geometry.triangles,geometry.groups);}
 catch(error){URL.revokeObjectURL(nextReport);geometryViewer?.draw?.();throw error;}
 closeModelReport();
 geometryViewer?.dispose?.();geometryViewer=nextViewer;activeModel=model;activeInspection=inspection;
 modelName=model.source?.name||fileName;modelHash=model.source?.sha256||null;
 updateModelDisplay(geometry.dimensions_mm,geometry.triangles.length);
 byId("model-components").replaceChildren(...rows);byId("geometry-link").href=nextReport;
 if(reportUrl)URL.revokeObjectURL(reportUrl);reportUrl=nextReport;
 thermal.setModel(model);sunResponse.setModel(model);window.SpaceWindows.show("thermal");updatePeriodReport();
}
function importNotice(phase,text){byId('file-status').textContent=text;thermal.setImportState?.({phase,message:text});}
const importButtons=[byId("import-open"),byId("workspace-import")];
function clearImportSelection(){
 pickerRequested=false;
 pendingImportSelection=null;
 byId("import-file").value="";
 for(const button of importButtons)button.disabled=false;
}
function closeModel(){
 if(!activeModel)return;
 const paused=stop();
 importGeneration++;
 clearImportSelection();
 geometryViewer?.dispose?.();
 geometryViewer=null;
 closeModelReport();
 if(reportUrl)URL.revokeObjectURL(reportUrl);
 reportUrl=null;
 activeModel=null;
 activeInspection=null;
 modelName=null;
 modelHash=null;
 byId("geometry-link").removeAttribute("href");
 const emptyNote=document.createElement("p");
 emptyNote.className="subtle";
 emptyNote.textContent="Import a CAD model to see its components.";
 byId("model-components").replaceChildren(emptyNote);
 updateModelDisplay();
 thermal.setModel(null);
 sunResponse.setModel(null);
 periodReport.invalidate();
 thermal.setImportState?.({phase:"ready",message:"Import a CAD model to get started."});
 window.SpaceWindows.closeAll();
 if(sceneValid&&controlsValid)render(paused);
 message("Model closed.");
 byId("file-status").textContent="";
 byId("workspace-import").focus();
}
byId("close-model").addEventListener("click",closeModel);
function beginImport(){
 if(pendingImportSelection!==null)return;if(sceneValid)render(stop());const input=byId('import-file');input.value='';pickerRequested=true;importNotice('choosing','Choose a CAD part, assembly or saved project…');
 try{if(typeof input.showPicker==='function')input.showPicker();else input.click();}
 catch(error){try{input.click();}catch{pickerRequested=false;importNotice('error','The file picker could not open. Try again.');}}
}
for(const button of importButtons)button.addEventListener("click",beginImport);
async function acceptImport(event){
 const file=event.target.files[0];if(!file)return;
 pickerRequested=false;
 const signature=[file.name,file.size,file.lastModified||0].join('|');if(signature===pendingImportSelection)return;pendingImportSelection=signature;
 const token=++importGeneration;for(const button of importButtons)button.disabled=true;
 importNotice('loading',"Loading "+file.name+"…");
 try{
  const packet=await SpaceFiles.readFile(file);if(token!==importGeneration)return;
  const setup=packet.setup?preparedSetup(packet.setup,packet.model||activeModel):null;
  if(packet.model)applyModel(packet.model,packet.inspection,file.name);
  if(setup)applySetup(setup);
  importNotice('loaded',"Imported "+file.name);
  message(packet.model?"Model imported. Use File → Export project to keep it with your setup.":"Simulation setup imported and recalculated.");
 }catch(error){
  if(token===importGeneration){
   const detail=error.message+(activeModel?" The current model was kept.":"");
   byId("file-status").textContent="Import failed";
   thermal.setImportState?.({phase:"error",message:detail});
   message(detail,true);
  }
 }
 finally{if(token===importGeneration)clearImportSelection();}
}
byId('import-file').addEventListener('input',acceptImport);byId('import-file').addEventListener('change',acceptImport);
byId('import-file').addEventListener('cancel',()=>{pickerRequested=false;if(!pendingImportSelection)importNotice('cancelled','Selection cancelled.');});
function recoverPickerSelection(){if(pickerRequested)setTimeout(()=>{const input=byId('import-file');if(pickerRequested&&input.files?.length)acceptImport({target:input});},100);}
window.addEventListener('focus',recoverPickerSelection);
byId("export-project").addEventListener("click",()=>{
 try{if(!activeModel)throw Error("No decoded model is available for export.");
  SpaceFiles.download(document,SpaceFiles.project(activeModel,activeInspection,savedSetup()),"STRATA-project.strata.json");
  byId("file-status").textContent="Project exported";message("Project exported with decoded geometry, component colors and simulation settings.");
 }catch(error){message(error.message,true);}
});
byId("export-model").addEventListener("click",()=>{
 try{if(!activeModel)throw Error("No decoded model is available for export.");
  SpaceFiles.download(document,activeModel,"STRATA-decoded-model.json");byId("file-status").textContent="Model exported";
 }catch(error){message(error.message,true);}
});
window.addEventListener("resize",draw);
window.addEventListener("spacecad:themechange",draw);
window.addEventListener("spacecad:windowschange",draw);
if(window.ResizeObserver){const observer=new window.ResizeObserver(draw);observer.observe(canvas);observer.observe(byId("season-view"));}
thermal.setModel(activeModel);sunResponse.setModel(activeModel);fill(boot.initial_setup.orbit);fillScene(boot.initial_scene);update();
thermal.setImportState?.({phase:'ready',message:activeModel?'Loaded '+modelName:'Import a CAD model to get started.'});
if(window.location?.search==="?desktop=1"){
 const report=byId("desktop-report"),frame=byId("desktop-report-frame");
 for(const link of document.querySelectorAll("#geometry-link, #validation-settings a")){
  link.addEventListener("click",event=>{
   event.preventDefault();
   byId("desktop-report-title").textContent=link.textContent.replace("↗","").trim();
   report.dataset.reportKind=link.id==="geometry-link"?"model":"validation";
   frame.src=link.href;
   report.showModal();
  });
 }
 report.addEventListener("close",()=>{
  if(report.open)return;
  frame.removeAttribute("src");
  delete report.dataset.reportKind;
 });
}
if(window.location?.hash==="#thermal-settings")window.SpaceSettings?.select("thermal-settings");
})();
