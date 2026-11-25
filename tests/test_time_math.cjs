const assert=require("node:assert/strict"),path=require("node:path"),{execFileSync}=require("node:child_process");
const {createClock,stateAtTime,validatePlayback,MAX_ELAPSED_S}=require("../spacecad/ui/time_math.js");
const {circularOrbit}=require("../spacecad/ui/orbit_math.js");
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,a+" != "+b);
const orbit={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:"2026-11-16T00:00:00Z"};
let now=0;
const clock=createClock({duration_s:10000,rate:10,now:()=>now});
clock.play();now=1000;near(clock.state().elapsed_s,10);
now=1500;clock.setRate(100);near(clock.state().elapsed_s,15);
now=2500;near(clock.state().elapsed_s,115);
clock.pause();now=100000;near(clock.state().elapsed_s,115);
clock.play();now+=1000;near(clock.state().elapsed_s,215);
clock.seek(500);near(clock.state().elapsed_s,500);assert.equal(clock.state().running,true);
clock.setDuration(400);assert.equal(clock.state().elapsed_s,400);assert.equal(clock.state().running,false);
clock.play();assert.equal(clock.state().elapsed_s,0);assert.equal(clock.state().running,true);
clock.pause();const before=clock.state();
for(const bad of [-1,MAX_ELAPSED_S+1,NaN,Infinity,true,"1"]){
 assert.throws(()=>clock.seek(bad));assert.deepEqual(clock.state(),before);
}
for(const bad of [0,-1,NaN,Infinity,true,"1",10001]){
 assert.throws(()=>clock.setRate(bad));assert.deepEqual(clock.state(),before);
}
for(const bad of [0,-1,MAX_ELAPSED_S+1,NaN,Infinity,true]){
 assert.throws(()=>clock.setDuration(bad));assert.deepEqual(clock.state(),before);
}
// Sampling frequency is irrelevant to the absolute-time clock.
function partitioned(samples){
 let ms=0;const c=createClock({duration_s:MAX_ELAPSED_S,rate:3600,now:()=>ms});c.play();
 for(const t of samples){ms=t;c.state();}
 ms=100000;return c.state().elapsed_s;
}
near(partitioned([100000]),partitioned(Array.from({length:20000},(_,i)=>(i+1)*5)),1e-9);
// Repeated pause/resume cycles do not advance while paused.
{
 let ms=0;const c=createClock({duration_s:MAX_ELAPSED_S,rate:60,now:()=>ms});
 for(let i=0;i<20000;i++){c.play();ms+=2;c.pause();ms+=17;}
 near(c.state().elapsed_s,2400,1e-6);
}
// Inject a clock regression, which must never reverse simulation time.
{
 let ms=0;const c=createClock({duration_s:100,rate:1,now:()=>ms});c.play();ms=1000;
 near(c.state().elapsed_s,1);ms=500;near(c.state().elapsed_s,1);ms=1500;near(c.state().elapsed_s,1.5);
 ms=NaN;assert.throws(()=>c.state());ms=2000;near(c.state().elapsed_s,2);
}
let seed=872395;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
// Independent, piecewise-linear reference state machine across 20,000 operations.
{
 let ms=0,elapsed=0,rate=60,duration=10000,running=false;
 const c=createClock({duration_s:duration,rate,now:()=>ms});
 for(let n=0;n<20000;n++){
  const delta=random()*200;ms+=delta;
  if(running){elapsed=Math.min(duration,elapsed+delta*rate/1000);if(elapsed>=duration)running=false;}
  const op=Math.floor(random()*5);
  if(op===0){if(!running){if(elapsed>=duration)elapsed=0;running=true;}c.play();}
  if(op===1){running=false;c.pause();}
  if(op===2){rate=.1+random()*9999.9;c.setRate(rate);}
  if(op===3){elapsed=random()*duration;c.seek(elapsed);}
  if(op===4){duration=1+random()*100000;elapsed=Math.min(elapsed,duration);if(elapsed>=duration)running=false;c.setDuration(duration);}
  const actual=c.state();near(actual.elapsed_s,elapsed,2e-6);
  assert.equal(actual.running,running);assert.equal(actual.rate,rate);assert.equal(actual.duration_s,duration);
 }
}
const cases=[];
for(let n=0;n<700;n++)cases.push({orbit:{...orbit,altitude_km:50+random()*999950,
 inclination_deg:random()*180,raan_deg:random()*360,argument_of_latitude_deg:random()*360},
 elapsed_s:random()*MAX_ELAPSED_S});
for(const epoch of ["0001-01-01T00:00:00Z","1900-02-28T23:59:59Z","2000-02-28T23:59:59Z","2028-02-28T12:00:00Z","2026-12-31T23:59:59Z"])
 for(const elapsed_s of [0,.9999996,1.25,86400,172800,MAX_ELAPSED_S])cases.push({orbit:{...orbit,epoch_utc:epoch},elapsed_s});
const python=process.argv[2];assert.ok(python,"Pass a Python executable for propagation parity.");
const refs=JSON.parse(execFileSync(python,["-X","utf8","-c",
 "import json,sys; from spacecad.dynamics import state_at_time; print(json.dumps([state_at_time(c['orbit'],c['elapsed_s']) for c in json.load(sys.stdin)]))"],
 {input:JSON.stringify(cases),cwd:path.resolve(__dirname,".."),encoding:"utf8",maxBuffer:16*1024*1024}));
cases.forEach((c,n)=>{
 const actual=stateAtTime(c.orbit,c.elapsed_s),ref=refs[n];
 assert.equal(actual.time_utc,ref.time_utc);
 near(actual.argument_of_latitude_deg,ref.argument_of_latitude_deg,2e-9);
 actual.position_km.forEach((v,k)=>near(v,ref.position_km[k],2e-5));
 actual.velocity_km_s.forEach((v,k)=>near(v,ref.velocity_km_s[k],2e-10));
});
assert.throws(()=>stateAtTime({...orbit,epoch_utc:"9999-12-31T23:59:59Z"},2));
assert.throws(()=>validatePlayback({elapsed_s:2,duration_s:1,rate:1},orbit));
assert.throws(()=>validatePlayback({elapsed_s:0,duration_s:1,rate:1,running:true},orbit));
console.log("Time math: 20,000 randomized clock operations, 20,000 pause cycles, frame partition invariance, backward/invalid clocks, endpoints and "+cases.length+" Python/browser propagation cases passed.");
