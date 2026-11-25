const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright')));}
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const base=process.argv[2]||'http://127.0.0.1:8773/',out=path.resolve(process.argv[3]||path.join(__dirname,'../work/thermal-orbit-checks'));fs.mkdirSync(out,{recursive:true});
 const errors=[],pages=[];
 async function open(mode='normal'){
  const p=await browser.newPage({viewport:{width:1440,height:1040},acceptDownloads:true});pages.push(p);p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(mode=>{if(mode==='missing')window.Worker=undefined;if(mode==='throw')window.Worker=class{constructor(){throw Error('Synthetic unavailable worker');}};if(mode==='silent')window.Worker=class{constructor(){window.__silentWorker=this;}postMessage(){}terminate(){this.terminated=true;}};},mode);
  await p.goto(base);await p.waitForFunction(()=>typeof SpaceSettings!=='undefined');await p.evaluate(()=>{SpaceWindows.close('annual');SpaceSettings.select('thermal-settings');});
  await p.evaluate(()=>{
   for(const [id,value] of Object.entries({altitude:'500',inclination:'0',raan:'0',phase:'0','sun-mode':'manual','sun-ra':'0','sun-dec':'0','sun-distance':'1'})){
    const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));
   }
   const j=document.getElementById('j2-enabled');j.checked=false;j.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('time-one-orbit').click();
  });return p;
 }
 const text=(p,id)=>p.locator('#'+id).textContent();
 async function set(p,values){await p.evaluate(values=>{for(const[id,v]of Object.entries(values)){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}},values);}
 async function configure(p){await set(p,{'thermal-material':'Synthetic test article','thermal-mass':'10','thermal-cp':'500','thermal-material-source':'Synthetic regression values, not measured CAD properties','thermal-alpha':'.4','thermal-epsilon':'.8','thermal-surface-source':'Synthetic optical regression values','thermal-initial-c':'20'});}
 async function seek(p,tick){await p.locator('#time-slider').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},tick);}
 async function result(p,name){await p.waitForFunction(()=>document.getElementById('thermal-run-notice').dataset.state==='ready',null,{timeout:90000});const d=p.waitForEvent('download');await p.locator('#thermal-export').click();const file=path.join(out,name+'.json');await(await d).saveAs(file);return JSON.parse(fs.readFileSync(file,'utf8'));}
 async function state(p){assert.equal(await text(p,'thermal-current-position'),await text(p,'position')+' km');assert.ok((await text(p,'thermal-current-time')).startsWith(await text(p,'time-utc')));}
 try{
  const p=await open();await state(p);assert.equal(await text(p,'thermal-current-temperature'),'Not calculated');await p.locator('#thermal-run').click();
  assert.equal(await p.locator('#thermal-run-notice').getAttribute('data-state'),'blocked');assert.equal(await p.locator('[aria-invalid="true"]').getAttribute('id'),'thermal-material');assert.ok(await p.locator('#thermal-export').isDisabled());
  await configure(p);await set(p,{'thermal-surface-source':''});await p.locator('#thermal-run').click();assert.equal(await p.locator('[aria-invalid="true"]').getAttribute('id'),'thermal-surface-source');assert.ok(await p.locator('#thermal-page-material').isVisible());
  await set(p,{'thermal-surface-source':'Synthetic optical reference','thermal-alpha':'1.1'});await p.locator('#thermal-run').click();assert.equal(await p.locator('[aria-invalid="true"]').getAttribute('id'),'thermal-alpha');
  await set(p,{'thermal-alpha':'.4'});await seek(p,500000);const before=await p.locator('#time-slider').inputValue();assert.equal(await text(p,'thermal-current-sunlight'),'Earth shadow');
  await p.locator('#thermal-run').click();assert.equal(await p.locator('#thermal-run-notice').getAttribute('data-state'),'running');assert.ok(await p.locator('#thermal-run').isDisabled());
  const normal=await result(p,'worker-results');assert.equal(normal.execution_mode,'background-worker');assert.equal(await p.locator('#time-slider').inputValue(),before);await state(p);assert.equal(await text(p,'thermal-current-absorbed'),'0 W');assert.equal(await text(p,'thermal-current-beam'),'0 W/m²');
  const t=Number(await p.locator('#thermal-orbit-state').getAttribute('data-elapsed')),h=normal.history;let b=h.findIndex(x=>x.elapsed_s>=t);const a=h[b-1],z=h[b],expected=a.temperature_k[0]+(z.temperature_k[0]-a.temperature_k[0])*(t-a.elapsed_s)/(z.elapsed_s-a.elapsed_s)-273.15;
  const number=s=>Number(s.replace(/,/g,'').match(/-?\d+(?:\.\d+)?/)[0]);assert.ok(Math.abs(number(await text(p,'thermal-current-temperature'))-expected)<.011);assert.ok(Math.abs(expected-20)>.1,'A run at half orbit shows integrated history, not the initial temperature');
  const half=await text(p,'thermal-current-temperature');await seek(p,0);assert.match(await text(p,'thermal-current-sunlight'),/Sunlit/);assert.equal(await text(p,'thermal-current-temperature'),'20 °C');assert.ok(number(await text(p,'thermal-current-absorbed'))>0);await seek(p,500000);assert.equal(await text(p,'thermal-current-temperature'),half);
  assert.equal(await p.locator('#thermal-progress').evaluate(e=>e.value),1);assert.ok(await p.locator('#thermal-cancel').isDisabled());
  await p.evaluate(()=>SpaceWindows.close('settings'));const physical=await p.locator('#altitude,#inclination,#raan,#phase,#epoch,#sun-ra,#sun-dec').evaluateAll(es=>es.map(e=>e.value));
  await p.locator('#thermal-play-orbit').click();await p.waitForFunction(t=>Number(document.getElementById('thermal-orbit-state').dataset.elapsed)>t,t);await p.locator('#thermal-play-orbit').click();assert.equal(await text(p,'time-state'),'Paused');await state(p);assert.deepEqual(await p.locator('#altitude,#inclination,#raan,#phase,#epoch,#sun-ra,#sun-dec').evaluateAll(es=>es.map(e=>e.value)),physical);
  await p.screenshot({path:path.join(out,'thermal-linked-orbit.png'),fullPage:true});await set(p,{altitude:'600'});assert.ok(await p.locator('#thermal-export').isDisabled());assert.equal(await text(p,'thermal-current-temperature'),'Not calculated');await set(p,{altitude:'-1'});assert.ok(await p.locator('#thermal-play-orbit').isDisabled());assert.equal(await text(p,'thermal-current-position'),'—');
  for(const mode of ['missing','throw','silent']){
   const q=await open(mode);await configure(q);await q.locator('#thermal-run').click();const r=await result(q,mode+'-results');assert.equal(r.execution_mode,'cooperative-local');assert.equal(r.history.length,normal.history.length);assert.ok(Math.abs(r.history.at(-1).temperature_k[0]-normal.history.at(-1).temperature_k[0])<1e-9,mode+' fallback must use identical physics');await q.close();
  }
  const q=await open('silent');await configure(q);await q.locator('#thermal-run').click();await q.locator('#thermal-cancel').click();await q.evaluate(packet=>window.__silentWorker.onmessage({data:{type:'complete',result:packet}}),normal);assert.equal(await q.locator('#thermal-run-notice').getAttribute('data-state'),'cancelled');assert.ok(await q.locator('#thermal-export').isDisabled());assert.equal(await text(q,'thermal-current-temperature'),'Not calculated');assert.ok(await q.evaluate(()=>window.__silentWorker.terminated));
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,pageErrors:errors,checks:['visible validation and correct field/page focus','progress and disabled duplicate Run','shared XYZ/UTC/Sun/eclipse','half-orbit Run preserves timeline and displays history','deterministic backward/forward seeking','Play orbit uses existing clock without changing physical setup','scene edit invalidates results','invalid scene disables playback','missing/throwing/silent worker fallbacks use identical solver','cancellation rejects stale completion']},null,2));console.log('PASS: Thermal Run feedback, shared orbit/UTC/shadow, history at selected position, playback, invalidation, three worker fallbacks and stale-result cancellation.');
 }catch(e){for(const [i,p]of pages.entries())if(!p.isClosed()){console.error(i,await text(p,'thermal-run-message').catch(()=>''));await p.screenshot({path:path.join(out,'failure-'+i+'.png'),fullPage:true});}console.error('PAGE ERRORS',errors);throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
