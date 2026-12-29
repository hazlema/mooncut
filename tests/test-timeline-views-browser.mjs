// The two track lists are views of the same edit, including for older
// projects saved with their rig folders folded.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e));
  await page.route(/^https?:/,route=>route.abort());
  await page.goto(new URL('../Mooncut.html',import.meta.url).href);
  const q=s=>page.locator(s),timeline=q('#timeline'),sceneButton=q('#sceneTracks'),parts=q('#partTracks');
  const load=async(file,title)=>{
    await q('#load').setInputFiles(fileURLToPath(new URL('../Examples/'+file+'.mooncut',import.meta.url)));
    await page.waitForFunction(name=>scene.name===name&&!busy,title);
  };
  const labels=()=>q('#rows [data-edit] span').allTextContents();
  const selected=()=>q('#rows .selected [data-edit] span').allTextContents();
  const state=()=>page.evaluate(()=>{
    const {media,...project}=Movie.encode(Scenes.project(),files);
    return {project,region:Region.selected(duration),zoom:$('#zoom').value,left:$('#scroll').scrollLeft,
      undo:undoStack.length,redo:redoStack.length,draft:promptBox.value};
  });
  const fireside=['Rocking chair','Grandma','Fireplace','Background'];
  await load('Fireside-break','Fireside break');
  const toggle=page.getByRole('button',{name:'Timeline',exact:true});
  assert.equal(await timeline.isVisible(),false);
  await toggle.press('t');
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  assert.equal(await sceneButton.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await labels(),fireside);
  const chair=q('#rows .row').filter({hasText:'Rocking chair'}).locator('[data-fold]');
  const grandma=q('#rows .row').filter({hasText:'Grandma'});
  assert.equal(await grandma.locator('[data-fold]').count(),0);
  assert.equal(await grandma.locator('.label').evaluate(l=>l.style.getPropertyValue('--depth')),'1');

  await page.evaluate(()=>{
    seek(200);$('#region').click();seek(230);$('#region').click();setZoom(3);
    selectLayer(scene.layers.find(l=>l.name==='Hands and sign').id);
  });
  await q('#chat textarea').fill('Hold the sign higher');
  const before=await state();
  assert.deepEqual(await selected(),['Grandma']);
  await sceneButton.press('ArrowRight');
  assert.equal(await parts.getAttribute('aria-pressed'),'true');
  assert.equal((await labels()).length,24);
  assert.deepEqual(await selected(),['Hands and sign']);
  assert.deepEqual(await state(),before);
  await page.keyboard.press('t');
  assert.equal(await timeline.isVisible(),false);
  await toggle.click();
  assert.deepEqual(await selected(),['Hands and sign']);
  await sceneButton.press('Space');
  assert.equal(await page.evaluate(()=>playing),false);
  assert.deepEqual(await selected(),['Grandma']);
  assert.deepEqual(await state(),before);
  await toggle.click();
  assert.equal(await page.evaluate(()=>Scene.get(scene,focusLayer).name),'Hands and sign');
  await toggle.click();
  assert.deepEqual(await selected(),['Grandma']);
  assert.deepEqual(await state(),before);

  // Folding a parent affects just this view in this scene. Duplicating a
  // scene copies the drawing hierarchy, not the editor's temporary folds.
  await chair.click();
  assert.deepEqual(await labels(),['Rocking chair','Fireplace','Background']);
  assert.deepEqual(await selected(),['Rocking chair']);
  await parts.click();
  assert.equal((await labels()).length,24);
  assert.deepEqual(await selected(),['Rocking chair']);
  await sceneButton.click();
  assert.equal(await chair.getAttribute('aria-expanded'),'false');
  await page.evaluate(()=>Scenes.change(m=>Movie.duplicate(m,0)));
  assert.deepEqual(await labels(),fireside);
  await page.evaluate(()=>Scenes.change(m=>m.active=0));
  assert.equal(await chair.getAttribute('aria-expanded'),'false');
  await chair.click();
  assert.deepEqual(await labels(),fireside);

  // A hidden part must never get included in a subsequent group command.
  await parts.click();
  await q('[data-edit]').filter({hasText:'Hands and sign'}).click({modifiers:['Control']});
  assert.deepEqual(await selected(),['Rocking chair','Hands and sign']);
  await sceneButton.click();
  assert.deepEqual(await selected(),['Grandma']);
  await page.keyboard.press('Control+g');
  assert.deepEqual(await q('#folderList label').filter({has:q('input:checked')}).allTextContents(),['Grandma']);
  await page.keyboard.press('Escape');

  await load('Talking-Bear','Talking Bear');
  const compact=await labels();
  assert.deepEqual(compact.slice(0,3),['Spaceship','Bear','Night sky']);
  assert.equal(compact.length,4);
  assert.match(compact[3],/^Bear · Wait/);
  assert.equal(await q('#rows .wave').count(),1);
  await parts.click();
  assert.equal((await labels()).length,36);
  assert.ok((await labels()).includes('Mouth poses'));
  await sceneButton.click();
  assert.deepEqual(await labels(),compact);
  assert.deepEqual(errors,[]);
  console.log('Timeline views keep nested drawings, selection, scene folds, timing and voice tracks intact');
}finally{await browser.close()}
