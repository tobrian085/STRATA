const assert=require('node:assert/strict'),path=require('node:path'),{execFileSync}=require('node:child_process');
const E=require('../spacecad/ui/eclipse_math.js'),O=require('../spacecad/ui/orbit_math.js'),S=require('../spacecad/ui/solar_math.js'),T=require('../spacecad/ui/time_math.js');
const c={altitude_km:500,inclination_deg:0,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z'};
const sc={part_mode:'orbit',part_position_km:[7000,0,0],sun_mode:'manual',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}};
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`),period=O.circularOrbit(c).period_s;
const sum=x=>x.intervals.reduce((n,i)=>n+i.duration_s,0);
let r=E.analyze(c,sc,period),m=E.orbitMetrics(c,[149597870.7,0,0]);
near(m.cylindrical_eclipse_fraction,Math.asin(6378.137/(6378.137+500))/Math.PI);
near(r.eclipse_fraction,m.eclipse_fraction);assert.equal(r.interval_count,1);near(sum(r),r.eclipse_duration_s);
near(r.eclipse_duration_s+r.sunlight_duration_s,period);
assert.ok(m.eclipse_fraction>m.cylindrical_eclipse_fraction,'Finite Sun-center ray differs slightly from the parallel-ray textbook limit');
// Starting phase changes the clipped intervals but never a full orbit's total.
for(const phase of [0,1,90,179.99,180,270,359.999,360]){
 const a=E.analyze({...c,argument_of_latitude_deg:phase},sc,period);near(a.eclipse_duration_s,r.eclipse_duration_s,1e-8);
 for(const event of a.intervals){assert.ok(event.start_s>=0&&event.end_s<=period&&event.duration_s>0);}
}
const begins=E.analyze({...c,argument_of_latitude_deg:180},sc,10);assert.equal(begins.interval_count,1);assert.equal(begins.intervals[0].continues_before_run,true);assert.equal(begins.intervals[0].continues_after_run,true);near(begins.eclipse_fraction,1);
const none=E.analyze(c,{...sc,sun:{...sc.sun,declination_deg:90}},period);near(none.eclipse_fraction,0);assert.equal(none.interval_count,0);
const critical=m.critical_beta_deg;
for(const delta of [-.000001,0,.000001]){
 const a=E.analyze(c,{...sc,sun:{...sc.sun,declination_deg:critical+delta}},period);
 assert.ok(delta<0?a.eclipse_duration_s>0:a.eclipse_duration_s<.001,'Critical beta and narrow grazing eclipse');
}
// Independent ray/segment intersection, including hypothetical nearby Suns.
let seed=12937;function random(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
function rayBlocked(p,s){
 const v=s.map((x,k)=>x-p[k]),dot=(a,b)=>a.reduce((n,x,k)=>n+x*b[k],0),t=Math.max(0,Math.min(1,-dot(p,v)/dot(v,v)));
 return Math.hypot(...p.map((x,k)=>x+t*v[k]))<=6378.137;
}
for(let n=0;n<120;n++){
 const cfg={...c,altitude_km:.001+random()*1000000,inclination_deg:random()*180,raan_deg:random()*360,argument_of_latitude_deg:random()*360};
 const scene={...sc,sun:{right_ascension_deg:random()*360,declination_deg:random()*180-90,distance_au:.01+random()*10}};
 const period=O.circularOrbit(cfg).period_s,duration=Math.min(period,366*86400),result=E.analyze(cfg,scene,duration),sun=E.sunVector(scene,cfg.epoch_utc);
 for(let k=0;k<100;k++){
  const t=random()*duration,p=T.stateAtTime(cfg,t).position_km,expected=rayBlocked(p,sun);
  assert.equal(result.intervals.some(i=>t>=i.start_s&&t<i.end_s),expected);
 }
}
// Date-mode boundary times are checked against the independent Python line/sphere
// implementation with millisecond Sun times and a separate bracketed event solver.
const cases=[];
for(const phase of [0,180,359.9])for(const inc of [0,51.6,98])cases.push({orbit:{...c,inclination_deg:inc,raan_deg:phase,argument_of_latitude_deg:phase},scene:{...sc,sun_mode:'date'},duration:2*86400});
const python=process.argv[2];assert.ok(python,'Pass Python for independent event comparisons.');
const refs=JSON.parse(execFileSync(python,['-X','utf8','-c',`
import json,sys
from spacecad.dynamics import state_at_time
def events(case):
 c,sc,d=case['orbit'],case['scene'],case['duration']
 from spacecad.ephemeris import sun_at_utc
 def blocked(t):
  state=state_at_time(c,t);sun=sun_at_utc(state['time_utc'])['position_km'];p=state['position_km']
  v=[s-x for s,x in zip(sun,p)];a=max(0,min(1,-sum(x*y for x,y in zip(p,v))/sum(x*x for x in v)))
  return sum((x+a*y)**2 for x,y in zip(p,v))<=6378.137**2
 result=[];prior=blocked(0)
 if prior: result.append(0)
 a=0
 while a<d:
  b=min(d,a+60);now=blocked(b)
  if now!=prior:
   lo,hi=a,b
   for _ in range(22):
    mid=(lo+hi)/2
    if blocked(mid)==prior:lo=mid
    else:hi=mid
   result.append((lo+hi)/2)
  a=b;prior=now
 if prior:result.append(d)
 return result
print(json.dumps([events(c) for c in json.load(sys.stdin)]))
`],{cwd:path.resolve(__dirname,'..'),input:JSON.stringify(cases),encoding:'utf8'}));
cases.forEach((v,k)=>{
 const result=E.analyze(v.orbit,v.scene,v.duration),edges=result.intervals.flatMap(i=>[i.start_s,i.end_s]);assert.equal(edges.length,refs[k].length);
 edges.forEach((edge,i)=>near(edge,refs[k][i],.022));
 near(sum(result)+result.sunlight_duration_s,v.duration,1e-7);
});
// Calendar boundaries, custom locations, invalid input, a one-year run and source preservation.
const before=JSON.stringify([c,sc]);const full=E.analyze({...c,inclination_deg:51.6},{...sc,sun_mode:'date'},366*86400);assert.ok(full.interval_count>4000);assert.equal(JSON.stringify([c,sc]),before);
assert.equal(E.analyze(c,{...sc,part_mode:'cartesian'},period).applicable,false);
assert.throws(()=>E.analyze(c,sc,0));assert.throws(()=>E.analyze(c,sc,366*86400+1));
assert.throws(()=>E.analyze({...c,epoch_utc:'2049-12-31T23:59:59Z'},{...sc,sun_mode:'date'},10));
const leap=E.analyze({...c,epoch_utc:'2028-02-29T23:59:59Z'},{...sc,sun_mode:'date'},100);assert.equal(leap.end_utc,'2028-03-01T00:01:39.000Z');
console.log('Eclipses: textbook cylinder limit, exact finite-ray agreement over 12,000 states, critical/grazing beta, clipping/phase invariance, 9 independent Python date-event runs, full-year scan, leap dates, invalid inputs and source preservation passed.');
