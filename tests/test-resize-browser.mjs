// Test the controls against the standalone editor and bundled drawings.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';

const html=new URL('../MoonCut.html',import.meta.url).href;
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  const q=s=>page.locator(s),box=q('#resizeBox'),canvas=q('#preview');
  const corner=side=>box.locator('[data-corner="'+side+'"]');
  const state=()=>page.evaluate(()=>({scene,frame,focusLayer,undo:undoStack.length,redo:redoStack.length}));
  const drawing=async name=>({name:name+'.svg',mimeType:'image/svg+xml',
    buffer:await readFile(new URL('../Examples/Fireplace/'+name+'.svg',import.meta.url))});
  const bounds=()=>page.evaluate(()=>{
    const actor=Rig.root(scene,Scene.get(scene,focusLayer));
    return Workspace.bounds(scene,actor,frame);
  });
  const near=(a,b,epsilon=.001)=>assert.ok(Math.abs(a-b)<epsilon,a+' should be near '+b);
  const center=async el=>{const b=await el.boundingBox();return [b.x+b.width/2,b.y+b.height/2]};
  const startDrag=async side=>{
    const [x,y]=await center(corner(side));await page.mouse.move(x,y);await page.mouse.down();return [x,y];
  };
  const resize=async(side,dx,dy)=>{
    const [x,y]=await startDrag(side);
    await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up();
  };
  await page.goto(html);
  await q('#openAssets').click();
  await q('.assetTile').filter({hasText:'Rocking chair'}).click();await q('#doneAssets').click();
  await q('#dialog').waitFor({state:'hidden'});
  assert.ok(await box.isVisible(),'the selected chair should have resize controls');
  assert.equal(await box.locator('[data-corner]').count(),4);
  const initial=await state(),before=await bounds();
  const chair=initial.scene.layers.find(l=>l.name==='Rocking chair');
  assert.ok(chair.pivot&&chair.id===initial.focusLayer);
  await corner('se').click();
  assert.deepEqual(await state(),initial,'clicking without a drag leaves history alone');
  await resize('se',-75,-60);
  const smaller=await state(),after=await bounds();
  assert.ok(after.width<before.width-30);
  near(before.left,after.left);near(before.top,after.top);
  near(after.width/before.width,after.height/before.height);
  assert.equal(smaller.undo,initial.undo+1);
  assert.deepEqual(smaller.scene.layers.filter(l=>l.parent),initial.scene.layers.filter(l=>l.parent));
  await q('#undo').click();assert.deepEqual((await state()).scene,initial.scene);
  await q('#redo').click();assert.deepEqual((await state()).scene,smaller.scene);
  const [x,y]=await startDrag('nw');
  await page.mouse.move(x-48,y-48);assert.ok((await bounds()).width>after.width);
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.deepEqual(await state(),smaller);
  await q('#advanced').click();
  await resize('nw',-32,-50);
  const bigger=await bounds();
  assert.ok(bigger.width>after.width);
  near(bigger.left+bigger.width,after.left+after.width);
  near(bigger.top+bigger.height,after.top+after.height);
  await q('#play').click();assert.ok(await box.isHidden());
  await q('#play').click();assert.ok(await box.isVisible());
  await q('[data-lock="'+chair.id+'"]').click();assert.ok(await box.isHidden());
  await q('[data-lock="'+chair.id+'"]').click();assert.ok(await box.isVisible());
  await q('#advanced').click();
  await canvas.click({position:{x:10,y:10}});assert.ok(await box.isHidden());
  assert.equal((await state()).focusLayer,null);

  // Click a painted part of the tilted, animated chair. The part stays
  // selected for editing but the handles should still resize the whole rig.
  const target=await page.evaluate(id=>{
    commit(Scene.apply(scene,[{id,keys:{rotation:[[0,-9],[60,8],[120,-9]],scale:[[0,.8],[120,1.1]]}}]),60);
    const rect=canvas.getBoundingClientRect();
    for(const l of scene.layers.filter(l=>l.parent)){
      const p=Scene.pose(scene,l,frame),hit=Art.hit(scene,frame,assets,p.x,p.y);
      if(hit?.parent)return {id:hit.id,x:rect.left+p.x*rect.width/1280,y:rect.top+p.y*rect.height/720};
    }
  },chair.id);
  assert.ok(target);
  await page.mouse.click(target.x,target.y);
  const animated=await state(),tilted=await bounds();
  assert.equal(animated.focusLayer,target.id);
  assert.equal(await box.getAttribute('aria-label'),'Resize Rocking chair');
  await resize('sw',-45,25);
  const changed=await state(),resized=await bounds(),ratio=resized.width/tilted.width;
  assert.ok(ratio>1);
  near(tilted.left+tilted.width,resized.left+resized.width);near(tilted.top,resized.top);
  assert.equal(changed.focusLayer,target.id);assert.equal(changed.frame,60);
  assert.equal(changed.undo,animated.undo+1);
  const root=s=>s.scene.layers.find(l=>l.id===chair.id);
  assert.deepEqual(root(changed).keys.rotation,root(animated).keys.rotation);
  for(const [i,[t,value]] of root(animated).keys.scale.entries()){
    assert.equal(root(changed).keys.scale[i][0],t);near(root(changed).keys.scale[i][1],value*ratio);
  }
  assert.deepEqual(changed.scene.layers.filter(l=>l.parent),animated.scene.layers.filter(l=>l.parent));
  await corner('se').press('Shift+ArrowRight');
  assert.equal((await state()).frame,60);
  assert.ok((await bounds()).width>resized.width);
  const current=await box.boundingBox();
  await page.evaluate(()=>seek(120));
  assert.notDeepEqual(await box.boundingBox(),current,'handles follow the pose when scrubbing');
  const png=page.waitForEvent('download');
  await q('#export').click();await q('#menu').getByText('Current frame').click();
  assert.ok(await box.isVisible());
  const withoutSelection=await page.evaluate(()=>{selectLayer(null);draw();return canvas.toDataURL().split(',')[1]});
  assert.deepEqual(await readFile(await (await png).path()),Buffer.from(withoutSelection,'base64'),
    'the downloaded frame with a selection must match the unselected frame');
  const saved=await state(),download=page.waitForEvent('download');
  await exportProject(page);
  const project=await (await download).path();
  assert.deepEqual(JSON.parse(await readFile(project,'utf8')).scene,saved.scene);
  await page.evaluate(()=>fresh(Scene.blank()));
  await q('#load').setInputFiles(project);
  await page.waitForFunction(id=>!!Scene.get(scene,id),chair.id);
  const reopened=await state();
  // Each import allocates fresh media IDs. Compare the animated transform
  // and actual artwork rather than the session-local file references.
  for(const k of ['x','y','scale','pivot','keys'])assert.deepEqual(root(reopened)[k],root(saved)[k]);
  assert.ok(await page.evaluate(()=>canvas.toDataURL().split(',')[1])===withoutSelection);
  assert.equal(reopened.frame,saved.frame);
  assert.ok(await box.isHidden());

  // A rotating circle should keep a snug box. Text and path extents are
  // measured from their own content, including paths drawn off-center.
  const measure=async(type,set)=>{
    await page.evaluate(({type,set})=>{
      commit(Scene.apply(Scene.blank(),[{id:'sample',add:type,set}]));selectLayer('sample');
    },{type,set});
    assert.ok(await box.isVisible());
    return bounds();
  };
  const circle=await measure('circle',{width:200,height:200,rotation:45});
  near(circle.width,200);near(circle.height,200);
  const ellipse=await measure('circle',{width:200,height:100,rotation:30});
  near(ellipse.width,Math.sqrt(32500));near(ellipse.height,Math.sqrt(17500));
  const title=await measure('text',{text:'Grandma\nwill be right back'});
  assert.ok(title.width>title.height&&title.height>76);
  const path=await measure('path',{d:'M-100 -40 h160 v105 h-160 Z'});
  assert.deepEqual(path,{left:540,top:320,width:160,height:105});
  await resize('se',40,32);
  const pathAfter=await bounds();near(pathAfter.left,path.left);near(pathAfter.top,path.top);
  assert.ok(pathAfter.width>path.width);
  const tiny=await measure('rectangle',{scale:.02,x:1260,y:700});
  const rect=await canvas.boundingBox();
  for(const side of ['nw','ne','sw','se']){
    const [x,y]=await center(corner(side));
    assert.ok(x>=rect.x&&x<rect.x+rect.width&&y>=rect.y&&y<rect.y+rect.height);
  }
  await resize('nw',-45,-36);assert.ok((await bounds()).width>tiny.width);

  // Adding a second asset shrinks the first to make room. Manually resizing
  // that first asset must keep its new size when more files arrive.
  await page.reload();
  await canvas.drop({files:[await drawing('Rocking chair'),await drawing('Grandma')]});
  await q('#fileNames button').filter({hasText:'Rocking chair'}).click();
  const staged=await bounds();
  await resize('ne',39,-45);
  const larger=await bounds();
  assert.ok(larger.width>staged.width);
  near(staged.left,larger.left);near(staged.top+staged.height,larger.top+larger.height);
  const placed=(await state()).scene.layers;
  await canvas.drop({files:[await drawing('Fireplace')]});
  await page.waitForFunction(()=>scene.layers.some(l=>l.name==='Fireplace'));
  assert.deepEqual((await state()).scene.layers.slice(0,placed.length),placed);

  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  phone.on('pageerror',e=>errors.push(e));phone.setDefaultTimeout(5000);
  await phone.goto(html);
  await phone.locator('#openAssets').tap();
  await phone.locator('.assetTile').filter({hasText:'Rocking chair'}).tap();
  await phone.locator('#doneAssets').tap();
  const grip=phone.locator('#resizeBox [data-corner="se"]');
  await grip.waitFor();
  const session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const mobileState=()=>phone.evaluate(()=>({scale:Scene.get(scene,focusLayer).scale,undo:undoStack.length,dragging:!!drag}));
  async function touchDrag(end){
    const [x,y]=await center(grip);
    await touch('touchStart',{x,y});await touch('touchMove',{x:x-32,y:y-32});
    assert.ok((await mobileState()).dragging);
    await touch(end);
    await phone.waitForFunction(()=>!drag);
    return mobileState();
  }
  const original=await mobileState(),shrunk=await touchDrag('touchEnd');
  assert.ok(shrunk.scale<original.scale);assert.equal(shrunk.undo,original.undo+1);
  assert.deepEqual(await touchDrag('touchCancel'),shrunk);
  assert.deepEqual(errors,[]);
  console.log('Canvas resize handles, anchored rigs, history, cancellation, timeline, locks, animation, PNG, staging and touch passed.');
}finally{await browser.close()}
