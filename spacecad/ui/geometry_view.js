/* Standalone inspection preview: camera-space studio light, no simulation inputs. */
(function(root){
"use strict";
function createViewer(canvas,triangles,controls,groups){
  const theme=typeof module!=="undefined"&&module.exports?require("./theme.js"):root.SpaceTheme;
  const renderLib=typeof module!=="undefined"&&module.exports?require("./mesh_render.js"):root.SpaceMeshRender;
  const cleanups=[];let observer=null,disposed=false;
  function on(target,event,callback,options){target.addEventListener(event,callback,options);cleanups.push(()=>target.removeEventListener?.(event,callback,options));}
  const mesh=renderLib.prepareMesh(triangles,30,groups),renderGL=renderLib.webglRenderer(canvas,mesh);
  const ctx=renderGL?null:canvas.getContext("2d");
  canvas.setAttribute&&canvas.setAttribute("data-renderer",renderGL?"webgl":"canvas2d");
  // Screen-space trackball rotation. A normalized quaternion has no pole limits.
  const yaw=-35*Math.PI/180,pitch=25*Math.PI/180,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const base=[cy,-sy*sp,sy*cp,-sy,-cy*sp,cy*cp,0,cp,sp];
  let rotation=[0,0,0,1],zoom=1,pan=[0,0],drag=null;
  function multiply(a,b){
    const [x,y,z,w]=a,[u,v,t,s]=b;
    const q=[w*u+x*s+y*t-z*v,w*v-x*t+y*s+z*u,w*t+x*v-y*u+z*s,w*s-x*u-y*v-z*t];
    const length=Math.hypot(...q);return q.map(n=>n/length);
  }
  function turn(dx,dy,start=rotation){
    const x=dy*Math.PI/720,y=dx*Math.PI/720;
    rotation=multiply([Math.sin(x)*Math.cos(y),Math.cos(x)*Math.sin(y),Math.sin(x)*Math.sin(y),Math.cos(x)*Math.cos(y)],start);
  }
  function camera(){
    const [x,y,z,w]=rotation;
    const r=[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)];
    return base.map((_,i)=>{const row=i%3,col=Math.floor(i/3);return r[row]*base[col*3]+r[row+3]*base[col*3+1]+r[row+6]*base[col*3+2];});
  }
  function reset(){rotation=[0,0,0,1];zoom=1;pan=[0,0];controls.wire.checked=false;draw();}
  function draw(){
    if(disposed)return;
    const colors=theme.palette();
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=root.devicePixelRatio||1;
    if(w<=0||h<=0)return;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const scale=Math.min(w,h)*.8*zoom,m=camera(),cx=w*(.5+pan[0]),cy=h*(.5+pan[1]);
    if(renderGL){renderGL(new Float32Array(m),w,h,scale,controls.wire.checked,pan);return;}
    ctx.scale(dpr,dpr);
    function rotate(v){return [0,1,2].map(k=>m[k]*v[0]+m[k+3]*v[1]+m[k+6]*v[2]);}
    const faces=mesh.normalized.map((t,i)=>({points:t.map(rotate),color:mesh.styles[i].color})).sort((a,b)=>
      a.points.reduce((sum,v)=>sum+v[2],0)-b.points.reduce((sum,v)=>sum+v[2],0));
    for(const face of faces){
      const tri=face.points;
      const u=tri[1].map((v,k)=>v-tri[0][k]),v=tri[2].map((v,k)=>v-tri[0][k]);
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1;
      const light=.3+.7*Math.abs((n[0]*.3+n[1]*.4+n[2]*.866)/len);
      ctx.beginPath();tri.forEach((p,i)=>i?ctx.lineTo(cx+p[0]*scale,cy-p[1]*scale):ctx.moveTo(cx+p[0]*scale,cy-p[1]*scale));
      const shade=(face.color||[colors.meshGray,colors.meshGray,colors.meshGray]).map(x=>Math.round(255*x*light));
      ctx.closePath();ctx.fillStyle="rgb("+shade.join(",")+")";ctx.fill();
      // Close antialias cracks in the non-WebGL fallback with a matching-color seam fill.
      ctx.strokeStyle=controls.wire.checked?colors.wire:ctx.fillStyle;ctx.lineWidth=controls.wire.checked?.5:.6;ctx.stroke();
    }
  }
  on(controls.wire,"input",draw);
  on(controls.reset,"click",reset);
  on(canvas,"dblclick",reset);
  on(canvas,"pointerdown",event=>{
    if(event.button!==0&&event.button!==1)return;
    event.preventDefault();canvas.focus&&canvas.focus({preventScroll:true});
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,rotation:rotation.slice(),pan:pan.slice(),panning:event.button===1||event.shiftKey};
    canvas.setPointerCapture(event.pointerId);
  });
  on(canvas,"pointermove",event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(drag.panning)pan=[drag.pan[0]+dx/canvas.clientWidth,drag.pan[1]+dy/canvas.clientHeight];
    else turn(dx,dy,drag.rotation);
    draw();
  });
  function release(event){if(drag&&event.pointerId===drag.id)drag=null;}
  on(canvas,"pointerup",release);on(canvas,"pointercancel",release);
  on(canvas,"lostpointercapture",release);
  on(canvas,"wheel",event=>{
    event.preventDefault();
    zoom=Math.max(.05,Math.min(20,zoom*Math.exp(-Math.sign(event.deltaY)*.12)));draw();
  },{passive:false});
  on(canvas,"keydown",event=>{
    const actions={ArrowLeft:()=>turn(-20,0),ArrowRight:()=>turn(20,0),ArrowUp:()=>turn(0,-20),ArrowDown:()=>turn(0,20),
      "+":()=>{zoom=Math.min(20,zoom*1.15);},"=":()=>{zoom=Math.min(20,zoom*1.15);},"-":()=>{zoom=Math.max(.05,zoom/1.15);},Home:reset};
    if(actions[event.key]){event.preventDefault();actions[event.key]();draw();}
  });
  if(root.ResizeObserver){observer=new root.ResizeObserver(draw);observer.observe(canvas);}
  on(root,"resize",draw);on(root,"spacecad:themechange",draw);
  function dispose(){if(disposed)return;disposed=true;drag=null;for(const cleanup of cleanups)cleanup();observer?.disconnect();renderGL?.dispose?.();}
  try{draw();}catch(error){dispose();throw error;}
  return {renderer:renderGL?"webgl":"canvas2d",draw,dispose,getView:()=>({rotation:rotation.slice(),zoom,pan:pan.slice(),camera:camera()})};
}
const api={createViewer};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceGeometry=api;
})(typeof globalThis!=="undefined"?globalThis:this);
