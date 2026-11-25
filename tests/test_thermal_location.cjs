const assert=require('node:assert/strict'),H=require('../spacecad/ui/thermal_math.js');
const model={schema_version:1,units:'m',source:{name:'Synthetic plate',sha256:'location-test'},components:[{id:'p',name:'p',material:{},surface:{},triangles:[[[0,0,0],[0,1,0],[0,1,1]],[[0,0,0],[0,1,1],[0,0,1]]]}]};
const setup=H.defaults(model);Object.assign(setup.profiles[0],{material_name:'Synthetic',material_source:'Regression',surface_source:'Regression',mass_kg:2,specific_heat_j_kg_k:500,solar_absorptance:.8,infrared_emittance:.8,radiating_area_m2:1,initial_temperature_k:293.15,internal_heat_w:0});
const orbit={altitude_km:500,inclination_deg:0,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z',j2:false};
const scene={part_mode:'cartesian',part_position_km:[6878.137,0,0],sun_mode:'manual',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}};
function solve(sc,configuration=setup){const job=H.createRun(model,orbit,sc,600,configuration);let item;do{item=job.step(4096);}while(!item.done);return item.result;}
function state(r,t){return H.atTime(r,t,H.sceneAtTime(r.orbit,r.scene,t).light);}
const sun=solve(scene),shadow=solve({...scene,part_position_km:[-6878.137,0,0]});
assert.equal(state(sun,0)[0].temperature_k,293.15);assert.equal(state(shadow,0)[0].temperature_k,293.15);
assert.ok(state(sun,600)[0].temperature_k>293.15);assert.ok(state(shadow,600)[0].temperature_k<293.15);
assert.ok(H.averageState(state(sun,600),setup).rate_c_min>0);assert.ok(H.averageState(state(shadow,600),setup).rate_c_min<0);
assert.equal(state(shadow,600)[0].absorbed_solar_w,0);
const far=solve({...scene,sun:{...scene.sun,distance_au:2}});assert.ok(state(far,600)[0].temperature_k<state(sun,600)[0].temperature_k);
const earthSetup=structuredClone(setup);earthSetup.earth_background=true;
const nearEarth=solve(scene,earthSetup),farEarth=solve({...scene,part_position_km:[30000,0,0]},earthSetup);
assert.ok(state(nearEarth,600)[0].absorbed_earth_ir_w>state(farEarth,600)[0].absorbed_earth_ir_w);
const avg=H.averageState([{temperature_k:300,net_heat_w:100},{temperature_k:400,net_heat_w:-60}],{profiles:[{mass_kg:1,specific_heat_j_kg_k:100,initial_temperature_k:290},{mass_kg:3,specific_heat_j_kg_k:200,initial_temperature_k:310}]});
assert.ok(Math.abs(avg.temperature_c-101.85)<1e-10);assert.equal(avg.change_c,70);assert.ok(Math.abs(avg.rate_c_min-10.5)<1e-10);
console.log('Location-linked temperatures: sunlit heating/shadow cooling, preserved initial condition, Sun distance, Earth view loads, and mass-weighted average/rate passed.');
