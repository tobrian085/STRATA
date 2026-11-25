const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const J=require('../spacecad/ui/j2_math.js'),O=require('../spacecad/ui/orbit_math.js');
const T=require('../spacecad/ui/time_math.js');
const terms=JSON.parse(fs.readFileSync(path.join(__dirname,'../spacecad/iau1980.json'),'utf8')).terms;assert.deepEqual(J.TERMS,terms);
const mu=398600.4418,R=6378.137,j2=1.08262668e-3,p=[.001,-.002,Math.sqrt(1-.001**2-.002**2)];
function potential(y){const r=Math.hypot(...y),s=y.reduce((sum,v,i)=>sum+v*p[i],0);return -mu/r+mu*j2*R*R/(2*r**3)*(3*s*s/r**2-1);}
for(const y of [[7000,10,20],[2000,7000,-3000],[-10000,4000,20000]]){const a=J.acceleration(y,p);for(let k=0;k<3;k++){const plus=y.slice(),minus=y.slice();plus[k]+=.001;minus[k]-=.001;assert.ok(Math.abs(a[k]+(potential(plus)-potential(minus))/.002)<2e-11);}}
const c={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z',j2:true},o=O.circularOrbit(c),initial=[...o.initial_position_km,...o.initial_velocity_km_s];
assert.deepEqual(o.initial_velocity_km_s,O.circularOrbit({...c,j2:false}).initial_velocity_km_s,'J2 force must not add an artificial nodal velocity to the osculating initial condition');
const a=J.createPropagator(initial,c.epoch_utc,o.period_s),b=J.createPropagator(initial,c.epoch_utc,o.period_s,{step_s:o.period_s/160}),end=365*86400,x=a.at(end),y=b.at(end),convergence=Math.hypot(...x.slice(0,3).map((v,i)=>v-y[i]));assert.ok(convergence<.02,'Year-long step halving must agree within 20 m: '+convergence);
const before=a.at(12345.678);for(const t of [end,0,444.2,end/2,100])a.at(t);assert.deepEqual(a.at(12345.678),before,'Seeking never changes the integration mesh');
for(const t of [12345.678,end-100]){const lo=a.at(t-.01),hi=a.at(t+.01),mid=a.at(t);mid.slice(3).forEach((v,i)=>assert.ok(Math.abs(v-(hi[i]-lo[i])/.02)<5e-6));}
for(const seconds of [0,Date.parse(c.epoch_utc)/1000,Date.parse('2027-01-01T00:00:00Z')/1000])assert.ok(Math.abs(Math.hypot(...J.earthPole(seconds))-1)<1e-14);
const evidence=path.resolve(__dirname,'../spacecad/validation/j2-2026'),cases=JSON.parse(fs.readFileSync(path.join(evidence,'extra-cases.json'),'utf8'));
const rows=fs.readFileSync(path.join(evidence,'extra-states.txt'),'utf8').split(/\r?\n/).map(l=>l.trim().split(/\s+/).map(Number)).filter(v=>v.length===8&&v.every(Number.isFinite));assert.equal(rows.length,12);
for(const [id,t,...reference]of rows){const value=T.stateAtTime(cases[id].orbit,t);assert.ok(Math.hypot(...value.position_km.map((v,i)=>v-reference[i]))<.1,'Independent GMAT '+cases[id].name+' at '+t);}
assert.throws(()=>a.at(-1));assert.throws(()=>a.at(Infinity));
console.log('Cartesian J2: force vs independent potential gradient, exact initial state, shared 106-term data, year convergence ('+(convergence*1000).toFixed(3)+' m), deterministic seeks and dense-output velocity passed.');
