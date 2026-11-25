/* Component-average thermal screening, SI units. No material/color inference.
   Solar visibility is sampled against the whole CAD mesh using a BVH.
   Transients use energy-balanced implicit steps from the immutable epoch. */
(function(root){
"use strict";
const common=typeof module!=="undefined"&&module.exports;
const F=common?require("./file_io.js"):root.SpaceFiles,O=common?require("./orbit_math.js"):root.SpaceOrbit,T=common?require("./time_math.js"):root.SpaceTime;
const S=common?require("./solar_math.js"):root.SpaceSolar,E=common?require("./eclipse_math.js"):root.SpaceEclipse;
const SIGMA=5.670374419e-8,R=6378.137,AU=149597870.7;
const TEMPERATURE_ABSOLUTE_TOLERANCE_K=.0002,TEMPERATURE_RELATIVE_TOLERANCE=1e-6;
const finite=x=>typeof x==="number"&&Number.isFinite(x),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function isAssembly(model){return model?.source?.type==='solidworks-native-assembly-saved-mesh';}
function analysisModel(model,scope='components'){
 F.validateModel(model);if(!['assembly','components'].includes(scope))throw Error('Choose a supported thermal treatment.');
 if(scope==='components')return model;
 if(!isAssembly(model)&&model.components.length<2)throw Error('Whole-assembly treatment requires an assembly.');
 return {...model,components:[{id:'whole-assembly',name:model.source?.name||'Whole assembly',material:{name:null},surface:{},triangles:model.components.flatMap(c=>c.triangles)}]};
}
function cadMassCandidates(model,scope='components'){
 const whole=scope==='assembly'&&isAssembly(model);
 if(!Array.isArray(model?.components)||!model.components.length||!Array.isArray(model?.source?.mass_properties))return [];
 if(!whole&&(model.source.type!=="solidworks-native-saved-mesh"||model.components.length!==1))return [];
 return model.source.mass_properties.slice(0,128).filter(v=>v&&v.scope===(whole?'assembly-total':'part-total')&&v.requires_review===true&&v.units===null&&v.source==='docProps/ISolidWorksInformation.xml'&&typeof v.property==='string'&&/^SW-MassProp-Config-\d{1,6}$/.test(v.property)&&Number.isInteger(v.configuration_index)&&v.configuration_index===Number(v.property.split('-').at(-1))&&finite(v.mass_value)&&v.mass_value>0&&v.mass_value<=1e12&&typeof v.value_as_stored==='string'&&v.value_as_stored.length<100&&Number(v.value_as_stored)===v.mass_value);
}
function massToKg(value,unit){
 const factors={kg:1,g:.001,mg:.000001,lb:.45359237,oz:.028349523125};
 if(!finite(value)||!Object.hasOwn(factors,unit))throw Error('Confirm the saved mass unit.');
 const kg=value*factors[unit];if(!finite(kg)||kg<1e-9||kg>1e12)throw Error('Saved mass is outside the supported kg range.');return kg;
}
const sub=(a,b)=>a.map((v,k)=>v-b[k]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function geometrySummary(model){
 F.validateModel(model);
 return model.components.map(c=>({id:c.id,name:c.name,surface_area_m2:c.triangles.reduce((sum,t)=>sum+Math.hypot(...cross(sub(t[1],t[0]),sub(t[2],t[0])))/2,0)}));
}
function defaults(model,scope=isAssembly(model)?'assembly':'components'){
 model=analysisModel(model,scope);
 const summary=geometrySummary(model);
 return {schema_version:1,analysis_scope:scope,model_sha256:model.source?.sha256||null,background_k:3,shadow_resolution:2,earth_background:false,earth_ir_w_m2:237,earth_bond_albedo:.3,
  profiles:model.components.map((c,i)=>({component_id:c.id,material_name:c.material.name||"",mass_kg:null,specific_heat_j_kg_k:null,
   solar_absorptance:c.surface.solar_absorptance??null,infrared_emittance:c.surface.infrared_emittance??null,
   radiating_area_m2:summary[i].surface_area_m2,initial_temperature_k:293.15,internal_heat_w:0,
   material_source:c.material.name?c.material.source||"":"",surface_source:c.surface.source||""}))};
}
function inputError(message,field,index=null){return Object.assign(new Error(message),{thermalField:field,thermalProfileIndex:index});}
function validateSetup(model,value){
 const scope=value?.analysis_scope??'components';model=analysisModel(model,scope);
 F.validateModel(model);
 if(!value||value.schema_version!==1||value.model_sha256!==(model.source?.sha256||null)||!Array.isArray(value.profiles)||value.profiles.length!==model.components.length)throw Error("Thermal setup must match the active model and every component.");
 let index=null;
 const range=(v,lo,hi,name,field)=>{if(!finite(v)||v<lo||v>hi)throw inputError("Check "+name+" ("+lo+" to "+hi+").",field,index);return v;};
 const text=(v,name,field)=>{if(typeof v!=="string"||!v.trim()||v.length>2000)throw inputError("Provide "+name+".",field,index);return v.trim();};
 if(typeof value.earth_background!=="boolean")throw Error("Choose whether to include the approximate Earth background.");
 if(![1,2,3,4].includes(value.shadow_resolution))throw Error("Shadow sampling must be 1, 2, 3 or 4 per triangle axis.");
 const profiles=value.profiles.map((p,i)=>{
  index=i;
  const c=model.components[i];if(!p||p.component_id!==c.id)throw Error("Thermal component assignments do not match the model.");
  return {component_id:c.id,material_name:text(p.material_name,c.name+" material name",'material_name'),material_source:text(p.material_source,c.name+" bulk-property source",'material_source'),surface_source:text(p.surface_source,c.name+" optical-property source",'surface_source'),
   mass_kg:range(p.mass_kg,1e-9,1e12,c.name+" mass in kg",'mass_kg'),specific_heat_j_kg_k:range(p.specific_heat_j_kg_k,1e-6,1e7,c.name+" specific heat in J/kg/K",'specific_heat_j_kg_k'),
   solar_absorptance:range(p.solar_absorptance,0,1,c.name+" absorptance",'solar_absorptance'),infrared_emittance:range(p.infrared_emittance,0,1,c.name+" emittance",'infrared_emittance'),
   radiating_area_m2:range(p.radiating_area_m2,0,1e12,c.name+" radiating area in m²",'radiating_area_m2'),initial_temperature_k:range(p.initial_temperature_k,.001,20000,c.name+" initial temperature in K",'initial_temperature_k'),internal_heat_w:range(p.internal_heat_w,0,1e12,c.name+" internal heat in W",'internal_heat_w')};
 });
 index=null;
 return {schema_version:1,analysis_scope:scope,model_sha256:value.model_sha256,background_k:range(value.background_k,0,10000,"background temperature in K",'background_k'),shadow_resolution:value.shadow_resolution,
  earth_background:value.earth_background,earth_ir_w_m2:range(value.earth_ir_w_m2,0,10000,"Earth infrared exitance",'earth_ir_w_m2'),earth_bond_albedo:range(value.earth_bond_albedo,0,1,"Earth Bond albedo",'earth_bond_albedo'),profiles};
}
function validateDraft(model,value){
 const base=defaults(model,value?.analysis_scope??'components');
 if(!value||value.schema_version!==1||value.model_sha256!==base.model_sha256||!Array.isArray(value.profiles)||value.profiles.length!==base.profiles.length)throw Error("Saved thermal assignments do not match the model.");
 for(const k of ['background_k','earth_ir_w_m2','earth_bond_albedo'])if(!finite(value[k])||value[k]<0||value[k]>(k==='earth_bond_albedo'?1:10000))throw inputError("Invalid saved thermal boundary.",k);
 if(typeof value.earth_background!=='boolean'||![1,2,3,4].includes(value.shadow_resolution))throw Error("Invalid saved thermal options.");
 const limits={mass_kg:[1e-9,1e12],specific_heat_j_kg_k:[1e-6,1e7],solar_absorptance:[0,1],infrared_emittance:[0,1],radiating_area_m2:[0,1e12],initial_temperature_k:[.001,20000],internal_heat_w:[0,1e12]};
 const profiles=value.profiles.map((p,i)=>{if(!p||p.component_id!==base.profiles[i].component_id)throw Error("Saved thermal component IDs do not match.");
  const clean={component_id:p.component_id};for(const k of ['material_name','material_source','surface_source']){if(typeof p[k]!=='string'||p[k].length>2000)throw inputError("Invalid saved material/source text.",k,i);clean[k]=p[k];}
  for(const [k,[lo,hi]] of Object.entries(limits)){if(p[k]!==null&&(!finite(p[k])||p[k]<lo||p[k]>hi))throw inputError("Invalid saved thermal property: "+k,k,i);clean[k]=p[k];}return clean;
 });return {...base,background_k:value.background_k,earth_ir_w_m2:value.earth_ir_w_m2,earth_bond_albedo:value.earth_bond_albedo,earth_background:value.earth_background,shadow_resolution:value.shadow_resolution,profiles};
}
function prepareGeometry(model){
 const faces=[],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 model.components.forEach((c,node)=>c.triangles.forEach(tri=>{
  const a=tri[0],e1=sub(tri[1],a),e2=sub(tri[2],a),v=cross(e1,e2),length=Math.hypot(...v);
  faces.push({a,e1,e2,node,area:length/2,normal:v.map(x=>x/length),center:a.map((x,k)=>(x+tri[1][k]+tri[2][k])/3),lo:a.map((x,k)=>Math.min(x,tri[1][k],tri[2][k])),hi:a.map((x,k)=>Math.max(x,tri[1][k],tri[2][k]))});
  for(const p of tri)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
 }));
 const epsilon=Math.max(1e-12,Math.hypot(...sub(hi,lo))*1e-9);
 function build(ids){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const id of ids)for(let k=0;k<3;k++){min[k]=Math.min(min[k],faces[id].lo[k]);max[k]=Math.max(max[k],faces[id].hi[k]);}
  if(ids.length<=8)return {min,max,ids};
  const span=sub(max,min),axis=span.indexOf(Math.max(...span));ids.sort((a,b)=>faces[a].center[axis]-faces[b].center[axis]);const mid=ids.length>>1;
  return {min,max,left:build(ids.slice(0,mid)),right:build(ids.slice(mid))};
 }
 const tree=build(faces.map((_,i)=>i));
 function box(node,p,d){let lo=0,hi=Infinity;for(let k=0;k<3;k++){
  if(Math.abs(d[k])<1e-15){if(p[k]<node.min[k]-epsilon||p[k]>node.max[k]+epsilon)return false;continue;}
  let a=(node.min[k]-epsilon-p[k])/d[k],b=(node.max[k]+epsilon-p[k])/d[k];if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(hi<lo)return false;
 }return hi>epsilon;}
 function triangle(face,p,d){
  const h=cross(d,face.e2),det=dot(face.e1,h);if(Math.abs(det)<2*face.area*1e-12)return false;const s=sub(p,face.a),u=dot(s,h)/det;if(u< -1e-10||u>1+1e-10)return false;
  const q=cross(s,face.e1),v=dot(d,q)/det;return v>=-1e-10&&u+v<=1+1e-10&&dot(face.e2,q)/det>epsilon;
 }
 function blocked(p,d,skip){const stack=[tree];while(stack.length){const node=stack.pop();if(!box(node,p,d))continue;if(node.ids){for(const id of node.ids)if(id!==skip&&triangle(faces[id],p,d))return true;}else stack.push(node.left,node.right);}return false;}
 function response(direction,resolution=2){
  const out=model.components.map(()=>0),d=direction.map(x=>x/Math.hypot(...direction));
  faces.forEach((f,id)=>{const cosine=dot(f.normal,d);if(cosine<=1e-14)return;let lit=0;
   for(let i=0;i<resolution;i++)for(let j=0;j<resolution-i;j++){
    const test=(u,v)=>{const p=f.a.map((x,k)=>x+u*f.e1[k]+v*f.e2[k]+d[k]*epsilon*2);lit+=!blocked(p,d,id);};
    test((i+1/3)/resolution,(j+1/3)/resolution);if(i+j<resolution-1)test((i+2/3)/resolution,(j+2/3)/resolution);
   }
   out[f.node]+=f.area*cosine*lit/(resolution*resolution);
  });return out;
 }
 return {response,faces,epsilon};
}
function radiation(profile,temp,background=3){return profile.infrared_emittance*SIGMA*profile.radiating_area_m2*(temp**4-background**4);}
function implicitStep(temp,heat,dt,profile,background=3){
 const capacity=profile.mass_kg*profile.specific_heat_j_kg_k,k=profile.infrared_emittance*SIGMA*profile.radiating_area_m2;
 const rhs=capacity*temp+dt*(heat+k*background**4);
 if(k===0)return rhs/capacity; // Linear heat-capacity balance has an exact solution.
 let lo=0,hi=rhs/capacity,t=Math.min(hi,Math.max(temp,background));
 for(let i=0;i<60;i++){
  const residual=capacity*t+dt*k*t**4-rhs;if(Math.abs(residual)<=1e-11*Math.max(1,Math.abs(rhs)))return t;
  if(residual>0)hi=t;else lo=t;
  const next=t-residual/(capacity+4*dt*k*t**3);t=next>lo&&next<hi?next:(lo+hi)/2;
 }
 throw Error("Thermal balance did not converge; review mass, specific heat and loads.");
}
function earthLoads(profile,setup,light){
 if(!setup.earth_background)return {ir_w:0,albedo_w:0};
 const radius=light.part_radius_km,q=Math.min(1,R/radius),view=(1-Math.sqrt(Math.max(0,1-q*q)))/2;
 const part=light.part_position_km,sun=light.sun_position_km,angle=Math.acos(Math.max(-1,Math.min(1,dot(part,sun)/(Math.hypot(...part)*Math.hypot(...sun)))));
 const phase=(Math.sin(angle)+(Math.PI-angle)*Math.cos(angle))/Math.PI;
 const solar=1361*(AU/Math.hypot(...sun))**2;
 return {ir_w:profile.infrared_emittance*profile.radiating_area_m2*setup.earth_ir_w_m2*view,
  albedo_w:profile.solar_absorptance*profile.radiating_area_m2/4*(2/3)*setup.earth_bond_albedo*solar*q*q*Math.max(0,phase)};
}
function sceneAtTime(orbit,scene,elapsed){
 const reference=O.circularOrbit(orbit),state=T.stateAtTime(reference.orbit,elapsed),current={...reference,radius_km:state.radius_km,orbit:{...reference.orbit,raan_deg:state.raan_deg,inclination_deg:state.inclination_deg},initial_position_km:state.position_km,initial_velocity_km_s:state.velocity_km_s};
 const light=S.solarScene(current,scene,state.time_utc);light.elapsed_s=elapsed;light.time_utc=state.time_utc;light.argument_of_latitude_deg=scene.part_mode==='orbit'?state.argument_of_latitude_deg:null;
 return {state,current,light};
}
function createRun(model,orbit,scene,duration,configuration,{eclipses=null}={}){
 const setup=validateSetup(model,configuration),reference=O.circularOrbit(orbit),sc=S.validateScene(scene),c=reference.orbit;
 const thermalModel=analysisModel(model,setup.analysis_scope);
 T.validatePlayback({duration_s:duration,elapsed_s:0,rate:1},c);S.validateRange(sc,c.epoch_utc,T.utcAtTime(c,duration));
 const geometry=prepareGeometry(thermalModel),cache=new Map(),profiles=setup.profiles;
 let eclipseResult=eclipses?.applicable&&eclipses.duration_s===duration&&JSON.stringify(eclipses.orbit)===JSON.stringify(c)&&JSON.stringify(eclipses.scene)===JSON.stringify(sc)?eclipses:null;
 const eclipseJob=eclipseResult?null:E.createScan(c,sc,duration,{include_static:true});
 const count=Math.min(60001,Math.max(2,Math.ceil(duration/10)+1),Math.max(2,Math.floor(1800000/profiles.length))),spacing=duration/(count-1),history=[];
 let time=0,temperatures=profiles.map(p=>p.initial_temperature_k),stepSize=10,eventIndex=0,events=null,outputIndex=0,iterations=0,result=null;
 const totals=profiles.map((p,i)=>({component_id:p.component_id,min_temperature_k:temperatures[i],max_temperature_k:temperatures[i],absorbed_solar_j:0,absorbed_earth_ir_j:0,absorbed_albedo_j:0,internal_heat_j:0,radiated_j:0,stored_energy_j:0,energy_residual_j:0}));
 function forcing(t){
  const {light}=sceneAtTime(c,sc,t);
  const key=light.sun_direction_body.map(x=>Math.round(x*256)).join(',');let areas=cache.get(key);
  if(!areas){areas=geometry.response(key.split(',').map(Number),setup.shadow_resolution);cache.set(key,areas);}
  const solar=profiles.map((p,i)=>p.solar_absorptance*light.direct_irradiance_w_m2*areas[i]),earth=profiles.map(p=>earthLoads(p,setup,light));
  return {areas,solar,earth,heat:profiles.map((p,i)=>solar[i]+earth[i].ir_w+earth[i].albedo_w+p.internal_heat_w)};
 }
 function record(){const f=forcing(time);history.push({elapsed_s:time,temperature_k:temperatures.slice(),projected_area_m2:f.areas.slice()});}
 function finish(){
  totals.forEach((v,i)=>{v.stored_energy_j=profiles[i].mass_kg*profiles[i].specific_heat_j_kg_k*(temperatures[i]-profiles[i].initial_temperature_k);v.energy_residual_j=v.absorbed_solar_j+v.absorbed_earth_ir_j+v.absorbed_albedo_j+v.internal_heat_j-v.radiated_j-v.stored_energy_j;});
  result={schema_version:1,kind:setup.analysis_scope==='assembly'?'whole-assembly-lumped-thermal-screening':'component-lumped-thermal-screening',analysis_scope:setup.analysis_scope,source_component_count:model.components.length,model_reference:{name:model.source?.name||"Imported model",sha256:model.source?.sha256||null},orbit:c,scene:sc,duration_s:duration,setup,
   geometry:geometrySummary(thermalModel),history,totals,warnings:model.import_warnings||[],method:{sigma_w_m2_k4:SIGMA,output_spacing_s:spacing,shadow_samples_per_triangle:setup.shadow_resolution**2,direction_quantization_max_deg:.25,temperature_local_tolerance_k:TEMPERATURE_ABSOLUTE_TOLERANCE_K,temperature_relative_tolerance:TEMPERATURE_RELATIVE_TOLERANCE,accepted_step_limit_s:120},
   assumptions:[setup.analysis_scope==='assembly'?"One uniform temperature for the complete assembly, using total mass and reviewed effective specific heat/surface properties. Mixed-material gradients and contact physics are not resolved.":"One uniform temperature per CAD component; not a spatial temperature field or a finite-element solution.","Mass and specific heat set thermal capacitance; absorptance and emittance are independent surface inputs with required sources.","Opaque self-shadowing uses triangle subsamples and a BVH, with Sun directions quantized to within 0.25 degrees. Mesh/sampling convergence is required for hardware decisions.","Radiating area is user-reviewed; all of that effective area exchanges with the selected deep-space background. No contact conduction or intercomponent radiative exchange.",setup.earth_background?"Earth IR uses equivalent-sphere solid-angle coupling; albedo uses a far-field Lambert-sphere approximation with Bond-to-geometric conversion. Both are coarse screening estimates, especially in low orbit.":"Earth infrared and albedo are disabled; only direct solar, internal heat and background radiation are included.","Temperature is integrated from the fixed epoch with energy-balanced implicit adaptive steps; displayed values interpolate the stored history. No mission qualification is implied."]};
  return {done:true,progress:1,result};
 }
 return {step(budget=32){
  if(result)return {done:true,progress:1,result};
  if(!eclipseResult){const part=eclipseJob.step(512);if(!part.done)return {done:false,progress:.1*part.progress,phase:"Eclipse events"};eclipseResult=part.result;}
  if(!events){events=[...new Set([0,duration,...eclipseResult.intervals.flatMap(e=>[e.start_s,e.end_s])])].sort((a,b)=>a-b);record();}
  for(let work=0;work<budget&&time<duration;work++){
   if(++iterations>2000000)throw Error("Thermal integration exceeded its work limit; shorten the run or review the properties.");
   while(eventIndex<events.length&&events[eventIndex]<=time+1e-9)eventIndex++;
   const target=Math.min(duration,(outputIndex+1)*spacing,events[eventIndex]??duration,time+Math.min(120,stepSize)),h=target-time;
   if(h<=1e-10){time=target;if(Math.abs(time-(outputIndex+1)*spacing)<1e-7){outputIndex++;record();}continue;}
   const f=forcing(time+h/2),full=profiles.map((p,i)=>implicitStep(temperatures[i],f.heat[i],h,p,setup.background_k));
   const half=profiles.map((p,i)=>implicitStep(temperatures[i],f.heat[i],h/2,p,setup.background_k));
   const twice=profiles.map((p,i)=>implicitStep(half[i],f.heat[i],h/2,p,setup.background_k));
   // Tighten step doubling to control accumulated first-order cooling error;
   // the accepted two implicit half-steps still close the energy balance.
   const error=Math.max(...twice.map((v,i)=>Math.abs(v-full[i])/(TEMPERATURE_ABSOLUTE_TOLERANCE_K+TEMPERATURE_RELATIVE_TOLERANCE*Math.abs(v))));
   if(error>1){if(h<1e-6)throw Error("Thermal time scale is below the solver resolution; review the properties.");stepSize=h*Math.max(.2,.8/Math.sqrt(error));continue;}
   profiles.forEach((p,i)=>{const v=totals[i];v.absorbed_solar_j+=f.solar[i]*h;v.absorbed_earth_ir_j+=f.earth[i].ir_w*h;v.absorbed_albedo_j+=f.earth[i].albedo_w*h;v.internal_heat_j+=p.internal_heat_w*h;v.radiated_j+=(radiation(p,half[i],setup.background_k)+radiation(p,twice[i],setup.background_k))*h/2;v.min_temperature_k=Math.min(v.min_temperature_k,twice[i]);v.max_temperature_k=Math.max(v.max_temperature_k,twice[i]);});
   temperatures=twice;time=target;stepSize=h*Math.min(2,Math.max(.5,.9/Math.sqrt(Math.max(error,1e-8))));
   if(Math.abs(time-(outputIndex+1)*spacing)<1e-7||time===duration){outputIndex++;record();}
  }
  return time>=duration?finish():{done:false,progress:.1+.9*time/duration,phase:"Thermal history"};
 }};
}
function atTime(result,t,light){
 if(!finite(t)||t<0||t>result.duration_s)throw Error("Thermal time is outside the computed interval.");
 const h=result.history;let lo=0,hi=h.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(h[mid].elapsed_s<=t)lo=mid;else hi=mid;}
 const a=h[lo],b=h[hi],f=(t-a.elapsed_s)/(b.elapsed_s-a.elapsed_s||1);
 return result.setup.profiles.map((p,i)=>{const temp=a.temperature_k[i]+(b.temperature_k[i]-a.temperature_k[i])*f,area=a.projected_area_m2[i]+(b.projected_area_m2[i]-a.projected_area_m2[i])*f;
  const solar=p.solar_absorptance*light.direct_irradiance_w_m2*area,earth=earthLoads(p,result.setup,light),radiated=radiation(p,temp,result.setup.background_k),input=solar+earth.ir_w+earth.albedo_w+p.internal_heat_w,k=p.infrared_emittance*SIGMA*p.radiating_area_m2;
  return {component_id:p.component_id,material_name:p.material_name,temperature_k:temp,temperature_c:temp-273.15,absorbed_solar_w:solar,absorbed_earth_ir_w:earth.ir_w,absorbed_albedo_w:earth.albedo_w,internal_heat_w:p.internal_heat_w,radiated_w:radiated,net_heat_w:input-radiated,equilibrium_k:k>0?(input/k+result.setup.background_k**4)**.25:null};
 });
}
function averageState(values,setup){
 // A mass-weighted mean across targets; each target keeps its own heat capacity.
 const mass=setup.profiles.reduce((sum,p)=>sum+p.mass_kg,0);
 let temperature=0,initial=0,rate=0;
 values.forEach((v,i)=>{const p=setup.profiles[i],weight=p.mass_kg/mass;temperature+=weight*v.temperature_k;initial+=weight*p.initial_temperature_k;rate+=weight*v.net_heat_w/(p.mass_kg*p.specific_heat_j_kg_k);});
 return {temperature_c:temperature-273.15,change_c:temperature-initial,rate_c_min:60*rate};
}
const api={SIGMA,isAssembly,analysisModel,cadMassCandidates,massToKg,defaults,geometrySummary,validateSetup,validateDraft,prepareGeometry,radiation,implicitStep,earthLoads,sceneAtTime,createRun,atTime,averageState};
if(common)module.exports=api;else root.SpaceThermal=api;
})(typeof globalThis!=="undefined"?globalThis:this);
