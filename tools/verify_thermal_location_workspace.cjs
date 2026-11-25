const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright')));}
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1040}}),errors=[];
 const out=path.resolve(process.argv[3]||'work/thermal-location-checks');fs.mkdirSync(out,{recursive:true});
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const Native=window.Worker;window.__thermalJobs=[];window.__thermalResults=[];window.Worker=class extends Native{
  constructor(...args){super(...args);this.addEventListener('message',e=>{if(e.data.type==='complete')window.__thermalResults.push(e.data.result);});}
  postMessage(message,...args){window.__thermalJobs.push(message);setTimeout(()=>{super.postMessage(message,...args);},250);}
 };});
 const read=id=>page.locator('#'+id).textContent(),state=()=>page.locator('#thermal-run-notice').getAttribute('data-state');
 const set=values=>page.evaluate(values=>{for(const[id,value]of Object.entries(values)){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));}},values);
 const click=id=>page.locator('#'+id).evaluate(e=>e.click());
 const seek=tick=>set({'time-slider':String(tick)});
 const ready=()=>page.waitForFunction(()=>document.getElementById('thermal-run-notice').dataset.state==='ready',null,{timeout:90000});
 const count=()=>page.evaluate(()=>window.__thermalJobs.length);
 const number=s=>Number(s.replace(/,/g,'').match(/-?\d+(?:\.\d+)?/)[0]);
 try{
  await page.goto(process.argv[2]||'http://127.0.0.1:8774/');await page.waitForFunction(()=>typeof SpaceSettings!=='undefined');
  await page.evaluate(()=>{SpaceWindows.close('annual');SpaceSettings.select('thermal-settings');});
  await set({altitude:'500',inclination:'0',raan:'0',phase:'0','sun-mode':'manual','sun-ra':'0','sun-dec':'0','sun-distance':'1'});
  await page.locator('#j2-enabled').evaluate(e=>{e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));});await click('time-one-orbit');
  await set({'thermal-material':'Synthetic location test','thermal-mass':'10','thermal-cp':'500','thermal-material-source':'Synthetic values','thermal-alpha':'.4','thermal-epsilon':'.8','thermal-surface-source':'Synthetic optical values','thermal-initial-c':'20'});
  await page.waitForTimeout(550);assert.equal(await count(),0,'Location edits must not invent properties or start an unsolicited first run');
  await click('thermal-run');await ready();assert.equal(await count(),1);
  async function verify(tick){await seek(tick);const expected=await page.evaluate(()=>{
   const r=window.__thermalResults.at(-1),t=Number(document.getElementById('thermal-orbit-state').dataset.elapsed),light=SpaceThermal.sceneAtTime(r.orbit,r.scene,t).light;
   const values=SpaceThermal.atTime(r,t,light);return SpaceThermal.averageState(values,r.setup);
  });assert.ok(Math.abs(number(await read('thermal-current-temperature'))-expected.temperature_c)<.011);assert.match(await read('thermal-current-trend'),/°C\/min/);return await read('thermal-current-temperature');}
  const initial=await verify(0);assert.equal(initial,'20 °C');const half=await verify(500000);assert.notEqual(half,initial);assert.equal(await read('thermal-current-sunlight'),'Earth shadow');assert.equal(await read('thermal-current-absorbed'),'0 W');assert.match(await read('thermal-current-trend'),/^Cooling/);await verify(0);assert.equal(await verify(500000),half);
  const jobs=await count();await page.evaluate(()=>SpaceWindows.close('settings'));
  await set({phase:'90'});assert.equal(await read('thermal-current-temperature'),'Not calculated');assert.equal(await read('thermal-current-trend'),'—');assert.ok(await page.locator('#thermal-export').isDisabled());
  await set({phase:'100'});await set({phase:'110'});await page.waitForFunction(n=>window.__thermalJobs.length>n,jobs);await ready();assert.equal(await count(),jobs+1,'Rapid edits coalesce into one run');assert.equal(await page.evaluate(()=>window.__thermalResults.at(-1).orbit.argument_of_latitude_deg),110);assert.ok(await page.locator('#settings-window').isHidden());assert.equal(await read('thermal-current-temperature'),'20 °C');await verify(400000);
  const autoJobs=await count();await set({'sun-distance':'2'});await page.waitForFunction(n=>window.__thermalJobs.length>n,autoJobs);await ready();assert.equal(await page.evaluate(()=>window.__thermalResults.at(-1).scene.sun.distance_au),2);
  // A second edit while a recalculation is running must retire that worker.
  const interrupted=await count();await set({phase:'130'});await page.waitForFunction(n=>window.__thermalJobs.length>n,interrupted);await set({phase:'150'});await ready();assert.equal(await page.evaluate(()=>window.__thermalResults.at(-1).orbit.argument_of_latitude_deg),150);await verify(600000);
  const beforeCancel=await count();await set({phase:'160'});await page.waitForFunction(n=>window.__thermalJobs.length>n,beforeCancel);await click('thermal-cancel');await page.waitForTimeout(750);assert.equal(await state(),'cancelled');assert.equal(await read('thermal-current-temperature'),'Not calculated');const cancelled=await count();await set({phase:'170'});await page.waitForTimeout(700);assert.equal(await count(),cancelled);
  await click('thermal-run');await ready();const beforeProperty=await count();await set({'thermal-mass':'20'});await set({phase:'180'});await page.waitForTimeout(700);assert.equal(await count(),beforeProperty);assert.equal(await read('thermal-current-temperature'),'Not calculated');
  await click('thermal-run');await ready();await set({altitude:'-1'});const invalid=await count();await page.waitForTimeout(700);assert.equal(await count(),invalid);assert.ok(await page.locator('#thermal-play-orbit').isDisabled());assert.equal(await read('thermal-current-temperature'),'Not calculated');
  await set({altitude:'500'});await click('thermal-run');await ready();const playbackJobs=await count();await page.evaluate(()=>SpaceWindows.close('settings'));await click('thermal-play-orbit');await page.waitForTimeout(500);await click('thermal-play-orbit');assert.equal(await count(),playbackJobs);assert.ok(Number(await page.locator('#thermal-orbit-state').getAttribute('data-elapsed'))>0);
  await page.screenshot({path:path.join(out,'live-location-temperature.png'),fullPage:true});assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,pageErrors:errors,checks:['average follows timeline and eclipse cooling','deterministic seeking preserves initial temperature','clear stale results and color while updating','coalesce rapid physical edits','refresh Sun distance','retire superseded in-flight work','automatic run preserves closed windows','cancel disables following','property edits require Run','invalid scene prevents calculation','playback samples history without rerunning']},null,2));
  console.log('PASS: Live temperature/trend, location and Sun auto-refresh, edit races, cancellation, strict setup validation, closed windows and independent playback.');
 }catch(error){await page.screenshot({path:path.join(out,'failure.png'),fullPage:true});console.error('Run:',await state(),await read('thermal-run-message'),'Page errors:',errors);throw error;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
