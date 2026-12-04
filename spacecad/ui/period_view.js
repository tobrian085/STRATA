(function(root){
"use strict";
function createController(doc,host){
 const get=id=>doc.getElementById(id);let key=null,token=0,pending=null,result=null;
 const set=(id,text)=>{get(id).textContent=text;},fmt=(v,n=3)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:n});
 function clear(text){
  result=null;set("range-report-status",text);get("range-export-json").disabled=true;get("range-export-csv").disabled=true;
  get("range-summary").replaceChildren();get("range-states").replaceChildren();get("range-assumptions").replaceChildren();draw();
 }
 function stop(){token++;if(pending!==null)host.clearTimeout(pending);pending=null;}
 function addMetric(label,value){const box=doc.createElement("div"),dt=doc.createElement("dt"),dd=doc.createElement("dd");dt.textContent=label;dd.textContent=value;box.append(dt,dd);get("range-summary").append(box);}
 function show(value){
  result=value;get("range-export-json").disabled=false;get("range-export-csv").disabled=false;
  const summary=value.eclipse_summary,orbit=value.orbit_summary,stats=value.sampled_extrema;
  set("range-report-status",value.start_utc+" → "+value.end_utc);
  get("range-summary").replaceChildren();
  for(const [name,text] of [["Duration",fmt(value.duration_s/3600)+" h"],["Sunlight",fmt(summary.sunlight_duration_s/3600)+" h"],["Eclipse",fmt(summary.eclipse_duration_s/3600)+" h"],
   ["Run in eclipse",fmt(summary.eclipse_fraction*100)+"%"],["Eclipse intervals",String(summary.interval_count)],["Longest eclipse in range",fmt(summary.longest_eclipse_s/60)+" min"],
   ["Longest sunlight in range",fmt(summary.longest_sunlight_s/3600)+" h"],["Orbit phase cycles",orbit?fmt(orbit.phase_cycles):"Static position"],
   ["J2 node rate",orbit?fmt(orbit.raan_rate_deg_day,6)+" °/day":"Not applicable"],["Total node drift",orbit?fmt(orbit.total_raan_drift_deg,6)+"°":"Not applicable"],
   ["Sampled beta range",stats.beta_deg?fmt(stats.beta_deg.min)+"° to "+fmt(stats.beta_deg.max)+"°":"Not applicable"],
   ["Sampled part–Sun range",fmt(stats.part_sun_distance_au.min,6)+" to "+fmt(stats.part_sun_distance_au.max,6)+" AU"],
   ["Mean direct beam",fmt(value.time_mean_direct_irradiance_w_m2)+" W/m²"],["Incident beam energy",fmt(value.incident_beam_energy_kwh_m2)+" kWh/m²"]])addMetric(name,text);
  set("range-sampling",value.sampling.sample_count.toLocaleString()+" samples · "+fmt(value.sampling.spacing_s)+" s spacing · both endpoints included. Extrema and irradiance integration are approximate; eclipse events are calculated separately.");
  const body=get("range-states");body.replaceChildren();
  for(const [label,state] of [["Start",value.start_state],["End",value.end_state]]){
   const row=doc.createElement("tr");for(const text of [label,state.position_km.map(v=>fmt(v,4)).join(", "),state.velocity_km_s.map(v=>fmt(v,6)).join(", "),state.raan_deg===null?"—":fmt(state.raan_deg,6)+"°"]){const cell=doc.createElement("td");cell.textContent=text;row.append(cell);}body.append(row);
  }
  const assumptions=get("range-assumptions");assumptions.replaceChildren();for(const text of value.assumptions){const li=doc.createElement("li");li.textContent=text;assumptions.append(li);}draw();
 }
 function draw(){
  const canvas=get("range-chart"),w=canvas.clientWidth,h=canvas.clientHeight;if(!(w>0&&h>0))return;
  const ratio=host.devicePixelRatio||1,ctx=canvas.getContext("2d");canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);ctx.scale(ratio,ratio);
  if(!result)return;
  const colors=root.SpaceTheme.palette(),samples=result.samples,plot=(field,lo,hi,y,height,color,label)=>{
   ctx.strokeStyle=colors.axis;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(36,y);ctx.lineTo(36,y+height);ctx.lineTo(w-10,y+height);ctx.stroke();
   ctx.fillStyle=colors.text;ctx.font="10px system-ui";ctx.fillText(label+" · "+fmt(lo)+" to "+fmt(hi),36,y-5);
   ctx.strokeStyle=color;ctx.beginPath();let first=true;const stride=Math.max(1,Math.floor(samples.length/Math.max(1,w)));
   for(let k=0;k<samples.length;k+=stride){const s=samples[k];if(s[field]===null)continue;const x=36+s.elapsed_s/result.duration_s*(w-46),py=y+height-(s[field]-lo)/(hi-lo||1)*height;if(first){ctx.moveTo(x,py);first=false;}else ctx.lineTo(x,py);}ctx.stroke();
  };
  const beta=result.sampled_extrema.beta_deg;if(beta)plot("beta_deg",beta.min,beta.max,22,(h-65)/2,colors.orbit,"Beta · degrees");
  plot("direct_irradiance_w_m2",0,Math.max(1,result.sampled_extrema.direct_irradiance_w_m2.max),h/2+16,(h-65)/2,colors.sun,"Direct beam · W/m² (sampled)");
 }
 function update(orbit,scene,end,model,eclipses){
  if(!end){invalidate("Select an end date under Edit → Orbit & part to enable a date-range report.");return;}
  const next=JSON.stringify([orbit,scene,end,model]);if(key===next)return;stop();key=next;clear("Calculating data for the selected dates…");const own=token;
  try{
   const job=root.SpacePeriod.createScan(orbit,scene,end,{model_reference:model,eclipses});
   function work(){pending=null;if(own!==token)return;try{const item=job.step(128);if(item.done)show(item.result);else{set("range-report-status","Calculating date-range data… "+Math.floor(item.progress*100)+"%");pending=host.setTimeout(work,0);}}catch(error){clear("Could not calculate the range: "+error.message);}}
   work();
  }catch(error){clear("Could not calculate the range: "+error.message);}
 }
 function invalidate(text="Check the simulation dates and inputs to calculate range data."){if(key===null&&result===null&&pending===null&&get("range-report-status").textContent===text)return;stop();key=null;clear(text);}
 get("range-export-json").addEventListener("click",()=>{if(result)root.SpaceFiles.download(doc,result,"STRATA-date-range-report.json");});
 get("range-export-csv").addEventListener("click",()=>{if(result)root.SpaceFiles.download(doc,root.SpacePeriod.csv(result),"STRATA-date-range-samples.csv","text/csv;charset=utf-8");});
 return {update,invalidate,draw,getResult:()=>result};
}
const api={createController};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpacePeriodView=api;
})(typeof globalThis!=="undefined"?globalThis:this);
