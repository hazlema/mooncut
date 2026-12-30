// Exercise the shipped HTML with both storage adapters. Loopback requests are
// routed into a temporary library, with no real server, provider or user media.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {makeHandler} from '../server/server.mjs';
import {makeLibrary} from '../server/library.mjs';

const html=new URL('../Mooncut.html',import.meta.url).href;
const lamp={name:'Lamp-rigged.svg',mimeType:'image/svg+xml',buffer:await readFile(new URL('../Examples/Lamp-rigged.svg',import.meta.url))};
const sketch={name:'Landscape.svg',mimeType:'image/svg+xml',buffer:Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60" fill="#32d9df"/></svg>')};
const sound=Buffer.alloc(44+8000);
sound.write('RIFF');sound.writeUInt32LE(sound.length-8,4);sound.write('WAVEfmt ',8);sound.writeUInt32LE(16,16);
sound.writeUInt16LE(1,20);sound.writeUInt16LE(1,22);sound.writeUInt32LE(8000,24);sound.writeUInt32LE(16000,28);
sound.writeUInt16LE(2,32);sound.writeUInt16LE(16,34);sound.write('data',36);sound.writeUInt32LE(8000,40);
const wav={name:'Room tone.wav',mimeType:'audio/wav',buffer:sound};
const browser=await chromium.launch(),errors=[];
const root=await mkdtemp(join(tmpdir(),'mooncut-library-browser-'));
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',err=>{errors.push(err);console.error(err)});
  const q=selector=>page.locator(selector);
  const ready=()=>q('dialog[open] .assetLayout:not([aria-busy])').waitFor();
  const open=async()=>{await q('#openAssets').click();await ready()};
  const tab=async name=>{
    const button=page.getByRole('tab',{name,exact:true});
    await button.click();await ready();
    assert.equal(await button.getAttribute('aria-selected'),'true');
    assert.equal(await page.getByRole('tab',{selected:true}).count(),1);
    assert.equal(await q('#assetResults').getAttribute('aria-labelledby'),await button.getAttribute('id'));
  };
  const close=async()=>{await q('#closeAssets').click();await q('#dialog').waitFor({state:'hidden'})};
  const entries=()=>q('[data-asset-id] .assetLabel').allTextContents();
  const select=name=>q('.assetEntry').filter({has:page.getByRole('button',{name:'Add '+name+' to the scene',exact:true})});
  const manage=async(name,label)=>{
    await select(name).locator('.assetMore').click();
    await q('#assetMenu').getByText(label).click();
  };
  const done=async()=>{await q('#doneAssets').click();await q('#dialog').waitFor({state:'hidden'})};
  const pickAsset=async name=>{
    await select(name).locator('.assetTile').click();await ready();
    assert.ok(await select(name).locator('.assetCopies').isVisible());
  };
  const insert=async name=>{await pickAsset(name);await done()};
  const submit=async name=>{
    if(name)await q('#assetName').fill(name);
    await q('#assetForm button[type=submit]').click();
    await q('.assetShade').waitFor({state:'hidden'});await ready();
  };
  const create=async(id,name)=>{await q(id).click();await submit(name)};
  const folder=async name=>{
    await q('.folderLink').getByText(name,{exact:true}).click();await ready();
    assert.equal(await q('#assetHeading').innerText(),name);
  };
  const drop=async files=>{await q('#assetResults').drop({files});await ready()};
  const editor=()=>page.evaluate(()=>({scene,frame,focusLayer,undo:undoStack.length,media:files.size,draft:promptBox.value}));
  const current=()=>page.evaluate(()=>AssetBrowser.location());
  const switchTo=async name=>{await q('#assetWorkspace').selectOption(name);await ready()};
  const save=async()=>{
    const download=page.waitForEvent('download');
    await q('#export').click();await q('#menu').getByText('Project Export').click();
    return readFile(await (await download).path());
  };

  await page.goto(html);
  await page.keyboard.press('a');await ready();
  assert.equal(await q('#assetStorage').innerText(),'This browser');
  assert.equal(await q('#assetWorkspace').inputValue(),'default');
  assert.equal(await q('#assetSort').inputValue(),'used');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'assetSearch');
  assert.deepEqual(await entries(),[]);
  assert.equal(await q('.assetTile').count(),4,'starter examples are separate from the project');
  const blank=await editor();
  const tabs=page.getByRole('tab');
  assert.deepEqual(await tabs.allTextContents(),['All','Recently used','Backgrounds','Actors','Rigs','Props','Audio','Other']);
  await tab('Recently used');
  assert.equal(await q('.assetTile').count(),0,'examples are not usage history');
  assert.ok(await q('#assetSort').isHidden());
  await q('.assetEmpty button').click();await ready();
  assert.ok(await q('#assetAll').evaluate(b=>document.activeElement===b));
  for(const [key,id] of [['ArrowLeft','assetOther'],['Home','assetAll'],['End','assetOther'],['ArrowRight','assetAll']]){
    await page.keyboard.press(key);await ready();
    assert.equal(await page.evaluate(()=>document.activeElement.id),id);
    assert.equal(await q('#'+id).getAttribute('aria-selected'),'true');
    assert.equal(await q('.assetTabs [tabindex="0"]').count(),1);
  }
  await q('#newAsset').click();assert.ok(await q('#assetMenu').getByText('Save selection').isDisabled());
  await page.keyboard.press('Escape');assert.ok(await q('#dialog').isVisible());
  await drop([lamp,lamp,sketch,wav]);
  assert.match(await q('#assetNotice').innerText(),/already in Assets/);
  assert.deepEqual(await entries(),['Room tone','Landscape','Lamp']);
  await tab('Recently used');assert.deepEqual(await entries(),[],'imports have not been used');
  // Switch again while the first visit to Actors is still decoding. The
  // slow view must never take over or replace the buttons in the new one.
  await page.evaluate(()=>{
    for(const id of ['assetActors','assetBackgrounds','assetAudio'])document.getElementById(id).click();
  });
  await ready();
  assert.deepEqual(await entries(),['Room tone']);
  assert.equal(await q('#assetAudio').getAttribute('aria-selected'),'true');
  await tab('Props');assert.deepEqual(await entries(),['Landscape']);
  await tab('Audio');assert.deepEqual(await entries(),['Room tone']);
  await tab('Rigs');assert.deepEqual(await entries(),['Lamp']);
  assert.deepEqual(await q('.assetLabel').allTextContents(),['Lamp','Fireplace','Rocking chair']);
  await tab('All');
  assert.equal(await q('.assetTile').filter({hasText:'Lamp'}).count(),1);
  assert.deepEqual(await editor(),blank,'creating assets must leave the scene, media and history untouched');
  await q('#assetSearch').fill('no such thing');assert.ok(await q('.assetEmpty').isVisible());
  await q('.assetEmpty button').click();
  await q('#assetSearch').fill('SHARED lamp rig');assert.deepEqual(await entries(),['Lamp']);
  await q('#assetSearch').press('Enter');await ready();
  const once=await editor(),actor=once.scene.layers.find(l=>l.id===once.focusLayer);
  assert.equal(actor.name,'Lamp');assert.equal(actor.type,'folder');assert.ok(actor.svg);
  assert.ok(once.scene.layers.some(l=>l.pin?.at));
  assert.equal(once.undo,blank.undo+1);
  assert.equal(await q('#assetSearch').inputValue(),'SHARED lamp rig');
  assert.ok(await page.evaluate(()=>document.activeElement.id==='assetSearch'));
  assert.match(await select('Lamp').innerText(),/1 use/);
  await pickAsset('Lamp');
  assert.equal(await q('#assetAdded').innerText(),'2 added');
  assert.equal(await select('Lamp').locator('.assetCopies').innerText(),'2');
  const twice=await editor(),copy=twice.scene.layers.find(l=>l.id===twice.focusLayer);
  await done();
  assert.equal((await editor()).focusLayer,null,'a batch on a blank canvas leaves the whole scene ready for direction');
  assert.equal(twice.undo,once.undo+1);
  assert.equal(copy.name,'Lamp 2');assert.notEqual(copy.id,actor.id);assert.notEqual(actor.svg.asset,copy.svg.asset);
  assert.equal(twice.scene.layers.filter(l=>l.pin).length,2*once.scene.layers.filter(l=>l.pin).length);
  assert.equal(new Set(twice.scene.layers.map(l=>l.id)).size,twice.scene.layers.length);
  assert.equal(await page.evaluate(()=>new Set(scene.layers.filter(l=>l.type==='image').map(l=>l.asset)).size),
    twice.scene.layers.filter(l=>l.type==='image').length);
  await q('#undo').click();assert.deepEqual((await editor()).scene,once.scene);
  await q('#redo').click();assert.deepEqual((await editor()).scene,twice.scene);

  await open();
  assert.match(await select('Lamp').innerText(),/2 uses/);
  await q('#assetSort').selectOption('new');assert.equal((await entries())[0],'Room tone');
  await q('#assetSort').selectOption('name');assert.deepEqual(await entries(),['Lamp','Landscape','Room tone']);
  await tab('Recently used');assert.deepEqual(await entries(),['Lamp']);
  await tab('All');assert.equal(await q('#assetSort').inputValue(),'name');
  await q('#assetSort').selectOption('used');
  await create('#newEpisode','Pilot');
  await q('#newEpisode').click();await q('#assetName').fill('pilot');await q('#assetName').press('Enter');
  await q('#assetIssue').getByText(/already/).waitFor();await page.keyboard.press('Escape');
  await q('#assetFiles').setInputFiles(new URL('../Examples/Fireplace/Grandma.svg',import.meta.url).pathname);
  await ready();assert.ok((await entries()).includes('Grandma'));
  await create('#newEpisode','Finale');assert.ok(!(await entries()).includes('Grandma'));
  await folder('Shared');assert.deepEqual(await entries(),['Lamp','Room tone','Landscape']);
  await folder('All assets');await q('#assetSearch').fill('PILOT');assert.deepEqual(await entries(),['Grandma']);
  await folder('Pilot');await manage('Grandma','Rename');await submit('Nana');
  await create('#newWorkspace','Cartoons');
  assert.deepEqual(await entries(),[]);assert.equal(await q('.assetTile').count(),0);
  assert.deepEqual((await editor()).scene,twice.scene);
  await switchTo('default');await folder('Pilot');await insert('Nana');
  assert.ok((await editor()).scene.layers.some(l=>l.name==='Nana'&&l.svg));
  const project=await save(),doc=JSON.parse(project.toString());
  assert.deepEqual(doc.library,{workspace:'default',episode:'Pilot'});
  assert.ok(Object.values(doc.media).some(xml=>xml.includes('data-mooncut-rig')));
  assert.ok(!JSON.stringify(doc.media).includes('data:audio/'),'unused library files are not in project exports');
  assert.ok(!JSON.stringify(await page.evaluate(()=>snapshot('move'))).includes('data:image'));
  await open();await manage('Nana','Remove');await q('#cancelAssetForm').click();
  assert.ok((await entries()).includes('Nana'));
  await manage('Nana','Remove');await submit();
  assert.ok(!(await entries()).includes('Nana'));
  assert.deepEqual((await editor()).scene,doc.scene,'removing library media cannot change scene copies');
  await switchTo('Cartoons');await close();
  await page.reload();
  assert.deepEqual(await current(),{workspace:'default',episode:null});
  await open();assert.match(await select('Lamp').innerText(),/2 uses/);
  await switchTo('Cartoons');await close();
  await q('#load').setInputFiles({name:'Pilot.mooncut',mimeType:'application/json',buffer:project});
  await page.waitForFunction(()=>scene.layers.some(l=>l.name==='Nana'));
  await open();assert.deepEqual(await current(),doc.library);
  assert.ok(!(await entries()).includes('Nana'));
  assert.deepEqual((await editor()).scene.layers.map(l=>l.name),doc.scene.layers.map(l=>l.name));
  await close();
  await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.name==='Bulb').id));
  await open();await q('#newAsset').click();await q('#assetMenu').getByText('Save selection').click();
  assert.equal(await q('#assetName').inputValue(),'Lamp');
  assert.match(await q('#assetForm p').innerText(),/whole SVG rig/);
  await submit('Reading lamp');
  assert.ok((await entries()).includes('Reading lamp'));
  assert.match(await select('Reading lamp').innerText(),/SVG rig.*Pilot/);
  await insert('Landscape');
  assert.ok(await page.evaluate(()=>document.activeElement===promptBox));
  const flat=await editor();assert.equal(flat.scene.layers.find(l=>l.id===flat.focusLayer).type,'image');
  await page.evaluate(()=>seek(43));await open();
  const beforeSound=await editor(),soundTile=select('Room tone').locator('.assetTile');
  await soundTile.click();
  assert.match(await q('#placementNote').innerText(),/Room tone.*0:01.43 \(frame 43\)/);
  await q('#placementWarning input').check();
  await q('#placementWarning [value=cancel]').click();await ready();
  assert.deepEqual(await editor(),beforeSound);
  assert.ok(await q('#assetAdded').isHidden());
  await soundTile.click();assert.ok(!await q('#placementWarning input').isChecked());
  await page.keyboard.press('Escape');await ready();
  assert.deepEqual(await editor(),beforeSound);
  await soundTile.click();await q('#placementWarning [value=start]').click();await ready();
  const fromStart=await editor(),firstClip=fromStart.scene.layers.find(l=>l.id===fromStart.focusLayer);
  assert.deepEqual([firstClip.from,firstClip.to,fromStart.frame],[0,14,43]);
  assert.equal(fromStart.undo,beforeSound.undo+1);
  await soundTile.click();await q('#placementWarning .accent').click();await ready();await done();
  const withAudio=await editor(),audio=withAudio.scene.layers.find(l=>l.id===withAudio.focusLayer);
  assert.equal(audio.type,'audio');assert.equal(audio.from,43);assert.equal(audio.to,57);

  // New rig, edit and save as a reusable variant. No shot history is touched.
  await open();await switchTo('Cartoons');await create('#newEpisode','Kitchen');
  await q('#newAsset').click();
  const pick=page.waitForEvent('filechooser');
  await q('#assetMenu').getByText('Rig an SVG').click();
  await (await pick).setFiles(new URL('../Examples/Lamp.svg',import.meta.url).pathname);
  await q('#saveAssetRig').click();await ready();
  assert.deepEqual(await entries(),['Lamp']);
  assert.ok(await page.evaluate(()=>document.activeElement.hasAttribute('data-asset-id')));
  await manage('Lamp','Edit SVG rig');
  await q('#svgParts button').filter({hasText:'Shade'}).click();await q('#svgStartAngle').fill('12');
  await q('#saveAssetRig').click();await ready();
  assert.deepEqual(await entries(),['Lamp 2','Lamp']);
  assert.deepEqual(await editor(),withAudio);
  await insert('Lamp 2');
  assert.ok((await editor()).scene.layers.some(l=>l.name==='Shade'&&l.startAngle===12));
  await open();await manage('Lamp','Edit SVG rig');await q('#rigCanvas').waitFor();
  await page.keyboard.press('Escape');await ready();
  await close();

  // Save and reuse a manually drawn layer, plus a PNG imported on the canvas.
  await page.evaluate(()=>{
    const next=Scene.apply(scene,[{id:'gold',add:'star',set:{name:'Star',color:'#ffdd00'}}]);
    commit(next);selectLayer('gold');
  });
  await open();await q('#newAsset').click();await q('#assetMenu').getByText('Save selection').click();
  await submit('Gold star');await tab('Other');assert.deepEqual(await entries(),['Gold star']);
  await insert('Gold star');
  const star=await editor(),selected=star.scene.layers.find(l=>l.id===star.focusLayer);
  assert.equal(selected.name,'Gold star');assert.equal(selected.color,'#ffdd00');assert.notEqual(selected.id,'gold');
  const data=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=40;c.height=20;c.getContext('2d').fillRect(0,0,40,20);
    return c.toDataURL().split(',')[1];
  });
  const png={name:'Table.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};
  await q('#preview').drop({files:[png]});await page.waitForFunction(()=>scene.layers.at(-1).name==='Table');
  await open();assert.ok((await entries()).includes('Table'));
  await tab('Props');assert.ok((await entries()).includes('Table'));
  await tab('Recently used');assert.equal((await entries())[0],'Table','canvas drops count as use');
  await tab('All');
  assert.deepEqual(await current(),doc.library,'borrowing a rig does not move the movie or its canvas imports');
  assert.equal(await q('#assetWorkspace').inputValue(),'default');
  await switchTo('Cartoons');await folder('Kitchen');
  assert.ok(!(await entries()).includes('Table'),'canvas imports stay with the movie');
  await drop([png]);
  await drop([png]);assert.equal((await entries()).filter(n=>n==='Table').length,1);
  await insert('Table');assert.equal((await editor()).scene.layers.at(-1).name,'Table 2');
  await open();await drop([{...sketch,name:'bad.svg',buffer:Buffer.from('<not-svg/>')}]);
  assert.match(await q('#assetNotice').innerText(),/valid SVG/);
  await drop([{name:'Movie.mooncut',mimeType:'application/json',buffer:project}]);
  assert.match(await q('#assetNotice').innerText(),/Save selection/);
  for(const [width,height] of [[320,650],[390,844],[680,320],[700,480],[768,810],[881,600],[1024,720],[1440,900]]){
    await page.setViewportSize({width,height});
    assert.ok(await q('.assetTabs').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.ok(await tabs.evaluateAll(list=>list.every(t=>t.scrollWidth<=t.clientWidth+1)), 'tab labels fit at '+width);
    for(const selector of ['#openAssets','#export','#assetSearch','#newAsset','#closeAssets','#assetWorkspace','#assetSort','.assetTile']){
      const box=await q(selector).first().boundingBox();
      assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,
        selector+' is clipped at '+width+' '+JSON.stringify(box));
    }
    assert.equal(await page.evaluate(()=>dialog.scrollWidth===dialog.clientWidth),true);
    if(width<730){
      await q('#assetEpisode').selectOption({label:'Shared'});await ready();assert.deepEqual(await entries(),[]);
      await q('#assetEpisode').selectOption({label:'Kitchen'});await ready();assert.ok((await entries()).includes('Table'));
    }
  }
  await page.setViewportSize({width:320,height:650});
  const long='a'.repeat(80);
  await manage('Table','Rename');await submit(long);
  await manage(long,'Remove');
  assert.ok(await page.evaluate(()=>$('#assetForm').scrollWidth===$('#assetForm').clientWidth));
  await page.keyboard.press('Escape');await ready();
  await close();

  await page.setViewportSize({width:1280,height:800});
  const url='http://127.0.0.1:'+(process.env.PORT||'4318')+'/';
  let providerCalls=0;
  const drawings=[];
  const handle=makeHandler({library:makeLibrary(root),name:'Drawing stub',
    run:()=>{providerCalls++;throw Error('Unexpected model call')},
    generate:body=>{drawings.push(body);return {name:'Swatch',svg:sketch.buffer.toString()}}});
  await page.route(url+'**',async route=>{
    const request=route.request(),target=new URL(request.url());
    const req={url:target.pathname,method:request.method(),headers:{...request.headers(),host:target.host},
      setEncoding(){},async *[Symbol.asyncIterator](){yield request.postData()}};
    const res={setHeader(){},once(){},writeHead(n,h){this.status=n;this.contentType=h['Content-Type']},end(data){this.body=data}};
    await handle(req,res);
    await route.fulfill({status:res.status,body:res.body,contentType:res.contentType});
  });
  await page.goto(url);await open();
  assert.equal(await q('#assetStorage').innerText(),'Workspaces folder');
  assert.deepEqual(await entries(),[],'the standalone database stays separate');
  await create('#newEpisode','Pilot');
  await drop([lamp,png]);assert.deepEqual(await entries(),['Table','Lamp']);
  const onDisk=makeLibrary(root),{items}=await onDisk({action:'list'});
  assert.deepEqual(await readFile(join(root,'default','Episodes','Pilot','Assets',items[0].file)),lamp.buffer);
  assert.deepEqual(await readFile(join(root,'default','Episodes','Pilot','Assets',items[1].file)),png.buffer);
  const beforeFailure=await editor();
  await unlink(join(root,'default','Episodes','Pilot','Assets',items[0].file));
  await select('Lamp').locator('.assetTile').click();await ready();
  assert.match(await q('#assetNotice').innerText(),/missing/);
  assert.equal((await onDisk({action:'list'})).items[0].uses,0);
  assert.deepEqual(await editor(),beforeFailure);
  await drop([lamp]);
  assert.deepEqual(await entries(),['Table','Lamp']);
  await pickAsset('Lamp');assert.match(await select('Lamp').innerText(),/1 use/);
  assert.deepEqual(await entries(),['Table','Lamp'],'Usage must not move a tile between clicks');
  await pickAsset('Table');assert.equal(await q('#assetAdded').innerText(),'2 added');
  await page.keyboard.press('Escape');await q('#dialog').waitFor({state:'hidden'});
  await page.reload();await open();assert.deepEqual(await entries(),['Table','Lamp']);
  await insert('Lamp');assert.ok((await editor()).scene.layers.some(l=>l.pin));
  await open();assert.match(await select('Lamp').innerText(),/2 uses/);

  // Exercise the shipped config and generation route with a temporary disk
  // library. Only an explicit save should create a reusable episode file.
  await folder('Pilot');
  await q('#newAsset').click();await q('#assetMenu').getByText('Generate asset').click();
  assert.equal(await q('#generateSource option:checked').textContent(),'Drawing stub');
  await q('#assetPrompt').fill('A turquoise swatch');await q('#generateAsset').click();
  await q('#saveGenerated:enabled').waitFor();
  assert.deepEqual(drawings,[{prompt:'A turquoise swatch'}]);
  assert.equal((await onDisk({action:'list'})).items.length,2);
  await q('#saveGenerated').click();await q('#assetGenerator').waitFor({state:'hidden'});await ready();
  const swatch=(await onDisk({action:'list'})).items.at(-1);
  assert.equal(swatch.episode,'Pilot');assert.equal(swatch.uses,0);
  assert.match(await readFile(join(root,'default','Episodes','Pilot','Assets',swatch.file),'utf8'),/#32d9df/);
  await page.reload();await open();await folder('Pilot');
  await pickAsset('Swatch');await pickAsset('Lamp');await done();
  assert.equal((await editor()).undo,2);
  assert.equal(drawings.length,1,'reusing an asset does not call the model');

  // Built-in actors are available even in an empty workspace. Only the one
  // picked goes into this episode, and reopening it keeps the pose controls.
  await open();await create('#newWorkspace','Broadcast');await create('#newEpisode','News');
  await q('#assetActors').click();await ready();
  assert.deepEqual(await entries(),[]);
  await insert('Anna with paper');
  const broadcast=()=>onDisk({action:'list',workspace:'Broadcast'});
  const {items:cast}=await broadcast();
  assert.equal(cast.length,1);assert.equal(cast[0].kind,'actor');assert.equal(cast[0].episode,'News');
  const svg=await readFile(join(root,'Broadcast','Episodes','News','Assets',cast[0].file),'utf8');
  assert.match(svg,/data-joint="Neck"/);assert.match(svg,/id="mouth-open"/);
  await page.reload();await open();await switchTo('Broadcast');await folder('News');
  await q('#assetActors').click();await ready();
  assert.equal(await select('Anna with paper').count(),1);
  await insert('Anna with paper');
  assert.ok(await q('#talk').isVisible());
  assert.equal((await broadcast()).items[0].uses,2);
  await open();await tab('Recently used');
  assert.deepEqual(await entries(),['Anna with paper']);
  await folder('Shared');assert.deepEqual(await entries(),[]);
  await switchTo('default');assert.equal((await entries())[0],'Lamp');
  assert.ok(!(await entries()).includes('Anna with paper'));
  await done();

  // Import three examples before the first has finished decoding. Closing
  // right after the third click must let every queued insertion finish.
  const multi=await browser.newPage();
  multi.on('pageerror',err=>errors.push(err));
  await multi.goto(html);await multi.locator('#openAssets').click();
  await multi.locator('.assetTile').first().waitFor();
  await multi.evaluate(()=>{
    const buttons=[...document.querySelectorAll('.assetTile')];
    for(const name of ['Fireplace','Rocking chair','Grandma'])
      buttons.find(b=>b.querySelector('.assetLabel').textContent===name).click();
    document.querySelector('#doneAssets').click();
  });
  await multi.locator('#dialog').waitFor({state:'hidden',timeout:6000});
  const added=await multi.evaluate(()=>({
    names:scene.layers.filter(l=>!l.parent&&l.svg).map(l=>l.name),undo:undoStack.length,staged:Workspace.hasExample()
  }));
  assert.deepEqual(added,{names:['Fireplace','Rocking chair','Grandma'],undo:3,staged:true});
  assert.ok(await multi.locator('#examplePrompt').isVisible());
  assert.ok(await multi.evaluate(()=>document.activeElement===promptBox));
  await multi.locator('#undo').click();
  assert.deepEqual(await multi.evaluate(()=>scene.layers.filter(l=>!l.parent&&l.svg).map(l=>l.name)),['Fireplace','Rocking chair']);
  await multi.locator('#openAssets').click();
  await multi.locator('[data-asset-id]').first().waitFor();
  assert.equal(await multi.locator('[data-asset-id]').count(),3);
  assert.equal(await multi.locator('.assetTile').count(),4);
  assert.ok(await multi.locator('#assetAdded').isHidden());

  // Most-used sorting should not move a thumbnail out from under the pointer.
  // Check the same tile is still focused for adding another copy by keyboard.
  const cards=Array.from({length:16},(_,n)=>({...sketch,name:'Card '+n+'.svg',
    buffer:Buffer.from(sketch.buffer.toString().replace('width="100"','width="'+(80+n)+'"'))}));
  const results=multi.locator('#assetResults');
  await results.drop({files:cards});
  await multi.locator('.assetLayout:not([aria-busy])').waitFor();
  await multi.locator('#assetSearch').fill('card');
  const finalCard=multi.locator('.assetTile').last();
  await finalCard.scrollIntoViewIfNeeded();
  const scroll=await results.evaluate(el=>el.scrollTop);
  assert.ok(scroll>0);
  await finalCard.click();await multi.locator('.assetLayout:not([aria-busy])').waitFor();
  await multi.keyboard.press('Enter');await multi.locator('.assetLayout:not([aria-busy])').waitFor();
  assert.equal(await results.evaluate(el=>el.scrollTop),scroll);
  assert.equal(await finalCard.locator('.assetCopies').innerText(),'2');
  assert.deepEqual(await multi.evaluate(()=>scene.layers.slice(-2).map(l=>l.name)),['Card 0','Card 0 2']);
  await multi.close();
  assert.equal(providerCalls,0);assert.deepEqual(errors,[]);
  console.log('Assets passed in portable and loopback modes, including folders, previews, repeated insertion, SVG editing, project save/reopen, audio and narrow layouts.');
}finally{
  await browser.close();await rm(root,{recursive:true,force:true});
}

