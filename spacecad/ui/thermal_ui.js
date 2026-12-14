(function(root){
"use strict";
function createController(doc,host,{getContext,onComputed,onImport,onTogglePlayback}){
 const get=id=>doc.getElementById(id),math=root.SpaceThermal,library=root.SpaceMaterialLibrary;
 const fields={material_name:'thermal-material',mass_kg:'thermal-mass',specific_heat_j_kg_k:'thermal-cp',solar_absorptance:'thermal-alpha',infrared_emittance:'thermal-epsilon',radiating_area_m2:'thermal-area',initial_temperature_k:'thermal-initial-c',internal_heat_w:'thermal-internal',material_source:'thermal-material-source',surface_source:'thermal-surface-source'};
 let model=null,draft=null,selected=0,worker=null,result=null,token=0,viewer=null,contextKey=null,lastTime=0,lastLight=null;
 let massRecords=[],materialSelections=[],targetModel=null,scopeDrafts={};
 let localTimer=null,startupTimer=null,lastPlayback={enabled:false,running:false};
 let sceneTimer=null,sceneKey=null,followScene=false;
 let manualModes={material:[],surface:[]};
 const pickers={material:root.SpaceThermalPicker.create(doc,'material',id=>choosePreset('material',id)),surface:root.SpaceThermalPicker.create(doc,'surface',id=>choosePreset('surface',id))};
 const pages=Array.from(doc.querySelectorAll('[data-thermal-panel]')),pageTabs=Array.from(doc.querySelectorAll('[data-thermal-page]'));
 function selectPage(id){
  if(id==='surface')id='material';
  if(!['material','conditions'].includes(id))return;
  pickers.material.close();pickers.surface.close();
  pages.forEach(p=>p.hidden=p.dataset.thermalPanel!==id);
  pageTabs.forEach(tab=>{const active=tab.dataset.thermalPage===id;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;});
  get('thermal-settings').dataset.page=id;const scroll=doc.querySelector('#thermal-settings .thermal-page-scroll');if(scroll)scroll.scrollTop=0;
 }
 for(const tab of pageTabs){tab.addEventListener('click',()=>selectPage(tab.dataset.thermalPage));tab.addEventListener('keydown',event=>{
  const i=pageTabs.indexOf(tab);let next;if(event.key==='ArrowRight')next=pageTabs[(i+1)%pageTabs.length];else if(event.key==='ArrowLeft')next=pageTabs[(i+pageTabs.length-1)%pageTabs.length];else if(event.key==='Home')next=pageTabs[0];else if(event.key==='End')next=pageTabs.at(-1);
  if(next){event.preventDefault();selectPage(next.dataset.thermalPage);next.focus();}
 });}
 const fmt=(v,n=2)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:n});
 const withoutMassNote=text=>text.replace(/(?:; )?User-confirmed saved whole-(?:part|assembly) mass: [^;]*; docProps\/ISolidWorksInformation\.xml\/SW-MassProp-Config-\d{1,6}; configuration\/body applicability reviewed; cache freshness not verified\./g,'').replace(/^; |; $/g,'');
 function stop(){token++;if(worker){worker.terminate();worker=null;}host.clearTimeout(localTimer);host.clearTimeout(startupTimer);localTimer=null;startupTimer=null;}
 function status(text){get('thermal-status').textContent=text;get('thermal-live-status').textContent=text;}
 function notice(state,text){
  get('thermal-run-notice').dataset.state=state;get('thermal-run-heading').textContent=({idle:'Thermal results follow the timeline',running:'Calculating thermal history…',ready:'Thermal analysis ready',blocked:'Thermal analysis did not start',error:'Thermal calculation failed',cancelled:'Thermal calculation cancelled'})[state];get('thermal-run-message').textContent=text;
  get('thermal-run').disabled=!model||state==='running';get('thermal-run').textContent=state==='running'?'Calculating…':state==='ready'?'Update thermal analysis':'Run thermal analysis';get('thermal-cancel').disabled=state!=='running';get('thermal-progress').hidden=!['running','ready'].includes(state);get('thermal-progress').value=state==='ready'?1:0;get('thermal-settings').setAttribute('aria-busy',String(state==='running'));
 }
 function clearInputErrors(){for(const input of Object.values(fields).map(get).concat(get('thermal-background'),get('thermal-samples'))){input.removeAttribute('aria-invalid');}for(const node of doc.querySelectorAll('.thermal-field-error'))node.remove();}
 function inputFailure(error){
  invalidate(error.message,'blocked');
  const id=fields[error.thermalField]||({background_k:'thermal-background',shadow_resolution:'thermal-samples'})[error.thermalField];if(!id)return;
  if(Number.isInteger(error.thermalProfileIndex)&&draft?.profiles[error.thermalProfileIndex]){selected=error.thermalProfileIndex;get('thermal-component').value=selected;fill();}
  if(['material_name','specific_heat_j_kg_k','material_source'].includes(error.thermalField))manualModes.material[selected]=true;
  if(['solar_absorptance','infrared_emittance','surface_source'].includes(error.thermalField))manualModes.surface[selected]=true;
  syncManualFields();
  selectPage(['initial_temperature_k','internal_heat_w','background_k','shadow_resolution'].includes(error.thermalField)?'conditions':'material');
  const input=get(id),hint=doc.createElement('p');input.setAttribute('aria-invalid','true');hint.className='thermal-field-error';hint.textContent=error.message;input.insertAdjacentElement('afterend',hint);input.scrollIntoView({block:'center'});input.focus({preventScroll:true});
 }
 function invalidate(text='Enter reviewed thermal properties, then run the analysis.',state='idle'){
  host.clearTimeout(sceneTimer);sceneTimer=null;sceneKey=null;followScene=false;get('thermal-current-trend').textContent='—';
  stop();clearInputErrors();result=null;contextKey=null;get('thermal-export').disabled=true;get('thermal-live-rows').replaceChildren();get('thermal-current-temperature').textContent='Not calculated';get('thermal-current-absorbed').textContent='—';viewer?.setTemperatures(null);status(text);notice(state,text);
 }
 function persist(){
  if(!draft)return;const p=draft.profiles[selected];
  for(const [k,id] of Object.entries(fields)){const v=get(id).value;p[k]=['material_name','material_source','surface_source'].includes(k)?v:v.trim()===''?null:Number(v)+(k==='initial_temperature_k'?273.15:0);}
  draft.background_k=get('thermal-background').value.trim()===''?null:Number(get('thermal-background').value);draft.earth_background=get('thermal-earth').checked;draft.shadow_resolution=Number(get('thermal-samples').value);
 }
 function syncManualFields(){for(const kind of ['material','surface']){const manual=!!manualModes[kind][selected];get('thermal-'+kind+'-manual').checked=manual;get('thermal-manual-'+kind+'-fields').hidden=!manual;}}
 function cadMaterials(){return (model?.source?.materials||[]).map((record,index)=>({id:'cad:'+index,name:record.name||'CAD record '+(index+1),family:'Saved CAD records',keywords:'SolidWorks saved CAD material',record}));}
 function cadHeat(record){const heat=record?.properties?.find(p=>p.code==='C'),cp=Number(heat?.value_as_stored);return heat&&typeof record.name==='string'&&record.name.trim()&&Number.isFinite(cp)&&cp>0&&cp<=1e7?cp:null;}
 function cadNote(record){return 'User-confirmed SI assignment from CAD '+(record.source||'material record')+'; '+record.name;}
 function matchesCad(profile,record){const cp=cadHeat(record);return cp!==null&&!!profile&&profile.material_name===record.name&&profile.specific_heat_j_kg_k===cp&&profile.material_source.includes(cadNote(record));}
 function syncLibrary(){
  const p=draft?.profiles[selected],bulk=library.matchingMaterial(p),surface=library.matchingSurface(p),cad=cadMaterials(),cadChoice=cad.find(item=>item.id===materialSelections[selected]),assigned=cadChoice||bulk;
  pickers.material.set([...library.materials,...cad],assigned);pickers.surface.set(library.surfaces,surface);syncManualFields();
  get('thermal-cad-material-actions').hidden=!cadChoice;get('thermal-use-cad').disabled=!cadChoice||cadHeat(cadChoice.record)===null;
  get('thermal-cad-material-info').textContent=cadChoice?(cadHeat(cadChoice.record)===null?'This CAD record has no usable specific heat. Choose Enter manually or a library material.':'Saved specific heat: '+fmt(cadHeat(cadChoice.record),6)+' (stored value). Applying copies the name and specific heat; mass is preserved.'):'';
  get('thermal-material-library-info').textContent=cadChoice?(matchesCad(p,cadChoice.record)?'Assigned from CAD: '+cadChoice.name+' · '+fmt(p.specific_heat_j_kg_k)+' J/(kg K). Check Enter manually to edit.':'CAD record preview only. Current assigned material: '+(p?.material_name||'none')+'. Review the record below, then apply it.'):bulk?bulk.specific_heat_j_kg_k+' J/(kg K). '+bulk.conditions+(draft.analysis_scope==='assembly'?' Applied as the whole-assembly effective value.':''):p?.material_name?'Custom material: '+p.material_name+' · '+(Number.isFinite(p.specific_heat_j_kg_k)?fmt(p.specific_heat_j_kg_k)+' J/(kg K)':'specific heat required')+'. Check Enter manually to edit.':'Search for a material or check Enter manually. Mass is entered or imported separately.';
  get('thermal-surface-library-info').textContent=surface?'Solar absorptance '+surface.solar_absorptance+' · infrared emittance '+surface.infrared_emittance+'. '+surface.conditions:p?.solar_absorptance!=null&&p?.infrared_emittance!=null?'Custom finish · absorptance '+p.solar_absorptance+' · emittance '+p.infrared_emittance+'.':'Search for a finish or check Enter manually.';
  for(const [kind,item]of [['material',cadChoice?null:bulk],['surface',surface]]){const link=get('thermal-'+kind+'-library-source');link.hidden=!item;if(item){link.href=item.source_url;link.title=item.source_title;}else{link.removeAttribute('href');link.removeAttribute('title');}}
 }
 function fill(){
  if(!draft)return;const p=draft.profiles[selected];
  for(const [k,id] of Object.entries(fields))get(id).value=p[k]===null?'':k==='initial_temperature_k'?Number((p[k]-273.15).toFixed(6)):p[k];
  get('thermal-background').value=draft.background_k;get('thermal-earth').checked=draft.earth_background;get('thermal-samples').value=draft.shadow_resolution;
  const c=targetModel.components[selected],whole=draft.analysis_scope==='assembly';get('thermal-component-info').textContent=(whole?'Whole assembly · '+model.components.length+' parts':c.name)+' · '+fmt(math.geometrySummary({schema_version:1,units:'m',components:[c]})[0].surface_area_m2,6)+' m² mesh surface';
  get('thermal-material-label').textContent=whole?'Assembly material / effective description':'Assigned material name';get('thermal-cp-label').textContent=whole?'Effective specific heat · J/(kg K)':'Specific heat · J/(kg K)';get('thermal-mass-label').textContent=whole?'Total assembly mass · kg':'Part mass · kg';
  syncLibrary();
 }
 function setModel(next){
  model=next;
  invalidate(model?undefined:'Import a CAD model to configure thermal properties.');
  viewer?.dispose();viewer=null;selected=0;scopeDrafts={};
  pickers.material.close();pickers.surface.close();
  get('thermal-material-search').value='';get('thermal-surface-search').value='';
  for(const id of ['thermal-view','thermal-profile-tabs','thermal-profile-pages'])get(id).hidden=!model;
  get('thermal-view-reset').disabled=!model;
  if(!model){
   draft=null;targetModel=null;massRecords=[];materialSelections=[];manualModes={material:[],surface:[]};
   for(const id of Object.values(fields))get(id).value='';
   for(const id of ['thermal-target-name','thermal-component-info','thermal-treatment-note','thermal-cad-import-status','thermal-cad-mass-info'])get(id).textContent='';
   for(const id of ['thermal-component','thermal-cad-mass-record'])get(id).replaceChildren();
   get('thermal-component-picker').hidden=true;
   get('thermal-view').removeAttribute('data-renderer');
   syncLibrary();
   return;
  }
  get('thermal-target-name').textContent=model.source?.name||'Imported test article';
  configureTarget(math.defaults(model));
  try{viewer=root.SpaceThermalMesh.createViewer(get('thermal-view'),get('thermal-view-reset'),model);}catch(error){status('Simulated geometry preview unavailable: '+error.message);}
  selectPage('material');fill();
 }
 function configureTarget(value){
  draft=value;targetModel=math.analysisModel(model,draft.analysis_scope);selected=0;get('thermal-component').replaceChildren();
  for(const [i,c] of targetModel.components.entries()){const option=doc.createElement('option');option.value=i;option.textContent=c.name;get('thermal-component').append(option);}
  const whole=draft.analysis_scope==='assembly';get('thermal-component-picker').hidden=whole||model.components.length===1;get('thermal-scope-settings').hidden=!math.isAssembly(model);get('thermal-scope').value=draft.analysis_scope;
  get('thermal-treatment-note').textContent=whole?'One average temperature for the complete assembly. Enter total mass and reviewed effective properties.':model.components.length>1?'Advanced treatment: separate average temperatures and properties for each part.':'One average temperature for the complete part.';
  materialSelections=draft.profiles.map(p=>library.matchingMaterial(p)?'':cadMaterials().find(item=>matchesCad(p,item.record))?.id||'');
  manualModes={material:draft.profiles.map((p,i)=>!library.matchingMaterial(p)&&!materialSelections[i]&&!!(p.material_name||p.specific_heat_j_kg_k!=null)),surface:draft.profiles.map(p=>!library.matchingSurface(p)&&(p.solar_absorptance!=null||p.infrared_emittance!=null))};
  massRecords=math.cadMassCandidates(model,draft.analysis_scope);get('thermal-cad-mass-record').replaceChildren();get('thermal-cad-mass-unit').value='';
  if(!massRecords.length){const option=doc.createElement('option');option.value='';option.textContent=whole?'No saved assembly mass — enter total kg above':'No saved part mass — enter kg above';get('thermal-cad-mass-record').append(option);}
  massRecords.forEach((record,i)=>{const option=doc.createElement('option');option.value=i;option.textContent=record.property+' · '+record.value_as_stored+' (stored value)';get('thermal-cad-mass-record').append(option);});
  get('thermal-cad-mass-record').disabled=!massRecords.length;get('thermal-cad-mass-unit').disabled=!massRecords.length;massStatus();
  fill();
 }
 function getSetup(){persist();return draft?math.validateDraft(model,draft):null;}
 function massStatus(){
  get('thermal-use-cad-mass').disabled=!massRecords.length||!get('thermal-cad-mass-unit').value;
  get('thermal-cad-import-status').textContent='Saved CAD mass: '+(massRecords.length?'available':'not saved for this test article')+' · Material record: '+(model?.source?.materials?.length?'available':'not available')+'.';
  get('thermal-cad-mass-info').textContent=massRecords.length?'Confirm the stored unit and configuration before using this cache; it may be stale, overridden or include hidden bodies.':draft?.analysis_scope==='assembly'?'No saved assembly mass found. Enter the total assembly mass above.':math.isAssembly(model)?'No per-part mass saved. An assembly total cannot supply each individual part mass.':'No saved mass found. Enter kg above, or load a CAD file with saved mass properties.';
 }
 function loadSetup(value){if(!model)return;invalidate();scopeDrafts={};configureTarget(value?math.validateDraft(model,value):math.defaults(model));selectPage('material');}
 function setImportState(packet){get('thermal-import-model').disabled=packet.phase==='loading';get('thermal-import-status').textContent=packet.message||'';get('thermal-import-status').dataset.state=packet.phase;}
 function physicalKey(ctx){return JSON.stringify([ctx.orbit,ctx.scene,ctx.duration_s,model?.source?.sha256]);}
 function checkContext(ctx){
  const key=physicalKey(ctx);if(key===(sceneKey||contextKey)||(!contextKey&&!sceneKey))return;
  const resume=followScene;
  invalidate(resume?'Location or simulation span changed. Updating thermal history…':'The scene or run changed. Run thermal screening again for the new setup.');
  if(resume){followScene=true;sceneKey=key;sceneTimer=host.setTimeout(()=>{sceneTimer=null;sceneKey=null;run({automatic:true});},400);}
 }
 function setPlaybackState(playback){lastPlayback=playback;get('thermal-play-orbit').disabled=!playback.enabled;get('thermal-play-orbit').textContent=playback.running?'Pause orbit':'Play orbit';get('thermal-orbit-state').dataset.valid=String(playback.valid!==false);if(playback.valid===false){get('thermal-current-time').textContent='Check simulation inputs';for(const id of ['thermal-current-position','thermal-current-sunlight','thermal-current-beam'])get(id).textContent='—';}}
 function updateLive(time,light,playback=lastPlayback){
  lastTime=time;lastLight=light;setPlaybackState(playback);if(!light)return;
  get('thermal-current-time').textContent=(light.time_utc||'')+' · '+fmt(time,1)+' s';get('thermal-current-position').textContent=light.part_position_km.map(x=>x.toFixed(3)).join(', ')+' km';get('thermal-current-sunlight').textContent=light.earth_blocks_sun_center?'Earth shadow':'Sunlit · center ray';get('thermal-current-beam').textContent=fmt(light.direct_irradiance_w_m2)+' W/m²';get('thermal-orbit-state').dataset.elapsed=String(time);
  if(!result)return;
  const values=math.atTime(result,Math.min(time,result.duration_s),light);viewer?.setTemperatures(result.analysis_scope==='assembly'?model.components.map(()=>values[0]):values);const body=get('thermal-live-rows');body.replaceChildren();
  values.forEach((value,i)=>{const row=doc.createElement('tr');for(const text of [targetModel.components[i].name,value.material_name,fmt(value.temperature_c)+' °C',fmt(value.absorbed_solar_w)+' W',fmt(value.absorbed_earth_ir_w)+' W',fmt(value.absorbed_albedo_w)+' W',fmt(value.internal_heat_w)+' W',fmt(value.radiated_w)+' W',fmt(value.net_heat_w)+' W']){const cell=doc.createElement('td');cell.textContent=text;row.append(cell);}body.append(row);});
  const average=math.averageState(values,result.setup),signed=v=>(v>0?'+':'')+fmt(v,3);
  get('thermal-current-temperature').textContent=fmt(average.temperature_c)+' °C';get('thermal-current-temperature').title=values.length>1?'Mass-weighted average of the modeled parts':'Average of the modeled test article';
  get('thermal-current-trend').textContent=(Math.abs(average.rate_c_min)<.0005?'Steady':average.rate_c_min>0?'Heating':'Cooling')+' · '+signed(average.rate_c_min)+' °C/min · '+signed(average.change_c)+' °C since start';
  get('thermal-current-absorbed').textContent=fmt(values.reduce((sum,v)=>sum+v.absorbed_solar_w,0))+' W';
  get('thermal-live-status').textContent=(light.time_utc||'')+' · '+(light.earth_blocks_sun_center?'Earth shadow':'Sun center visible')+' · '+fmt(light.direct_irradiance_w_m2)+' W/m² direct beam · '+fmt(light.part_radius_km-6378.137)+' km altitude · '+(result.analysis_scope==='assembly'?'whole-assembly average':'per-part averages');
 }
 function run({automatic=false}={}){
  try{
   clearInputErrors();
   const pending=draft?.profiles.findIndex((p,i)=>{const cad=cadMaterials().find(item=>item.id===materialSelections[i]);return cad&&!matchesCad(p,cad.record);})??-1;
   if(pending>=0){selected=pending;get('thermal-component').value=selected;fill();selectPage('material');throw Error('Review and apply the selected CAD material, or choose another material before running.');}
   const setup=math.validateSetup(model,getSetup()),ctx=getContext();if(!ctx.valid)throw Error('Check the simulation inputs first.');
   invalidate('Preparing thermal history…');followScene=automatic;contextKey=physicalKey(ctx);const own=token;
   notice('running','Calculating the selected orbit from its start time. The timeline position is preserved.');let local=false,execution='background-worker';
   function receive(packet){if(own!==token)return;
    if(packet.type==='progress'){const progress=Math.max(0,Math.min(1,packet.progress||0));get('thermal-progress').value=progress;const text=(packet.phase||'Calculating')+' · '+Math.floor(progress*100)+'%';status(text);get('thermal-run-message').textContent=text;}
    else if(packet.type==='complete'){result={...packet.result,execution_mode:execution};followScene=true;token++;worker?.terminate();worker=null;host.clearTimeout(startupTimer);startupTimer=null;get('thermal-export').disabled=false;
     const residual=Math.max(...result.totals.map(t=>Math.abs(t.energy_residual_j)));status('Thermal history ready · '+result.history.length.toLocaleString()+' samples · energy-balance residual '+fmt(residual,6)+' J.');notice('ready',lastPlayback.enabled?'Results match the current timeline position. Play orbit or drag the timeline to follow heating and cooling.':'Results calculated for this static location; export includes the selected history.');updateLive(lastTime,lastLight);onComputed?.();}
    else if(packet.type==='error')invalidate('Thermal calculation failed: '+packet.error,'error');
   }
   function localRun(){if(own!==token||local)return;local=true;execution='cooperative-local';worker?.terminate();worker=null;host.clearTimeout(startupTimer);startupTimer=null;
    localTimer=host.setTimeout(()=>{if(own!==token)return;let job;try{job=math.createRun(model,ctx.orbit,ctx.scene,ctx.duration_s,setup,{eclipses:ctx.eclipses});}catch(error){receive({type:'error',error:error.message});return;}
     function work(){if(own!==token)return;try{const item=job.step(16);if(item.done)receive({type:'complete',result:item.result});else{receive({type:'progress',phase:item.phase,progress:item.progress});localTimer=host.setTimeout(work,0);}}catch(error){receive({type:'error',error:error.message});}}work();
    },0);
   }
   if(host.Worker){try{worker=new host.Worker('thermal_worker.js?v='+encodeURIComponent(ctx.worker_revision||'dev'));
    worker.onmessage=event=>{if(own!==token||local)return;host.clearTimeout(startupTimer);startupTimer=null;receive(event.data);};worker.onerror=event=>{event?.preventDefault?.();localRun();};
    startupTimer=host.setTimeout(localRun,4000);worker.postMessage({model,orbit:ctx.orbit,scene:ctx.scene,duration_s:ctx.duration_s,setup,eclipses:ctx.eclipses});
   }catch{localRun();}}else localRun();
   if(!automatic){host.SpaceWindows.show('thermal');host.SpaceWindows.show('settings');}
  }catch(error){inputFailure(error);}
 }
 get('thermal-component').addEventListener('change',()=>{persist();selected=Number(get('thermal-component').value);fill();});
 function choosePreset(kind,id){
  if(!draft)return;persist();const p=draft.profiles[selected];
  if(kind==='material'&&id.startsWith('cad:')){materialSelections[selected]=id;manualModes.material[selected]=false;syncLibrary();return;}
  try{const next=kind==='material'?library.assignMaterial(p,id):library.assignSurface(p,id);Object.assign(p,next);manualModes[kind][selected]=false;if(kind==='material')materialSelections[selected]='';invalidate(kind==='material'?'Library material assigned. Review mass and the surface finish.':'Library finish assigned. Review the properties, then run thermal analysis.');fill();}
  catch(error){syncLibrary();get('thermal-'+kind+'-library-info').textContent=error.message;}
 }
 for(const kind of ['material','surface'])get('thermal-'+kind+'-manual').addEventListener('change',()=>{persist();manualModes[kind][selected]=get('thermal-'+kind+'-manual').checked;pickers[kind].close();syncManualFields();});
 get('thermal-import-model').addEventListener('click',()=>onImport?.());
 get('thermal-scope').addEventListener('change',()=>{if(!model)return;persist();scopeDrafts[draft.analysis_scope]=draft;const scope=get('thermal-scope').value;invalidate('Thermal treatment changed. Review properties and run again.');configureTarget(scopeDrafts[scope]||math.defaults(model,scope));selectPage('material');});
 get('thermal-cad-mass-unit').addEventListener('change',massStatus);
 get('thermal-use-cad-mass').addEventListener('click',()=>{
  try{
   const record=massRecords[Number(get('thermal-cad-mass-record').value)],unit=get('thermal-cad-mass-unit').value;
   if(!record||targetModel.components.length!==1)throw Error('No assignable saved mass for this test article.');
   const kg=math.massToKg(record.mass_value,unit);persist();const p=draft.profiles[selected];
   const note='User-confirmed saved whole-'+(draft.analysis_scope==='assembly'?'assembly':'part')+' mass: '+record.value_as_stored+' '+unit+' = '+kg+' kg; '+record.source+'/'+record.property+'; configuration/body applicability reviewed; cache freshness not verified.';
   const source=[withoutMassNote(p.material_source),note].filter(Boolean).join('\n');
   if(source.length>2000)throw Error('Shorten the bulk-property source text before assigning saved mass.');
   p.mass_kg=kg;p.material_source=source;invalidate('Saved CAD mass assigned: '+fmt(kg,9)+' kg. Review material, specific heat and surface properties before running.');fill();
  }catch(error){status(error.message);}
 });
 for(const id of [...Object.values(fields),'thermal-background','thermal-earth','thermal-samples'])get(id).addEventListener(id==='thermal-earth'||id==='thermal-samples'?'change':'input',()=>{
  persist();if(draft){const p=draft.profiles[selected];
   if(id==='thermal-mass'){p.material_source=withoutMassNote(p.material_source);get('thermal-material-source').value=p.material_source;}
   if(['thermal-material','thermal-cp'].includes(id)){materialSelections[selected]='';p.material_source=p.material_source.replace(/^Material library v1:/gm,'Custom material reference (edited):');get('thermal-material-source').value=p.material_source;}
   if(['thermal-alpha','thermal-epsilon'].includes(id)){p.surface_source=p.surface_source.replace(/^Surface library v1:/gm,'Custom surface reference (edited):');get('thermal-surface-source').value=p.surface_source;}
  }invalidate('Thermal properties changed. Run again to update temperatures.');syncLibrary();
 });
 get('thermal-use-cad').addEventListener('click',()=>{
  const record=cadMaterials().find(item=>item.id===materialSelections[selected])?.record,cp=cadHeat(record);if(cp===null){status('Choose a saved CAD record with usable specific heat, or enter the properties manually.');return;}
  persist();const p=draft.profiles[selected],note=cadNote(record);
  const source=p.material_source.includes(note)?p.material_source:[p.material_source,note].filter(Boolean).join('; ');if(source.length>2000){status('Shorten the bulk-property source text before assigning CAD material.');return;}
  p.material_name=record.name;p.specific_heat_j_kg_k=cp;p.material_source=source;
  invalidate('CAD material applied. Check mass, then set surface properties.');fill();
 });
 get('thermal-run').addEventListener('click',run);get('thermal-cancel').addEventListener('click',()=>invalidate('Thermal calculation cancelled.','cancelled'));get('thermal-play-orbit').addEventListener('click',()=>onTogglePlayback?.());
 get('thermal-reset').addEventListener('click',()=>loadSetup(null));
 get('thermal-export').addEventListener('click',()=>{if(result)root.SpaceFiles.download(doc,result,'STRATA-thermal-results.json');});
 function draw(){viewer?.draw();}
 selectPage('material');syncLibrary();return {setModel,getSetup,loadSetup,setImportState,setPlaybackState,run,checkContext,updateLive,invalidate,draw,selectPage,getResult:()=>result};
}
const api={createController};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SpaceThermalUI=api;
})(typeof globalThis!=="undefined"?globalThis:this);
