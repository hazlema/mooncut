// Exercise the built editor both as a portable file and through an isolated
// loopback handler. No real server, user library or model is contacted.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {makeLibrary} from '../server/library.mjs';
import {makeHandler} from '../server/server.mjs';

const html=new URL('../MoonCut.html',import.meta.url).href;
const url='http://127.0.0.1:'+(process.env.PORT||'4318')+'/';
const root=await mkdtemp(join(tmpdir(),'mooncut-folders-'));
const errors=[];
const browser=await chromium.launch();
async function exercise(disk){
  const page=await browser.newPage({viewport:{width:1380,height:820}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  if(disk){
    const handle=makeHandler({library:makeLibrary(root),run:()=>assert.fail('Unexpected provider call')});
    await page.route(url+'**',async route=>{
      const request=route.request(),target=new URL(request.url());
      assert.ok(['/','/config','/library'].includes(target.pathname));
      const req={url:target.pathname,method:request.method(),headers:{...request.headers(),host:target.host},
        setEncoding(){},async *[Symbol.asyncIterator](){yield request.postData()}};
      const res={setHeader(){},writeHead(status,headers){this.status=status;this.headers=headers},end(body){this.body=body}};
      await handle(req,res);
      await route.fulfill({status:res.status,body:res.body,headers:res.headers});
    });
  }
  const q=s=>page.locator(s);
  const shot=async name=>{
    if(!disk&&process.env.MOONCUT_TEST_SHOTS)await page.screenshot({path:join(process.env.MOONCUT_TEST_SHOTS,name+'.png')});
  };
  const row=name=>q('.workspaceRow').filter({has:page.getByText(name,{exact:true})});
  const folder=async name=>{
    await row(name).locator('.workspaceSelect').click();await q('#createProject:enabled').waitFor();
    assert.equal(await q('#projectsFolder').textContent(),name);
  };
  const select=async(name,project)=>{
    await folder(name);
    if(project)await row(project).locator('.projectSelect').click();
    else if(await q('.projectSelect').count())await q('.projectSelect').first().click();
    else await q('#createProject').click();
  };
  const pick=async()=>{await q('#openWorkspaces').click();await q('#createWorkspace:enabled').waitFor()};
  const done=()=>q('#dialog').waitFor({state:'hidden'});
  const switchTo=async(name,save)=>{
    await pick();await select(name);
    await q(save?'#saveWorkspaceSwitch':'#skipWorkspaceSave').click();await done();
    assert.equal(await q('#workspaceName').textContent(),name);
  };
  const command=async title=>{await q('#project').click();await q('#menu').getByText(title,{exact:true}).click()};
  const rename=async name=>{
    await command('Rename project');await q('dialog input').fill(name);await q('dialog input').press('Enter');
  };
  const state=()=>page.evaluate(()=>({name:Scenes.name,location:AssetBrowser.location(),active:Scenes.project().active,
    scenes:Scenes.project().scenes.map(({scene,frame,folded})=>({frame,folded,layers:scene.layers.map(l=>l.name)})),
    svg:[...files.values()].some(xml=>xml.includes('data-mooncut-rig')),images:assets.size}));
  const cards=()=>page.evaluate(()=>AssetStore.send({action:'workspaces'}));
  const projects=()=>page.evaluate(async()=>(await AssetStore.send({action:'projects',workspace:AssetBrowser.location().workspace})).projects);
  const browse=async()=>{await q('#openProjects').click();await q('#createProject:enabled').waitFor()};
  const load=async(name,save=false)=>{
    await row(name).locator('.projectSelect').click();
    await q(save?'#saveWorkspaceSwitch':'#skipWorkspaceSave').click();await done();
  };
  await page.goto(disk?url:html);
  await q('#openWorkspaces:enabled').waitFor();
  assert.equal(await q('#workspaceName').innerText(),'default');
  assert.equal(await q('#currentScene').innerText(),'Scene 1');
  await rename('Spotlight');
  await q('#openAssets').click();await q('.assetTile').filter({hasText:'Lamp'}).click();
  await q('.assetLayout:not([aria-busy])').waitFor();
  await q('#newEpisode').click();await q('#assetName').fill('Pilot');await q('#assetName').press('Enter');
  await q('.assetShade').waitFor({state:'hidden'});await q('#doneAssets').click();await done();
  await page.evaluate(()=>seek(36));
  await q('#currentScene').press('Enter');await q('#sceneGrid').waitFor();
  assert.equal(await q('#sceneLocation').textContent(),'default / Pilot');
  await q('#newScene').click();await q('#doneScenes').click();
  const png=await page.evaluate(()=>canvas.toDataURL().split(',')[1]);
  await q('#file').setInputFiles({name:'Portrait.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.waitForFunction(()=>scene.layers.some(l=>l.name==='Portrait'));
  await page.evaluate(()=>seek(58));
  const original=await state();
  assert.equal(original.active,1);assert.equal(original.svg,true);
  assert.ok(original.images>1,'the PNG and the individual parts of the lamp should be decoded');
  const undo=await page.evaluate(()=>undoStack.length);
  await q('#chat textarea').fill('pending direction');
  await pick();
  assert.equal(await q('#workspaceStorage').innerText(),disk?'Workspaces folder':'This browser');
  assert.equal(await q('.workspaceSelect[aria-current=true] strong').textContent(),'default');
  assert.equal(await q('.workspaceStats').innerText(),'0 projects · 2 assets');
  assert.match(await q('.workspaceDate').innerText(),/Modified/);
  await q('.workspaceCover img').evaluate(img=>img.decode());
  await row('default').locator('.workspaceEdit').click();
  await q('#workspaceDescription').fill('A mouse & a lamp');
  await q('#submitWorkspaceDetails').click();await q('.workspaceNote').waitFor();
  assert.equal((await cards())[0].description,'A mouse & a lamp');
  await q('#createWorkspace').click();
  for(const [input,problem] of [['../wrong',/folder name/],['Default',/already/]]){
    await q('#workspaceFolder').fill(input);await q('#submitWorkspaceDetails').click();
    assert.match(await q('#workspaceIssue').innerText(),problem);
  }
  await q('#workspaceFolder').fill('Shorts');
  await q('#workspaceDescription').fill('One-minute stories');
  await q('#submitWorkspaceDetails').click();
  assert.match(await q('#workspaceSwitchText').innerText(),/Spotlight.*default.*Shorts/);
  await page.keyboard.press('Escape');await q('#workspaceBrowse').waitFor();
  assert.equal((await cards()).length,1,'cancel must not create a folder');
  await folder('default');await q('.workspaceEmpty').waitFor();
  await q('#workspaceBack').click();await q('#createWorkspace:enabled').waitFor();
  await q('#closeWorkspaces').click();await done();
  assert.deepEqual(await state(),original);
  assert.equal(await q('#chat textarea').inputValue(),'pending direction');
  assert.equal(await page.evaluate(()=>undoStack.length),undo);
  await pick();await q('#createWorkspace').click();await q('#workspaceFolder').fill('Shorts');
  await q('#workspaceDescription').fill('One-minute stories');await q('#workspaceFolder').press('Enter');
  await q('#saveWorkspaceSwitch').click();await done();
  const empty=await state();
  assert.deepEqual(empty.location,{workspace:'Shorts',episode:null});assert.equal(empty.scenes.length,1);
  assert.deepEqual(empty.scenes[0].layers,['Background']);assert.equal(empty.svg,false);assert.equal(empty.images,0);
  assert.equal(await q('#chat textarea').inputValue(),'');assert.equal(await q('#currentScene').innerText(),'Scene 1');
  assert.ok(await q('#undo').isDisabled());
  await q('#openAssets').click();await q('.assetLayout:not([aria-busy])').waitFor();
  assert.equal(await q('#assetWorkspace').inputValue(),'Shorts');assert.equal(await q('.assetTile').count(),0);
  await q('#closeAssets').click();await done();
  await rename('First short');
  await command('Save to workspace');
  await page.waitForFunction(()=>$('#toast').textContent==='Saved to Shorts.');
  if(!disk){
    // An older portable editor stored just one project pointer in the
    // workspace. Keep its original IndexedDB value under the same numeric ID.
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('mooncut-assets',1);
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('library','readwrite'),store=tx.objectStore('library');
        const request=store.get(0);
        request.onsuccess=()=>{
          const catalog=request.result,group=catalog.workspaces.find(w=>w.name==='Shorts');
          group.project=group.projects[0];delete group.projects;
          group.project.file=group.project.id+'-First short.mooncut';
          store.put(catalog,0);
        };
        tx.oncomplete=()=>{db.close();resolve()};
        tx.onabort=()=>reject(tx.error);
      };
    }));
  }
  await rename('Unsaved title');
  await command('Save as…');
  assert.equal(await q('#projectName').inputValue(),'Unsaved title');
  await q('#cancelProjectSave').click();await done();
  assert.equal((await cards()).find(row=>row.name==='Shorts').project,'First short');
  await pick();
  assert.equal(await row('Shorts').locator('.workspaceNote').innerText(),'One-minute stories');
  assert.equal(await row('default').locator('.workspaceStats').innerText(),'1 project · 2 assets');
  assert.match(await row('default').locator('img').getAttribute('src'),/^data:image\//);
  await select('default');await q('#cancelWorkspaceSwitch').click();
  await q('#closeWorkspaces').click();assert.equal((await state()).name,'Unsaved title');

  // A corrupt *later* scene must not leave a half-loaded movie or change folders.
  await page.evaluate(()=>{
    const send=AssetStore.send;
    AssetStore.send=async req=>{
      const result=await send(req);
      if(req.action!=='loadMovie')return result;
      AssetStore.send=send;
      const doc=JSON.parse(result);doc.media[doc.scenes[1].scene.layers.at(-1).asset]='missing';
      return JSON.stringify(doc);
    };
  });
  await pick();await select('default');await q('#skipWorkspaceSave').click();
  await q('#workspaceIssue').waitFor();assert.match(await q('#workspaceIssue').innerText(),/saved movie/);
  assert.equal((await state()).name,'Unsaved title');assert.equal((await state()).location.workspace,'Shorts');
  await q('#skipWorkspaceSave').click();await done();
  assert.deepEqual(await state(),original);
  assert.equal(await q('#currentScene').innerText(),'Scene 2');
  await q('#currentScene').click();await q('.sceneSelect').first().click();await done();
  assert.equal(await page.evaluate(()=>frame),36);
  assert.equal(await page.evaluate(()=>scene.layers.some(l=>l.pin?.at)),true);
  await page.reload();await q('#openWorkspaces:enabled').waitFor();
  assert.deepEqual(await state(),original,'reopening starts in the saved default workspace');

  // Keep the current movie available to retry after a write fails.
  await page.evaluate(()=>{
    const send=AssetStore.send;
    AssetStore.send=async req=>{
      if(req.action!=='saveMovie')return send(req);
      AssetStore.send=send;throw Error('Storage is full.');
    };
  });
  await pick();await select('Shorts');await q('#saveWorkspaceSwitch').click();
  await q('#workspaceIssue').waitFor();assert.match(await q('#workspaceIssue').innerText(),/Storage is full/);
  assert.deepEqual(await state(),original);
  await q('#saveWorkspaceSwitch').click();await done();
  assert.equal((await state()).name,'First short','skipping a save preserves the previous copy');
  if(!disk){
    const [legacy]=await projects();
    assert.match(legacy.file,/^\d+-First short\.mooncut$/);
    await page.evaluate(()=>WorkspacePicker.save());
    const [updated]=await projects();
    assert.equal(updated.file,legacy.file);
    assert.notEqual(updated.revision,legacy.revision);
  }
  await switchTo('default',false);assert.deepEqual(await state(),original);
  await shot('project-header');

  // Save as forks the whole movie, then Save and switch updates only that copy.
  await command('Save as…');
  assert.equal(await q('#projectName').inputValue(),'Spotlight 2');
  await shot('save-as');
  for(const [name,error] of [['../escape',/project name/],['spotlight',/already exists/]]){
    await q('#projectName').fill(name);await q('#submitProjectSave').click();
    await q('#workspaceIssue').waitFor();assert.match(await q('#workspaceIssue').innerText(),error);
    assert.deepEqual(await state(),original);
  }
  await q('#projectName').fill('After hours.mooncut');
  assert.equal(await q('#projectPath').textContent(),'default / After hours.mooncut');
  await q('#projectName').press('Enter');await done();
  assert.equal(await q('#name').textContent(),'After hours');
  assert.deepEqual((await projects()).map(p=>p.file),['After hours.mooncut','Spotlight.mooncut']);
  await page.evaluate(()=>seek(72));
  const copy=await state();
  await browse();
  assert.equal(await q('.projectSelect[aria-current=true] strong').innerText(),'After hours');
  assert.equal(await row('Spotlight').locator('.workspaceStats').innerText(),'2 scenes');
  await shot('project-list');
  await row('Spotlight').locator('.projectSelect').click();
  await q('#cancelWorkspaceSwitch').click();assert.deepEqual(await state(),copy);
  await load('Spotlight',true);assert.deepEqual(await state(),original);
  await command('Workspace projects…');await load('After hours');
  assert.deepEqual(await state(),copy);
  await page.reload();await q('#openProjects:enabled').waitFor();
  assert.deepEqual(await state(),copy,'startup resumes the most recently saved project in default');

  // A new movie starts blank, keeps the workspace library, and cannot
  // overwrite a sibling just by using the same title.
  await browse();await q('#createProject').click();await q('#skipWorkspaceSave').click();await done();
  assert.deepEqual((await state()).location,{workspace:'default',episode:null});
  assert.deepEqual((await state()).scenes[0].layers,['Background']);
  await q('#openAssets').click();await q('.assetLayout:not([aria-busy])').waitFor();
  assert.equal(await q('#assetWorkspace').inputValue(),'default');
  assert.ok(await q('.assetTile').filter({hasText:'Portrait'}).count());
  await q('#closeAssets').click();await done();
  await rename('After hours');await command('Save to workspace');
  await q('#workspaceIssue').waitFor();assert.match(await q('#workspaceIssue').innerText(),/already exists/);
  await q('#projectName').fill('First short');await q('#submitProjectSave').click();await done();
  assert.equal((await projects()).length,3);
  await browse();await row('First short').locator('.projectSelect').click();await done();
  assert.equal((await state()).name,'First short');
  await browse();await load('After hours');assert.deepEqual(await state(),copy);
  await browse();await load('Spotlight');assert.deepEqual(await state(),original);
  await pick();
  assert.equal(await row('default').locator('.workspaceStats').innerText(),'3 projects · 2 assets');
  assert.equal(await row('Shorts').locator('.workspaceStats').innerText(),'1 project · 0 assets');
  await shot('workspace-list');await q('#closeWorkspaces').click();await done();
  if(disk){
    const dir=join(root,'default');
    assert.deepEqual((await readdir(dir)).sort(),['After hours.mooncut','Assets','Episodes','First short.mooncut','Spotlight.mooncut']);
    const bytes=await readFile(join(dir,'Spotlight.mooncut'),'utf8'),doc=JSON.parse(bytes);
    doc.library={workspace:'Shorts',episode:'No longer here'};
    await writeFile(join(dir,'Voice reel.mooncut'),JSON.stringify(doc));
    await browse();await load('Voice reel');
    assert.equal((await state()).name,'Voice reel');
    assert.deepEqual((await state()).location,{workspace:'default',episode:null});
    await browse();await q('#saveHere').click();await done();
    const reel=JSON.parse(await readFile(join(dir,'Voice reel.mooncut'),'utf8'));
    assert.equal(reel.name,'Voice reel');assert.equal(reel.library.workspace,'default');
    assert.equal(await readFile(join(dir,'Spotlight.mooncut'),'utf8'),bytes);
  }

  // A stale tab cannot silently replace another tab's work, even if the
  // user opened the picker after the newer save.
  const live=await state();
  await page.evaluate(async()=>{
    const {workspace}=AssetBrowser.location(),{projects}=await AssetStore.send({action:'projects',workspace});
    const {file,revision}=projects.find(p=>p.name===Scenes.name);
    const doc=JSON.parse(await AssetStore.send({action:'loadMovie',workspace,file,revision}));
    doc.scenes[1].frame=95;
    await AssetStore.send({action:'saveMovie',workspace,file,revision,preview:'',source:JSON.stringify(doc)});
  });
  await command('Save to workspace');
  await page.waitForFunction(()=>$('#toast').textContent.includes('newer copy'));
  assert.deepEqual(await state(),live);
  await browse();await load(live.name);
  assert.equal((await state()).scenes[1].frame,95);
  if(!disk){
    const long='A long workspace name for a movie about a lamp and a mischievous mouse';
    await page.evaluate(name=>AssetStore.send({action:'workspace',name,description:'Long description '.repeat(10)}),long);
    await switchTo(long,false);
    await rename('A long project title with the same cast and a completely different story');
    await browse();
    for(const width of [320,441,560,1101,1201,1280,1321,1440]){
      await page.setViewportSize({width,height:750});
      assert.ok(await page.evaluate(()=>{
        const rect=selector=>$(selector).getBoundingClientRect();
        return dialog.clientWidth===dialog.scrollWidth&&rect('#workspaceName').width>32&&
          (!rect('#openProjects').width||rect('#name').width>32)&&rect('#export').right<=innerWidth&&
          rect('#projectsTitle span').height<=30&&rect('#saveHere').right<=innerWidth;
      }),'readable project and workspace names at '+width);
    }
    await q('#workspaceBack').click();await q('#createWorkspace:enabled').waitFor();
    for(const [width,height] of [[320,650],[390,850],[541,690],[680,320],[686,780],[768,850],[881,600],[981,650],[1201,800],[1280,800]]){
      await page.setViewportSize({width,height});
      const fits=await page.evaluate(()=>{
        const rect=selector=>$(selector).getBoundingClientRect();
        return dialog.clientWidth===dialog.scrollWidth&&rect('#workspaceName').width>32&&
          rect('#export').right<=innerWidth&&rect('#export').bottom<=rect('header').bottom&&
          rect('#createWorkspace').left>=0&&rect('#closeWorkspaces').right<=innerWidth&&
          rect('#workspaceList').height>70&&rect('.workspaceBottom').bottom<=innerHeight;
      });
      assert.ok(fits,'workspace layout at '+width);
    }
    await page.setViewportSize({width:320,height:660});
    await folder('default');await shot('projects-mobile');
    assert.ok(await page.evaluate(()=>dialog.clientWidth===dialog.scrollWidth&&$('#createProject').getBoundingClientRect().right<innerWidth));
    await row('After hours').locator('.projectSelect').click();
    assert.ok(await page.evaluate(()=>dialog.clientWidth===dialog.scrollWidth&&$('#saveWorkspaceSwitch').getBoundingClientRect().bottom<=innerHeight));
    await q('#skipWorkspaceSave').click();await done();assert.deepEqual(await state(),copy);
  }
  // Save from the grid, then update the same file in the editor without
  // a download. Only Publish → Project Export produces the portable copy.
  await page.setViewportSize({width:1380,height:820});
  const downloads=[];
  page.on('download',file=>downloads.push(file.suggestedFilename()));
  await browse();await q('#createProject').click();await q('#skipWorkspaceSave').click();await done();
  await q('#openScenes').click();await q('#newScene').click();
  await page.keyboard.press('Control+s');
  await q('#projectName').fill('Cancel this');
  await page.keyboard.press('Control+p');assert.ok(await q('#menu').isHidden());
  await page.keyboard.press('Escape');await q('#projectName').waitFor({state:'detached'});
  assert.ok(await q('#sceneGrid').isVisible());
  assert.equal((await state()).name,'Untitled');
  await page.keyboard.press('Control+s');
  await q('#projectName').fill('Keyboard test');await q('#projectName').press('Enter');
  await page.waitForFunction(()=>$('#sceneNotice').textContent==='Saved to default.');
  assert.equal(await q('.sceneSelect[aria-current=true]').getAttribute('aria-label'),'Scene 2');
  const firstSave=await projects();
  assert.equal(firstSave[0].file,'Keyboard test.mooncut');
  await q('#doneScenes').click();await page.evaluate(()=>seek(67));
  await q('#chat textarea').fill('Keep this draft');
  await page.keyboard.press('Control+s');
  await page.waitForFunction(()=>$('#toast').textContent==='Saved to default.'&&!$('#openProjects').disabled);
  const updated=await projects();
  assert.notEqual(updated[0].revision,firstSave[0].revision);
  assert.deepEqual(updated.slice(1),firstSave.slice(1));
  const persisted=JSON.parse(await page.evaluate(()=>AssetStore.send({action:'loadMovie',file:'Keyboard test.mooncut'})));
  assert.equal(persisted.scenes[1].frame,67);
  assert.equal(await q('#chat textarea').inputValue(),'Keep this draft');
  assert.deepEqual(downloads,[]);
  await q('#project').click();
  assert.equal(await q('#menu').getByText('Download project').count(),0);
  await page.keyboard.press('Meta+p');
  assert.match(await q('#menu button:focus').textContent(),/Video/);
  await page.keyboard.press('Escape');assert.ok(await q('#export:focus').count());
  await page.keyboard.press('Control+p');
  await page.keyboard.press('End');await page.keyboard.press('ArrowUp');
  assert.equal(await q('#menu button:focus').textContent(),'Project Export');
  const exporting=page.waitForEvent('download');await page.keyboard.press('Enter');
  const exported=await exporting;
  assert.deepEqual(downloads,['Keyboard test.mooncut']);
  assert.deepEqual(JSON.parse(await readFile(await exported.path(),'utf8')),persisted);
  assert.deepEqual(await projects(),updated);
  await page.close();
}
try{
  await exercise(false);await exercise(true);assert.deepEqual(errors,[]);
  console.log('Workspace and project navigation, independent saves, shared assets, recovery, reload and narrow screens passed with both storage adapters.');
}finally{
  await browser.close();await rm(root,{recursive:true,force:true});
}
