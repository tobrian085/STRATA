const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),path=require('node:path');
const O=require('../spacecad/ui/orbit_math.js'),T=require('../spacecad/ui/time_math.js'),S=require('../spacecad/ui/solar_math.js'),E=require('../spacecad/ui/eclipse_math.js');
const c={altitude_km:500,inclination_deg:51.6,raan_deg:351,argument_of_latitude_deg:23,epoch_utc:'2026-01-01T00:00:00Z',j2:true};
let seed=19839;const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296),near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const cases=Array.from({length:1000},()=>({orbit:{...c,altitude_km:100+random()*999900,inclination_deg:random()*180,raan_deg:random()*360,argument_of_latitude_deg:random()*360,j2:random()>.15},time:random()*2*86400}));
const python=process.argv[2];assert.ok(python);
const refs=JSON.parse(execFileSync(python,['-B','-X','utf8','-c',"import json,sys;from spacecad.dynamics import state_at_time;print(json.dumps([state_at_time(x['orbit'],x['time']) for x in json.load(sys.stdin)]))"],{cwd:path.resolve(__dirname,'..'),input:JSON.stringify(cases),encoding:'utf8',maxBuffer:16*1024*1024}));
cases.forEach((v,k)=>{const a=T.stateAtTime(v.orbit,v.time),b=refs[k];for(const f of ['raan_deg','raan_drift_deg','argument_of_latitude_deg'])near(a[f],b[f],1e-7);for(const f of ['position_km','velocity_km_s'])a[f].forEach((x,j)=>near(x,b[f][j],f==='position_km'?1e-5:1e-8));});
const sync={...c,altitude_km:7000-6378.137,inclination_deg:97.87377};near(O.nodalRate(sync)*180/Math.PI*86400,.98562625,2e-6);
assert.ok(O.nodalRate(c)<0);assert.equal(O.nodalRate({...c,inclination_deg:90}),0);assert.equal(O.nodalRate({...c,j2:false}),0);
for(const flag of [0,1,'true',null,[],{}])assert.throws(()=>O.validateOrbit({...c,j2:flag}));
for(const t of [1,10000,T.MAX_ELAPSED_S-1]){
 const a=T.stateAtTime(c,t-.01),b=T.stateAtTime(c,t+.01),m=T.stateAtTime(c,t);
 m.velocity_km_s.forEach((v,k)=>near(v,(b.position_km[k]-a.position_km[k])/.02,t>1e6?3e-6:1e-7));
}
const sc={part_mode:'orbit',part_position_km:[7000,0,0],sun_mode:'manual',sun:{right_ascension_deg:10,declination_deg:0,distance_au:1}};
const run=E.analyze(c,sc,2*86400),times=run.intervals.flatMap(i=>[Math.max(0,i.start_s-.04),Math.min(2*86400,i.start_s+.04),Math.max(0,i.end_s-.04),Math.min(2*86400,i.end_s+.04)]);
const truth=JSON.parse(execFileSync(python,['-B','-X','utf8','-c',"import json,sys;from spacecad.sun import solar_scene_at_time;p=json.load(sys.stdin);print(json.dumps([solar_scene_at_time(p['c'],p['s'],t)['earth_blocks_sun_center'] for t in p['times']]))"],{cwd:path.resolve(__dirname,'..'),input:JSON.stringify({c,s:sc,times}),encoding:'utf8'}));
times.forEach((t,k)=>assert.equal(run.intervals.some(i=>t>=i.start_s&&(t<i.end_s||(t===run.duration_s&&i.continues_after_run))),truth[k],`Boundary at ${t} s`));
const r=O.circularOrbit(c),a=T.stateAtTime(c,r.period_s);assert.ok(Math.hypot(...a.position_km.map((v,k)=>v-r.initial_position_km[k]))>1,'A J2 orbit plane does not return to its old inertial orientation each phase cycle');
const leap={...c,epoch_utc:'2028-02-28T12:00:00Z'};assert.equal(T.validateEndDate(leap,'2028-02-29T12:00:00Z').duration_s,86400);assert.equal(T.validateEndDate(leap,'2028-02-28T12:00:01Z').duration_s,1);
for(const end of [leap.epoch_utc,'2027-01-01T00:00:00Z','2030-01-01T00:00:00Z','2027-02-29T00:00:00Z',null])assert.throws(()=>T.validateEndDate(leap,end));
console.log('J2: published node benchmark, 1,000 Cartesian Python/JS states, velocity derivative, sign/polar/disabled/strict flags, independent Python eclipse-boundary checks and exact end-date validation passed.');
