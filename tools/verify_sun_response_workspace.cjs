/* Native Piston import, Sun-direction map export, and independent axis projections. */
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const fs=require("node:fs/promises");
const path=require("node:path");

const fixture=path.resolve(__dirname,"../CAD Files FOR DEVELOPMENT ONLY/Piston.SLDASM");
const chrome=process.env.STRATA_TEST_CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe";
const base=process.argv[2]||"http://127.0.0.1:8773/";
const expectedHash="e18cc416854a0e42b04a0f383217d0e406d77d31f26596c4551b3df6ff4715f7";
const sha256=buffer=>crypto.createHash("sha256").update(buffer).digest("hex");

// Project the triangulation onto a grid perpendicular to the Sun. Front and
// back faces both occlude. Only the nearest triangle can receive sunlight.
function orthographicAreas(model,axis,resolution=640){
 const u=(axis+1)%3,v=(axis+2)%3;
 const min=[Infinity,Infinity],max=[-Infinity,-Infinity];
 for(const {triangles} of model.components){
  for(const triangle of triangles){
   for(const point of triangle){
    min[0]=Math.min(min[0],point[u]);min[1]=Math.min(min[1],point[v]);
    max[0]=Math.max(max[0],point[u]);max[1]=Math.max(max[1],point[v]);
   }
  }
 }
 const dx=(max[0]-min[0])/resolution,dy=(max[1]-min[1])/resolution;
 const depth=new Float64Array(resolution**2).fill(-Infinity);
 const lit=new Int32Array(resolution**2).fill(-1);
 model.components.forEach(({triangles},index)=>{
  const gridPoint=p=>[(p[u]-min[0])/dx,(p[v]-min[1])/dy,p[axis]];
  for(const triangle of triangles){
   const [a,b,c]=triangle.map(gridPoint);
   const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1];
   const determinant=ux*vy-uy*vx;
   if(Math.abs(determinant)<1e-12)continue;
   const x0=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])-.5));
   const y0=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])-.5));
   const x1=Math.min(resolution-1,Math.floor(Math.max(a[0],b[0],c[0])-.5));
   const y1=Math.min(resolution-1,Math.floor(Math.max(a[1],b[1],c[1])-.5));
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const px=x+.5-a[0],py=y+.5-a[1];
    const s=(px*vy-py*vx)/determinant,t=(ux*py-uy*px)/determinant;
    if(s<0||t<0||s+t>1)continue;
    const z=a[2]+s*(b[2]-a[2])+t*(c[2]-a[2]);
    const pixel=y*resolution+x;
    if(z>depth[pixel]){
     depth[pixel]=z;
     lit[pixel]=determinant>0?index:-1;
    }
   }
  }
 });
 const counts=model.components.map(()=>0);
 for(const index of lit)if(index>=0)counts[index]++;
 return counts.map(count=>count*dx*dy);
}

function comparePistonResponse(model,map,sha){
 assert.equal(map.model_sha256,sha);
 assert.equal(map.samples.length,16);
 assert.equal(map.shadow_rays_per_facing_triangle,16);
 assert.deepEqual(map.components.map(c=>c.id),model.components.map(c=>c.id));
 assert.ok(map.total_tumble_mean_projected_area_m2>0);
 const axes=[];
 for(const [axis,label] of [[0,"+X"],[2,"+Z"]]){
  const reference=orthographicAreas(model,axis);
  const totalReference=reference.reduce((sum,value)=>sum+value,0);
  const sample=map.axis_samples.find(s=>s.axis===label);
  const tolerance=totalReference*.03;
  assert.ok(totalReference>0,label+" reference projected area");
  assert.ok(Math.abs(sample.total_projected_area_m2-totalReference)<=tolerance,
   label+" total projected area exceeds 3% tolerance");
  sample.component_projected_area_m2.forEach((value,i)=>{
   assert.ok(Math.abs(value-reference[i])<=tolerance,label+" "+map.components[i].name+" projected area");
  });
  axes.push({axis:label,reference_total_m2:totalReference,calculated_total_m2:sample.total_projected_area_m2,
   reference_component_m2:reference,calculated_component_m2:sample.component_projected_area_m2});
 }
 return axes;
}

async function jsonDownload(page,selector){
 const downloading=page.waitForEvent("download");
 await page.locator(selector).click();
 const download=await downloading;
 return JSON.parse(await fs.readFile(await download.path(),"utf8"));
}

async function main(){
 const sha=sha256(await fs.readFile(fixture));
 assert.equal(sha,expectedHash,"Use the known local Piston assembly fixture.");
 let chromium;
 try{({chromium}=require("playwright"));}
 catch{({chromium}=require(path.resolve(path.dirname(process.execPath),"../node_modules/playwright")));}
 const browser=await chromium.launch({executablePath:chrome,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1520,height:1080},acceptDownloads:true});
  const errors=[],workers=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("worker",worker=>workers.push(worker.url()));
  await page.goto(base);
  await page.waitForFunction(()=>typeof SpaceSettings!=="undefined");
  assert.equal(await page.locator("#data-sun-response").isDisabled(),true);
  await page.locator("#import-file").setInputFiles(fixture);
  await page.waitForFunction(()=>document.getElementById("file-status").textContent==="Imported Piston.SLDASM");
  await page.locator("#file-menu summary").click();
  const model=await jsonDownload(page,"#export-model");
  assert.equal(model.source.sha256,sha);
  assert.deepEqual(model.components.map(c=>c.triangles.length),[3750,6170,480,6096]);
  assert.deepEqual(model.components.map(c=>c.appearance.color_rgb),[[0,0,1],[1,0,0],[1,1,0],[0,1,0]]);
  await page.locator("#analysis-menu summary").click();
  await page.locator("#data-sun-response").click();
  await page.locator("#sun-response-count").fill("16");
  await page.locator("#sun-response-resolution").fill("4");
  await page.locator("#sun-response-run").click();
  await page.waitForFunction(()=>["ready","error"].includes(document.getElementById("sun-response-status").dataset.state),null,{timeout:120000});
  assert.equal(await page.locator("#sun-response-status").getAttribute("data-state"),"ready",await page.locator("#sun-response-status").textContent());
  const map=await jsonDownload(page,"#sun-response-save");
  const axes=comparePistonResponse(model,map,sha);
  assert.ok(workers.some(url=>url.includes("/sun_response_worker.js")),"Response map worker loaded.");
  await page.locator("#file-menu summary").click();
  await page.locator("#close-model").click();
  assert.equal(await page.locator("#data-sun-response").isDisabled(),true);
  assert.equal(await page.locator("#sun-response-save").isDisabled(),true);
  assert.deepEqual(errors,[]);
  assert.equal(sha256(await fs.readFile(fixture)),sha);
  console.log(JSON.stringify({fixture:path.basename(fixture),sha,components:map.components.map(c=>c.name),axes},null,2));
 }finally{await browser.close();}
}

if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={comparePistonResponse};
