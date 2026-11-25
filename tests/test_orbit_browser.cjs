/* Run with Node and the Python executable as the first argument. */
const assert=require("node:assert/strict");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const {circularOrbit,validateOrbit}=require("../spacecad/ui/orbit_math.js");
const base={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:"2026-11-16T00:00:00Z"};
const cases=[];
for(const inclination_deg of [0,51.6,90,120,180])
 for(const raan_deg of [0,90,360])
  for(const argument_of_latitude_deg of [0,73,180,270])
   cases.push({...base,inclination_deg,raan_deg,argument_of_latitude_deg});
cases.push({...base,altitude_km:35786,epoch_utc:"2028-02-29T12:34:56+00:00"});
const python=process.argv[2];
assert.ok(python,"Pass a Python executable to compare the physics cores.");
const expected=JSON.parse(execFileSync(python,["-X","utf8","-c",
  "import json,sys; from spacecad.orbit import circular_orbit; print(json.dumps([circular_orbit(c) for c in json.load(sys.stdin)]))"],
  {input:JSON.stringify(cases),encoding:"utf8",cwd:path.resolve(__dirname,"..")}));
function near(a,b,context){
 assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),context+": "+a+" != "+b);
}
cases.forEach((c,i)=>{
 const result=circularOrbit(c),ref=expected[i];
 for(const k of ["radius_km","circular_speed_km_s","period_s"])near(result[k],ref[k],k);
 for(const k of ["initial_position_km","initial_velocity_km_s"])
  result[k].forEach((v,j)=>near(v,ref[k][j],k+"["+j+"]"));
 assert.deepEqual(result.orbit,ref.orbit);
 assert.deepEqual(result.warnings,ref.warnings);
});
for(const date of ["2027-02-29T00:00:00Z","2026-13-01T00:00:00Z","2026-11-16T24:00:00Z",
 "2026-11-16T00:00:00-07:00","2026-11-16","0000-01-01T00:00:00Z"])
 assert.throws(()=>validateOrbit({...base,epoch_utc:date}));
for(const altitude of [0,-1,NaN,Infinity,"500",true,1000001])
 assert.throws(()=>validateOrbit({...base,altitude_km:altitude}));
assert.equal(validateOrbit({...base,raan_deg:360}).raan_deg,0);
console.log("Browser/Python orbit parity: "+cases.length+" configurations; validation checks passed.");
