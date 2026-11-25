const assert=require("node:assert/strict");
const events={};globalThis.addEventListener=(name,cb)=>events[name]=cb;
const {createViewer}=require("../spacecad/ui/geometry_view.js"),theme=require('../spacecad/ui/theme.js');
function control(){const events={};return {checked:false,addEventListener:(t,f)=>events[t]=f,fire:t=>events[t]()};}
const pointer={},paint=[];
const ctx={scale(){},beginPath(){},closePath(){},moveTo(...v){assert.ok(v.every(Number.isFinite));},lineTo(...v){assert.ok(v.every(Number.isFinite));},fill(){paint.push(this.fillStyle);},stroke(){}};
const canvas={clientWidth:400,clientHeight:300,getContext:()=>ctx,addEventListener:(t,f)=>pointer[t]=f,setPointerCapture(){},focus(){}};
const controls={wire:control(),reset:control()},triangles=[[[0,0,0],[1,0,0],[0,1,0]]],source=JSON.stringify(triangles);
const viewer=createViewer(canvas,triangles,controls),initial=viewer.getView(),neutral=ctx.fillStyle;
const near=(a,b,epsilon=1e-10)=>assert.ok(Math.abs(a-b)<epsilon,a+' != '+b);
function down(x=0,y=0,button=0,shiftKey=false){pointer.pointerdown({pointerId:1,clientX:x,clientY:y,button,shiftKey,preventDefault(){}});}
function move(x,y){pointer.pointermove({pointerId:1,clientX:x,clientY:y});}
function up(){pointer.pointerup({pointerId:1});}
function drag(dx,dy,button=0,shift=false){down(0,0,button,shift);move(dx,dy);up();}
function orthogonal(){const v=viewer.getView();near(Math.hypot(...v.rotation),1);const m=v.camera;for(let i=0;i<3;i++)for(let j=0;j<3;j++)near(m.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*m[j*3+k],0),i===j?1:0);}
// Repeated pole crossings must keep rotating: no +/-85 degree stop or jumps.
down();move(0,170);const before=viewer.getView().camera;move(0,172);const after=viewer.getView().camera;
assert.notDeepEqual(before,after);assert.ok(Math.max(...after.map((x,i)=>Math.abs(x-before[i])))<.02);
move(0,1440);up();viewer.getView().camera.forEach((x,i)=>near(x,initial.camera[i]));
controls.reset.fire('click');drag(80,0);const right=viewer.getView().camera;assert.notDeepEqual(right,initial.camera);
drag(-80,0);viewer.getView().camera.forEach((x,i)=>near(x,initial.camera[i]));
for(let i=0;i<5000;i++){drag(Math.sin(i)*37,Math.cos(i)*43);if(i%100===0)orthogonal();}orthogonal();
controls.reset.fire('click');drag(40,30,1);assert.deepEqual(viewer.getView().pan,[.1,.1]);
drag(-40,-30,0,true);assert.deepEqual(viewer.getView().pan,[0,0]);
pointer.wheel({deltaY:-1,preventDefault(){}});assert.ok(viewer.getView().zoom>1);
for(let i=0;i<1000;i++)pointer.wheel({deltaY:1,preventDefault(){}});near(viewer.getView().zoom,.05);
for(let i=0;i<1000;i++)pointer.wheel({deltaY:-1,preventDefault(){}});near(viewer.getView().zoom,20);
controls.reset.fire('click');assert.deepEqual(viewer.getView(),initial);assert.equal(ctx.fillStyle,neutral);
controls.wire.checked=true;controls.wire.fire('input');assert.equal(ctx.strokeStyle,'#0a0a0a');
const beforeCancel=viewer.getView();down();pointer.pointercancel({pointerId:1});move(200,200);assert.deepEqual(viewer.getView(),beforeCancel);
pointer.keydown({key:'ArrowRight',preventDefault(){}});assert.notDeepEqual(viewer.getView().camera,initial.camera);
pointer.keydown({key:'Home',preventDefault(){}});assert.deepEqual(viewer.getView(),initial);
assert.equal(viewer.setLighting,undefined);assert.equal(JSON.stringify(triangles),source);
const frozen=viewer.getView();theme.setPreference('light');events['spacecad:themechange']();assert.deepEqual(viewer.getView(),frozen);
const painted=createViewer(canvas,triangles,controls,[{triangle_count:1,color_rgb:[1,0,0]}]);
const red=ctx.fillStyle;assert.match(red,/^rgb\([1-9]\d*,0,0\)$/);
theme.setPreference('dark');events['spacecad:themechange']();assert.equal(ctx.fillStyle,red);
painted.getView().rotation[0]=999;assert.equal(painted.getView().rotation[0],0,'Returned view is a copy');
console.log('Inspection: unlimited trackball turns, 5,000 mixed rotations, orthogonality, reversed drag, pan, zoom bounds, reset, cancellation, keyboard, themes, saved colors and source preservation passed.');
