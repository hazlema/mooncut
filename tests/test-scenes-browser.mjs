// Offline editing, navigation, storage and whole-movie rendering.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';

const browser=await chromium.launch(),errors=[];
const html=new URL('../MoonCut.html',import.meta.url).href;
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(4500);page.on('pageerror',e=>{errors.push(e);console.error(e)});
  const q=s=>page.locator(s),grid=q('#sceneGrid'),tiles=grid.locator('.sceneSelect'),box=q('#chat textarea');
  const state=()=>page.evaluate(()=>({scene,frame,focusLayer,draft:promptBox.value,folded:[...folded],
    undo:undoStack.length,redo:redoStack.length,conversation}));
  const open=()=>q('#openScenes').click();
  const done=()=>q('#doneScenes').click();
  const add=()=>q('#newScene').click();
  const active=()=>grid.locator('[aria-current=true]').getAttribute('aria-label');
  const more=i=>grid.locator('.sceneMore').nth(i);
  const remove=async i=>{await more(i).click();await q('#deleteScene').click()};
  async function landscape(){
    await q('#previewMovie').click();
    await page.setViewportSize({width:844,height:390});
    for(const selector of ['#backScenes','#moviePlay']){
      const r=await q(selector).boundingBox();
      assert.ok(r.y>=0&&r.y+r.height<390,selector+' should fit in landscape');
    }
    await q('#backScenes').click();
    await page.setViewportSize({width:1440,height:900});
  }
  async function save(){
    const event=page.waitForEvent('download');
    await exportProject(page);
    const file=await event;
    return {name:file.suggestedFilename(),mimeType:'application/json',buffer:await readFile(await file.path())};
  }
  async function edit(color){
    await box.fill(JSON.stringify({edits:[{id:'canvas',set:{color}}]}));await box.press('Enter');
    await page.waitForFunction(c=>Scene.get(scene,'canvas').color===c,color);
  }
  const center=async el=>{const r=await el.boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
  async function move(from,to,cancel=false){
    await page.mouse.move(...await center(tiles.nth(from)));await page.mouse.down();
    await page.mouse.move(...await center(tiles.nth(to)),{steps:9});
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
  }
  await page.goto(html);
  assert.equal(await q('header #studio').count(),0,'Scenes replaces Rig in the header');
  assert.equal(await q('header #import').count(),0);
  assert.equal(await q('#export').getAttribute('aria-label'),'Publish');
  assert.equal(await q('#export').textContent(),'Publish');
  assert.equal(await q('#playAll').getAttribute('aria-label'),'Play all scenes');
  assert.ok(await q('header #openScenes').isVisible());assert.ok(await q('#studio').isVisible());
  assert.equal(await q('#currentScene').textContent(),'Scene 1');
  await open();
  assert.equal(await tiles.count(),1);assert.equal(await active(),'Scene 1');
  assert.match(await q('#sceneLocation').textContent(),/default/);
  await tiles.first().click();
  assert.ok(await grid.isHidden(),'choosing the active scene returns to the editor too');
  await open();
  await more(0).press('ArrowUp');
  assert.deepEqual(await q('#sceneMenu [role=menuitem]').allTextContents(),['Save scene','Duplicate scene','Delete scene']);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'deleteScene');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'saveScene');
  await page.keyboard.press('Escape');
  assert.ok(await q('#sceneMenu').isHidden()&&await grid.isVisible());
  assert.ok(await more(0).evaluate(b=>document.activeElement===b&&b.getAttribute('aria-expanded')==='false'));
  for(let i=0;i<3;i++){
    await more(0).click();await page.keyboard.press('Escape');
    assert.ok(await grid.isVisible()&&await q('#sceneMenu').isHidden(),'Escape closes just the menu each time');
  }
  await more(0).click();await q('#newScene').focus();
  assert.ok(await q('#sceneMenu').isHidden(),'Moving focus out dismisses the menu');
  await landscape();
  await q('#closeScenes').click();
  await q('#project').click();await q('#menu').getByText('Rename project').click();
  await q('dialog input').fill('Dancing mouse');await q('dialog input').press('Enter');
  await edit('#e22626');await page.evaluate(()=>seek(42));await box.fill('private draft');
  const red=await state();
  await open();await add();
  assert.ok(await grid.isVisible());assert.equal(await active(),'Scene 2');
  assert.equal(await q('#currentScene').textContent(),'Scene 2');
  await landscape();
  await done();
  assert.ok(await q('#welcome').isVisible());
  assert.equal((await state()).draft,'');assert.equal((await state()).undo,0);
  await edit('#22c745');await q('#undo').click();
  assert.equal((await state()).scene.layers.length,1);await q('#redo').click();
  await open();await add();await done();
  await edit('#254de9');await page.evaluate(()=>seek(89));
  const blue=await state();
  await open();await tiles.nth(0).click();
  assert.ok(await grid.isHidden(),'selecting a thumbnail returns to the editor');
  assert.deepEqual(await state(),red);
  await open();await page.keyboard.press('Escape');assert.ok(await grid.isHidden());
  assert.equal(await q('#name').textContent(),'Dancing mouse');
  const file=await save(),doc=JSON.parse(file.buffer);
  assert.equal(file.name,'Dancing mouse.mooncut');
  assert.equal(doc.active,0);assert.equal(doc.scenes.length,3);assert.equal(doc.library.workspace,'default');
  assert.ok(!file.buffer.includes('private draft'));
  await page.reload();
  await q('#newProject').click();await q('#menu').getByText('Open project').click();
  await q('#load').setInputFiles(file);
  await page.waitForFunction(()=>frame===42);
  await open();await tiles.nth(2).press('Enter');assert.ok(await grid.isHidden());
  assert.deepEqual((await state()).scene,blue.scene);assert.equal((await state()).frame,89);
  await edit('#f7bb25');await open();
  await move(2,0,true);assert.equal(await active(),'Scene 3');
  await move(2,0);assert.equal(await active(),'Scene 1');
  await move(1,2);assert.equal(await active(),'Scene 1');
  await done();
  const order=async()=>JSON.parse((await save()).buffer).scenes.map(e=>e.scene.layers[0].color);
  assert.deepEqual(await order(),['#f7bb25','#22c745','#e22626']);
  await open();
  await tiles.nth(0).press('Alt+ArrowRight');assert.equal(await active(),'Scene 2');
  await remove(0);
  await page.keyboard.press('Escape');assert.equal(await tiles.count(),3);assert.ok(await grid.isVisible());
  assert.ok(await more(0).evaluate(b=>document.activeElement===b));
  await remove(0);await q('#confirmDeleteScene').click();
  assert.equal(await tiles.count(),2);assert.equal(await active(),'Scene 1');
  await done();assert.deepEqual(await order(),['#f7bb25','#e22626']);
  await open();await remove(0);await q('#confirmDeleteScene').click();
  await done();assert.equal((await state()).scene.layers[0].color,'#e22626');
  assert.equal((await state()).frame,42);
  await open();await remove(0);await q('#confirmDeleteScene').click();
  assert.equal(await tiles.count(),1);await done();
  assert.ok(await q('#welcome').isVisible());assert.equal(await q('#name').textContent(),'Dancing mouse');
  for(const width of [1440,1151,1024,881,820,660,581,560,390,360,320]){
    await page.setViewportSize({width,height:730});
    for(const selector of ['#project','#currentScene','#studio','#send']){
      const r=await q(selector).boundingBox();
      assert.ok(r&&r.width>10&&r.x>=0&&r.x+r.width<=width+1,selector+' at '+width);
    }
    if(width<=560){
      const logo=await q('header .brand').boundingBox(),tools=await q('#newProject').boundingBox();
      assert.ok(logo.y+logo.height<=tools.y,'About stays beside the project menu at '+width);
    }
    const fits=await page.evaluate(()=>{
      const rect=s=>$(s).getBoundingClientRect();
      const buttons=['#newProject','#openAssets','#openScenes','#advanced','.playDivider','#playScene','#playAll','#export'].map(rect);
      const center=buttons[0].y+buttons[0].height/2;
      return buttons.every((r,i)=>r.width>0&&r.left>=0&&r.right<=innerWidth&&
        Math.abs(r.y+r.height/2-center)<1&&(!i||buttons[i-1].right<=r.left))&&
        rect('#playScene').right===rect('#playAll').left;
    });
    assert.ok(fits,'ordered toolbar, divider and split playback fit at '+width);
  }
  await open();await add();await add();await add();
  await move(0,3);
  assert.equal(await active(),'Scene 3','moving a different scene should keep the same drawing active');
  await remove(0);
  assert.ok(await q('#sceneConfirm').isVisible(),'the first action after dragging should work');
  await q('#keepScene').click();await done();

  // Start with a real v2 project. The original rig, folded groups, zoom,
  // selected part and local history must survive a trip to a blank scene.
  await page.setViewportSize({width:1440,height:900});
  await page.reload();await q('#advanced').click();
  await q('#load').setInputFiles(new URL('../Examples/Fireside-break.mooncut',import.meta.url).pathname);
  await page.waitForFunction(()=>scene.name==='Fireside break');
  await page.evaluate(()=>{
    selectLayer(scene.layers.find(l=>l.name==='Hands and sign').id);
    setZoom(2.5);seek(223);
  });
  const original=await state();
  await open();await add();await done();
  assert.equal(await q('#zoom').inputValue(),'1');
  await q('#project').click();await q('#menu').getByText('Scene length').click();
  await q('dialog input').fill('9');await q('dialog input').press('Enter');
  await open();await move(0,1);await tiles.nth(1).click();
  assert.ok(await grid.isHidden());
  assert.deepEqual(await state(),original);assert.equal(await q('#zoom').inputValue(),'2.5');
  await open();await page.keyboard.press('Control+s');
  await page.waitForFunction(()=>$('#sceneNotice').textContent==='Saved to default.');
  const saved=JSON.parse(await page.evaluate(()=>AssetStore.send({action:'loadMovie',file:'Fireside break.mooncut'})));
  assert.equal(saved.active,1);assert.deepEqual(saved.scenes.map(e=>e.scene.length),[270,450]);
  assert.ok(await grid.isVisible());
  // After reordering, save the blank shot without the active shot's artwork.
  await more(0).click();
  assert.equal(await more(0).getAttribute('aria-expanded'),'true');
  const singleDownload=page.waitForEvent('download');
  await q('#saveScene').click();
  const singleFile=await singleDownload,single=JSON.parse(await readFile(await singleFile.path(),'utf8'));
  assert.equal(singleFile.suggestedFilename(),'Fireside break - Scene 1.mooncut');
  assert.deepEqual(single,{version:2,...saved.scenes[0],rig:false,media:{}});
  assert.equal(await active(),'Scene 2');
  assert.ok(await q('#sceneMenu').isHidden());
  assert.deepEqual(await state(),original);
  await done();await page.reload();await q('#openProjects:enabled').waitFor();
  await page.waitForFunction(()=>frame===223);
  assert.equal(await q('#currentScene').textContent(),'Scene 2');
  assert.deepEqual((await state()).folded,original.folded);
  assert.equal((await state()).scene.layers.length,original.scene.layers.length);
  // Open the grid in the same task that starts an asynchronous project read.
  // It must never expose the old cards over a different, newly loaded movie.
  for(const contents of ['broken project',file.buffer.toString()]){
    const result=await page.evaluate(async contents=>{
      const pending=openProject(new File([contents],'Project.mooncut'));
      $('#openScenes').click();$('#playAll').click();
      const oldGrid=dialog.open;
      await pending;
      return {oldGrid,enabled:!$('#openScenes').disabled&&!$('#playAll').disabled};
    },contents);
    assert.deepEqual(result,{oldGrid:false,enabled:true});
  }
  await open();assert.equal(await tiles.count(),3);
  await grid.getByRole('button',{name:'Actions for Scene 1'}).press('Enter');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  assert.equal(await tiles.count(),4);assert.equal(await active(),'Scene 2');
  assert.equal(await q('#currentScene').textContent(),'Scene 2');
  const copy=await state();
  assert.deepEqual(copy.scene,red.scene);assert.equal(copy.frame,red.frame);
  assert.equal(copy.undo,0);assert.equal(copy.draft,'');
  await done();await edit('#43bedd');
  await open();await tiles.first().click();assert.deepEqual((await state()).scene,red.scene);
  await open();await tiles.nth(1).click();assert.equal((await state()).scene.layers[0].color,'#43bedd');
  assert.ok(await grid.isHidden());

  const phone=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:375,height:712}});
  phone.on('pageerror',e=>errors.push(e));phone.setDefaultTimeout(4000);
  await phone.goto(html);
  const p=s=>phone.locator(s),mobileActive=()=>p('.sceneSelect[aria-current=true]').getAttribute('aria-label');
  await p('#openScenes').tap();
  await p('.sceneMore').tap();await p('#duplicateScene').tap();
  assert.equal(await mobileActive(),'Scene 2');
  for(let i=0;i<2;i++)await p('#newScene').tap();
  const session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const grip=async i=>{const [x,y]=await center(p('.sceneName svg').nth(i));return {x,y}};
  async function slide(from,to,end='touchEnd'){
    const a=await grip(from),b=await grip(to);
    await touch('touchStart',a);
    for(let i=1;i<=6;i++)await touch('touchMove',{x:a.x+(b.x-a.x)*i/6,y:a.y+(b.y-a.y)*i/6});
    await p('.lifting').waitFor();await touch(end);
    await p('.lifting').waitFor({state:'hidden'});
  }
  await slide(3,0);
  assert.equal(await mobileActive(),'Scene 1');
  await p('.sceneSelect').nth(1).tap();
  assert.ok(await p('#dialog').isHidden(),'a tap opens the scene and closes the selector');
  assert.equal(await p('#currentScene').textContent(),'Scene 2');
  await p('#openScenes').tap();
  assert.equal(await mobileActive(),'Scene 2','a tap right after a drag should load the tapped scene');
  await slide(1,3,'touchCancel');
  assert.equal(await mobileActive(),'Scene 2');
  for(let i=0;i<12;i++)await p('#newScene').tap();
  assert.equal(await mobileActive(),'Scene 16');
  await p('.sceneMore').last().tap();
  const menuRect=await p('#sceneMenu').boundingBox();
  assert.ok(menuRect&&menuRect.x>=0&&menuRect.x+menuRect.width<=375&&menuRect.y>=0&&menuRect.y+menuRect.height<=712);
  await p('#scenesTitle').tap();assert.ok(await p('#sceneMenu').isHidden());
  const rect=await p('#sceneGrid').boundingBox(),a=await grip(15);
  await touch('touchStart',a);await touch('touchMove',{x:a.x,y:rect.y+6});
  await phone.waitForFunction(()=>$('#sceneGrid').scrollTop===0);
  await touch('touchMove',await grip(0));await touch('touchEnd');
  await p('.lifting').waitFor({state:'hidden'});
  assert.equal(await mobileActive(),'Scene 1');
  assert.deepEqual(errors,[]);
  console.log('Scene selection, history, mouse and touch reorder, scrolling, deletion and editing scene three after reopening passed.');
}finally{await browser.close()}
