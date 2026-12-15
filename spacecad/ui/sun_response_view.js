(function(root){
"use strict";

function createController(doc,host,{workerRevision="dev"}={}){
 const get=id=>doc.getElementById(id);
 const menu=get("data-sun-response"),form=get("sun-response-form");
 const directions=get("sun-response-count"),resolution=get("sun-response-resolution");
 const run=get("sun-response-run"),cancel=get("sun-response-cancel"),save=get("sun-response-save");
 const status=get("sun-response-status"),summary=get("sun-response-summary");
 let model=null,worker=null,timer=null,generation=0,result=null;

 function stop(){
  generation++;
  if(worker)worker.terminate();
  if(timer!==null)host.clearTimeout(timer);
  worker=null;
  timer=null;
 }

 function show(state,text){
  status.dataset.state=state;
  status.textContent=text;
  run.disabled=!model||state==="running";
  cancel.disabled=state!=="running";
  save.disabled=!result;
  summary.hidden=!result;
 }

 function reset(text){
  stop();
  result=null;
  show("idle",text);
 }

 function setModel(next){
  model=next;
  menu.disabled=!model;
  reset(model?"Ready to sample the active model.":"Import a CAD model to get started.");
 }

 function start(event){
  event.preventDefault();
  if(!model||!form.reportValidity())return;
  stop();
  result=null;
  show("running","Preparing CAD visibility…");
  const own=generation,source=model;
  const options={directionCount:directions.valueAsNumber,shadowResolution:resolution.valueAsNumber};

  function receive(item){
   if(own!==generation)return;
   if(item.error){
    stop();
    show("error",item.error);
   }else if(item.done){
    stop();
    result=item.result;
    summary.textContent="Tumble-mean projected area: "+
     result.total_tumble_mean_projected_area_m2.toPrecision(6)+" m² across "+result.components.length+
     (result.components.length===1?" component.":" components.");
    show("ready",result.directions+" Sun directions and six axis directions sampled.");
   }else{
    show("running","Sampling Sun directions… "+Math.floor(item.progress*100)+"%");
   }
  }

  function runLocally(){
   if(own!==generation)return;
   if(worker)worker.terminate();
   worker=null;
   let job;
   function step(){
    if(own!==generation)return;
    try{
     job??=root.SpaceSunResponse.createMap(source,options);
     const item=job.step(1);
     receive(item);
     if(!item.done)timer=host.setTimeout(step,0);
    }catch(error){receive({error:error.message});}
   }
   timer=host.setTimeout(step,0);
  }

  try{
   worker=new host.Worker("sun_response_worker.js?v="+encodeURIComponent(workerRevision));
   worker.onmessage=event=>receive(event.data);
   worker.onerror=runLocally;
   worker.postMessage({model:source,options});
  }catch(error){runLocally();}
 }

 form.addEventListener("submit",start);
 cancel.addEventListener("click",()=>reset("Sampling canceled."));
 for(const input of [directions,resolution])
  input.addEventListener("change",()=>reset("Settings changed. Run the map again."));
 save.addEventListener("click",()=>{
  if(!result)return;
  try{root.SpaceFiles.download(doc,result,"STRATA-sun-direction-response.json");}
  catch(error){show("error",error.message);}
 });
 host.addEventListener("pagehide",stop);
 return {setModel};
}

root.SpaceSunResponseView={createController};
})(typeof globalThis!=="undefined"?globalThis:this);
