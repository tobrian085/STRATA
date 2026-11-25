const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const solar=require('../spacecad/ui/solar_math.js'),scene=require('../spacecad/ui/scene_math.js'),orbitMath=require('../spacecad/ui/orbit_math.js');
const fixture=JSON.parse(fs.readFileSync(path.resolve(__dirname,'fixtures/horizons_sun.json'),'utf8'));
function norm(a){return Math.hypot(...a);}
function angle(a,b){return Math.atan2(norm([a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]),a.reduce((s,v,k)=>s+v*b[k],0))*180/Math.PI*3600;}
let worstAngle=0,worstRange=0;
for(const sample of fixture.cases){
 const actual=solar.sunAtUtc(sample.time_utc),a=angle(actual.position_km,sample.position_km),r=Math.abs(norm(actual.position_km)-norm(sample.position_km));
 assert.ok(a<30);assert.ok(r<12000);worstAngle=Math.max(worstAngle,a);worstRange=Math.max(worstRange,r);
}
let seed=58113;function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const start=Date.UTC(1800,0,1),end=Date.UTC(2050,0,1),dates=fixture.cases.map(c=>c.time_utc);
for(let k=0;k<1000;k++)dates.push(new Date(start+Math.floor(random()*(end-start))).toISOString());
const orbit={altitude_km:500,inclination_deg:51.6,raan_deg:73,argument_of_latitude_deg:37,epoch_utc:'2026-11-16T00:00:00Z'};
const scenarios=dates.map((date,n)=>({date,orbit:{...orbit,epoch_utc:date.slice(0,19)+'Z',argument_of_latitude_deg:(n*37)%360},
 scene:{...scene.DEFAULT_SCENE,sun_mode:n%2?'date':'manual'}}));
const python=process.argv[2];assert.ok(python,'Pass Python executable');
const reference=JSON.parse(execFileSync(python,['-X','utf8','-c',
 'import sys,json; from spacecad.ephemeris import sun_at_utc; from spacecad.sun import solar_scene; print(json.dumps([{\'sun\':sun_at_utc(c[\'date\']),\'scene\':solar_scene(c[\'orbit\'],c[\'scene\'],c[\'date\'])} for c in json.load(sys.stdin)]))'],
 {cwd:path.resolve(__dirname,'..'),input:JSON.stringify(scenarios),encoding:'utf8',maxBuffer:16*1024*1024}));
for(let n=0;n<scenarios.length;n++){
 const c=scenarios[n],actual=solar.sunAtUtc(c.date),ref=reference[n].sun;
 assert.equal(actual.time_utc,ref.time_utc);
 actual.position_km.forEach((v,k)=>assert.ok(Math.abs(v-ref.position_km[k])<.0001));
 assert.ok(Math.abs(actual.distance_au-ref.distance_au)<1e-14);
 const light=solar.solarScene(orbitMath.circularOrbit(c.orbit),c.scene,c.date),expected=reference[n].scene;
 light.sun_position_km.forEach((v,k)=>assert.ok(Math.abs(v-expected.sun_position_km[k])<.0001));
 assert.equal(light.earth_blocks_sun_center,expected.earth_blocks_sun_center);
 assert.ok(Math.abs(light.direct_irradiance_w_m2-expected.direct_irradiance_w_m2)<1e-8);
}
for(const date of ['1799-12-31T23:59:59Z','2050-01-01T00:00:00Z','1900-02-29T00:00:00Z','2026-02-30T00:00:00Z',
 '2026-01-01T24:00:00Z','2026-01-01T00:00:60Z','2026-01-01','2026-01-01T00:00:00+01:00',null,true,1])assert.throws(()=>solar.sunAtUtc(date));
assert.throws(()=>solar.validateScene({...scene.DEFAULT_SCENE,sun_mode:'invalid'}));
assert.throws(()=>solar.validateScene({...scene.DEFAULT_SCENE,sun_mode:'date',unexpected:1}));
assert.throws(()=>solar.validateRange({...scene.DEFAULT_SCENE,sun_mode:'date'},'2049-12-31T00:00:00Z','2050-01-01T00:00:00Z'));
console.log('Date-based Sun: '+fixture.cases.length+' independent Horizons vectors (max '+worstAngle.toFixed(3)+' arcsec, '+worstRange.toFixed(3)+' km range error); '+scenarios.length+' Python/JS Sun+scene comparisons and invalid/calendar/range checks passed.');
