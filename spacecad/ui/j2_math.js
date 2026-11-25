/* Cartesian central gravity + J2. Absolute epoch checkpoints, independent of UI clock.
   Eighth-order modified-midpoint extrapolation; no per-frame state accumulation.
   Earth pole: IAU 1976 precession and 106-term IAU 1980 nutation.
   Earth-fixed spin cancels for a zonal (order-zero) gravity field. */
(function(root){
'use strict';
// Numeric IAU 1980 series from NASA GMAT R2026a; see iau1980.json and THIRD_PARTY_NOTICES.md.
const TERMS=[[0,0,0,0,1,-171996,-174.2,92025,8.9],[0,0,2,-2,2,-13187,-1.6,5736,-3.1],[0,0,2,0,2,-2274,-0.2,977,-0.5],[0,0,0,0,2,2062,0.2,-895,0.5],[0,1,0,0,0,1426,-3.4,54,-0.1],[1,0,0,0,0,712,0.1,-7,0],[0,1,2,-2,2,-517,1.2,224,-0.6],[0,0,2,0,1,-386,-0.4,200,0],[1,0,2,0,2,-301,0,129,-0.1],[0,-1,2,-2,2,217,-0.5,-95,0.3],[1,0,0,-2,0,-158,0,-1,0],[0,0,2,-2,1,129,0.1,-70,0],[-1,0,2,0,2,123,0,-53,0],[1,0,0,0,1,63,0.1,-33,0],[0,0,0,2,0,63,0,-2,0],[-1,0,2,2,2,-59,0,26,0],[-1,0,0,0,1,-58,-0.1,32,0],[1,0,2,0,1,-51,0,27,0],[2,0,0,-2,0,48,0,1,0],[-2,0,2,0,1,46,0,-24,0],[0,0,2,2,2,-38,0,16,0],[2,0,2,0,2,-31,0,13,0],[2,0,0,0,0,29,0,-1,0],[1,0,2,-2,2,29,0,-12,0],[0,0,2,0,0,26,0,-1,0],[0,0,2,-2,0,-22,0,0,0],[-1,0,2,0,1,21,0,-10,0],[0,2,0,0,0,17,-0.1,0,0],[0,2,2,-2,2,-16,0.1,7,0],[-1,0,0,2,1,16,0,-8,0],[0,1,0,0,1,-15,0,9,0],[1,0,0,-2,1,-13,0,7,0],[0,-1,0,0,1,-12,0,6,0],[2,0,-2,0,0,11,0,0,0],[-1,0,2,2,1,-10,0,5,0],[1,0,2,2,2,-8,0,3,0],[0,-1,2,0,2,-7,0,3,0],[0,0,2,2,1,-7,0,3,0],[1,1,0,-2,0,-7,0,0,0],[0,1,2,0,2,7,0,-3,0],[-2,0,0,2,1,-6,0,3,0],[0,0,0,2,1,-6,0,3,0],[2,0,2,-2,2,6,0,-3,0],[1,0,0,2,0,6,0,0,0],[1,0,2,-2,1,6,0,-3,0],[0,0,0,-2,1,-5,0,3,0],[0,-1,2,-2,1,-5,0,3,0],[2,0,2,0,1,-5,0,3,0],[1,-1,0,0,0,5,0,0,0],[1,0,0,-1,0,-4,0,0,0],[0,0,0,1,0,-4,0,0,0],[0,1,0,-2,0,-4,0,0,0],[1,0,-2,0,0,4,0,0,0],[2,0,0,-2,1,4,0,-2,0],[0,1,2,-2,1,4,0,-2,0],[1,1,0,0,0,-3,0,0,0],[1,-1,0,-1,0,-3,0,0,0],[-1,-1,2,2,2,-3,0,1,0],[0,-1,2,2,2,-3,0,1,0],[1,-1,2,0,2,-3,0,1,0],[3,0,2,0,2,-3,0,1,0],[-2,0,2,0,2,-3,0,1,0],[1,0,2,0,0,3,0,0,0],[-1,0,2,4,2,-2,0,1,0],[1,0,0,0,2,-2,0,1,0],[-1,0,2,-2,1,-2,0,1,0],[0,-2,2,-2,1,-2,0,1,0],[-2,0,0,0,1,-2,0,1,0],[2,0,0,0,1,2,0,-1,0],[3,0,0,0,0,2,0,0,0],[1,1,2,0,2,2,0,-1,0],[0,0,2,1,2,2,0,-1,0],[1,0,0,2,1,-1,0,0,0],[1,0,2,2,1,-1,0,1,0],[1,1,0,-2,1,-1,0,0,0],[0,1,0,2,0,-1,0,0,0],[0,1,2,-2,0,-1,0,0,0],[0,1,-2,2,0,-1,0,0,0],[1,0,-2,2,0,-1,0,0,0],[1,0,-2,-2,0,-1,0,0,0],[1,0,2,-2,0,-1,0,0,0],[1,0,0,-4,0,-1,0,0,0],[2,0,0,-4,0,-1,0,0,0],[0,0,2,4,2,-1,0,0,0],[0,0,2,-1,2,-1,0,0,0],[-2,0,2,4,2,-1,0,1,0],[2,0,2,2,2,-1,0,0,0],[0,-1,2,0,1,-1,0,0,0],[0,0,-2,0,1,-1,0,0,0],[0,0,4,-2,2,1,0,0,0],[0,1,0,0,2,1,0,0,0],[1,1,2,-2,2,1,0,-1,0],[3,0,2,-2,2,1,0,0,0],[-2,0,2,2,2,1,0,-1,0],[-1,0,0,0,2,1,0,-1,0],[0,0,-2,2,1,1,0,0,0],[0,1,2,0,1,1,0,0,0],[-1,0,4,0,2,1,0,0,0],[2,1,0,-2,0,1,0,0,0],[2,0,0,2,0,1,0,0,0],[2,0,2,-2,1,1,0,-1,0],[2,0,-2,0,1,1,0,0,0],[1,-1,0,-2,0,1,0,0,0],[-1,0,0,1,1,1,0,0,0],[-1,-1,0,2,1,1,0,0,0],[0,1,0,1,0,1,0,0,0]];
const MU=398600.4418,R=6378.137,J2=1.08262668e-3,AS=Math.PI/(180*3600),DAY=86400;
function earthPole(seconds){
 const t=(seconds/DAY+2440587.5-2451545)/36525,rad=Math.PI/180;
 const zeta=(2306.2181*t+.30188*t*t+.017998*t*t*t)*AS,z=(2306.2181*t+1.09468*t*t+.018203*t*t*t)*AS,theta=(2004.3109*t-.42665*t*t-.041833*t*t*t)*AS;
 const args=[134.96298139*rad+(1717915922.633*t+31.310*t*t+.064*t*t*t)*AS,357.52772333*rad+(129596581.224*t-.577*t*t-.012*t*t*t)*AS,93.27191028*rad+(1739527263.137*t-13.257*t*t+.011*t*t*t)*AS,297.85036306*rad+(1602961601.328*t-6.891*t*t+.019*t*t*t)*AS,125.04452222*rad+(-6962890.539*t+7.455*t*t+.008*t*t*t)*AS];
 let dp=0,de=0;for(let i=TERMS.length-1;i>=0;i--){const a=TERMS[i],phase=a.slice(0,5).reduce((sum,v,k)=>sum+v*args[k],0);dp+=(a[5]+a[6]*t)*Math.sin(phase);de+=(a[7]+a[8]*t)*Math.cos(phase);}dp*=.0001*AS;de*=.0001*AS;
 const eps=(84381.448-46.815*t-.00059*t*t+.001813*t*t*t)*AS,e=eps+de;
 const v=[Math.sin(e)*Math.sin(dp),Math.sin(e)*Math.cos(dp)*Math.cos(eps)-Math.sin(eps)*Math.cos(e),Math.sin(e)*Math.sin(eps)*Math.cos(dp)+Math.cos(e)*Math.cos(eps)];
 const a=Math.cos(zeta),b=Math.sin(zeta),c=Math.cos(z),d=Math.sin(z),ct=Math.cos(theta),st=Math.sin(theta);
 return [(a*ct*c-b*d)*v[0]+(a*ct*d+b*c)*v[1]+a*st*v[2],(-b*ct*c-a*d)*v[0]+(-b*ct*d+a*c)*v[1]-b*st*v[2],-st*c*v[0]-st*d*v[1]+ct*v[2]];
}
function acceleration(y,pole=[0,0,1]){
 const [x,v,z]=y,r2=x*x+v*v+z*z,r=Math.sqrt(r2),s=x*pole[0]+v*pole[1]+z*pole[2],q=5*s*s/r2,k=1.5*J2*MU*R*R/(r2*r2*r),f=-MU/(r2*r);
 return [f*x+k*((q-1)*x-2*s*pole[0]),f*v+k*((q-1)*v-2*s*pole[1]),f*z+k*((q-1)*z-2*s*pole[2])];
}
function step(y,t,h,derivative){
 const table=[];
 for(let k=0;k<4;k++){
  const n=2*(k+1),dt=h/n;let prev=y.slice(),d=derivative(y,t),cur=y.map((v,i)=>v+dt*d[i]);
  for(let j=1;j<n;j++){d=derivative(cur,t+j*dt);const next=prev.map((v,i)=>v+2*dt*d[i]);prev=cur;cur=next;}
  d=derivative(cur,t+h);let row=cur.map((v,i)=>(v+prev[i]+dt*d[i])/2);
  for(let j=0;j<k;j++){const factor=(n/(2*(k-j)))**2-1,old=table[j];table[j]=row;row=row.map((v,i)=>v+(v-old[i])/factor);}
  table[k]=row;
 }
 return table[3];
}
function createPropagator(initial,epoch,period,{step_s=Math.min(600,period/80),pole=earthPole}={}){
 const epochSeconds=Date.parse(epoch)/1000,blocks=[],blockSize=1024;let count=0,last=initial.slice(),poleHour=NaN,p0,p1,minRadius=Infinity,maxSpeed=0,maxRadialSpeed=0;
 function save(y){const radius=Math.hypot(...y.slice(0,3));if(!y.every(Number.isFinite)||radius<=R)throw Error('The J2 trajectory reaches the Earth reference sphere. Increase the starting altitude.');minRadius=Math.min(minRadius,radius);maxSpeed=Math.max(maxSpeed,Math.hypot(...y.slice(3)));maxRadialSpeed=Math.max(maxRadialSpeed,Math.abs(y[0]*y[3]+y[1]*y[4]+y[2]*y[5])/radius);const block=Math.floor(count/blockSize),offset=(count%blockSize)*6;if(!blocks[block])blocks[block]=new Float64Array(blockSize*6);blocks[block].set(y,offset);count++;}save(last);
 function read(i){return Array.from(blocks[Math.floor(i/blockSize)].subarray((i%blockSize)*6,(i%blockSize)*6+6));}
 function derivative(y,t){const hour=Math.floor(t/3600);if(hour!==poleHour){poleHour=hour;p0=pole(epochSeconds+hour*3600);p1=pole(epochSeconds+(hour+1)*3600);}const f=(t-hour*3600)/3600,p=p0.map((v,i)=>v+(p1[i]-v)*f),a=acceleration(y,p);return [y[3],y[4],y[5],...a];}
 function prepare(t,budget=Infinity){if(!Number.isFinite(t)||t<0||t>366*86400)throw Error('J2 propagation time must be within 0–366 days.');const target=Math.ceil(t/step_s);let work=0;while(count<=target&&work++<budget){last=step(last,(count-1)*step_s,step_s,derivative);save(last);}return count>target;}
 function at(t){
  prepare(t);const i=Math.floor(t/step_s),u=(t-i*step_s)/step_s,a=read(i);if(u===0)return a;
  const b=read(i+1),a0=derivative(a,i*step_s),a1=derivative(b,(i+1)*step_s),y=new Array(6),h=step_s;
  // Quintic Hermite dense output uses both endpoint accelerations. Seeking never
  // inserts checkpoints or changes the integration mesh/history.
  for(let k=0;k<3;k++){const c0=a[k],c1=h*a[k+3],c2=h*h*a0[k+3]/2,D=b[k]-c0-c1-c2,E=h*b[k+3]-c1-2*c2,F=h*h*a1[k+3]-2*c2,c3=10*D-4*E+F/2,c4=-15*D+7*E-F,c5=6*D-3*E+F/2;y[k]=c0+u*(c1+u*(c2+u*(c3+u*(c4+u*c5))));y[k+3]=(c1+u*(2*c2+u*(3*c3+u*(4*c4+u*5*c5))))/h;}
  return y;
 }
 function bounds(){const acceleration=MU/(R*R)*(1+3*J2),speed=maxSpeed+acceleration*step_s/2,radialAcceleration=speed*speed/R+acceleration,lower=minRadius-maxRadialSpeed*step_s/2-radialAcceleration*step_s*step_s/8;if(lower<=R)throw Error('The trajectory is too close to Earth to certify eclipse timing at this resolution. Increase the starting altitude.');return {minimum_radius_km:lower,maximum_speed_km_s:speed,maximum_radial_speed_km_s:maxRadialSpeed+radialAcceleration*step_s/2};}
 return {at,prepare,bounds,step_s,spacing_s:step_s,checkpointCount:()=>count};
}
const api={earthPole,acceleration,step,createPropagator,TERMS};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SpaceJ2=api;
})(typeof globalThis!=='undefined'?globalThis:this);
