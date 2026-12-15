"use strict";
const revision=new URL(self.location.href).searchParams.get("v")||"dev";
importScripts(...["file_io.js","thermal_math.js","sun_response.js"].map(name=>name+"?v="+revision));

self.onmessage=({data})=>{
 try{
  const job=self.SpaceSunResponse.createMap(data.model,data.options);
  function work(){
   try{
    const item=job.step(1);
    self.postMessage(item);
    if(!item.done)setTimeout(work,0);
   }catch(error){self.postMessage({error:error.message});}
  }
  work();
 }catch(error){self.postMessage({error:error.message});}
};
