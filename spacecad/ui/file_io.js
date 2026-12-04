/* Portable project/model exchange. Native CAD is decoded only by our local host. */
(function(root){
"use strict";
const MAX_BYTES=64*1024*1024,MAX_TRIANGLES=250000,finite=v=>typeof v==="number"&&Number.isFinite(v);
function validateModel(model){
 if(!model||model.schema_version!==1||model.units!=="m"||!Array.isArray(model.components)||!model.components.length||model.components.length>4096)
  throw Error("Choose a decoded model with version 1, meter units and component geometry.");
 if(model.import_warnings!==undefined&&(!Array.isArray(model.import_warnings)||!model.import_warnings.every(v=>typeof v==="string")))throw Error("Import notes must be a list of text entries.");
 const ids=new Set();let count=0;
 for(const c of model.components){
  if(!c||typeof c.id!=="string"||!c.id||ids.has(c.id)||typeof c.name!=="string"||!c.material||typeof c.material!=="object"||Array.isArray(c.material)||!c.surface||typeof c.surface!=="object"||Array.isArray(c.surface))
   throw Error("Model components need unique IDs, names, material and surface records.");
  ids.add(c.id);
  for(const key of ["solar_absorptance","infrared_emittance"]){const v=c.surface[key];
   if(v!=null&&(!finite(v)||v<0||v>1||!c.surface.source))throw Error("Surface coefficients need a valid value and source.");}
  if(c.appearance!=null){const rgb=c.appearance.color_rgb;
   if(!Array.isArray(rgb)||rgb.length!==3||!rgb.every(v=>finite(v)&&v>=0&&v<=1)||!c.appearance.source)throw Error("Invalid component display color.");}
  if(!Array.isArray(c.triangles)||!c.triangles.length||(count+=c.triangles.length)>MAX_TRIANGLES)throw Error("A model needs geometry and at most 250,000 triangles.");
  for(const t of c.triangles){
   if(!Array.isArray(t)||t.length!==3||!t.every(v=>Array.isArray(v)&&v.length===3&&v.every(finite)))throw Error("Invalid triangle coordinates.");
   const a=t[1].map((v,k)=>v-t[0][k]),b=t[2].map((v,k)=>v-t[0][k]);
   const n=Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);
   if(!Number.isFinite(n)||n===0)throw Error("The model contains a collapsed or invalid triangle.");
  }
 }
 return model;
}
function geometry(model){
 validateModel(model);const triangles=[],groups=[],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const c of model.components){
  groups.push({id:c.id,name:c.name,triangle_count:c.triangles.length,color_rgb:c.appearance?.color_rgb||null});
  for(const t of c.triangles){triangles.push(t);for(const v of t)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k]);}}
 }
 const dimensions_mm=hi.map((v,k)=>(v-lo[k])*1000);
 if(!dimensions_mm.every(finite))throw Error("The model dimensions are too large to display.");
 return {triangles,groups,dimensions_mm};
}
function decodeJson(value){
 if(["strata-project","spacecad-project"].includes(value?.format)){
  if(value.version!==1||!value.setup)throw Error("Unsupported project file version or missing simulation setup.");
  validateModel(value.model);return {kind:"project",model:value.model,inspection:value.inspection||null,setup:value.setup};
 }
 if(value?.kind==="circular-earth-orbit")return {kind:"setup",setup:value};
 validateModel(value);return {kind:"model",model:value,inspection:null};
}
async function readFile(file,fetcher=root.fetch){
 if(!file||file.size<=0||file.size>MAX_BYTES)throw Error("Choose a nonempty file no larger than 64 MiB.");
 if(/\.json$/i.test(file.name))return decodeJson(JSON.parse((await file.text()).replace(/^\uFEFF/,"")));
 if(!/\.(sldprt|sldasm)$/i.test(file.name))throw Error("Choose a SolidWorks part/assembly, decoded model JSON or STRATA project.");
 let response;
 try{response=await fetcher("/api/import",{method:"POST",headers:{"Content-Type":"application/octet-stream","X-CAD-Filename":encodeURIComponent(file.name)},body:file});}
 catch{throw Error("Open the local workspace application to import SolidWorks files.");}
 if(response.status===404||response.status===501)throw Error("Native CAD import is available through the local workspace launcher.");
 let packet;try{packet=await response.json();}catch{throw Error("The local importer did not return a model.");}
 if(!response.ok)throw Error(packet.error||"This CAD file could not be imported.");
 validateModel(packet.model);return {kind:"model",...packet};
}
function project(model,inspection,setup){
 validateModel(model);if(!setup)throw Error("A valid simulation setup is needed before exporting a project.");
 return {format:"strata-project",version:1,model,inspection:inspection||null,setup};
}
function reportHtml(model,inspection){
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const g=geometry(model),name=model.source?.name||"Imported model";
 const mesh=inspection?.mesh,qualityFields=[["Saved display triangles","saved_triangle_count"],["Zero-area repeated-vertex triangles omitted","omitted_repeated_vertex_triangles"],["Open boundary edges","boundary_edges"],["Nonmanifold edges","nonmanifold_edges"],["Inconsistent winding edges","inconsistent_winding_edges"],["Duplicate faces","duplicate_faces"]];
 const rows=qualityFields.filter(([,key])=>Number.isInteger(mesh?.[key])&&mesh[key]>=0).map(([label,key])=>'<tr><th>'+label+'</th><td>'+mesh[key]+'</td></tr>').join("");
 const quality=rows?'<h2>Saved mesh quality</h2><table>'+rows+'</table>':"";

 return '<!doctype html><html><meta charset="utf-8"><title>STRATA · Model report</title><style>body{font:14px system-ui;max-width:1000px;margin:32px auto;padding:0 24px}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #aaa;text-align:left}li{margin:8px 0}</style><header><strong>STRATA</strong><p>Spacecraft Thermal, Radiation, &amp; Attitude Testing Architecture</p></header><h1>'+esc(name)+'</h1><p>'+g.triangles.length.toLocaleString()+' triangles · '+model.components.length+' components · units: meters</p><p>Bounds: '+g.dimensions_mm.map(v=>v.toFixed(3)).join(' × ')+' mm</p><p>Source SHA-256: '+esc(model.source?.sha256||"Not provided")+'</p><table><tr><th>Component</th><th>Triangles</th><th>Material</th><th>Appearance RGB</th></tr>'+model.components.map(c=>'<tr><td>'+esc(c.name)+'</td><td>'+c.triangles.length+'</td><td>'+esc(c.material.name||"Unassigned")+'</td><td>'+esc(c.appearance?.color_rgb?.map(v=>Math.round(v*255)).join(", ")||"Unassigned")+'</td></tr>').join("")+'</table>'+quality+'<h2>Import notes</h2><ul>'+(model.import_warnings||inspection?.warnings||["Imported decoded geometry; independent CAD comparison remains pending."]).map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul><p>Display colors do not assign material or optical properties. Saved tessellation is not editable CAD feature geometry.</p></html>';
}
function download(doc,value,name,type="application/json"){
 const blob=new root.Blob([typeof value==="string"?value:JSON.stringify(value)],{type});
 if(blob.size>MAX_BYTES)throw Error("This export exceeds the 64 MiB project limit. Use a smaller display mesh.");
 const url=root.URL.createObjectURL(blob),a=doc.createElement("a");a.href=url;a.download=name;doc.body.append(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(url),1000);
}
const api={validateModel,geometry,decodeJson,readFile,project,reportHtml,download,MAX_BYTES};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceFiles=api;
})(typeof globalThis!=="undefined"?globalThis:this);
