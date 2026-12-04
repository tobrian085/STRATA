/* Results are cached by physical setup and run length. Camera/time changes only
   redraw that cache; background jobs are cancelled when the setup changes. */
(function(root){
"use strict";
function createController(doc,host,{seek,onComplete=()=>{}}){
 const get=id=>doc.getElementById(id),math=root.SpaceEclipse,files=root.SpaceFiles;
 let key=null,token=0,result=null,pending=null,elapsed=0,page=0,valid=false;
 const size=50;
 function duration(t){return (t/60).toLocaleString(undefined,{maximumFractionDigits:2})+" min";}
 function set(id,text){get(id).textContent=text;}
 function draw(){
  const canvas=get("eclipse-strip"),w=canvas.clientWidth,h=canvas.clientHeight;if(!(w>0&&h>0))return;
  const dpr=host.devicePixelRatio||1;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);ctx.fillStyle=valid&&result?.applicable?"#b9c8d5":"#808080";ctx.fillRect(0,0,w,h);
  if(!valid||!result?.applicable)return;
  ctx.fillStyle="#24364b";for(const interval of result.intervals){const x=interval.start_s/result.duration_s*w;ctx.fillRect(x,0,Math.max(.5,interval.duration_s/result.duration_s*w),h);}
  ctx.fillStyle="#fff";ctx.fillRect(elapsed/result.duration_s*w-1,0,2,h);
 }
 function table(){
  const body=get("eclipse-events");body.replaceChildren();
  const intervals=result?.applicable?result.intervals:[],pages=Math.max(1,Math.ceil(intervals.length/size));page=Math.max(0,Math.min(page,pages-1));
  for(const interval of intervals.slice(page*size,(page+1)*size)){
   const row=doc.createElement("tr");
   for(const text of [interval.start_utc+(interval.continues_before_run?" · run start":""),interval.end_utc+(interval.continues_after_run?" · run end":""),duration(interval.duration_s)]){
    const cell=doc.createElement("td");cell.textContent=text;row.append(cell);
   }
   const cell=doc.createElement("td"),button=doc.createElement("button");button.type="button";button.textContent="Go";button.setAttribute("aria-label","Go to eclipse at "+interval.start_utc);
   button.addEventListener("click",()=>seek(interval.start_s));cell.append(button);row.append(cell);body.append(row);
  }
  set("eclipse-page",intervals.length?"Page "+(page+1)+" of "+pages+" · "+intervals.length.toLocaleString()+" intervals":result?.applicable?"No eclipse intervals in this run":"No results available");
  get("eclipse-prev").disabled=page===0;get("eclipse-next").disabled=page>=pages-1;
 }
 function current(){
  if(!valid||!result?.applicable){set("eclipse-next-entry","—");set("eclipse-next-exit","—");return;}
  // Binary search also handles many thousands of intervals in annual runs.
  const list=result.intervals;let a=0,b=list.length;
  while(a<b){const mid=(a+b)>>1,end=list[mid].end_s;if(end<elapsed||(end===elapsed&&end<result.duration_s))a=mid+1;else b=mid;}
  const item=list[a],inside=item&&item.start_s<=elapsed;
  set("eclipse-next-entry",inside?"Already in eclipse":item?item.start_utc:"None in remaining run");
  set("eclipse-next-exit",item?(item.continues_after_run?"Beyond selected run":item.end_utc):"None in remaining run");
 }
 function clear(text){
  result=null;get("export-eclipse").disabled=true;
  for(const id of ["eclipse-total-dark","eclipse-total-light","eclipse-total-fraction"])set(id,"—");
  set("eclipse-progress",text);table();current();draw();
 }
 function complete(value){
  result=value;get("export-eclipse").disabled=!value.applicable;
  if(value.applicable){
   set("eclipse-total-dark",duration(value.eclipse_duration_s));set("eclipse-total-light",duration(value.sunlight_duration_s));
   set("eclipse-total-fraction",(value.eclipse_fraction*100).toFixed(3)+"%");
   set("eclipse-progress",value.interval_count.toLocaleString()+" eclipse intervals · "+(value.timing_resolution_s?"0.02 s numerical time resolution":"Analytic fixed-Sun timing"));
  }else set("eclipse-progress",value.reason);
  table();current();draw();onComplete(value);
 }
 function update(orbit,scene,duration_s,time,light){
  valid=true;elapsed=time;
  set("eclipse-current",light.earth_blocks_sun_center?"In eclipse · Sun center blocked":"Sun center visible");
  if(scene.part_mode==="orbit"){
   const m=math.orbitMetrics(orbit,light.sun_position_km,time);
   set("eclipse-beta",m.beta_deg.toFixed(3)+"°");set("eclipse-critical",m.critical_beta_deg.toFixed(3)+"°");
   set("eclipse-orbit-fraction",(m.eclipse_fraction*100).toFixed(3)+"%");set("eclipse-orbit-dark",duration(m.eclipse_duration_s));set("eclipse-orbit-light",duration(m.sunlight_duration_s));
  }else for(const id of ["eclipse-beta","eclipse-critical","eclipse-orbit-fraction","eclipse-orbit-dark","eclipse-orbit-light"])set(id,"Not applicable");
  const nextKey=JSON.stringify([orbit,scene,duration_s]);
  if(nextKey!==key){
   key=nextKey;const own=++token;page=0;if(pending!==null)host.clearTimeout(pending);pending=null;clear("Calculating eclipse intervals…");
   try{
    const scan=math.createScan(orbit,scene,duration_s);
    function work(){
     pending=null;if(own!==token)return;
     try{
      const part=scan.step(256);
      if(part.done)complete(part.result);
      else{set("eclipse-progress","Calculating eclipse intervals… "+Math.floor(part.progress*100)+"%");pending=host.setTimeout(work,0);}
     }catch(error){clear("Eclipse calculation failed: "+error.message);}
    }
    work();
   }catch(error){clear("Eclipse calculation failed: "+error.message);}
  }
  current();draw();
 }
 function invalidate(){
  valid=false;key=null;token++;if(pending!==null)host.clearTimeout(pending);pending=null;clear("Check the simulation inputs to calculate eclipse results.");
  for(const id of ["eclipse-current","eclipse-beta","eclipse-critical","eclipse-orbit-fraction","eclipse-orbit-dark","eclipse-orbit-light"])set(id,"—");
 }
 get("eclipse-prev").addEventListener("click",()=>{page--;table();});get("eclipse-next").addEventListener("click",()=>{page++;table();});
 get("export-eclipse").addEventListener("click",()=>{if(valid&&result?.applicable)files.download(doc,result,"STRATA-eclipse-results.json");});
 return {update,invalidate,draw,getResult:()=>result};
}
const api={createController};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceEclipseView=api;
})(typeof globalThis!=="undefined"?globalThis:this);
