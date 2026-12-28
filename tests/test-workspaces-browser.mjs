// Exercise the built editor both as a portable file and through an isolated
// loopback handler. No real server, user library or model is contacted.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {makeLibrary} from '../server/library.mjs';
import {makeHandler} from '../server/server.mjs';

const html=new URL('../Mooncut.html',import.meta.url).href;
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
  const row=name=>q('.workspaceRow').filter({has:page.getByText(name,{exact:true})});
  const select=name=>row(name).locator('.workspaceSelect').click();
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
  assert.equal(await q('.workspaceStats').innerText(),'2 assets · 2 scenes');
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
  await select('default');await done();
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
  await rename('Unsaved title');
  await command('Save to workspace');
  await q('#dialog').getByText('Replace the saved movie?').waitFor();
  await q('#dialog').getByText('Cancel').click();await done();
  assert.equal((await cards()).find(row=>row.name==='Shorts').project,'First short');
  await pick();
  assert.equal(await row('Shorts').locator('.workspaceNote').innerText(),'One-minute stories');
  assert.equal(await row('default').locator('.workspaceStats').innerText(),'2 assets · 2 scenes');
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
  await q('#currentScene').click();await q('.sceneSelect').first().click();await q('#doneScenes').click();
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
  await switchTo('default',false);assert.deepEqual(await state(),original);
  if(!disk){
    const long='A long workspace name for a movie about a lamp and a mischievous mouse';
    await page.evaluate(name=>AssetStore.send({action:'workspace',name,description:'Long description '.repeat(10)}),long);
    await switchTo(long,false);await pick();
    for(const [width,height] of [[320,650],[390,850],[541,690],[680,320],[686,780],[768,850],[881,600],[981,650],[1280,800]]){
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
    await select('default');
    assert.ok(await page.evaluate(()=>dialog.clientWidth===dialog.scrollWidth&&$('#saveWorkspaceSwitch').getBoundingClientRect().bottom<=innerHeight));
    await q('#skipWorkspaceSave').click();await done();assert.deepEqual(await state(),original);
  }
  await page.close();
}
try{
  await exercise(false);await exercise(true);assert.deepEqual(errors,[]);
  console.log('Workspace navigation, previews, save, skip, cancel, recovery, reload and narrow screens passed with both storage adapters.');
}finally{
  await browser.close();await rm(root,{recursive:true,force:true});
}
