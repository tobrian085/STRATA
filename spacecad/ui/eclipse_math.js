/* Earth/Sun-center eclipse intervals for two-body or Cartesian J2 trajectories.
   Spherical Earth, point Sun, no penumbra/atmosphere. See README Eclipse results.
   Background scans use angular Lipschitz bounds, not a fixed sampling cadence. */
(function(root){
"use strict";
const common=typeof module!=="undefined"&&module.exports;
const O=common?require("./orbit_math.js"):root.SpaceOrbit;
const S=common?require("./solar_math.js"):root.SpaceSolar;
const T=common?require("./time_math.js"):root.SpaceTime;
const R=6378.137,AU=149597870.7,TAU=2*Math.PI,TOLERANCE_S=.02;
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),unit=v=>v.map(x=>x/Math.hypot(...v));
const clamp=x=>Math.max(-1,Math.min(1,x));
function basis(c){
 const i=c.inclination_deg*Math.PI/180,o=c.raan_deg*Math.PI/180;
 return {p:[Math.cos(o),Math.sin(o),0],q:[-Math.sin(o)*Math.cos(i),Math.cos(o)*Math.cos(i),Math.sin(i)],
  n:[Math.sin(o)*Math.sin(i),-Math.cos(o)*Math.sin(i),Math.cos(i)]};
}
function sunVector(scene,utc){
 if(scene.sun_mode==="date")return S.sunAtUtc(utc).position_km;
 const {right_ascension_deg:a,declination_deg:d,distance_au:r}=scene.sun,ra=a*Math.PI/180,dec=d*Math.PI/180;
 return [Math.cos(dec)*Math.cos(ra),Math.cos(dec)*Math.sin(ra),Math.sin(dec)].map(x=>x*r*AU);
}
function orbitMetrics(config,sun,elapsed=0){
 const orbit=O.circularOrbit(config),state=config.j2?T.stateAtTime(config,elapsed):null,b=basis(state?{...orbit.orbit,raan_deg:state.raan_deg,inclination_deg:state.inclination_deg}:orbit.orbit),s=unit(sun),distance=Math.hypot(...sun);
 if(sun.length!==3||!sun.every(Number.isFinite)||!Number.isFinite(distance)||distance<=R)throw Error("Invalid Sun position for eclipse results.");
 const beta=Math.asin(clamp(dot(b.n,s))),projection=Math.hypot(dot(b.p,s),dot(b.q,s));
 const alpha=Math.asin(R/(state?.radius_km||orbit.radius_km)),cap=alpha+Math.asin(R/distance);
 const half=projection<1e-15?(cap>Math.PI/2?Math.PI:0):Math.acos(clamp(Math.cos(cap)/projection));
 const cylinderHalf=projection<1e-15?0:Math.acos(clamp(Math.cos(alpha)/projection));
 return {beta_deg:beta*180/Math.PI,critical_beta_deg:cap*180/Math.PI,
  eclipse_fraction:half/Math.PI,eclipse_duration_s:orbit.period_s*half/Math.PI,
  sunlight_duration_s:orbit.period_s*(1-half/Math.PI),period_s:orbit.period_s,
  cylindrical_eclipse_fraction:cylinderHalf/Math.PI,half_angle_rad:half,
  center_angle_rad:Math.atan2(dot(b.q,s),dot(b.p,s))+Math.PI};
}
function createScan(config,scene,duration,{include_static=false}={}){
 const orbit=O.circularOrbit(config),c=orbit.orbit,sc=S.validateScene(scene);
 T.validatePlayback({elapsed_s:0,duration_s:duration,rate:1},c);
 const epoch=Date.parse(c.epoch_utc),utc=t=>new Date(epoch+Math.floor(t*1000)).toISOString();
 S.validateRange(sc,c.epoch_utc,utc(duration));
 if(sc.part_mode!=="orbit"&&!include_static)return {step:()=>({done:true,progress:1,result:{applicable:false,reason:"Custom location has no orbit or velocity. Select On the circular orbit for eclipse timing."}})};
 const staticMode=sc.part_mode!=="orbit",radius=staticMode?Math.hypot(...sc.part_position_km):orbit.radius_km;
 const trajectory=c.j2&&!staticMode?T.orbitPropagator(c):null;
 if(radius<=R)throw Error("The part must be outside the Earth reference sphere.");
 const nodeRate=staticMode?0:O.nodalRate(c);
 const b=basis(c),u0=c.argument_of_latitude_deg*Math.PI/180,n=TAU/orbit.period_s;
 const intervals=[];let done=false,result=null,visited=0;
 function append(a,z){
  if(z<=a)return;
  const last=intervals[intervals.length-1];if(last&&a<=last.end_s+1e-8)last.end_s=z;else intervals.push({start_s:a,end_s:z});
 }
 function finish(){
  done=true;
  let eclipse=0;for(const item of intervals){item.duration_s=item.end_s-item.start_s;item.start_utc=utc(item.start_s);item.end_utc=utc(item.end_s);
   item.continues_before_run=item.start_s===0;item.continues_after_run=item.end_s===duration;eclipse+=item.duration_s;}
  result={schema_version:1,kind:"earth-center-ray-eclipse-results",applicable:true,orbit:c,scene:sc,
   model:"Spherical Earth / Sun-center ray / "+(staticMode?"static position":orbit.dynamics.model),dynamics:orbit.dynamics,start_utc:utc(0),end_utc:utc(duration),duration_s:duration,
   eclipse_duration_s:eclipse,sunlight_duration_s:Math.max(0,duration-eclipse),eclipse_fraction:eclipse/duration,
   interval_count:intervals.length,intervals,timing_resolution_s:sc.sun_mode==="date"||c.j2||nodeRate!==0?TOLERANCE_S:0,
   warnings:["Intervals are clipped to the selected run; clipped boundaries are not measured entry/exit events.",
    "No penumbra, finite solar disc or atmospheric refraction. Scoped GMAT reference checks are available under Data > Validation. Gravity model: "+(staticMode?"static position":orbit.dynamics.model)+".",
    "Date-based results retain the approximate JPL Sun model; numerical resolution is not physical accuracy. Events shorter than the timing resolution may be unresolved."]};
  return {done,progress:1,result};
 }
 let bound=(staticMode?0:c.j2?4*n:n)+1e-5,certified=false;const cap0=Math.asin(R/radius);
 function margin(t){
  if(trajectory){const p=trajectory.at(t).slice(0,3),r=Math.hypot(...p),sun=sunVector(sc,utc(t)),d=Math.hypot(...sun),a=p.map(v=>-v/r),s=sun.map(v=>v/d),cross=[a[1]*s[2]-a[2]*s[1],a[2]*s[0]-a[0]*s[2],a[0]*s[1]-a[1]*s[0]];if(r<=R)throw Error('The J2 trajectory intersects the Earth reference sphere. Increase the starting altitude.');return Math.atan2(Math.hypot(...cross),clamp(dot(a,s)))-Math.asin(R/r)-Math.asin(R/d);}
  const sun=sunVector(sc,utc(t)),d=Math.hypot(...sun),a=nodeRate*t,co=Math.cos(a),si=Math.sin(a);
  const s=[(co*sun[0]+si*sun[1])/d,(-si*sun[0]+co*sun[1])/d,sun[2]/d],u=u0+n*(t%orbit.period_s);
  const p=staticMode?sc.part_position_km.map(x=>-x/radius):b.p.map((x,k)=>-(x*Math.cos(u)+b.q[k]*Math.sin(u))),cos=clamp(dot(p,s));
  const cross=[p[1]*s[2]-p[2]*s[1],p[2]*s[0]-p[0]*s[2],p[0]*s[1]-p[1]*s[0]];
  return Math.atan2(Math.hypot(...cross),cos)-cap0-Math.asin(R/d);
 }
 if(sc.sun_mode!=="date"&&staticMode){if(margin(0)<=0)append(0,duration);finish();return {step:()=>({done:true,progress:1,result})};}
 if(sc.sun_mode!=="date"&&nodeRate===0&&!c.j2){
  const metrics=orbitMetrics(c,sunVector(sc,c.epoch_utc)),half=metrics.half_angle_rad;
  if(half>0){
   const center=(metrics.center_angle_rad-u0)/n,width=half/n,period=orbit.period_s;
   for(let k=Math.ceil((-center-width)/period);center-width+k*period<duration;k++)append(Math.max(0,center-width+k*period),Math.min(duration,center+width+k*period));
  }
  finish();return {step:()=>({done:true,progress:1,result})};
 }
 // The approximate Sun moves < 3e-7 rad/s in its supported date range.
 // 1e-5 also covers its angular-radius change, deliberately conservatively.
 const stack=[[0,duration]];let covered=0;
 return {step(budget=512){
  if(done)return {done,progress:1,result};
  if(trajectory&&!trajectory.prepare(duration,budget))return {done:false,progress:0,phase:'J2 trajectory'};
  if(trajectory&&!certified){const b=trajectory.bounds(),r=b.minimum_radius_km;bound=b.maximum_speed_km_s/r+b.maximum_radial_speed_km_s*R/(r*Math.sqrt(r*r-R*R))+1e-5;certified=true;}
  for(let count=0;count<budget&&stack.length;count++){
   const [a,z]=stack.pop(),mid=(a+z)/2,half=(z-a)/2,f=margin(mid);
   // Sun timestamps have millisecond precision. Include their angle quantization
   // in the interval certificate so a boundary cannot be skipped by rounding.
   const uncertainty=bound*half+1e-8;
   if(f>uncertainty){covered=z;continue;}
   if(f< -uncertainty||(z-a<=TOLERANCE_S&&f<=0)){append(a,z);covered=z;continue;}
   if(z-a<=TOLERANCE_S){covered=z;continue;}
   stack.push([mid,z],[a,mid]);visited++;
  }
  if(!stack.length)return finish();
  return {done:false,progress:covered/duration,visited};
 }};
}
function analyze(c,s,d){const scan=createScan(c,s,d);let value;do{value=scan.step(8192);}while(!value.done);return value.result;}
const api={orbitMetrics,sunVector,createScan,analyze,TOLERANCE_S};
if(common)module.exports=api;else root.SpaceEclipse=api;
})(typeof globalThis!=="undefined"?globalThis:this);
