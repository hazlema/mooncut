// Exercise the stage on the portable build without contacting a provider.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(new URL('../MoonCut.html',import.meta.url).href);
  const q=s=>page.locator(s);
  const open=async()=>{
    await q('#project').click();
    await q('#menu').getByText('2.5D stage preview').click();
    await q('#stageOutput').waitFor();
  };
  const unchanged=()=>page.evaluate(()=>JSON.stringify({
    scene,frame,focusLayer,undo:undoStack.length,redo:redoStack.length,
    assets:[...assets.keys()],files:[...files.keys()],draft:promptBox.value,preview:canvas.toDataURL()
  }));
  const pixels=()=>page.evaluate(()=>$('#stageOutput').toDataURL());
  const close=async()=>{
    await page.keyboard.press('Escape');
    await q('.stagePreview').waitFor({state:'detached'});
  };
  const blank=await unchanged();
  await open();
  assert.match(await q('#stageScene').textContent(),/example/);
  assert.deepEqual(await q('#stageObject option').allTextContents(),['Stage','Spotlight','Pip','Encore stars']);
  assert.equal(await q('#stageObject').inputValue(),'pip');
  const button=await q('#stagePlay').boundingBox();
  assert.ok(button.y+button.height<720);
  const before=await pixels();
  await q('[data-yaw="-45"]').click();
  assert.notEqual(await pixels(),before);
  await q('#stageReset').click();
  assert.equal(await pixels(),before);
  const area=await q('#stageOutput').boundingBox();
  await page.mouse.move(area.x+200,area.y+240);await page.mouse.down();
  await page.mouse.move(area.x+100,area.y+120);await page.mouse.up();
  assert.ok(Number(await q('#stageYaw').inputValue())<45);
  assert.ok(Number(await q('#stagePitch').inputValue())>36);
  await q('#stageSource').click({position:{x:30,y:78}});
  assert.notEqual(await q('#stageFold').inputValue(),'460');
  await q('#stageReset').click();
  const original=await q('#stageSource').boundingBox();
  const line=Number(await q('#stageFoot').inputValue());
  const markerY=original.y+line*original.height/720;
  await page.mouse.move(original.x+original.width*.37,markerY);
  await page.mouse.down();await page.mouse.move(original.x+original.width*.37,markerY+10);await page.mouse.up();
  assert.ok(Number(await q('#stageFoot').inputValue())>line);
  assert.equal(await q('#stageFold').inputValue(),'460');
  await q('#stageScrub').fill('313');
  const jump=await pixels();
  await q('#stageWalk').check();
  assert.notEqual(await pixels(),jump,'Mapping the jump into depth must move the actor');
  await q('#stageScrub').fill('0');
  await q('#stagePlay').click();
  await page.waitForFunction(()=>Number($('#stageScrub').value)>3);
  await close();
  assert.ok(await unchanged()===blank,'Example preview changed the empty editor');

  await page.evaluate(async()=>{await openExample('Fireside-break');seek(72)});
  const editor=await unchanged();
  await open();
  assert.equal(await q('#stageScrub').inputValue(),'72');
  assert.deepEqual(await q('#stageObject option').allTextContents(),['Fireplace','Rocking chair']);
  assert.equal(await q('#stageRole').inputValue(),'upright');
  const withChair=await pixels();
  await q('#stageRole').selectOption('hidden');
  assert.notEqual(await pixels(),withChair);
  await q('#stageObject').selectOption({label:'Fireplace'});
  assert.equal(await q('#stageRole').inputValue(),'set');
  await q('#stageScrub').fill('28');
  await q('#stageClose').click();
  await q('.stagePreview').waitFor({state:'detached'});
  assert.ok(await unchanged()===editor,'Returning to 2D changed editor state');
  await page.evaluate(()=>openExample('Shooting-Star'));
  await open();
  assert.equal(await q('#stageObject option').getByText('Shooting star',{exact:true}).count(),1);
  await close();
  await page.setViewportSize({width:390,height:830});
  await open();
  assert.ok(await q('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await close();
  assert.deepEqual(errors,[]);
  console.log('Stage rotation, grouping, playback, layer overrides, narrow layout and editor isolation passed.');
}finally{await browser.close()}
