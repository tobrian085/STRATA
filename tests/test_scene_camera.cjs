const assert=require('node:assert/strict');
const {createController}=require('../spacecad/ui/scene_camera.js'),{draw}=require('../spacecad/ui/scene_view.js');
const O=require('../spacecad/ui/orbit_math.js'),S=require('../spacecad/ui/solar_math.js');
class Element{
 constructor(){this.handlers={};this.clientWidth=600;this.clientHeight=500;}
 addEventListener(t,f){this.handlers[t]=f;}removeEventListener(t){delete this.handlers[t];}
 fire(t,e={}){this.handlers[t]?.({button:0,pointerId:1,clientX:0,clientY:0,preventDefault(){},...e});}setPointerCapture(){}focus(){}
}
const canvas=new Element(),reset=new Element();let renders=0;
const camera=createController(canvas,reset,()=>renders++),base=camera.getView();
const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
function drag(dx,dy,id=1){canvas.fire('pointerdown',{pointerId:id});canvas.fire('pointermove',{pointerId:id,clientX:dx,clientY:dy});canvas.fire('pointerup',{pointerId:id});}
drag(720,0);camera.getView().matrix.forEach((v,k)=>near(v,base.matrix[k]));
reset.fire('click');drag(0,720);camera.getView().matrix.forEach((v,k)=>near(v,base.matrix[k]));
reset.fire('click');drag(100,0);const turned=camera.getView();assert.notDeepEqual(turned.matrix,base.matrix);drag(-100,0);camera.getView().matrix.forEach((v,k)=>near(v,base.matrix[k]));
for(let k=0;k<5000;k++){
 drag(Math.sin(k)*370,Math.cos(k)*510);
 const {rotation,matrix:m}=camera.getView();near(Math.hypot(...rotation),1);
 for(let j=0;j<3;j++)for(let i=0;i<3;i++)near([0,1,2].reduce((n,k)=>n+m[j*3+k]*m[i*3+k],0),j===i?1:0);
}
canvas.fire('pointerdown');canvas.fire('pointermove',{pointerId:2,clientX:99,clientY:99});const before=camera.getView();canvas.fire('pointercancel');canvas.fire('pointermove',{clientX:20,clientY:20});assert.deepEqual(camera.getView(),before);
canvas.fire('pointerdown',{button:1});canvas.fire('pointermove',{clientX:60,clientY:50});canvas.fire('pointerup');near(camera.getView().pan[0],.1);near(camera.getView().pan[1],.1);
reset.fire('click');
for(let k=0;k<10000;k++)canvas.fire('wheel',{deltaY:-1});near(camera.getView().logZoom,1200,1e-8);
const orbit=O.circularOrbit({altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z'});
const light=S.solarScene(orbit,{part_mode:'orbit',part_position_km:[7000,0,0],sun:{right_ascension_deg:45,declination_deg:15,distance_au:1}}),physical=JSON.stringify([orbit,light]);
const finite=(...v)=>assert.ok(v.every(Number.isFinite));
const ctx={scale:finite,closePath(){},beginPath(){},moveTo:finite,lineTo:finite,stroke(){},arc:finite,fill(){},setLineDash(){},fillText:(t,...v)=>finite(...v),createRadialGradient:(...v)=>{finite(...v);return {addColorStop(){}};}};
canvas.getContext=()=>ctx;draw(canvas,orbit,light,camera.getView());
for(let k=0;k<20000;k++)canvas.fire('wheel',{deltaY:1});near(camera.getView().logZoom,-1200,1e-8);draw(canvas,orbit,light,camera.getView());
for(let k=0;k<10000;k++)canvas.fire('wheel',{deltaY:-1});near(camera.getView().logZoom,0,1e-8);
canvas.fire('keydown',{key:'ArrowUp'});canvas.fire('keydown',{key:'+'});assert.ok(camera.getView().logZoom>0);canvas.fire('keydown',{key:'Home'});assert.deepEqual(camera.getView(),base);
assert.equal(JSON.stringify([orbit,light]),physical,'View controls cannot change orbit/state/illumination data');assert.ok(renders>40000);
camera.dispose();assert.deepEqual(Object.keys(canvas.handlers),[]);assert.deepEqual(Object.keys(reset.handlers),[]);
console.log('Environment camera: unrestricted 360-degree turns, 5,000 mixed rotations, orthonormality, inverse drags, pointer cancellation, pan, 40,000 unbounded zoom steps, finite extreme rendering, reset/keyboard and physical-source preservation passed.');
