/* JPL Table 1 EMB approximation; coordinates stay in fixed J2000 axes.
   https://ssd.jpl.nasa.gov/planets/approx_pos.html
   UTC is a TDB proxy; EMB is an Earth-center proxy. See warnings. */
(function(root){
"use strict";
const core=typeof module!=="undefined"&&module.exports?require("./scene_math.js"):root.SpaceScene;
const AU=149597870.7,MODEL="jpl-approx-emb-j2000-v1",rad=v=>v*Math.PI/180;
const wrap=v=>((v%360)+360)%360;
function sunAtUtc(time){
 if(typeof time!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(time))
  throw Error("Sun time must be a UTC timestamp with seconds and optional milliseconds.");
 const date=new Date(time),canonical=time.includes(".")?time:time.replace("Z",".000Z");
 if(!Number.isFinite(date.getTime())||date.toISOString()!==canonical)throw Error("Sun time is not a valid UTC calendar date.");
 if(date.getUTCFullYear()<1800||date.getUTCFullYear()>=2050)
  throw Error("Date-based Sun supports 1800-01-01 through 2049-12-31 UTC; choose Manual for other dates.");
 const t=(date.getTime()-Date.UTC(2000,0,1,12))/(86400000*36525);
 const a=1.00000261+.00000562*t,e=.01671123-.00004392*t,inc=rad(-.00001531-.01294668*t);
 const longitude=100.46457166+35999.37244981*t,p=102.93768193+.32327364*t,peri=rad(wrap(p));
 const mean=rad(wrap(longitude-p+180)-180);let eccentric=mean;
 for(let n=0;n<12;n++){const d=(eccentric-e*Math.sin(eccentric)-mean)/(1-e*Math.cos(eccentric));eccentric-=d;if(Math.abs(d)<1e-14)break;}
 const x=a*(Math.cos(eccentric)-e),y=a*Math.sqrt(1-e*e)*Math.sin(eccentric);
 const xe=-(Math.cos(peri)*x-Math.sin(peri)*y),ye=-(Math.sin(peri)*Math.cos(inc)*x+Math.cos(peri)*Math.cos(inc)*y);
 const ze=-(Math.sin(peri)*Math.sin(inc)*x+Math.cos(peri)*Math.sin(inc)*y),ob=rad(23.43928);
 const vector=[xe*AU,(Math.cos(ob)*ye-Math.sin(ob)*ze)*AU,(Math.sin(ob)*ye+Math.cos(ob)*ze)*AU],r=Math.hypot(...vector);
 return {model:MODEL,time_utc:date.toISOString(),reference_frame:"J2000-equatorial",position_km:vector,
  right_ascension_deg:wrap(Math.atan2(vector[1],vector[0])*180/Math.PI),declination_deg:Math.asin(vector[2]/r)*180/Math.PI,distance_au:r/AU};
}
function validateScene(config){
 if(!config||typeof config!=="object")throw Error("Choose a supported Sun/part scene.");
 const {sun_mode,...base}=config;
 if(sun_mode!==undefined&&!["manual","date"].includes(sun_mode))throw Error("Sun mode must be manual or date.");
 const clean=core.validateScene(base);return sun_mode===undefined?clean:{...clean,sun_mode};
}
function solarScene(orbit,config,timeUtc=orbit.orbit.epoch_utc){
 const scene=validateScene(config),{sun_mode,...base}=scene;
 if(sun_mode!=="date"){const light=core.solarScene(orbit,base);light.scene=scene;return light;}
 const state=sunAtUtc(timeUtc),sun={right_ascension_deg:state.right_ascension_deg,declination_deg:state.declination_deg,distance_au:state.distance_au};
 const light=core.solarScene(orbit,{...base,sun});light.scene=scene;light.sun_ephemeris=state;
 light.warnings[0]="Date-based geometric Sun: JPL approximate Earth/Moon-barycenter elements in J2000 axes, 1800–2049. EMB is an Earth-center proxy; UTC approximates TDB. No lunar, light-time, aberration or leap-second correction.";
 return light;
}
function validateRange(config,epoch,end){
 if(validateScene(config).sun_mode==="date"){sunAtUtc(epoch);sunAtUtc(end);}
}
const api={sunAtUtc,validateScene,solarScene,validateRange};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceSolar=api;
})(typeof globalThis!=="undefined"?globalThis:this);
