"use strict";
const revision=new URL(self.location.href).searchParams.get('v')||'dev';
importScripts(...['orbit_math.js','scene_math.js','solar_math.js','j2_math.js','time_math.js','eclipse_math.js','file_io.js','thermal_math.js'].map(name=>name+'?v='+revision));
self.onmessage=event=>{
 const value=event.data;
 try{
  self.postMessage({type:'progress',phase:'Preparing CAD visibility',progress:0});
  const job=SpaceThermal.createRun(value.model,value.orbit,value.scene,value.duration_s,value.setup,{eclipses:value.eclipses});
  function work(){try{const item=job.step(32);if(item.done)self.postMessage({type:'complete',result:item.result});else{self.postMessage({type:'progress',progress:item.progress,phase:item.phase});setTimeout(work,0);}}catch(error){self.postMessage({type:'error',error:error.message});}}
  work();
 }catch(error){self.postMessage({type:'error',error:error.message});}
};
