const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright')));}
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1040},acceptDownloads:true}),errors=[];
 const out=path.resolve(process.argv[3]||'work/j2-browser');fs.mkdirSync(out,{recursive:true});page.on('pageerror',e=>errors.push(e.message));
 const set=values=>page.evaluate(values=>{for(const[id,v]of Object.entries(values)){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));}},values);
 const click=id=>page.locator('#'+id).evaluate(e=>e.click());
 const text=id=>page.locator('#'+id).textContent();
 async function download(id,name){const wait=page.waitForEvent('download');await click(id);const file=path.join(out,name);await(await wait).saveAs(file);return JSON.parse(fs.readFileSync(file,'utf8'));}
 try{
  await page.goto(process.argv[2]||'http://127.0.0.1:8774/');await page.waitForFunction(()=>typeof SpaceSettings!=='undefined');
  await page.evaluate(()=>{SpaceWindows.close('annual');SpaceSettings.select('orbit-settings');});
  await set({altitude:'500',inclination:'51.6',raan:'0',phase:'0',epoch:'2026-01-01T00:00:00','sun-mode':'date'});
  await page.locator('#j2-enabled').evaluate(e=>{e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));});
  await set({'end-date':'2027-01-01T00:00:00'});
  // Superseding edits must cancel the old scan and retain only current results.
  await set({altitude:'600'});await set({altitude:'500'});
  await page.waitForFunction(()=>/5,337 eclipse intervals/.test(document.getElementById('eclipse-progress').textContent),null,{timeout:120000});
  const eclipse=await download('export-eclipse','eclipses.json');assert.equal(eclipse.dynamics.model,'j2-cartesian');assert.equal(eclipse.duration_s,365*86400);assert.equal(eclipse.interval_count,5337);
  await set({'time-slider':'1000000'});assert.equal(await text('time-state'),'Complete');
  const raw=fs.readFileSync(path.resolve(__dirname,'../spacecad/validation/j2-2026/gmat-states.txt'),'utf8').split(/\r?\n/).map(v=>v.trim().split(/\s+/).map(Number)).filter(v=>v.length===7&&v.every(Number.isFinite)).at(-1);
  const numbers=(await text('position')).replace(/,/g,' ').trim().split(/\s+/).map(Number);assert.ok(Math.hypot(...numbers.map((v,i)=>v-raw[i+1]))<.6,'Browser state follows independent GMAT year-end position');
  assert.equal(await text('thermal-current-position'),(await text('position'))+' km');assert.ok((await text('thermal-current-time')).startsWith(await text('time-utc')));
  await page.waitForFunction(()=>!document.getElementById('range-export-json').disabled,null,{timeout:120000});const range=await download('range-export-json','range.json');assert.equal(range.dynamics.model,'j2-cartesian');assert.equal(range.eclipse_summary.interval_count,5337);assert.ok(Math.abs(range.end_state.raan_drift_deg-range.orbit_summary.total_raan_drift_deg)<1e-10);
  await page.evaluate(()=>SpaceSettings.select('validation-settings'));assert.match(await text('validation-current'),/Cartesian J2/);assert.ok(await page.locator('#validation-settings a[href="validation/j2-2026/report.html"]').count());
  assert.equal((await page.request.get(new URL('validation/j2-2026/report.html',page.url()).href)).status(),200);
  await page.screenshot({path:path.join(out,'j2-validation.png'),fullPage:true});
  await click('clear-end-date');await click('time-one-orbit');await page.evaluate(()=>SpaceSettings.select('thermal-settings'));
  await set({'thermal-material':'Synthetic J2 regression','thermal-mass':'10','thermal-cp':'500','thermal-material-source':'Synthetic regression values','thermal-alpha':'.4','thermal-epsilon':'.8','thermal-surface-source':'Synthetic optical regression','thermal-initial-c':'20'});
  await click('thermal-run');await page.waitForFunction(()=>document.getElementById('thermal-run-notice').dataset.state==='ready',null,{timeout:90000});
  const result=await download('thermal-export','thermal.json');assert.equal(result.orbit.j2,true);assert.equal(result.execution_mode,'background-worker');
  await set({'time-elapsed':'1500'});assert.equal(await text('thermal-current-position'),(await text('position'))+' km');assert.equal(await text('thermal-current-sunlight'),'Earth shadow');assert.equal(await text('thermal-current-absorbed'),'0 W');assert.notEqual(await text('thermal-current-temperature'),'20 °C');
  const elapsed=await page.locator('#thermal-orbit-state').getAttribute('data-elapsed');await click('thermal-play-orbit');await page.waitForFunction(t=>Number(document.getElementById('thermal-orbit-state').dataset.elapsed)>Number(t),elapsed);await click('thermal-play-orbit');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,page_errors:errors,checks:['year-long cooperative scan and superseding edits','5337 actual browser eclipse intervals','year-end position vs independent GMAT','date-range exact drift and J2 dynamics','current Validation report link','shared orbit/thermal XYZ and UTC','actual J2 thermal worker and eclipse heat input','playback still advances independently']},null,2));
  console.log('PASS: Actual browser year-long J2 schedule, GMAT year-end state, range report, current validation pane, thermal worker/shadow and playback.');
 }catch(error){console.error('Eclipse:',await text('eclipse-progress'),'Thermal:',await text('thermal-status'),'Page errors:',errors);await page.screenshot({path:path.join(out,'failure.png'),fullPage:true});throw error;}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
