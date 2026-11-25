/* Frozen independent NASA GMAT R2026a evidence; no GMAT installation needed for regression. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const E=require('../spacecad/ui/eclipse_math.js'),root=path.resolve(__dirname,'../spacecad/validation');
const summary=JSON.parse(fs.readFileSync(path.join(root,'summary.json'),'utf8')),manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
for(const [name,entry] of Object.entries(manifest)){const bytes=fs.readFileSync(path.join(root,name));assert.equal(bytes.length,entry.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),entry.sha256);}
const c={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z',j2:false},epoch=Date.parse(c.epoch_utc);
const s={part_mode:'orbit',part_position_km:[6878.137,0,0],sun_mode:'date',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}};
function parse(name){return fs.readFileSync(path.join(root,name),'utf8').split(/\r?\n/).flatMap(line=>{const m=line.match(/^(\d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2}\.\d{3})\s+(\d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2}\.\d{3})\s+([\d.]+)\s+Earth\s+(\w+)/);return m?[{start_s:(Date.parse(m[1]+' UTC')-epoch)/1000,end_s:(Date.parse(m[2]+' UTC')-epoch)/1000,type:m[4]}]:[];});}
const reference=parse('point-sun-year-events.txt'),actual=E.analyze(c,s,365*86400);
assert.equal(reference.length,5554);assert.equal(actual.intervals.length,reference.length);
let maxEntry=0,maxExit=0;
actual.intervals.forEach((a,k)=>{const b=reference[k];maxEntry=Math.max(maxEntry,Math.abs(a.start_s-b.start_s));maxExit=Math.max(maxExit,Math.abs(a.end_s-b.end_s));});
assert.ok(maxEntry<60&&maxExit<60);assert.ok(maxEntry<.12&&maxExit<.12,'Recorded subsecond reference accuracy regressed');
const fraction=(list,a,b)=>list.reduce((sum,i)=>sum+Math.max(0,Math.min(b,i.end_s)-Math.max(a,i.start_s)),0)/(b-a);
for(let day=0;day<365;day++)assert.ok(Math.abs(fraction(actual.intervals,day*86400,(day+1)*86400)-fraction(reference,day*86400,(day+1)*86400))<.01);
let worst=0;
for(const altitude of [160,500,1000,10000,35786,100000])for(const ratio of [0,.25,.5,.75,.95,.999,1,1.001,1.1]){
 const r=6378.137+altitude,beta=Math.min(Math.PI/2,Math.asin(6378.137/r)*ratio),arg=Math.sqrt(1-(6378.137/r)**2)/Math.cos(beta),formula=arg>=1?0:Math.acos(arg)/Math.PI;
 let blocked=0;for(let k=0;k<100000;k++){const along=r*Math.cos((k+.5)*2*Math.PI/100000)*Math.cos(beta);blocked+=along<0&&Math.sqrt(Math.max(0,r*r-along*along))<6378.137;}
 assert.ok(Math.abs(blocked/100000-formula)<.000011,'Independent phase integral vs textbook');
 const app=E.orbitMetrics({...c,altitude_km:altitude,inclination_deg:0},[149597870.7*Math.cos(beta),0,149597870.7*Math.sin(beta)]).eclipse_fraction;worst=Math.max(worst,Math.abs(app-formula));
}assert.ok(worst<.01);
// Preserve the failed fidelity comparison; never silently promote the J2 approximation to validated.
assert.equal(parse('full-j2-point-sun-year-events.txt').length,5337);
assert.equal(summary.j2_full_force.app_events,5315,'Historical plane-only comparison is preserved; current Cartesian J2 has a separate gate.');
assert.ok(summary.j2_full_force.max_daily_fraction_difference>.15);
assert.match(summary.overall_scope_status,/not precision/);
console.log('GMAT: evidence hashes, 5,554 yearly events, 365 daily fractions, 54 textbook cases and preserved historical node-only limit passed.');
