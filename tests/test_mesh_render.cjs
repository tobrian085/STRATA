const assert=require("node:assert/strict");
const {prepareMesh,webglRenderer}=require("../spacecad/ui/mesh_render.js");
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" != "+b);
const plate=[[[0,0,0],[1,0,0],[0,1,0]],[[0,1,0],[1,0,0],[1,1,0]]];
const before=JSON.stringify(plate),mesh=prepareMesh(plate);
assert.equal(JSON.stringify(plate),before);
assert.equal(mesh.positions.length,18);
assert.equal(mesh.edges.length,36);
for(let i=0;i<mesh.smoothNormals.length;i+=3){
 near(mesh.smoothNormals[i],0);near(mesh.smoothNormals[i+1],0);near(mesh.smoothNormals[i+2],1);
}
const angle=20*Math.PI/180;
const gentle=prepareMesh([plate[0],[[1,0,0],[0,0,0],[0,-Math.cos(angle),Math.sin(angle)]]]);
near(gentle.smoothNormals[1],Math.sin(angle/2));
near(gentle.smoothNormals[2],Math.cos(angle/2));
const sharp=prepareMesh([plate[0],[[1,0,0],[0,0,0],[0,0,1]]]);
near(sharp.smoothNormals[1],0);near(sharp.smoothNormals[2],1);
near(sharp.smoothNormals[10],1);near(sharp.smoothNormals[11],0);
const calls=[],gl={};
["VERTEX_SHADER","FRAGMENT_SHADER","COMPILE_STATUS","LINK_STATUS","ARRAY_BUFFER","STATIC_DRAW",
 "FLOAT","DEPTH_TEST","LEQUAL","POLYGON_OFFSET_FILL","TRIANGLES","LINES","COLOR_BUFFER_BIT","DEPTH_BUFFER_BIT"]
 .forEach((key,i)=>gl[key]=1<<i);
for(const key of ["createShader","createProgram","createBuffer"])gl[key]=()=>({});
for(const key of ["getShaderParameter","getProgramParameter"])gl[key]=()=>true;
gl.getAttribLocation=(program,key)=>({position:0,normal:1,color:2}[key]);gl.getUniformLocation=(program,key)=>key;
for(const key of ["shaderSource","compileShader","attachShader","linkProgram","bindBuffer","bufferData","enableVertexAttribArray",
 "vertexAttribPointer","viewport","clearColor","clearDepth","enable","depthFunc","clear","useProgram","uniformMatrix3fv",
 "uniform2f","uniform3fv","uniform1f","polygonOffset","drawArrays","disable","disableVertexAttribArray","vertexAttrib3f"])
 gl[key]=(...args)=>calls.push([key,...args]);
const render=webglRenderer({getContext:()=>gl,width:400,height:300},mesh);
render(new Float32Array([1,0,0,0,1,0,0,0,1]),400,300,200,false);
assert.ok(calls.some(c=>c[0]==="enable"&&c[1]===gl.DEPTH_TEST));
assert.ok(calls.some(c=>c[0]==="clear"&&(c[1]&gl.DEPTH_BUFFER_BIT)));
assert.equal(calls.filter(c=>c[0]==="drawArrays"&&c[1]===gl.LINES).length,0);
render(new Float32Array([1,0,0,0,1,0,0,0,1]),400,300,200,true);
assert.equal(calls.filter(c=>c[0]==="drawArrays"&&c[1]===gl.LINES).length,1);
assert.ok(calls.some(c=>c[0]==="polygonOffset"));
const groups=[{triangle_count:1,color_rgb:[1,0,0]},{triangle_count:1,color_rgb:[0,1,0]}];
const colored=prepareMesh([plate[0],[[1,0,0],[0,0,0],[0,-Math.cos(angle),Math.sin(angle)]]],30,groups);
near(colored.smoothNormals[1],0);near(colored.smoothNormals[2],1); // No normal blending across components.
assert.deepEqual([...colored.colors.slice(0,4)],[1,0,0,1]);
assert.deepEqual([...colored.colors.slice(12,16)],[0,1,0,1]);
assert.deepEqual([...mesh.colors.slice(0,4)],[0,0,0,0],'Unassigned meshes use theme gray');
for(const invalid of [[],[{triangle_count:3,color_rgb:[1,0,0]}],[{triangle_count:2,color_rgb:[NaN,0,0]}]])
 assert.throws(()=>prepareMesh(plate,30,invalid));
assert.equal(JSON.stringify(groups),'[{"triangle_count":1,"color_rgb":[1,0,0]},{"triangle_count":1,"color_rgb":[0,1,0]}]');
assert.ok(calls.some(c=>c[0]==='vertexAttribPointer'&&c[1]===2&&c[2]===4),'GPU receives per-vertex RGBA');
assert.ok(calls.some(c=>c[0]==='disableVertexAttribArray'&&c[1]===2),'Wire edges cannot read past the face color buffer');
console.log("Display mesh: coplanar continuity, gentle smoothing, sharp creases, source preservation, depth testing and optional wireframe passed.");
