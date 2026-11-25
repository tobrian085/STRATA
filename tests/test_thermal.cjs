const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),path=require('node:path');
const H=require('../spacecad/ui/thermal_math.js'),O=require('../spacecad/ui/orbit_math.js'),S=require('../spacecad/ui/solar_math.js');
const plate=(id,x0,y0,x1,y1,z)=>({id,name:id,material:{name:null},surface:{solar_absorptance:null,infrared_emittance:null},triangles:[[[x0,y0,z],[x1,y0,z],[x1,y1,z]],[[x0,y0,z],[x1,y1,z],[x0,y1,z]]]});
const model={schema_version:1,units:'m',source:{name:'two plates',sha256:'fixture'},components:[plate('plate',0,0,1,1,0),plate('blocker',0,0,.5,.5,.2)]};
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`),before=JSON.stringify(model),geometry=H.prepareGeometry(model);
const areas=geometry.response([0,0,1],2);near(areas[0],.75);near(areas[1],.25);assert.equal(JSON.stringify(model),before);
near(geometry.response([0,0,-1],2)[0],0);
for(const scale of [1e-6,1e6]){const m=JSON.parse(JSON.stringify(model));for(const c of m.components)for(const t of c.triangles)for(const v of t)for(let k=0;k<3;k++)v[k]*=scale;const result=H.prepareGeometry(m).response([0,0,1],2);near(result[0]/scale**2,.75,1e-8);}
const profile={component_id:'p',material_name:'test',material_source:'analytic test',surface_source:'analytic test',mass_kg:2,specific_heat_j_kg_k:500,solar_absorptance:.4,infrared_emittance:.8,radiating_area_m2:1,initial_temperature_k:300,internal_heat_w:0};
near(H.implicitStep(300,100,10,{...profile,infrared_emittance:0}),301,1e-8);
const eq=(100/(profile.infrared_emittance*H.SIGMA))**.25;near(H.implicitStep(eq,100,1000,profile,0),eq,1e-8);
const cooled=H.implicitStep(300,0,10,profile,0);assert.ok(cooled<300&&cooled>0);near(profile.mass_kg*profile.specific_heat_j_kg_k*(cooled-300)+10*H.radiation(profile,cooled,0),0,1e-5);
const one={...model,components:[plate('p',0,0,1,1,0)]},config=H.defaults(one);assert.throws(()=>H.validateSetup(one,config));config.profiles=[{...profile}];
assert.deepEqual(H.validateDraft(one,H.defaults(one)),H.defaults(one));
assert.throws(()=>H.validateDraft(one,{...config,model_sha256:'wrong'}));
const orbit={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z',j2:false},scene={part_mode:'cartesian',part_position_km:[0,0,7000],sun_mode:'manual',sun:{right_ascension_deg:0,declination_deg:90,distance_au:1}};
function run(m,c,sc,duration,setup){const job=H.createRun(m,c,sc,duration,setup);let result;do{result=job.step(4096);}while(!result.done);return result.result;}
const adiabatic={...config,profiles:[{...profile,solar_absorptance:0,infrared_emittance:0,internal_heat_w:100}]};
const result=run(one,orbit,scene,100,adiabatic);near(result.history.at(-1).temperature_k[0],310,1e-7);near(result.totals[0].energy_residual_j,0,1e-4);
const heavier=run(one,orbit,scene,100,{...adiabatic,profiles:[{...adiabatic.profiles[0],mass_kg:4}]});near(heavier.history.at(-1).temperature_k[0],305,1e-7);
const thermal=run(one,orbit,scene,3600,config);assert.ok(thermal.history.at(-1).temperature_k[0]>0);assert.ok(Math.abs(thermal.totals[0].energy_residual_j)<.01);
const light=S.solarScene(O.circularOrbit(orbit),scene),t1=H.atTime(thermal,1234,light);H.atTime(thermal,3000,light);assert.deepEqual(H.atTime(thermal,1234,light),t1,'Seeking is independent of frame history');assert.equal(JSON.stringify(model),before);
// Independent Python high-resolution RK4 for constant direct solar forcing.
const python=process.argv[2];assert.ok(python);const expected=Number(execFileSync(python,['-B','-c',`import math
sigma=5.670374419e-8; t=300.; dt=.1
flux=${light.direct_irradiance_w_m2}; power=.4*flux
def f(v): return (power-.8*sigma*(v**4-3**4))/1000
for _ in range(36000):
 a=f(t); b=f(t+dt*a/2); c=f(t+dt*b/2); d=f(t+dt*c); t+=dt*(a+2*b+2*c+d)/6
