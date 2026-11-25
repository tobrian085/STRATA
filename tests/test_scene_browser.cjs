const assert=require("node:assert/strict"),path=require("node:path"),{execFileSync}=require("node:child_process");
const {circularOrbit}=require("../spacecad/ui/orbit_math.js");
const {solarScene,validateScene,AU_KM}=require("../spacecad/ui/scene_math.js");
const {draw}=require("../spacecad/ui/scene_view.js");
const orbit={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:"2026-11-16T00:00:00Z"};
const cases=[];
for(const part_mode of ["orbit","cartesian"])
 for(const ra of [0,90,180,270,360])
  for(const dec of [-90,-23.4,0,23.4,90])
   for(const distance of [1,2])
    cases.push({orbit,scene:{part_mode,part_position_km:[-7000,10000,5000],
      sun:{right_ascension_deg:ra,declination_deg:dec,distance_au:distance}}});
const python=process.argv[2];assert.ok(python,"Pass the Python executable.");
const refs=JSON.parse(execFileSync(python,["-X","utf8","-c",
 "import json,sys; from spacecad.sun import solar_scene; print(json.dumps([solar_scene(c['orbit'],c['scene']) for c in json.load(sys.stdin)]))"],
 {cwd:path.resolve(__dirname,".."),input:JSON.stringify(cases),encoding:"utf8"}));
const near=(a,b)=>assert.ok(Math.abs(a-b)<=2e-10*Math.max(1,Math.abs(b)),a+" != "+b);
const checkNumber=(...v)=>assert.ok(v.every(Number.isFinite));
let renders=0;
const ctx={scale:checkNumber,closePath(){},beginPath(){},moveTo:checkNumber,lineTo:checkNumber,stroke(){},
 arc:checkNumber,fill(){renders++;},setLineDash(){},fillText(text,...n){checkNumber(...n);},
 createRadialGradient(...v){checkNumber(...v);return {addColorStop(){}};}};
const canvas={clientWidth:400,clientHeight:300,getContext:()=>ctx};
cases.forEach((c,i)=>{
 const state=circularOrbit(c.orbit),actual=solarScene(state,c.scene),ref=refs[i];
 for(const key of ["part_sun_distance_km","part_radius_km","unoccluded_irradiance_w_m2","direct_irradiance_w_m2"])near(actual[key],ref[key]);
 for(const key of ["sun_position_km","sun_direction_body","part_position_km"])actual[key].forEach((v,k)=>near(v,ref[key][k]));
 assert.equal(actual.earth_blocks_sun_center,ref.earth_blocks_sun_center);
 assert.deepEqual(actual.warnings,ref.warnings);
 draw(canvas,state,actual);
});
assert.ok(renders>0);
const baseline=cases[0].scene;
assert.throws(()=>solarScene(circularOrbit(orbit),{...baseline,part_mode:"cartesian",part_position_km:[0,0,0]}));
assert.throws(()=>validateScene({...baseline,sun:{...baseline.sun,distance_au:0}}));
assert.throws(()=>solarScene(circularOrbit(orbit),{...baseline,part_mode:"cartesian",part_position_km:[AU_KM,0,0],sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}}));
console.log("Sun/part browser-Python parity and scene rendering: "+cases.length+" scenarios passed.");
