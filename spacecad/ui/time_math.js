/* Absolute-time circular propagation and monotonic playback clock.
   No per-frame physics integration. Kept in parity with spacecad/dynamics.py. */
(function(root){
"use strict";
const orbitMath=typeof module!=="undefined"&&module.exports?require("./orbit_math.js"):root.SpaceOrbit;
const MAX_ELAPSED_S=366*86400;
const finite=x=>typeof x==="number"&&Number.isFinite(x);
function elapsed(value){
 if(!finite(value)||value<0||value>MAX_ELAPSED_S)throw Error("Elapsed simulation time must be between 0 and 366 days.");
 return value;
}
function stateAtTime(config,time){
 const c=orbitMath.validateOrbit(config),t=elapsed(time),reference=orbitMath.circularOrbit(c);
 const angle=(c.argument_of_latitude_deg+360*(t%reference.period_s)/reference.period_s)%360;
 const drift=orbitMath.nodalRate(c)*180/Math.PI*t,raan=((c.raan_deg+drift)%360+360)%360;
 const sample=orbitMath.circularOrbit({...c,argument_of_latitude_deg:angle,raan_deg:raan});
 const date=new Date(Date.parse(c.epoch_utc)+Math.floor(t*1000));
 if(!Number.isFinite(date.getTime())||date.getUTCFullYear()<1||date.getUTCFullYear()>9999)
  throw Error("Simulation time would fall outside calendar years 1..9999.");
 return {elapsed_s:t,time_utc:date.toISOString(),argument_of_latitude_deg:angle,
  position_km:sample.initial_position_km,velocity_km_s:sample.initial_velocity_km_s,period_s:reference.period_s,
  raan_deg:raan,raan_drift_deg:drift,dynamics:reference.dynamics};
}
function validatePlayback(config,orbit){
 if(!config||typeof config!=="object"||Object.keys(config).sort().join("|")!=="duration_s|elapsed_s|rate")
  throw Error("Playback needs elapsed_s, duration_s and rate.");
 const t=elapsed(config.elapsed_s),duration=elapsed(config.duration_s),rate=config.rate;
 if(duration<=0||t>duration)throw Error("Playback duration must be positive and contain the elapsed time.");
 if(!finite(rate)||rate<.1||rate>10000)throw Error("Playback speed must be between 0.1× and 10000×.");
 stateAtTime(orbit,duration);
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
const api={stateAtTime,validatePlayback,validateEndDate,createClock,MAX_ELAPSED_S};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceTime=api;
})(typeof globalThis!=="undefined"?globalThis:this);
