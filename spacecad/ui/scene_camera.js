/* Display-only camera: never receives an orbit, clock, or physical input. */
(function(root){
"use strict";
function createController(canvas,resetButton,redraw){
 const cleanups=[];let rotation=[0,0,0,1],logZoom=0,pan=[0,0],drag=null;
 const yaw=-25*Math.PI/180,tilt=23*Math.PI/180,cy=Math.cos(yaw),sy=Math.sin(yaw),ct=Math.cos(tilt),st=Math.sin(tilt);
 const base=[cy,-sy*st,sy*ct,-sy,-cy*st,cy*ct,0,ct,st];
 function on(el,type,fn,options){el.addEventListener(type,fn,options);cleanups.push(()=>el.removeEventListener?.(type,fn,options));}
 function multiply(a,b){
  const [x,y,z,w]=a,[u,v,t,s]=b,q=[w*u+x*s+y*t-z*v,w*v-x*t+y*s+z*u,w*t+x*v-y*u+z*s,w*s-x*u-y*v-z*t];
  return q.map(v=>v/Math.hypot(...q));
 }
 function turn(dx,dy,start=rotation){
  const x=dy*Math.PI/720,y=dx*Math.PI/720;
  rotation=multiply([Math.sin(x)*Math.cos(y),Math.cos(x)*Math.sin(y),Math.sin(x)*Math.sin(y),Math.cos(x)*Math.cos(y)],start);
 }
 function getView(){
  const [x,y,z,w]=rotation,r=[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)];
  const matrix=base.map((_,i)=>{const row=i%3,col=Math.floor(i/3);return r[row]*base[col*3]+r[row+3]*base[col*3+1]+r[row+6]*base[col*3+2];});
  return {rotation:rotation.slice(),logZoom,pan:pan.slice(),matrix};
 }
 function reset(){rotation=[0,0,0,1];logZoom=0;pan=[0,0];drag=null;redraw();}
 on(resetButton,"click",reset);on(canvas,"dblclick",reset);
 on(canvas,"pointerdown",e=>{
  if(e.button!==0&&e.button!==1)return;e.preventDefault();canvas.focus?.({preventScroll:true});
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,rotation:rotation.slice(),pan:pan.slice(),panning:e.button===1||e.shiftKey};canvas.setPointerCapture?.(e.pointerId);
 });
 on(canvas,"pointermove",e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(drag.panning)pan=[drag.pan[0]+dx/Math.max(1,canvas.clientWidth),drag.pan[1]+dy/Math.max(1,canvas.clientHeight)];else turn(dx,dy,drag.rotation);
  redraw();
 });
 for(const name of ["pointerup","pointercancel","lostpointercapture"])on(canvas,name,e=>{if(drag?.id===e.pointerId)drag=null;});
 on(canvas,"wheel",e=>{
  e.preventDefault();if(!Number.isFinite(e.deltaY))return;
  // Logarithmic accumulation has no application zoom stops and can always reverse.
  logZoom-=Math.sign(e.deltaY)*.12;redraw();
 },{passive:false});
 on(canvas,"keydown",e=>{
  const actions={ArrowLeft:()=>turn(-20,0),ArrowRight:()=>turn(20,0),ArrowUp:()=>turn(0,-20),ArrowDown:()=>turn(0,20),
   "+":()=>{logZoom+=.14;},"=":()=>{logZoom+=.14;},"-":()=>{logZoom-=.14;},Home:reset};
  if(actions[e.key]){e.preventDefault();actions[e.key]();redraw();}
 });
 return {getView,reset,dispose(){drag=null;for(const fn of cleanups)fn();}};
}
const api={createController};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceSceneCamera=api;
})(typeof globalThis!=="undefined"?globalThis:this);
