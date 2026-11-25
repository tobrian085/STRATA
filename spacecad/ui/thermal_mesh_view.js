/* Separate simulated geometry. Never modifies the neutral inspection viewer. */
(function(root){
"use strict";
function color(temp){
 const f=Math.max(0,Math.min(1,(temp-173.15)/300));
 const stops=[[22/255,51/255,230/255],[0,187/255,221/255],[68/255,204/255,68/255],[1,204/255,34/255],[230/255,34/255,17/255]],i=Math.min(3,Math.floor(f*4)),t=f*4-i;
 return stops[i].map((v,k)=>v+(stops[i+1][k]-v)*t);
}
function createViewer(canvas,reset,model){
 const groups=model.components.map(c=>({triangle_count:c.triangles.length,color_rgb:[.5,.5,.5]}));
 const triangles=model.components.flatMap(c=>c.triangles),mesh=root.SpaceMeshRender.prepareMesh(triangles,30,groups),glRender=root.SpaceMeshRender.webglRenderer(canvas,mesh),ctx=glRender?null:canvas.getContext('2d');
 let disposed=false;const camera=root.SpaceSceneCamera.createController(canvas,reset,draw);
 canvas.dataset.renderer=glRender?'webgl':'canvas2d';
 const observer=root.ResizeObserver?new root.ResizeObserver(draw):null;observer?.observe(canvas);
 function draw(){
  if(disposed)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(w<=0||h<=0)return;
  const ratio=root.devicePixelRatio||1;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  const view=camera.getView(),scale=Math.min(w,h)*.8*Math.exp(Math.max(-100,Math.min(10,view.logZoom))),m=view.matrix;
  if(glRender){glRender(new Float32Array(m),w,h,scale,false,view.pan);return;}
  ctx.scale(ratio,ratio);const rotate=v=>[0,1,2].map(k=>m[k]*v[0]+m[k+3]*v[1]+m[k+6]*v[2]);
  const faces=mesh.normalized.map((t,i)=>({points:t.map(rotate),color:mesh.styles[i].color||[.5,.5,.5]})).sort((a,b)=>a.points.reduce((n,v)=>n+v[2],0)-b.points.reduce((n,v)=>n+v[2],0));
  for(const f of faces){ctx.beginPath();f.points.forEach((p,i)=>{const x=w*(.5+view.pan[0])+p[0]*scale,y=h*(.5+view.pan[1])-p[1]*scale;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();ctx.fillStyle='rgb('+f.color.map(v=>Math.round(v*255)).join(',')+')';ctx.fill();}
 }
 function setTemperatures(values){
  const colors=model.components.map((c,i)=>values?.[i]?color(values[i].temperature_k):[.5,.5,.5]);
  mesh.styles.forEach((style,i)=>{const rgb=colors[style.group];style.color=rgb;for(let vertex=0;vertex<3;vertex++)mesh.colors.set([...rgb,1],(i*3+vertex)*4);});glRender?.setColors(mesh.colors);draw();
 }
 function dispose(){disposed=true;observer?.disconnect();camera.dispose();glRender?.dispose();}
 return {draw,setTemperatures,dispose,getView:camera.getView};
}
const api={color,createViewer};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceThermalMesh=api;
})(typeof globalThis!=="undefined"?globalThis:this);
