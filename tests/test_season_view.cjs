const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const solar=require('../spacecad/ui/solar_math.js'),scene=require('../spacecad/ui/scene_math.js'),orbit=require('../spacecad/ui/orbit_math.js');
const {seasonContext,drawSeason,dayShape}=require('../spacecad/ui/scene_view.js');
const c={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z'};
const make=date=>solar.solarScene(orbit.circularOrbit({...c,epoch_utc:date}),{...scene.DEFAULT_SCENE,sun_mode:'date'},date);
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,a+' != '+b);
const june=seasonContext(make('2026-06-21T12:00:00Z')),dec=seasonContext(make('2026-12-21T12:00:00Z'));
assert.ok(june.earth_ecliptic_au[1]<-.99);assert.ok(dec.earth_ecliptic_au[1]>.98);
assert.ok(june.declination_deg>23.4);assert.ok(dec.declination_deg< -23.4);
const mar=seasonContext(make('2026-03-20T12:00:00Z')),sep=seasonContext(make('2026-09-23T12:00:00Z'));
assert.ok(mar.earth_ecliptic_au[0]<-.99);assert.ok(sep.earth_ecliptic_au[0]>.99);
assert.ok(Math.abs(mar.declination_deg)<.5);assert.ok(Math.abs(sep.declination_deg)<.5);
assert.ok(seasonContext(make('2026-01-03T12:00:00Z')).distance_au<.984);
assert.ok(seasonContext(make('2026-07-04T12:00:00Z')).distance_au>1.016);
// Frozen independent Horizons vectors also land in the same ecliptic directions.
const refs=JSON.parse(fs.readFileSync(path.resolve(__dirname,'fixtures/horizons_sun.json'),'utf8'));
for(const sample of refs.cases){
 const a=seasonContext(make(sample.time_utc)),b=seasonContext({sun_position_km:sample.position_km,sun_ephemeris:{time_utc:sample.time_utc}});
 near(a.declination_deg,b.declination_deg,30/3600);near(a.distance_au,b.distance_au,12000/scene.AU_KM);
 const unit=v=>v.map(x=>x/Math.hypot(...v));
 const u=unit(a.earth_ecliptic_au),v=unit(b.earth_ecliptic_au);
 assert.ok(Math.hypot(...u.map((x,k)=>x-v[k]))<30/3600*Math.PI/180);
}
const labels=[],finite=(...v)=>assert.ok(v.every(Number.isFinite));
const ctx={scale:finite,beginPath(){},moveTo:finite,lineTo:finite,stroke(){},arc:finite,fill(){},setLineDash(){},fillText:(text,...v)=>{finite(...v);labels.push(text);}};
const canvas={clientWidth:520,clientHeight:190,getContext:()=>ctx};
for(const date of ['1800-01-01T00:00:00Z','2028-02-29T23:59:59Z','2049-12-31T23:59:59Z']){
 const light=make(date),before=JSON.stringify(light);drawSeason(canvas,light);assert.equal(JSON.stringify(light),before);
 assert.ok(labels.includes(date.slice(0,10)+' UTC'));
}
const manual=solar.solarScene(orbit.circularOrbit(c),{...scene.DEFAULT_SCENE,sun_mode:'manual'});
assert.equal(seasonContext(manual).dated,false);labels.length=0;drawSeason(canvas,manual);
assert.ok(labels.includes('Hypothetical · not seasonal date'));assert.ok(!labels.some(t=>t.includes('solstice')));
for(const [sun,fraction] of [[[0,0,1],1],[[0,0,-1],0],[[1,0,0],.5],[[0,1,0],.5],[[.8,0,.6],.8],[[.8,0,-.6],.2]]){
 const shape=dayShape(100,sun);near(shape.illuminated_fraction,fraction);
 const points=shape.points;let area=0;
 for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a[0]*b[1]-a[1]*b[0];assert.ok(Math.hypot(...a)<=100+1e-10);}
 near(Math.abs(area)/2/(Math.PI*10000),fraction,.0005);
}
assert.throws(()=>dayShape(100,[0,0,0]));assert.throws(()=>seasonContext({sun_position_km:[0,0,0]}));
console.log('Seasonal view: solstice/equinox quadrants, tilt/distance, 19 Horizons vectors, calendar bounds/leap day, manual labeling, source preservation and analytic day/night projected areas passed.');
