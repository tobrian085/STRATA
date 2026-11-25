const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const project=path.resolve(__dirname,'..'),E=require(path.join(project,'spacecad/ui/eclipse_math.js'));
const root=path.join(project,'spacecad/validation'),run=root,epoch=Date.parse('2026-01-01T00:00:00Z');
const c={altitude_km:500,inclination_deg:51.6,raan_deg:0,argument_of_latitude_deg:0,epoch_utc:'2026-01-01T00:00:00Z',j2:false};
const s={part_mode:'orbit',part_position_km:[6878.137,0,0],sun_mode:'date',sun:{right_ascension_deg:0,declination_deg:0,distance_au:1}};
function parse(file){
 return fs.readFileSync(file,'utf8').split(/\r?\n/).flatMap(line=>{const m=line.match(/^(\d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2}\.\d{3})\s+(\d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2}\.\d{3})\s+([\d.]+)\s+Earth\s+(\w+)/);return m?[{start_s:(Date.parse(m[1]+' UTC')-epoch)/1000,end_s:(Date.parse(m[2]+' UTC')-epoch)/1000,duration_s:Number(m[3]),type:m[4]}]:[];});
}
const referenceFile=path.join(run,'point-sun-year-events.txt'),reference=parse(referenceFile),actual=E.analyze(c,s,365*86400);
let maxEntry=0,maxExit=0;const errors=[];
if(actual.intervals.length===reference.length)actual.intervals.forEach((a,k)=>{const b=reference[k],entry=a.start_s-b.start_s,exit=a.end_s-b.end_s;maxEntry=Math.max(maxEntry,Math.abs(entry));maxExit=Math.max(maxExit,Math.abs(exit));errors.push({start_utc:a.start_utc,entry_error_s:entry,exit_error_s:exit});});
function fraction(list,a,b){return list.reduce((sum,i)=>sum+Math.max(0,Math.min(b,i.end_s)-Math.max(a,i.start_s)),0)/(b-a);}
const daily=Array.from({length:365},(_,day)=>({day:day+1,app_fraction:fraction(actual.intervals,day*86400,(day+1)*86400),gmat_fraction:fraction(reference,day*86400,(day+1)*86400)}));
const maxDaily=Math.max(...daily.map(v=>Math.abs(v.app_fraction-v.gmat_fraction)));
const textbook=[];
for(const altitude of [160,500,1000,10000,35786,100000]){
 const r=6378.137+altitude,critical=Math.asin(6378.137/r);
 for(const ratio of [0,.25,.5,.75,.95,.999,1,1.001,1.1]){
  const beta=Math.min(Math.PI/2,critical*ratio),arg=Math.sqrt(1-(6378.137/r)**2)/Math.cos(beta),formula=arg>=1?0:Math.acos(arg)/Math.PI;
  let blocked=0;const samples=100000;
  for(let k=0;k<samples;k++){const u=(k+.5)*2*Math.PI/samples,along=r*Math.cos(u)*Math.cos(beta),distance=Math.sqrt(Math.max(0,r*r-along*along));blocked+=along<0&&distance<6378.137;}
  const geometric=blocked/samples,model=E.orbitMetrics({...c,altitude_km:altitude,inclination_deg:0},[149597870.7*Math.cos(beta),0,149597870.7*Math.sin(beta)]).eclipse_fraction;
  textbook.push({altitude_km:altitude,beta_deg:beta*180/Math.PI,formula_fraction:formula,geometric_fraction:geometric,app_finite_distance_fraction:model,absolute_error:Math.abs(model-formula)});
 }
}
const maxTextbook=Math.max(...textbook.map(v=>v.absolute_error)),maxGeometric=Math.max(...textbook.map(v=>Math.abs(v.geometric_fraction-v.formula_fraction)));
const equalCount=actual.intervals.length===reference.length,passed=equalCount&&maxEntry<=60&&maxExit<=60&&maxDaily<=.01&&maxTextbook<=.01;
const report={schema_version:1,created_utc:new Date().toISOString(),gmat_version:'R2026a',gmat_archive_sha256:'f7b00bdeb51e75f5f0a93380a97109f0505e75396f69a43cd5583c21f5fed9fc',
 protocol:JSON.parse(fs.readFileSync(path.join(root,'protocol.json'),'utf8')),passed,
 textbook:{passed:maxTextbook<=.01,max_absolute_fraction_error:maxTextbook,max_independent_phase_integral_error:maxGeometric,cases:textbook},
 gmat:{passed:equalCount&&maxEntry<=60&&maxExit<=60&&maxDaily<=.01,start_utc:c.epoch_utc,end_utc:'2027-01-01T00:00:00Z',app_events:actual.intervals.length,gmat_events:reference.length,max_entry_error_s:maxEntry,max_exit_error_s:maxExit,max_daily_fraction_error:maxDaily,event_errors:errors,daily_fractions:daily,
 reference_sha256:crypto.createHash('sha256').update(fs.readFileSync(referenceFile)).digest('hex'),reference:'GMAT independent point-mass propagation; DE405/SPICE geometric Sun; spherical Earth and controlled point Sun; no light-time/aberration.'},
 j2_scope:'Gate applies to the two-body orbit. Node-only J2 has a separate full-force GMAT comparison; no full J2 trajectory validation is implied.',
 thermal_scope:'Thermal screening tests are independent of this orbit/eclipse gate. Material properties and thermal boundary assumptions still require review.'};
for(const [name,label] of [['full-j2-point-sun-year-events.txt','j2_full_force'],['physical-year-events.txt','standard_physical']]){
 const file=path.join(run,name);if(fs.existsSync(file)){const list=parse(file);report[label]={events:list.length,reference_sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')};if(label==='j2_full_force'){const approx=E.analyze({...c,j2:true},s,365*86400);const diffs=Array.from({length:365},(_,d)=>Math.abs(fraction(approx.intervals,d*86400,(d+1)*86400)-fraction(list,d*86400,(d+1)*86400)));report[label].app_events=approx.intervals.length;report[label].max_daily_fraction_difference=Math.max(...diffs);report[label].scope='Full-force GMAT J2 versus the app node-only approximation; not a matched propagation model.';}}
}
const output=path.resolve(process.argv[2]||path.join(project,'work/gmat-comparison.json'));fs.mkdirSync(path.dirname(output),{recursive:true});if(output===path.join(root,'comparison.json'))throw Error('Choose an output outside the frozen evidence.');fs.writeFileSync(output,JSON.stringify(report,null,2));
console.log(JSON.stringify({passed,textbook_error:maxTextbook,phase_integral_error:maxGeometric,events_app:actual.intervals.length,events_gmat:reference.length,max_entry_s:maxEntry,max_exit_s:maxExit,max_daily_fraction:maxDaily,j2:report.j2_full_force},null,2));
