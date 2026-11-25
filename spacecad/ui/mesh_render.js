/* Display mesh preparation and depth-tested rendering. Source triangles are never edited. */
(function(root){
"use strict";
const theme=typeof module!=="undefined"&&module.exports?require("./theme.js"):root.SpaceTheme;
const dot=(a,b)=>a.reduce((sum,v,k)=>sum+v*b[k],0);
const unit=a=>{const n=Math.hypot(...a)||1;return a.map(v=>v/n);};
function triangleStyles(count,groups){
 if(groups===undefined)return Array.from({length:count},()=>({group:0,color:null}));
 if(!Array.isArray(groups))throw Error("Invalid component display groups.");
 const styles=[];
 groups.forEach((g,group)=>{
  const color=g.color_rgb;
  if(!Number.isInteger(g.triangle_count)||g.triangle_count<=0||styles.length+g.triangle_count>count||
     (color!=null&&(!Array.isArray(color)||color.length!==3||!color.every(x=>Number.isFinite(x)&&x>=0&&x<=1))))
   throw Error("Invalid component triangle count or RGB color.");
  for(let i=0;i<g.triangle_count;i++)styles.push({group,color:color?color.slice():null});
 });
 if(styles.length!==count)throw Error("Component groups do not cover the full mesh.");
 return styles;
}
function prepareMesh(triangles,creaseDegrees=30,groups){
 const styles=triangleStyles(triangles.length,groups);
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const tri of triangles)for(const v of tri)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k]);}
 const center=lo.map((v,k)=>(v+hi[k])/2),extent=Math.max(...hi.map((v,k)=>v-lo[k]))||1;
 const normalized=triangles.map(tri=>tri.map(v=>v.map((x,k)=>(x-center[k])/extent)));
 const crosses=normalized.map(tri=>{
  const a=tri[1].map((x,k)=>x-tri[0][k]),b=tri[2].map((x,k)=>x-tri[0][k]);
  return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 }),faceNormals=crosses.map(unit),neighbors=new Map();
 const key=(v,i)=>styles[i].group+":"+v.map(x=>Math.round(x*1e8)).join(",");
 normalized.forEach((tri,i)=>tri.forEach(v=>{
  const k=key(v,i);if(!neighbors.has(k))neighbors.set(k,new Set());neighbors.get(k).add(i);
 }));
 const cosine=Math.cos(creaseDegrees*Math.PI/180),positions=[],smoothNormals=[],flatNormals=[],edges=[],colors=[];
 normalized.forEach((tri,i)=>tri.forEach((v,j)=>{
  const sum=[0,0,0];
  for(const other of neighbors.get(key(v,i)))if(dot(faceNormals[i],faceNormals[other])>=cosine-1e-10)
   for(let k=0;k<3;k++)sum[k]+=crosses[other][k];
  positions.push(...v);smoothNormals.push(...unit(sum));flatNormals.push(...faceNormals[i]);
  colors.push(...(styles[i].color||[0,0,0]),styles[i].color?1:0);
  edges.push(...v,...tri[(j+1)%3]);
 }));
 return {normalized,faceNormals,styles,colors:new Float32Array(colors),positions:new Float32Array(positions),
  smoothNormals:new Float32Array(smoothNormals),flatNormals:new Float32Array(flatNormals),edges:new Float32Array(edges)};
}
function webglRenderer(canvas,mesh){
 const gl=canvas.getContext("webgl",{antialias:true,alpha:false,depth:true});
 if(!gl||typeof gl.createShader!=="function")return null;
 function shader(type,source){
  const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  return s;
 }
 const vertex=shader(gl.VERTEX_SHADER,
  "attribute vec3 position;attribute vec3 normal;attribute vec4 color;uniform mat3 camera;uniform vec2 scale;uniform vec2 offset;"+
  "varying vec3 cameraNormal;varying vec4 baseColor;void main(){vec3 p=camera*position;"+
  "gl_Position=vec4(p.x*scale.x+offset.x,p.y*scale.y+offset.y,-p.z,1.0);cameraNormal=camera*normal;baseColor=color;}");
 const fragment=shader(gl.FRAGMENT_SHADER,
  "precision mediump float;varying vec3 cameraNormal;varying vec4 baseColor;uniform float lines;uniform float materialGray;uniform float wireGray;"+
  "void main(){if(lines>0.5){gl_FragColor=vec4(vec3(wireGray),1.0);return;}"+
  "float amount=0.3+0.7*abs(dot(normalize(cameraNormal),normalize(vec3(0.3,0.4,0.866))));"+
  "gl_FragColor=vec4(mix(vec3(materialGray),baseColor.rgb,baseColor.a)*amount,1.0);}");
 const program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 function buffer(data){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;}
 const vertices=buffer(mesh.positions),smooth=buffer(mesh.smoothNormals),flat=buffer(mesh.flatNormals),edges=buffer(mesh.edges),colorBuffer=buffer(mesh.colors);
 const position=gl.getAttribLocation(program,"position"),normal=gl.getAttribLocation(program,"normal"),color=gl.getAttribLocation(program,"color");
 const uniforms={};for(const name of ["camera","scale","offset","lines","materialGray","wireGray"])uniforms[name]=gl.getUniformLocation(program,name);
 function attribute(location,b,size=3){gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,0,0);}
 const render=function(camera,width,height,scale,wire,pan=[0,0]){
  const colors=theme.palette();
  gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(...colors.canvasRgb,1);
  gl.clearDepth(1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);gl.uniformMatrix3fv(uniforms.camera,false,camera);
  gl.uniform2f(uniforms.scale,2*scale/width,2*scale/height);
  gl.uniform2f(uniforms.offset,2*pan[0],-2*pan[1]);
  gl.uniform1f(uniforms.materialGray,colors.meshGray);gl.uniform1f(uniforms.wireGray,colors.wireGray);
  gl.uniform1f(uniforms.lines,0);attribute(position,vertices);attribute(normal,wire?flat:smooth);attribute(color,colorBuffer,4);
  if(wire){gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);}
  gl.drawArrays(gl.TRIANGLES,0,mesh.positions.length/3);gl.disable(gl.POLYGON_OFFSET_FILL);
  if(wire){
   gl.uniform1f(uniforms.lines,1);attribute(position,edges);gl.disableVertexAttribArray(normal);gl.vertexAttrib3f(normal,0,0,1);
   gl.disableVertexAttribArray(color);
   gl.drawArrays(gl.LINES,0,mesh.edges.length/3);
  }
 };
 render.setColors=data=>{if(!(data instanceof Float32Array)||data.length!==mesh.colors.length)throw Error("Display colors do not cover the mesh.");gl.bindBuffer(gl.ARRAY_BUFFER,colorBuffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW||gl.STATIC_DRAW);};
 render.dispose=()=>{for(const b of [vertices,smooth,flat,edges,colorBuffer])gl.deleteBuffer?.(b);gl.deleteProgram?.(program);gl.deleteShader?.(vertex);gl.deleteShader?.(fragment);};
 return render;
}
const api={prepareMesh,webglRenderer,triangleStyles};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceMeshRender=api;
})(typeof globalThis!=="undefined"?globalThis:this);
