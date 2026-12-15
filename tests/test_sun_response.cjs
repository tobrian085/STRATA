const assert=require("node:assert/strict");
const {createMap}=require("../spacecad/ui/sun_response.js");

const near=(value,expected,tolerance=1e-12)=>{
 assert.ok(Math.abs(value-expected)<=tolerance,`${value} vs ${expected}, tolerance ${tolerance}`);
};
const model=(components)=>({
 schema_version:1,units:"m",source:{name:"Geometry benchmark",sha256:"fixture"},components
});
const component=(id,triangles)=>({id,name:id,material:{},surface:{},triangles});

function complete(job,chunk){
 let state;
 do{state=job.step(chunk);}while(!state.done);
 return state.result;
}

function box(x,y,z){
 const p=[[0,0,0],[x,0,0],[x,y,0],[0,y,0],[0,0,z],[x,0,z],[x,y,z],[0,y,z]];
 const quads=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]];
 return quads.flatMap(([a,b,c,d])=>[[p[a],p[b],p[c]],[p[a],p[c],p[d]]]);
}
function plate(id,width,z){
 const p=[[0,0,z],[width,0,z],[width,width,z],[0,width,z]];
 return component(id,[[p[0],p[1],p[2]],[p[0],p[2],p[3]]]);
}

const x=.10,y=.10,z=.34,fixture=model([component("box",box(x,y,z))]);
const before=JSON.stringify(fixture);
const count=4096,job=createMap(fixture,{directionCount:count,shadowResolution:1});
assert.deepEqual(job.step(17),{done:false,progress:17/(count+6)});
const result=complete(job,37);
assert.equal(result.model_sha256,"fixture");
assert.equal(result.samples.length,count);
assert.equal(result.axis_samples.length,6);
near(result.components[0].surface_area_m2,.156);
for(const sample of [...result.samples,...result.axis_samples]){
 const [i,j,k]=sample.sun_direction_body;
 near(Math.hypot(i,j,k),1);
 const projected=Math.abs(i)*y*z+Math.abs(j)*x*z+Math.abs(k)*x*y;
 near(sample.component_projected_area_m2[0],projected);
 near(sample.total_projected_area_m2,projected);
}
const expected=.039,area=result.total_tumble_mean_projected_area_m2;
near(area,expected,expected*.01);
near(area,result.samples.reduce((sum,s)=>sum+s.total_projected_area_m2,0)/count);
assert.deepEqual(complete(job,1),result);
assert.equal(JSON.stringify(fixture),before);
console.log(`Tumble mean: ${area.toPrecision(12)} m². Expected: ${expected} m². Error: ${(100*Math.abs(area-expected)/expected).toFixed(6)}%.`);

const plates=model([plate("receiver",1,0),plate("blocker",.5,.2)]);
const shadow=complete(createMap(plates,{directionCount:16,shadowResolution:2}),4);
assert.deepEqual(shadow.components.map(c=>c.id),["receiver","blocker"]);
const above=shadow.axis_samples.find(s=>s.axis==="+Z");
const below=shadow.axis_samples.find(s=>s.axis==="-Z");
near(above.component_projected_area_m2[0],.75);
near(above.component_projected_area_m2[1],.25);
near(above.total_projected_area_m2,1);
near(below.total_projected_area_m2,0);
assert.deepEqual(shadow,complete(createMap(plates,{directionCount:16,shadowResolution:2}),1));
assert.throws(()=>createMap(fixture,{directionCount:15}),/16 and 4,096/);
assert.throws(()=>createMap(fixture,{directionCount:16.5}),/16 and 4,096/);
assert.throws(()=>createMap(fixture,{shadowResolution:0}),/resolution/);
assert.throws(()=>createMap({schema_version:1,units:"m",components:[]}),/component geometry/);
assert.throws(()=>job.step(0),/positive integer/);
