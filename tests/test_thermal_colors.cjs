const assert=require('node:assert/strict'),{color}=require('../spacecad/ui/thermal_mesh_view.js');
// Independent, documented Celsius/RGB anchors; do not derive the oracle from the renderer.
const stops=[[-100,[22,51,230]],[-25,[0,187,221]],[50,[68,204,68]],[125,[255,204,34]],[200,[230,34,17]]];
for(let c=-200;c<=300;c+=.5){
 const clamped=Math.max(-100,Math.min(200,c)),i=Math.min(3,Math.floor((clamped+100)/75)),f=(clamped-stops[i][0])/75;
 const expected=stops[i][1].map((v,k)=>(v+(stops[i+1][1][k]-v)*f)/255),actual=color(c+273.15);
 actual.forEach((v,k)=>assert.ok(Math.abs(v-expected[k])<1e-12,`${c} Celsius, channel ${k}`));
 assert.ok(actual.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
}
for(const [c,rgb]of stops)assert.deepEqual(color(c+273.15).map(v=>Math.round(v*255)),rgb);
assert.deepEqual(color(123.15),color(173.15));assert.deepEqual(color(523.15),color(473.15));
console.log('Thermal colors: 1,001 independent Celsius/RGB cases, five exact anchors, interpolation, Kelvin conversion and end clamping passed.');
