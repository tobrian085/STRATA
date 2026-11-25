/* Date-range data from the same absolute-time propagation and eclipse engine.
   Orbital/eclipse totals are distinct from sampled irradiance/range extrema. */
(function(root){
"use strict";
const common=typeof module!=="undefined"&&module.exports;
const O=common?require("./orbit_math.js"):root.SpaceOrbit,T=common?require("./time_math.js"):root.SpaceTime;
const S=common?require("./solar_math.js"):root.SpaceSolar,E=common?require("./eclipse_math.js"):root.SpaceEclipse;
const AU=149597870.7,MAX_SAMPLES=20001;
function createScan(config,scene,endUtc,{eclipses=null,model_reference=null}={}){
 const c=O.validateOrbit(config),sc=S.validateScene(scene),range=T.validateEndDate(c,endUtc),duration=range.duration_s,reference=O.circularOrbit(c);
 S.validateRange(sc,c.epoch_utc,range.end_date_utc);
 const staticMode=sc.part_mode!=="orbit",target=Math.min(60,reference.period_s/120),count=Math.min(MAX_SAMPLES,Math.max(2,Math.ceil(duration/target)+1)),dt=duration/(count-1);
 const validEclipses=eclipses?.applicable&&eclipses.duration_s===duration&&JSON.stringify(eclipses.orbit)===JSON.stringify(c)&&JSON.stringify(eclipses.scene)===JSON.stringify(sc);
 let eclipseResult=validEclipses?eclipses:null,job=eclipseResult?null:E.createScan(c,sc,duration,{include_static:true});
 const samples=[],stats={};let index=0,darkIndex=0,energy=0,done=false,result=null;
 const fields=["beta_deg","part_sun_distance_au","unoccluded_irradiance_w_m2","direct_irradiance_w_m2","speed_km_s"];
 function sample(t){
  const state=T.stateAtTime(c,t),current={...reference,radius_km:state.radius_km,orbit:{...c,raan_deg:state.raan_deg,inclination_deg:state.inclination_deg},initial_position_km:state.position_km,initial_velocity_km_s:state.velocity_km_s};
  const light=S.solarScene(current,sc,state.time_utc);
  const p=light.part_position_km,v=staticMode?[0,0,0]:state.velocity_km_s;
  return {elapsed_s:t,time_utc:state.time_utc,position_km:p.slice(),velocity_km_s:v.slice(),
   raan_deg:staticMode?null:state.raan_deg,raan_drift_deg:staticMode?null:state.raan_drift_deg,
   beta_deg:staticMode?null:E.orbitMetrics(c,light.sun_position_km,t).beta_deg,
   part_sun_distance_au:light.part_sun_distance_km/AU,earth_sun_distance_au:Math.hypot(...light.sun_position_km)/AU,
   unoccluded_irradiance_w_m2:light.unoccluded_irradiance_w_m2,direct_irradiance_w_m2:light.direct_irradiance_w_m2,
   earth_blocks_sun_center:light.earth_blocks_sun_center,speed_km_s:Math.hypot(...v)};
 }
 function add(s){
  for(const name of fields){const value=s[name];if(value===null)continue;
   if(!stats[name])stats[name]={min:value,max:value,min_utc:s.time_utc,max_utc:s.time_utc};
   const stat=stats[name];if(value<stat.min){stat.min=value;stat.min_utc=s.time_utc;}if(value>stat.max){stat.max=value;stat.max_utc=s.time_utc;}
  }
  const prev=samples[samples.length-1];
  if(prev){
   const a=prev.elapsed_s,b=s.elapsed_s,width=b-a,f=prev.unoccluded_irradiance_w_m2,slope=(s.unoccluded_irradiance_w_m2-f)/width;
   const integrate=(lo,hi)=>f*(hi-lo)+slope*((hi-a)**2-(lo-a)**2)/2;
   let area=integrate(a,b);const list=eclipseResult.intervals;
   while(darkIndex<list.length&&list[darkIndex].end_s<=a)darkIndex++;
   for(let k=darkIndex;k<list.length&&list[k].start_s<b;k++){
    const lo=Math.max(a,list[k].start_s),hi=Math.min(b,list[k].end_s);if(hi>lo)area-=integrate(lo,hi);
   }
   energy+=Math.max(0,area);
  }
  samples.push(s);
 }
 function finish(){
  let longest=0,shortest=Infinity,longestSun=0,last=0;
  for(const item of eclipseResult.intervals){longest=Math.max(longest,item.duration_s);shortest=Math.min(shortest,item.duration_s);longestSun=Math.max(longestSun,item.start_s-last);last=item.end_s;}
  longestSun=Math.max(longestSun,duration-last);
  result={schema_version:1,kind:"spacecad-date-range-report",model_reference,orbit:c,scene:sc,start_utc:c.epoch_utc,end_utc:range.end_date_utc,
   duration_s:duration,dynamics:reference.dynamics,part_mode:sc.part_mode,
   orbit_summary:staticMode?null:{radius_km:reference.radius_km,altitude_km:c.altitude_km,inclination_deg:c.inclination_deg,
    reference_period_s:reference.period_s,phase_cycles:duration/reference.period_s,raan_rate_deg_day:reference.dynamics.raan_rate_deg_day,
    total_raan_drift_deg:samples.at(-1).raan_drift_deg,start_raan_deg:samples[0].raan_deg,end_raan_deg:samples.at(-1).raan_deg,
    node_defined:Math.abs(Math.sin(c.inclination_deg*Math.PI/180))>=1e-12},
   eclipse_summary:{eclipse_duration_s:eclipseResult.eclipse_duration_s,sunlight_duration_s:eclipseResult.sunlight_duration_s,
    eclipse_fraction:eclipseResult.eclipse_fraction,interval_count:eclipseResult.interval_count,longest_eclipse_s:longest,
    shortest_eclipse_s:Number.isFinite(shortest)?shortest:0,longest_sunlight_s:longestSun},
   incident_beam_energy_j_m2:energy,incident_beam_energy_kwh_m2:energy/3.6e6,time_mean_direct_irradiance_w_m2:energy/duration,
   sampled_extrema:stats,sampling:{sample_count:count,spacing_s:dt,maximum_samples:MAX_SAMPLES,method:"Uniform samples including both endpoints; linear unoccluded flux integrated only over computed sunlight intervals."},
   start_state:samples[0],end_state:samples.at(-1),eclipses:eclipseResult.intervals,samples,
   assumptions:[staticMode?"Custom part position is static with zero assigned velocity; orbit settings are reference only.":c.j2?"Cartesian J2 trajectory with evolving radius and osculating plane; mean node rate is an estimate. No higher harmonics, drag or third bodies.":"Two-body circular orbit without J2.",
    "Earth masking is a spherical-Earth Sun-center ray test, not finite-disc eclipse coverage. Boundaries are clipped to the selected range.",
    "Reported longest/shortest intervals are within the selected window and may be clipped at its boundaries.",
    "Extrema and flux integrals are sampled approximations; eclipse durations use the adaptive event engine. Sampling can miss short irradiance extrema.",
    "Incident beam energy is per square metre normal to the Sun ray. It is not absorbed heat, electrical energy or CAD surface exposure.",
    "No drag, thermal response, self-shadowing integration, attitude history, precise ephemeris or external GMAT qualification.",
    sc.sun_mode==="date"?"Approximate JPL EMB Sun in fixed J2000 axes; UTC approximates TDB; valid from 1800 through 2049.":"Manual Sun remains fixed in inertial space."]};
  done=true;return {done,progress:1,result};
 }
 return {step(budget=128){
  if(done)return {done,progress:1,result};
  if(!eclipseResult){const part=job.step(budget);if(!part.done)return {done:false,progress:part.progress*.65};eclipseResult=part.result;if(!eclipseResult.applicable)throw Error("Eclipse data is unavailable for this range.");job=null;}
  for(let k=0;k<budget&&index<count;k++,index++)add(sample(index===count-1?duration:index*dt));
  if(index===count)return finish();
  return {done:false,progress:.65+.35*index/count};
 }};
}
function analyze(c,s,end,options){const scan=createScan(c,s,end,options);let item;do{item=scan.step(8192);}while(!item.done);return item.result;}
function csv(report){
 const columns=["time_utc","elapsed_s","x_km","y_km","z_km","vx_km_s","vy_km_s","vz_km_s","raan_deg","raan_drift_deg","beta_deg","part_sun_distance_au","earth_sun_distance_au","unoccluded_irradiance_w_m2","direct_irradiance_w_m2","earth_blocks_sun_center"];
 return columns.join(",")+"\r\n"+report.samples.map(s=>[s.time_utc,s.elapsed_s,...s.position_km,...s.velocity_km_s,s.raan_deg,s.raan_drift_deg,s.beta_deg,s.part_sun_distance_au,s.earth_sun_distance_au,s.unoccluded_irradiance_w_m2,s.direct_irradiance_w_m2,s.earth_blocks_sun_center].map(v=>v===null?"":String(v)).join(",")).join("\r\n")+"\r\n";
}
const api={createScan,analyze,csv,MAX_SAMPLES};if(common)module.exports=api;else root.SpacePeriod=api;
})(typeof globalThis!=="undefined"?globalThis:this);
