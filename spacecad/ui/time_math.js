/* Absolute-time two-body / Cartesian J2 propagation and monotonic playback clock.
   Physics checkpoints are independent of rendering and playback. Kept in parity with spacecad/dynamics.py. */
(function(root){
"use strict";
const orbitMath=typeof module!=="undefined"&&module.exports?require("./orbit_math.js"):root.SpaceOrbit;
const j2Math=typeof module!=="undefined"&&module.exports?require("./j2_math.js"):root.SpaceJ2;
const propagationCache=new Map();
function propagator(c){const key=JSON.stringify(c);if(propagationCache.has(key))return propagationCache.get(key);const r=orbitMath.circularOrbit(c),p=j2Math.createPropagator([...r.initial_position_km,...r.initial_velocity_km_s],c.epoch_utc,r.period_s);propagationCache.set(key,p);if(propagationCache.size>2)propagationCache.delete(propagationCache.keys().next().value);return p;}
const MAX_ELAPSED_S=366*86400;
const finite=x=>typeof x==="number"&&Number.isFinite(x);
function elapsed(value){
 if(!finite(value)||value<0||value>MAX_ELAPSED_S)throw Error("Elapsed simulation time must be between 0 and 366 days.");
 return value;
}
function stateAtTime(config,time){
 const c=orbitMath.validateOrbit(config),t=elapsed(time),reference=orbitMath.circularOrbit(c);
 let angle=(c.argument_of_latitude_deg+360*(t%reference.period_s)/reference.period_s)%360;
 let drift=0,raan=c.raan_deg,inclination=c.inclination_deg;
 const sample=orbitMath.circularOrbit({...c,argument_of_latitude_deg:angle,raan_deg:raan});
 if(c.j2){const y=propagator(c).at(t),[x,yy,z,vx,vy,vz]=y,hx=yy*vz-z*vy,hy=z*vx-x*vz,hz=x*vy-yy*vx,hn=Math.sqrt(hx*hx+hy*hy+hz*hz);sample.initial_position_km=y.slice(0,3);sample.initial_velocity_km_s=y.slice(3);inclination=Math.acos(Math.max(-1,Math.min(1,hz/hn)))*180/Math.PI;raan=Math.hypot(hx,hy)/hn>1e-12?((Math.atan2(hx,-hy)*180/Math.PI)%360+360)%360:c.raan_deg;const i=inclination*Math.PI/180,o=raan*Math.PI/180;angle=Math.abs(Math.sin(i))>1e-10?((Math.atan2(z/Math.sin(i),x*Math.cos(o)+yy*Math.sin(o))*180/Math.PI)%360+360)%360:((Math.atan2(yy,x)*180/Math.PI-raan)%360+360)%360;const estimated=orbitMath.nodalRate(c)*180/Math.PI*t;drift=estimated+((raan-c.raan_deg-estimated+180)%360+360)%360-180;if(t===0){raan=c.raan_deg;angle=c.argument_of_latitude_deg;drift=0;inclination=c.inclination_deg;}}
 return {elapsed_s:t,time_utc:utcAtTime(c,t),argument_of_latitude_deg:angle,
  position_km:sample.initial_position_km,velocity_km_s:sample.initial_velocity_km_s,period_s:reference.period_s,
  raan_deg:raan,raan_drift_deg:drift,dynamics:reference.dynamics,inclination_deg:inclination,radius_km:Math.hypot(...sample.initial_position_km)};
}
function validatePlayback(config,orbit){
 if(!config||typeof config!=="object"||Object.keys(config).sort().join("|")!=="duration_s|elapsed_s|rate")
  throw Error("Playback needs elapsed_s, duration_s and rate.");
 const t=elapsed(config.elapsed_s),duration=elapsed(config.duration_s),rate=config.rate;
 if(duration<=0||t>duration)throw Error("Playback duration must be positive and contain the elapsed time.");
 if(!finite(rate)||rate<.1||rate>10000)throw Error("Playback speed must be between 0.1× and 10000×.");
 const c=orbitMath.validateOrbit(orbit),date=new Date(Date.parse(c.epoch_utc)+Math.floor(duration*1000));if(!Number.isFinite(date.getTime())||date.getUTCFullYear()<1||date.getUTCFullYear()>9999)throw Error("Simulation time would fall outside calendar years 1..9999.");
 return {elapsed_s:t,duration_s:duration,rate};
}
function validateEndDate(config,end){
 const c=orbitMath.validateOrbit(config),clean=orbitMath.validateOrbit({...c,epoch_utc:end}).epoch_utc;
 const duration=(Date.parse(clean)-Date.parse(c.epoch_utc))/1000;
 if(!Number.isFinite(duration)||duration<=0||duration>MAX_ELAPSED_S)throw Error("End date must follow the start date by at most 366 days.");
 return {end_date_utc:clean,duration_s:duration};
}
function createClock({duration_s,rate=60,now=()=>root.performance.now()}){
 function durationValue(v){elapsed(v);if(v<=0)throw Error("Run duration must be positive.");return v;}
 function rateValue(v){if(!finite(v)||v<.1||v>10000)throw Error("Invalid playback speed.");return v;}
 let duration=durationValue(duration_s),speed=rateValue(rate),anchorTime=0,anchorElapsed=0,running=false,lastNow=-Infinity;
 function stamp(){
  const value=now();if(!finite(value))throw Error("Clock timestamp must be finite.");
  lastNow=Math.max(lastNow,value);return lastNow;
 }
 anchorTime=stamp();
 function at(time){
  const value=running?Math.min(duration,anchorElapsed+(time-anchorTime)*speed/1000):anchorElapsed;
  if(running&&value>=duration){running=false;anchorElapsed=duration;anchorTime=time;}
  return value;
 }
 function state(){return {elapsed_s:at(stamp()),duration_s:duration,rate:speed,running};}
 return {
  state,
  play(){
   const time=stamp(),value=at(time);
   if(!running){anchorElapsed=value>=duration?0:value;anchorTime=time;running=true;}
   return state();
  },
  pause(){const time=stamp();anchorElapsed=at(time);anchorTime=time;running=false;return state();},
  seek(value){
   elapsed(value);if(value>duration)throw Error("Seek is outside the current run.");
   const time=stamp();at(time);anchorTime=time;anchorElapsed=value;if(value>=duration)running=false;return state();
  },
  setRate(value){
   rateValue(value);const time=stamp();anchorElapsed=at(time);anchorTime=time;speed=value;return state();
  },
  setDuration(value){
   durationValue(value);const time=stamp();anchorElapsed=Math.min(at(time),value);anchorTime=time;duration=value;
   if(anchorElapsed>=duration)running=false;return state();
  },
  reset(){anchorTime=stamp();anchorElapsed=0;running=false;return state();}
 };
}
function prepareOrbit(c,t,budget=512){return !c.j2||propagator(orbitMath.validateOrbit(c)).prepare(t,budget);}
function utcAtTime(c,t){elapsed(t);const date=new Date(Date.parse(c.epoch_utc)+Math.floor(t*1000));if(!Number.isFinite(date.getTime())||date.getUTCFullYear()<1||date.getUTCFullYear()>9999)throw Error("Simulation time would fall outside calendar years 1..9999.");return date.toISOString();}
const api={stateAtTime,validatePlayback,validateEndDate,createClock,MAX_ELAPSED_S,prepareOrbit,orbitPropagator:propagator,utcAtTime};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceTime=api;
})(typeof globalThis!=="undefined"?globalThis:this);
