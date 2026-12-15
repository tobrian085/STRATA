/* Run the frozen Windows app in an isolated WebView2 profile. */
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {comparePistonResponse}=require('./verify_sun_response_workspace.cjs');
const {execFileSync,spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
let chromium;
try{({chromium}=require('playwright'));}
catch{({chromium}=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright')));}

async function hashFile(file){
 return crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
}

async function waitFor(lookup,message,timeout=20000){
 const deadline=Date.now()+timeout;
 while(Date.now()<deadline){
  const value=await lookup();
  if(value)return value;
  await delay(200);
 }
 throw Error(message);
}

async function verify(){
 const exe=path.resolve(process.argv[2]||'outputs/desktop/STRATA-portable/STRATA.exe');
 const serviceCheck=process.argv.includes('--check-packed-service');
 const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'strata-desktop-test-'));
 const profile=path.join(scratch,'profile');
 const portFile=path.join(profile,'WebView2','EBWebView','DevToolsActivePort');
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!(/^(path|python.*|virtual_env|codex.*|webview2_additional_browser_arguments)$/i.test(key))));
 env.Path=path.join(process.env.SystemRoot,'System32');
 env.STRATA_DESKTOP_PROFILE=profile;
 env.STRATA_DESKTOP_PORT='0';
 if(!serviceCheck)env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=0 --remote-debugging-address=127.0.0.1';
 const child=spawn(exe,[],{cwd:scratch,env,stdio:'ignore'});
 const exited=new Promise(resolve=>child.once('exit',resolve));
 let spawnError;
 child.on('error',error=>{spawnError=error;});
 let browser,base,completed=false;
 try{
  function checkProcess(){
   if(spawnError)throw spawnError;
   if(child.exitCode!==null)throw Error('STRATA exited during startup: '+child.exitCode);
  }
  async function readWhenPresent(file){
   checkProcess();
   try{return await fs.readFile(file,'utf8');}
   catch(error){if(error.code!=='ENOENT')throw error;return '';}
  }
  let page;
  if(serviceCheck){
   // Exercise the identical packaged UI and importer when the host blocks WebView2's renderer.
   const url=await waitFor(async()=>(
    /STRATA workspace: (http:\/\/127\.0\.0\.1:\d+\/\?desktop=1)/
     .exec(await readWhenPresent(path.join(profile,'desktop.log')))?.[1]
   ),'STRATA did not start its packaged service.');
   browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
   page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:960}});
   await page.goto(url);
  }else{
   const port=await waitFor(async()=>Number((await readWhenPresent(portFile)).split(/\r?\n/)[0]),
    'STRATA did not initialize its WebView2 window.');
   browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{noDefaults:true,timeout:15000});
   page=await waitFor(()=>browser.contexts()[0]?.pages().find(p=>p.url().includes('?desktop=1')),
    'The desktop workspace did not load.');
  }
  base=new URL(page.url()).origin;
  const errors=[],workers=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('worker',worker=>workers.push(worker.url()));
  const initialMenu=page.locator('#file-menu summary');
  assert.match(await page.title(),/^STRATA/);
  await page.locator('#workspace-import').waitFor({state:'visible'});
  await assertEmptyWorkspace();
  await page.evaluate(()=>{
   SpaceWindows.show('environment');
   SpaceWindows.show('annual');
   SpaceWindows.minimize('annual');
  });
  await page.reload({waitUntil:'load'});
  await assertEmptyWorkspace();

  async function assertEmptyWorkspace(){
   assert.ok(await page.locator('#workspace-import').isVisible());
   assert.ok(await page.locator('#model-strip').isHidden());
   assert.ok(await page.locator('#window-tray').isHidden());
   assert.ok(await page.evaluate(()=>Object.values(SpaceWindows.getState()).every(pane=>pane.state==='closed')));
   const footer=await page.locator('footer').boundingBox();
   const workspace=await page.locator('#workspace-root').boundingBox();
   assert.ok(footer&&workspace&&footer.y>=workspace.y+workspace.height-1,'The footer should stay below the model strip and workspace.');
  }

  async function choose(button,file,modelName){
   if(button==='#import-open')await initialMenu.click();
   const selecting=page.waitForEvent('filechooser');
   await page.locator(button).click();
   await (await selecting).setFiles(file);
   await page.waitForFunction(name=>document.getElementById('model-name').textContent===name,modelName);
  }
  async function closeModel(){
   await initialMenu.click();
   await page.locator('#close-model').click();
   await assertEmptyWorkspace();
   assert.equal(await page.locator('#file-status').textContent(),'');
  }

  async function saveJson(selector,expectedName){
   let name,text;
   if(serviceCheck){
    const saving=page.waitForEvent('download');
    await page.locator(selector).click();
    const download=await saving;
    name=download.suggestedFilename();
    text=await fs.readFile(await download.path(),'utf8');
   }else{
    // Read the result handed to the native save dialog inside WebView2.
    await page.evaluate(()=>{
     window.strataTestDownload=null;
     if(window.strataTestDownloadHook)return;
     window.strataTestDownloadHook=true;
     const click=HTMLAnchorElement.prototype.click;
     HTMLAnchorElement.prototype.click=function(){
      if(!this.download||!this.href.startsWith('blob:'))return click.call(this);
      const name=this.download;
      fetch(this.href).then(response=>response.text()).then(text=>{window.strataTestDownload={name,text};});
     };
    });
    await page.locator(selector).click();
    const saved=await page.waitForFunction(()=>window.strataTestDownload||null);
    ({name,text}=await saved.jsonValue());
   }
   assert.equal(name,expectedName);
   return {name,text};
  }

  const cad=path.resolve(__dirname,'../CAD Files FOR DEVELOPMENT ONLY');
  const rocket='Rocket (Model 1).SLDPRT';
  await choose('#workspace-import',path.join(cad,rocket),rocket);
  assert.match(await page.locator('#model-mesh').textContent(),/748 decoded triangles/);
  await initialMenu.click();
  await page.locator('#geometry-link').click();
  await page.frameLocator('#desktop-report-frame').getByRole('heading',{name:rocket,exact:true}).waitFor();
  await page.getByRole('button',{name:'Close report',exact:true}).click();
  await initialMenu.click();
  await page.locator('#geometry-link').click();
  await page.frameLocator('#desktop-report-frame').getByRole('heading',{name:rocket,exact:true}).waitFor();
  // Invoke Close Model while the native report dialog has focus.
  await page.locator('#close-model').evaluate(button=>button.click());
  await page.locator('#desktop-report').waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.getElementById('desktop-report-frame').hasAttribute('src'));
  await assertEmptyWorkspace();

  const piston='Piston.SLDASM';
  const pistonPath=path.join(cad,piston);
  const pistonHash=await hashFile(pistonPath);
  await choose('#workspace-import',pistonPath,piston);
  assert.match(await page.locator('#model-mesh').textContent(),/16,496 decoded triangles · 4 components/);
  await page.locator('#thermal-window [data-settings-target="thermal-settings"]').click();
  await page.locator('#thermal-material-manual').check();
  await page.locator('#thermal-surface-manual').check();
  // Synthetic inputs exercise the solver and the portable WebView2 worker.
  for(const [id,value] of Object.entries({
   'thermal-material':'Desktop verification material','thermal-cp':'500','thermal-mass':'10',
   'thermal-material-source':'Synthetic verification inputs','thermal-alpha':'.4','thermal-epsilon':'.8',
   'thermal-surface-source':'Synthetic verification finish',
  }))await page.locator('#'+id).fill(value);
  await page.locator('#thermal-run').click();
  await page.waitForFunction(()=>!document.getElementById('thermal-export').disabled,null,{timeout:90000});
  assert.equal(await page.locator('#thermal-live-rows tr').count(),1);

  await initialMenu.click();
  const {name,text}=await saveJson('#export-project','STRATA-project.strata.json');
  const project=JSON.parse(text);
  assert.equal(project.format,'strata-project');
  assert.equal(project.model.components.length,4);
  assert.equal(project.setup.thermal_setup.profiles[0].mass_kg,10);
  await page.locator('#analysis-menu summary').click();
  await page.locator('#data-sun-response').click();
  await page.locator('#sun-response-count').fill('16');
  await page.locator('#sun-response-resolution').fill('4');
  await page.locator('#sun-response-run').click();
  const responseStatus=page.locator('#sun-response-status');
  await page.waitForFunction(()=>['ready','error'].includes(document.getElementById('sun-response-status').dataset.state),null,{timeout:120000});
  assert.equal(await responseStatus.getAttribute('data-state'),'ready',await responseStatus.textContent());
  const response=await saveJson('#sun-response-save','STRATA-sun-direction-response.json');
  const axes=comparePistonResponse(project.model,JSON.parse(response.text),pistonHash);
  assert.ok(workers.some(url=>url.includes('/sun_response_worker.js')),'Packaged response map worker loaded.');
  console.log('Piston response map: '+axes.map(axis=>
   axis.axis+' '+(100*Math.abs(axis.calculated_total_m2-axis.reference_total_m2)/axis.reference_total_m2).toFixed(4)+'% total area error'
  ).join(', '));
  assert.equal(await hashFile(pistonPath),pistonHash);
  await closeModel();
  assert.ok(await page.locator('#sun-response-save').isDisabled());
  assert.ok(await page.locator('#thermal-export').isDisabled());
  await choose('#workspace-import',{name,mimeType:'application/json',buffer:Buffer.from(text)},piston);
  assert.deepEqual(errors,[]);

  const powershell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const command='$p=Get-Process -Id '+child.pid+' -ErrorAction Stop; if($p.MainWindowTitle -ne "STRATA" -or !$p.CloseMainWindow()){exit 2}';
  execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true});
  assert.equal(await Promise.race([exited,delay(15000,-1)]),0,'Closing the Windows window should exit cleanly.');
  await assert.rejects(fetch(base+'/api/status'),'The loopback import service should stop with its window.');
  completed=true;
  console.log('PASS: '+(serviceCheck?'Frozen STRATA window and packaged workspace tested in Chrome':'Frozen STRATA workspace tested in WebView2')+
   '; bundled Python without system Python on PATH, part and assembly import, model report, thermal worker, Piston response map, project export and reopen, empty startup with saved panes, model report and strip cleanup, and native window/service shutdown.');
 }catch(error){
  try{console.error((await fs.readFile(path.join(profile,'desktop.log'),'utf8')).split(/\r?\n/).slice(-30).join('\n'));}
  catch{}
  console.error('Desktop verification files:',scratch);
  throw error;
 }finally{
  if(child.exitCode===null)child.kill();
  if(browser?.isConnected())await browser.close().catch(()=>{});
  if(completed&&path.dirname(scratch)===os.tmpdir()&&path.basename(scratch).startsWith('strata-desktop-test-')){
   await fs.rm(scratch,{recursive:true,force:true,maxRetries:4,retryDelay:500});
  }
 }
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
