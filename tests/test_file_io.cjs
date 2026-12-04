const assert=require('node:assert/strict');
const files=require('../spacecad/ui/file_io.js');
const model={schema_version:1,units:'m',source:{name:'part.SLDPRT',sha256:'123'},import_warnings:['<script>bad</script>'],components:[{
 id:'a',name:'<img src=x>',material:{name:null},surface:{solar_absorptance:null,infrared_emittance:null},
 appearance:{color_rgb:[1,0,0],source:'test'},triangles:[[[0,0,0],[1,0,0],[0,1,0]]]}]};
const copy=v=>JSON.parse(JSON.stringify(v));
const original=JSON.stringify(model),g=files.geometry(model);
assert.throws(()=>files.validateModel({...model,import_warnings:'not a list'}));
assert.throws(()=>files.validateModel({...model,components:[{...model.components[0],material:'not a record'}]}));
assert.deepEqual(g.dimensions_mm,[1000,1000,0]);assert.deepEqual(g.groups[0].color_rgb,[1,0,0]);assert.equal(JSON.stringify(model),original);
for(const change of [m=>m.units='mm',m=>m.components.push(copy(m.components[0])),m=>m.components[0].appearance.color_rgb=[2,0,0],m=>m.components[0].triangles[0][0][0]=NaN,m=>m.components[0].triangles[0][1]=[0,0,0],m=>m.components[0].triangles=Array(250001).fill(m.components[0].triangles[0])]){
 const invalid=copy(model);change(invalid);assert.throws(()=>files.validateModel(invalid));
}
const setup={kind:'circular-earth-orbit',schema_version:1},project=files.project(model,null,setup);
assert.equal(project.format,'strata-project');assert.equal(files.decodeJson({...copy(project),format:'spacecad-project'}).kind,'project');assert.equal(files.decodeJson(copy(project)).kind,'project');assert.deepEqual(files.decodeJson(copy(project)).model,model);
assert.equal(files.decodeJson(model).kind,'model');assert.equal(files.decodeJson(setup).kind,'setup');
assert.throws(()=>files.decodeJson({...project,version:2}));
const html=files.reportHtml(model,null);assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<script>'));
const qualityHtml=files.reportHtml(model,{mesh:{saved_triangle_count:97,omitted_repeated_vertex_triangles:96,boundary_edges:16,nonmanifold_edges:0}});
assert.ok(qualityHtml.includes('Zero-area repeated-vertex triangles omitted</th><td>96'));
assert.ok(qualityHtml.includes('Open boundary edges</th><td>16'));
assert.ok(qualityHtml.includes('Nonmanifold edges</th><td>0'));
async function run(){
 const decoded=await files.readFile({name:'p.json',size:10,text:async()=> '\uFEFF'+JSON.stringify(project)});assert.equal(decoded.kind,'project');
 let calls=0;
 const file={name:'Piston.SLDASM',size:346996};
 const result=await files.readFile(file,async(url,options)=>{calls++;assert.equal(url,'/api/import');assert.equal(options.body,file);assert.equal(options.method,'POST');return {ok:true,status:200,json:async()=>({model,inspection:{status:'test'}})};});
 assert.equal(calls,1);assert.equal(result.model,model);
 await assert.rejects(()=>files.readFile({...file,size:files.MAX_BYTES+1}));
 await assert.rejects(()=>files.readFile({name:'part.exe',size:2}));
 await assert.rejects(()=>files.readFile(file,async()=>({status:501})),/launcher/);
 await assert.rejects(()=>files.readFile(file,async()=>({status:422,ok:false,json:async()=>({error:'CRC mismatch'})})),/CRC mismatch/);
 assert.equal(JSON.stringify(model),original);
 console.log('File exchange: model/project round trip, units/colors/materials, bounded geometry, malformed input, safe report text, native-local import routing and error preservation passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
