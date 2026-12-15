/* Body-frame projected area for sampled Sun directions. */
(function(root){
"use strict";
const common=typeof module!=="undefined"&&module.exports;
const files=common?require("./file_io.js"):root.SpaceFiles;
const thermal=common?require("./thermal_math.js"):root.SpaceThermal;
const AXES=[
 ["+X",[1,0,0]],["-X",[-1,0,0]],["+Y",[0,1,0]],
 ["-Y",[0,-1,0]],["+Z",[0,0,1]],["-Z",[0,0,-1]]
];
const GOLDEN_ANGLE=Math.PI*(3-Math.sqrt(5));

function sphereDirection(index,count){
 const z=1-2*(index+.5)/count;
 const radius=Math.sqrt(1-z*z),azimuth=index*GOLDEN_ANGLE;
 return [radius*Math.cos(azimuth),radius*Math.sin(azimuth),z];
}

function createMap(model,{directionCount=128,shadowResolution=2}={}){
 if(!Number.isInteger(directionCount)||directionCount<16||directionCount>4096)
  throw Error("Choose between 16 and 4,096 Sun directions.");
 if(!Number.isInteger(shadowResolution)||shadowResolution<1||shadowResolution>8)
  throw Error("Choose a shadow sampling resolution from 1 to 8.");

 files.validateModel(model);
 if(model.components.length*(directionCount+AXES.length)>1000000)
  throw Error("Reduce the number of Sun directions for this many components.");
 const geometry=thermal.prepareGeometry(model);
 const components=model.components.map(component=>({
  id:component.id,name:component.name,surface_area_m2:0,tumble_mean_projected_area_m2:0
 }));
 for(const face of geometry.faces)components[face.node].surface_area_m2+=face.area;
 const samples=[],axis_samples=[],total=directionCount+AXES.length;
 const sums=components.map(()=>0);
 let index=0,result=null;

 function sample(direction){
  const component_projected_area_m2=geometry.response(direction,shadowResolution);
  return {
   sun_direction_body:direction,component_projected_area_m2,
   total_projected_area_m2:component_projected_area_m2.reduce((sum,area)=>sum+area,0)
  };
 }

 function step(limit=1){
  if(!Number.isSafeInteger(limit)||limit<1)throw Error("The work limit must be a positive integer.");
  const end=Math.min(total,index+limit);
  for(;index<end;index++){
   if(index<directionCount){
    const item=sample(sphereDirection(index,directionCount));
    item.component_projected_area_m2.forEach((area,i)=>{sums[i]+=area;});
    samples.push(item);
   }else{
    const [axis,direction]=AXES[index-directionCount];
    axis_samples.push({axis,...sample(direction.slice())});
   }
  }
  if(index<total)return {done:false,progress:index/total};
  if(!result){
   components.forEach((component,i)=>{component.tumble_mean_projected_area_m2=sums[i]/directionCount;});
   result={
    format:"strata-sun-direction-response",version:1,model_name:model.source?.name??null,
    model_sha256:model.source?.sha256??null,direction_frame:"CAD model axes, toward the Sun",
    sampling:"Equal-weight Fibonacci sphere",directions:directionCount,
    shadow_resolution:shadowResolution,shadow_rays_per_facing_triangle:shadowResolution**2,
    components,samples,axis_samples,
    total_tumble_mean_projected_area_m2:components.reduce((sum,c)=>sum+c.tumble_mean_projected_area_m2,0)
   };
  }
  return {done:true,progress:1,result};
 }

 return {step};
}

const api={createMap};
if(common)module.exports=api;else root.SpaceSunResponse=api;
})(typeof globalThis!=="undefined"?globalThis:this);
