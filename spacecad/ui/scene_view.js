/* Local orbit plus annual Earth/Sun context, using the simulation's Sun vector.
   Fixed J2000 ecliptic rotation matches solar_math.js/JPL approximate elements.
   Seasonal reference: https://aa.usno.navy.mil/faq/seasons_orbit
   These display scales do not alter orbit, illumination or CAD calculations. */
(function(root){
"use strict";
const theme=typeof module!=="undefined"&&module.exports?require("./theme.js"):root.SpaceTheme;
const AU_KM=149597870.7,obliquity=23.43928*Math.PI/180;
function seasonContext(light){
 const v=light.sun_position_km,r=Math.hypot(...v);
 if(v.length!==3||!v.every(Number.isFinite)||!Number.isFinite(r)||r===0)throw Error("A finite nonzero Earth-to-Sun vector is required.");
 return {dated:!!light.sun_ephemeris,time_utc:light.sun_ephemeris?light.sun_ephemeris.time_utc:null,
  earth_ecliptic_au:[-v[0]/AU_KM,-(Math.cos(obliquity)*v[1]+Math.sin(obliquity)*v[2])/AU_KM,
   -(-Math.sin(obliquity)*v[1]+Math.cos(obliquity)*v[2])/AU_KM],
  distance_au:r/AU_KM,declination_deg:Math.asin(Math.max(-1,Math.min(1,v[2]/r)))*180/Math.PI};
}
function dayShape(radius,sun){
 const length=Math.hypot(...sun);
 if(!Number.isFinite(radius)||radius<0||sun.length!==3||!sun.every(Number.isFinite)||!Number.isFinite(length)||length===0)throw Error("Invalid sphere lighting geometry.");
 const z=sun[2]/length,xy=Math.hypot(sun[0],sun[1]);
 const u=xy>1e-12?[sun[0]/xy,sun[1]/xy]:[1,0],v=[-u[1],u[0]],points=[];
 for(let k=0;k<=64;k++){
  const angle=-Math.PI/2+k*Math.PI/64,x=radius*Math.cos(angle),y=radius*Math.sin(angle);
  points.push([u[0]*x+v[0]*y,u[1]*x+v[1]*y]);
 }
 for(let k=64;k>=0;k--){
  const angle=-Math.PI/2+k*Math.PI/64,x=-z*radius*Math.cos(angle),y=radius*Math.sin(angle);
  points.push([u[0]*x+v[0]*y,u[1]*x+v[1]*y]);
 }
 return {points,illuminated_fraction:(1+z)/2};
}
function draw(canvas,orbit,light,view){
 const colors=theme.palette();
 const ctx=canvas.getContext("2d"),w=canvas.clientWidth,h=canvas.clientHeight,dpr=root.devicePixelRatio||1;
 if(w<=0||h<=0)return;
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.scale(dpr,dpr);
 const range=Math.max(orbit.radius_km,light.part_radius_km)*1.2,scale=Math.min(w,h)*.34,cx=w*(.5+(view?.pan[0]||0)),cy=h*(.5+(view?.pan[1]||0));
 const yaw=-25*Math.PI/180,tilt=23*Math.PI/180;
 const m=view?.matrix||[Math.cos(yaw),-Math.sin(yaw)*Math.sin(tilt),Math.sin(yaw)*Math.cos(tilt),-Math.sin(yaw),-Math.cos(yaw)*Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt),0,Math.cos(tilt),Math.sin(tilt)];
 const rotate=v=>[0,1,2].map(k=>m[k]*v[0]+m[k+3]*v[1]+m[k+6]*v[2]);
 // Clip drawing coordinates, not camera zoom. This keeps Canvas finite even after
 // thousands of wheel events, and reversing the wheel always restores the view.
 const pixels=v=>v===0?0:Math.sign(v)*Math.exp(Math.max(-745,Math.min(Math.log(1e7),Math.log(Math.abs(v)*scale/range)+(view?.logZoom||0))));
 function project(v){
  const p=rotate(v);return [cx+pixels(p[0]),cy-pixels(p[1]),p[2]/range];
 }
 const c=orbit.orbit,i=c.inclination_deg*Math.PI/180,o=c.raan_deg*Math.PI/180,r=orbit.radius_km;
 let ellipse=null;
 if(c.j2){const p=orbit.initial_position_km,v=orbit.initial_velocity_km_s,mu=orbit.constants.earth_mu_km3_s2,cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],h=cross(p,v),hn=Math.hypot(...h),vxh=cross(v,h),ev=p.map((x,k)=>vxh[k]/mu-x/r),e=Math.hypot(...ev);if(e>1e-9&&e<1){const axis=ev.map(x=>x/e);ellipse={e,p:hn*hn/mu,axis,q:cross(h.map(x=>x/hn),axis)};}}
 const points=Array.from({length:241},(_,k)=>{
  const u=k*Math.PI*2/240,cu=Math.cos(u),su=Math.sin(u);
  if(ellipse){const radius=ellipse.p/(1+ellipse.e*cu);return project(ellipse.axis.map((x,j)=>radius*(x*cu+ellipse.q[j]*su)));}
  return project([r*(Math.cos(o)*cu-Math.sin(o)*su*Math.cos(i)),
   r*(Math.sin(o)*cu+Math.cos(o)*su*Math.cos(i)),r*su*Math.sin(i)]);
 });
 const part=project(light.part_position_km),earthRadius=pixels(orbit.constants.earth_reference_radius_km);
 const sunCamera=rotate(light.sun_position_km),sunDX=sunCamera[0],sunDY=-sunCamera[1];
 const screenLength=Math.hypot(sunDX,sunDY)||1,iconRadius=Math.min(w,h)*.43;
 const sun=[w/2+sunDX/screenLength*iconRadius,h/2+sunDY/screenLength*iconRadius];
 ctx.lineWidth=1;ctx.strokeStyle=colors.axis;
 for(let k=0;k<3;k++){
  const v=[0,0,0];v[k]=range*1.13;const p=project(v);
  ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(p[0],p[1]);ctx.stroke();
  ctx.font="10px system-ui";ctx.fillStyle=colors.muted;ctx.fillText(["X","Y","Z"][k],p[0]+3,p[1]-3);
 }
 function path(front){
  ctx.strokeStyle=light.scene.part_mode==="orbit"?(front?colors.orbit:colors.orbitBack):colors.orbitRef;ctx.lineWidth=front?2:1;
  ctx.setLineDash(front?[]:[4,4]);
  for(let k=1;k<points.length;k++){
   const a=points[k-1],b=points[k];if(((a[2]+b[2])/2>=0)!==front)continue;
   ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
  }
  ctx.setLineDash([]);
 }
 path(false);
 ctx.strokeStyle=light.earth_blocks_sun_center?colors.rayBlocked:colors.ray;ctx.setLineDash([4,5]);
 ctx.beginPath();ctx.moveTo(sun[0],sun[1]);ctx.lineTo(part[0],part[1]);ctx.stroke();ctx.setLineDash([]);
 const gradient=ctx.createRadialGradient(cx+sunDX/screenLength*earthRadius*.4,cy+sunDY/screenLength*earthRadius*.4,0,cx,cy,Math.max(earthRadius,.001));
 gradient.addColorStop(0,colors.earth0);gradient.addColorStop(.8,colors.earth1);gradient.addColorStop(1,colors.earth2);
 ctx.fillStyle="#061424";ctx.beginPath();ctx.arc(cx,cy,earthRadius,0,2*Math.PI);ctx.fill();
 // Terminator on a sphere, including the Sun's depth relative to this camera.
 const day=dayShape(earthRadius,[sunDX,sunDY,sunCamera[2]]);
 ctx.fillStyle=gradient;ctx.beginPath();day.points.forEach((p,i)=>i?ctx.lineTo(cx+p[0],cy+p[1]):ctx.moveTo(cx+p[0],cy+p[1]));ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.arc(cx,cy,earthRadius,0,2*Math.PI);
 ctx.strokeStyle=colors.earthEdge;ctx.stroke();path(true);
 const behind=part[2]<0&&Math.hypot(part[0]-cx,part[1]-cy)<earthRadius;
 ctx.beginPath();ctx.arc(part[0],part[1],5,0,2*Math.PI);ctx.fillStyle=behind?colors.canvas:colors.part;ctx.fill();
 ctx.strokeStyle=colors.part;ctx.lineWidth=1.5;ctx.stroke();
 ctx.font="10px system-ui";ctx.fillStyle=colors.part;ctx.fillText("Part",Math.max(5,Math.min(w-35,part[0]+8)),part[1]-7);
 ctx.strokeStyle=colors.sun;ctx.fillStyle=colors.sun;ctx.lineWidth=1;
 for(let a=0;a<8;a++){const u=a*Math.PI/4;ctx.beginPath();ctx.moveTo(sun[0]+Math.cos(u)*12,sun[1]+Math.sin(u)*12);ctx.lineTo(sun[0]+Math.cos(u)*16,sun[1]+Math.sin(u)*16);ctx.stroke();}
 const sunGradient=ctx.createRadialGradient(sun[0]-2,sun[1]-2,0,sun[0],sun[1],8);
 sunGradient.addColorStop(0,"#fff5bb");sunGradient.addColorStop(.65,"#ffd34e");sunGradient.addColorStop(1,"#ee941b");
 ctx.fillStyle=sunGradient;ctx.beginPath();ctx.arc(sun[0],sun[1],8,0,2*Math.PI);ctx.fill();
 ctx.fillStyle=colors.sun;
 ctx.fillText("Sun*",Math.max(5,Math.min(w-35,sun[0]-12)),sun[1]>h-50?sun[1]-22:sun[1]+30);
 ctx.fillStyle=colors.earthText;ctx.textAlign="center";ctx.fillText("EARTH",cx,cy+4);ctx.textAlign="start";
 ctx.fillStyle=colors.muted;ctx.fillText("* Sun direction cue; distance not to scale",10,h-12);
}
function drawSeason(canvas,light){
 const width=canvas.clientWidth,height=canvas.clientHeight,dpr=root.devicePixelRatio||1;if(width<=0||height<=0)return;
 const zoom=Math.max(1,Math.min(width/520,height/225,3)),w=width/zoom,h=height/zoom;
 const ctx=canvas.getContext("2d"),colors=theme.palette(),state=seasonContext(light);
 canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.scale(dpr*zoom,dpr*zoom);
 const cx=w*.255,cy=h*.50,r=Math.min(w*.155,h*.26),right=w*.54;
 ctx.font="11px system-ui";ctx.fillStyle=colors.text;ctx.fillText("Earth–Sun annual context",12,19);
 ctx.font="9px system-ui";ctx.strokeStyle=colors.axis;ctx.lineWidth=1;ctx.setLineDash([3,4]);
 ctx.beginPath();ctx.arc(cx,cy,r,0,2*Math.PI);ctx.stroke();ctx.setLineDash([]);
 if(state.dated){
  ctx.fillStyle=colors.muted;ctx.textAlign="right";ctx.fillText("Dec",cx-10,cy-r-10);ctx.textAlign="center";ctx.fillText("Jun",cx,cy+r+16);
  ctx.textAlign="right";ctx.fillText("Mar",cx-r-8,cy+3);ctx.textAlign="left";ctx.fillText("Sep",cx+r+8,cy+3);ctx.textAlign="start";
 }
 const e=state.earth_ecliptic_au,ex=cx+r*e[0]/state.distance_au,ey=cy-r*e[1]/state.distance_au;
 ctx.strokeStyle=colors.sun;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(ex,ey);ctx.stroke();
 ctx.fillStyle=colors.sun;ctx.beginPath();ctx.arc(cx,cy,7,0,2*Math.PI);ctx.fill();
 ctx.fillStyle=colors.text;ctx.textAlign="center";ctx.fillText("Sun",cx,cy+19);ctx.textAlign="start";
 ctx.fillStyle=colors.earth0;ctx.beginPath();ctx.arc(ex,ey,6,0,2*Math.PI);ctx.fill();ctx.strokeStyle=colors.earthEdge;ctx.stroke();
 // Fixed north-axis projection onto the orbital plane, exaggerated for legibility.
 ctx.strokeStyle=colors.text;ctx.beginPath();ctx.moveTo(ex,ey+10);ctx.lineTo(ex,ey-17);ctx.lineTo(ex-3,ey-13);ctx.moveTo(ex,ey-17);ctx.lineTo(ex+3,ey-13);ctx.stroke();
 ctx.fillStyle=colors.text;ctx.fillText("N",ex+5,ey-13);
 ctx.font="11px system-ui";ctx.fillText(state.dated?state.time_utc.slice(0,10)+" UTC":"Manual Sun placement",right,43);
 ctx.font="10px system-ui";ctx.fillStyle=colors.muted;
 ctx.fillText("Earth–Sun: "+state.distance_au.toFixed(6)+" AU",right,65);
 ctx.fillText("Sun latitude: "+Math.abs(state.declination_deg).toFixed(2)+"° "+(state.declination_deg<0?"S":"N"),right,84);
 ctx.fillText("Earth axial tilt: 23.44°",right,103);
 ctx.fillText(state.dated?(Math.abs(state.declination_deg)<.1?"Sun near Earth's equator":state.declination_deg>0?"North tilted toward Sun":"South tilted toward Sun"):"Hypothetical · not seasonal date",right,122);
 ctx.font="9px system-ui";
 if(state.dated)ctx.fillText("Mar/Sep: equinox · Jun/Dec: solstice",right,143);
 ctx.fillText("Orbit plane · N projected · schematic scale",12,h-7);
}
const api={draw,drawSeason,seasonContext,dayShape};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceSceneView=api;
})(typeof globalThis!=="undefined"?globalThis:this);