print(t)`],{encoding:'utf8'}));near(thermal.history.at(-1).temperature_k[0],expected,.1);
for(const key of ['mass_kg','specific_heat_j_kg_k','solar_absorptance','infrared_emittance']){const invalid=JSON.parse(JSON.stringify(config));invalid.profiles[0][key]=null;assert.throws(()=>H.validateSetup(one,invalid));}
assert.throws(()=>H.validateSetup(one,{...config,model_sha256:'other'}));assert.throws(()=>H.atTime(thermal,-1,light));
const ir=H.earthLoads(profile,{...config,earth_background:true},light);assert.ok(ir.ir_w>0&&ir.albedo_w>=0);
// Independent cylindrical shadow / RK4 transient through a whole day/night orbit.
const radial={...one,components:[{...one.components[0],triangles:[[[0,0,0],[0,1,0],[0,1,1]],[[0,0,0],[0,1,1],[0,0,1]]]}]},radialConfig={...H.defaults(radial),profiles:[{...profile}]};
const direct={...scene,part_mode:'orbit',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}},period=O.circularOrbit(orbit).period_s;
const cycled=run(radial,orbit,direct,period,radialConfig);
const independent=Number(execFileSync(python,['-B','-c',`import math
R=6378.137; r=R+500; AU=149597870.7; period=${period}; duration=period; dt=.05; t=300.; elapsed=0.
def f(v,time):
 u=2*math.pi*time/period; x=r*math.cos(u); y=r*math.sin(u)
 blocked=x<0 and abs(y)<R
 d=math.hypot(AU-x,y); incidence=(AU-x)/d
 power=0 if blocked else .4*1361*(AU/d)**2*incidence
 return (power-.8*5.670374419e-8*(v**4-3**4))/1000
while elapsed<duration:
 h=min(dt,duration-elapsed); a=f(t,elapsed); b=f(t+h*a/2,elapsed+h/2); c=f(t+h*b/2,elapsed+h/2); d=f(t+h*c,elapsed+h); t+=h*(a+2*b+2*c+d)/6; elapsed+=h
print(t)`],{encoding:'utf8'}));near(cycled.history.at(-1).temperature_k[0],independent,.3);
const shadowState=require('../spacecad/ui/time_math.js').stateAtTime(orbit,period/2),shadow=S.solarScene({...O.circularOrbit(orbit),initial_position_km:shadowState.position_km},direct,shadowState.time_utc);
assert.equal(H.atTime(cycled,period/2,shadow)[0].absorbed_solar_w,0);assert.ok(cycled.totals[0].min_temperature_k<cycled.totals[0].max_temperature_k);
// Long-run output cap, fixed-epoch stability and endpoint inclusion.
const year=run(one,orbit,{...direct,sun_mode:'date'},365*86400,{...config,profiles:[{...profile,solar_absorptance:0,infrared_emittance:0}]});
assert.equal(year.history.length,60001);assert.equal(year.history.at(-1).elapsed_s,365*86400);near(year.history.at(-1).temperature_k[0],300,1e-8);near(year.totals[0].energy_residual_j,0,1e-8);
console.log('Thermal: BVH shadow/scale checks, material and source validation, heat-capacity scaling, analytic energy balance/equilibrium, independent Python transient, energy closure and deterministic seeking passed.');
