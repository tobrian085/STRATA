const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright')));}
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1500,height:1050},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
 const state=()=>page.evaluate(()=>SpaceWindows.getState()),api=async(method,...args)=>page.evaluate(([m,a])=>SpaceWindows[m](...a),[method,args]);
 const out=path.resolve(process.argv[3]||path.join(__dirname,'../work/docking-browser-checks')),base=process.argv[2]||'http://127.0.0.1:8773/';fs.mkdirSync(out,{recursive:true});
 const physical=()=>page.locator('#altitude,#inclination,#raan,#phase,#epoch,#end-date,#sun-mode,#j2-enabled').evaluateAll(es=>es.map(e=>[e.id,e.type==='checkbox'?e.checked:e.value]));
 async function drag(handle,x,y,{cancel=false}={}){const r=await page.locator(handle).boundingBox();assert.ok(r,'Drag handle visible: '+handle);await page.mouse.move(r.x+Math.min(r.width/2,110),r.y+r.height/2);await page.mouse.down();await page.mouse.move(x,y,{steps:12});if(cancel)await page.keyboard.press('Escape');await page.mouse.up();}
 async function grid(){return page.locator('#workspace-root').boundingBox();}
 try{
  await page.goto(base);await page.waitForFunction(()=>typeof SpaceWindows!=='undefined'&&!!document.getElementById('thermal-view').dataset.renderer);
  assert.ok(Object.values(await state()).every(pane=>pane.state==='closed'));
  assert.ok(await page.locator('#workspace-empty').isVisible());
  const importCad=page.getByRole('button',{name:'Import CAD',exact:true});
  assert.ok(await importCad.isVisible());
  assert.ok(await page.locator('#viewport-grid').isHidden());
  assert.ok(await page.locator('#window-tray').isHidden());
  await page.locator('#view-menu summary').click();
  await page.locator('#view-thermal').click();
  assert.ok(await page.locator('#thermal-window').isVisible());
  assert.ok(await page.locator('#workspace-empty').isHidden());
  assert.ok(await importCad.isHidden());
  await page.reload();
  await page.waitForFunction(()=>typeof SpaceWindows!=='undefined');
  assert.deepEqual(Object.entries(await state()).filter(([,pane])=>pane.state==='open').map(([id])=>id),['thermal']);
  await page.locator('#view-menu summary').click();
  await page.locator('#window-layout-reset').click();
  assert.equal((await state()).thermal.dock,'left');
  assert.ok(await page.locator('#environment-window').isVisible());
  assert.ok(await page.locator('#playback-window').isVisible());
  await api('close','annual');const before=await physical();
  // Ordinary mouse and keyboard tab selection must work without starting a drag.
  await api('show','geometry');assert.ok(await page.locator('#geometry-window').isVisible());await page.locator('#dock-tab-thermal').click();assert.ok(await page.locator('#thermal-window').isVisible());await page.locator('#dock-tab-geometry').click();assert.ok(await page.locator('#geometry-window').isVisible());
  await page.locator('#dock-tab-geometry').press('Home');assert.ok(await page.locator('#thermal-window').isVisible());await page.locator('#dock-tab-thermal').press('End');assert.ok(await page.locator('#geometry-window').isVisible());
  const neutral=await page.locator('#geometry-view').screenshot();
  // Drag out to float. Capture must survive the tab being removed and the canvas being reparented.
  let g=await grid();await drag('#dock-tab-geometry',g.x+g.width*.55,g.y+g.height*.45);assert.equal((await state()).geometry.dock,null);assert.ok(await page.locator('#geometry-window').isVisible());
  // Dock the floating title at each edge, grouping with any existing pane.
  for(const slot of ['right','top','bottom','left']){
   g=await grid();const point=slot==='right'?[g.x+g.width-12,g.y+g.height*.5]:slot==='left'?[g.x+12,g.y+g.height*.5]:slot==='top'?[g.x+g.width*.5,g.y+12]:[g.x+g.width*.5,g.y+g.height-12];
   const handle=(await state()).geometry.dock?'#dock-tab-geometry':'#geometry-window [data-window-title]';await drag(handle,...point);assert.equal((await state()).geometry.dock,slot,'Actual pointer drop at '+slot);assert.ok(await page.locator('.dock-preview').isHidden());assert.ok(await page.locator('#geometry-window').isVisible());
  }
  // Cancel an in-progress move and restore the exact previous dock/active tab.
  await api('show','thermal');await api('show','geometry');g=await grid();await drag('#dock-tab-geometry',g.x+g.width-12,g.y+g.height*.5,{cancel:true});assert.equal((await state()).geometry.dock,'left');assert.ok(await page.locator('#geometry-window').isVisible());
  await page.locator('#geometry-window .pane-placement').selectOption('floating');assert.equal((await state()).geometry.dock,null);await page.locator('#geometry-window .pane-placement').selectOption('left');assert.equal((await state()).geometry.dock,'left');
  // Layout and tab activation persist across a real reload.
  await api('dock','annual','right');await api('show','environment');await api('minimize','eclipse');await page.reload();await page.waitForFunction(()=>typeof SpaceWindows!=='undefined');assert.equal((await state()).annual.dock,'right');assert.equal((await state()).eclipse.state,'minimized');assert.ok(await page.locator('#environment-window').isVisible());
  // Moving a display pane during playback must keep time advancing and physical values unchanged.
  await page.locator('#time-play').click();const t0=await page.locator('#time-slider').inputValue();g=await grid();await drag('#dock-tab-thermal',g.x+g.width-12,g.y+g.height*.5);assert.equal((await state()).thermal.dock,'right');assert.equal(await page.locator('#time-play').textContent(),'Pause');assert.ok(Number(await page.locator('#time-slider').inputValue())>Number(t0));assert.deepEqual(await physical(),before);await page.locator('#time-play').click();
  await api('show','geometry');await api('dock','geometry','left');await page.locator('#time-reset').click();assert.deepEqual(await physical(),before);assert.equal(await page.locator('#geometry-view').evaluate(c=>c.getContext('webgl').getError()),0);
  // Repeated dock/float restores and maximizing do not dispose/recreate either GL context.
  await api('maximize','geometry');assert.ok((await state()).geometry.maximized);await api('minimize','geometry');await api('show','geometry');assert.ok((await state()).geometry.maximized);await api('maximize','geometry');
  for(let i=0;i<15;i++){await api('float','geometry');await api('dock','geometry',i%2?'left':'right');}await api('dock','geometry','left');assert.equal(await page.locator('#geometry-view').evaluate(c=>c.getContext('webgl').getError()),0);
  // A hidden grid (all panes floating/closed) must still accept a new edge drop.
  for(const id of Object.keys(await state()))await api('close',id);assert.ok(await page.locator('#workspace-empty').isVisible());await api('float','annual');g=await grid();await drag('#annual-window [data-window-title]',g.x+12,g.y+g.height*.5);assert.equal((await state()).annual.dock,'left');
  await api('resetLayout');assert.equal((await state()).geometry.state,'closed');assert.equal((await state()).thermal.dock,'left');await api('close','annual');
  // Paused thermal canvases redraw after resizing, and properties can open above a maximized pane.
  await api('float','thermal');await page.locator('#thermal-window').evaluate(e=>e.style.width='650px');await page.waitForFunction(()=>{const c=document.getElementById('thermal-view');return c.width===Math.round(c.clientWidth*devicePixelRatio);});
  await api('maximize','thermal');await page.locator('#thermal-window [data-settings-target="thermal-settings"]').click();assert.ok(await page.locator('#settings-window').isVisible());await page.locator('#settings-window [data-window-action="close"]').click();await api('resetLayout');await api('close','annual');
  await page.screenshot({path:path.join(out,'snapping-workspace.png'),fullPage:true});
  // The empty-workspace button opens the real picker without using the File menu.
  for(const id of Object.keys(await state()))await api('close',id);
  const modelBeforeImport=await page.locator('#model-name').textContent();
  async function chooseCAD(file){
   const chooser=page.waitForEvent('filechooser');
   await importCad.click();
   assert.equal(await page.locator('#file-menu').getAttribute('open'),null);
   await (await chooser).setFiles(file);
  }
  await chooseCAD({name:'invalid.SLDPRT',mimeType:'application/octet-stream',buffer:Buffer.from('invalid CAD')});
  await page.waitForFunction(()=>document.getElementById('file-status').textContent==='Import failed');
  assert.equal(await page.locator('#model-name').textContent(),modelBeforeImport);
  assert.ok(await importCad.isEnabled());
  await chooseCAD(path.resolve(__dirname,'../CAD Files FOR DEVELOPMENT ONLY/Rocket (Model 1).SLDPRT'));
  await page.waitForFunction(()=>document.getElementById('file-status').textContent==='Imported Rocket (Model 1).SLDPRT');
  assert.equal(await page.locator('#model-name').textContent(),'Rocket (Model 1).SLDPRT');
  assert.deepEqual(Object.entries(await state()).filter(([,pane])=>pane.state==='open').map(([id])=>id),['thermal']);
  assert.ok(await page.locator('#thermal-window').isVisible());
  assert.ok(await importCad.isHidden());
  // Close the active file with multiple panes open, minimized and maximized.
  const openedAt=await page.evaluate(()=>performance.timeOrigin);
  await api('show','geometry');
  await api('show','playback');
  await page.locator('#time-play').click();
  await api('minimize','annual');
  await api('maximize','thermal');
  await page.locator('#file-menu summary').click();
  await page.getByRole('button',{name:'Close Model',exact:true}).click();
  assert.ok(Object.values(await state()).every(pane=>pane.state==='closed'&&!pane.maximized));
  assert.ok(await page.locator('#window-tray').isHidden());
  assert.ok(await page.locator('#model-strip').isHidden());
  assert.equal(await page.locator('#model-name').textContent(),'');
  assert.equal(await page.locator('#thermal-target-name').textContent(),'');
  assert.ok(await page.locator('#thermal-run').isDisabled());
  assert.ok(await page.locator('#export-project').isDisabled());
  assert.equal(await page.locator('#geometry-link').getAttribute('href'),null);
  assert.equal(await page.locator('#time-play').textContent(),'Play');
  assert.ok(await importCad.isVisible());
  assert.equal(await page.evaluate(()=>document.activeElement.id),'workspace-import');
  assert.deepEqual(await physical(),before);
  await chooseCAD(path.resolve(__dirname,'../CAD Files FOR DEVELOPMENT ONLY/Piston.SLDASM'));
  await page.waitForFunction(()=>document.getElementById('model-name').textContent==='Piston.SLDASM');
  assert.ok(await page.locator('#model-strip').isVisible());
  assert.ok(await page.locator('#thermal-window').isVisible());
  assert.equal(await page.evaluate(()=>performance.timeOrigin),openedAt,'Closing and reopening must not reload');
  // Version-1 visibility migration switches only the previous default inspector.
  await page.evaluate(()=>{localStorage.removeItem('spacecad-workspace-layout-v2');localStorage.setItem('spacecad-workspace-windows-v1',JSON.stringify({geometry:'open',thermal:'closed',annual:'minimized'}));});await page.reload();await page.waitForFunction(()=>typeof SpaceWindows!=='undefined');assert.equal((await state()).geometry.state,'closed');assert.equal((await state()).thermal.state,'open');assert.equal((await state()).annual.state,'minimized');
  // Compact viewport remains usable and every placement is available without dragging.
  await page.setViewportSize({width:650,height:800});await api('show','geometry');await page.locator('#geometry-window .pane-placement').selectOption('right');const small=await page.locator('#geometry-view').boundingBox();assert.ok(small.width>0&&small.height>0);await api('resetLayout');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'docking-e2e-results.json'),JSON.stringify({passed:true,pageErrors:errors,checks:['empty first launch, View menu, reload and restore preset','mouse and keyboard grouped tabs','actual drag to float and all four edge snaps','Escape restores docking','placement selector','reload persistence and active tabs','drag during playback preserves physical inputs and clock','repeated GL moves and maximize lifecycle','all-closed grid accepts docking','empty-workspace CAD picker, failure recovery and simulated pane','close model clears panes and metadata, pauses playback and reopens CAD without reload','legacy layout migration','compact screen layout']},null,2));console.log('PASS: Empty first launch, View menu, restore preset, real dock/float gestures, grouped tabs, keyboard/cancel, persistence, playback independence, model close/reopen, native import and compact layout.');
 }catch(error){console.error('PAGE ERRORS',errors);await page.screenshot({path:path.join(out,'docking-test-failure.png'),fullPage:true});console.error('STATE',await state().catch(()=>null));throw error;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
