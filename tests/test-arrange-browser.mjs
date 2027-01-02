// Run the standalone editor with real mouse and touch input, without a server.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const html=new URL('../MoonCut.html',import.meta.url).href;
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',e=>{errors.push(e);console.error(e)});page.setDefaultTimeout(4000);
  await page.goto(html);
  const q=s=>page.locator(s),canvas=q('#preview'),surface=q('#surface'),menu=q('#menu');
  const state=()=>page.evaluate(()=>({scene,frame,focusLayer,undo:undoStack.length}));
  const bounds=()=>page.evaluate(()=>{
    const l=Scene.get(scene,focusLayer);
    return Workspace.bounds(scene,l,frame,{parts:Scene.members(scene,l),skipTransparent:true});
  });
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' should be near '+b);
  const center=async el=>{const r=await el.boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
  const dragFrom=async(el,dx,dy)=>{
    const [x,y]=await center(el);
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:5});
  };
  const guides=async()=>((await surface.getAttribute('data-snap'))||'').split(' ').filter(Boolean).sort();
  const grip=dir=>q('#resizeBox [data-corner="'+dir+'"]');
  const reset=()=>page.evaluate(()=>{
    fresh(Scene.apply(Scene.blank(),[{id:'photo',add:'rectangle',set:{width:320,height:180}}]));
    selectLayer('photo');
  });

  // Put one corner at the top left, then stretch the opposite corner to
  // the bottom right. Distances are in CSS pixels, even in the smaller view.
  for(const mode of ['Canvas','Advanced']){
    if(mode==='Advanced')await q('#advanced').click();
    await reset();
    const original=await state(),k=(await canvas.boundingBox()).width/1280;
    await dragFrom(canvas,-480*k+4,-270*k-4);
    assert.deepEqual(await guides(),['left','top'],mode+' move guides');
    near((await bounds()).left,0);near((await bounds()).top,0);
    await page.mouse.up();assert.deepEqual(await guides(),[]);
    const placed=await state();assert.equal(placed.undo,original.undo+1);
    await dragFrom(grip('se'),960*k-3,540*k-3);
    assert.deepEqual(await guides(),['bottom','left','right','top']);
    const full=await bounds();
    near(full.left,0);near(full.top,0);near(full.width,1280);near(full.height,720);
    const pixels=await page.evaluate(()=>canvas.toDataURL());
    await page.mouse.up();assert.deepEqual(await guides(),[]);
    assert.ok(await page.evaluate(()=>canvas.toDataURL())===pixels,'guides must stay off the exported canvas');
    assert.equal((await state()).undo,placed.undo+1);
    await q('#undo').click();assert.deepEqual((await state()).scene,placed.scene);
    await page.keyboard.down('Control');
    await dragFrom(grip('se'),960*k-4,540*k-3);
    assert.deepEqual(await guides(),[]);assert.ok((await bounds()).width<1280);
    await page.keyboard.up('Control');await page.keyboard.press('Escape');await page.mouse.up();
    assert.deepEqual(await state(),placed);
    await q('#undo').click();assert.deepEqual((await state()).scene,original.scene);
    await dragFrom(canvas,480*k-3,270*k+3);
    assert.deepEqual(await guides(),['bottom','right']);
    const [x,y]=await center(canvas);
    await page.mouse.move(x+480*k-16,y+270*k+3);
    assert.deepEqual(await guides(),['bottom'],'dragging away should release a single edge');
    await page.keyboard.press('Escape');await page.mouse.up();
    assert.deepEqual(await guides(),[]);assert.deepEqual((await state()).scene,original.scene);
    await page.keyboard.down('Control');
    await dragFrom(canvas,480*k-3,270*k+3);await page.mouse.up();await page.keyboard.up('Control');
    const free=await bounds();
    assert.ok(free.left+free.width<1280&&free.top+free.height>720);
  }
  await q('#advanced').click();
  const item=name=>menu.getByText(name,{exact:true});
  const order=()=>page.evaluate(()=>Rig.tree(scene,null,true).filter(Rig.visual).map(l=>l.id));
  const pixel=()=>page.evaluate(()=>[...canvas.getContext('2d').getImageData(640,360,1,1).data]);
  const arrange=q('#arrange');
  await page.evaluate(()=>{
    const next=Scene.apply(Scene.blank(),[
      {id:'red',add:'rectangle',set:{color:'#ff0000',name:'Red'}},
      {id:'blue',add:'rectangle',set:{color:'#0000ff',name:'Blue'}},
      {id:'green',add:'rectangle',set:{color:'#00ff00',name:'Green'}}
    ]);
    next.layers.splice(2,0,Scene.layer('sound','audio','Sound',150,{asset:'chime'}));
    fresh(next,45);
  });
  const initial=await state();
  await canvas.click({button:'right'});
  assert.ok(await menu.isVisible(),'right-click should open layer commands');
  assert.equal((await state()).focusLayer,'green');
  assert.ok(await item('Raise layer').isDisabled());
  assert.ok(await item('Bring to front').isDisabled());
  await item('Lower layer').click();
  assert.deepEqual(await order(),['red','green','blue']);assert.deepEqual(await pixel(),[0,0,255,255]);
  assert.equal((await state()).focusLayer,'green');assert.equal((await state()).frame,45);
  assert.equal((await state()).undo,initial.undo+1);
  // Green is now behind blue. The selection menu can still retrieve it.
  await arrange.click();await item('Raise layer').click();
  assert.deepEqual(await order(),['red','blue','green']);assert.deepEqual(await pixel(),[0,255,0,255]);
  await arrange.click();await item('Send to back').click();
  assert.deepEqual(await order(),['green','red','blue']);
  const back=await state();
  assert.equal(back.scene.layers[0].type,'background');
  assert.deepEqual(back.scene.layers.find(l=>l.id==='sound'),initial.scene.layers.find(l=>l.id==='sound'));
  await q('#advanced').click();
  await arrange.click();assert.ok(await item('Lower layer').isDisabled());
  await item('Bring to front').click();
  assert.deepEqual(await order(),['red','blue','green']);
  assert.equal(await q('#rows .row').first().getAttribute('data-id'),'green');
  await q('#undo').click();assert.deepEqual((await state()).scene,back.scene);
  await q('#redo').click();assert.deepEqual(await order(),['red','blue','green']);
  await q('[data-lock="green"]').click();
  const locked=await state();
  await canvas.click({button:'right'});assert.ok(await menu.isHidden());
  assert.deepEqual(await state(),locked);
  await q('[data-lock="green"]').click();
  await arrange.click();await page.keyboard.press('Escape');assert.ok(await menu.isHidden());
  await q('#advanced').click();

  // Imported 4:3 art fills a 16:9 frame by cropping vertically. The source
  // image stays the same size and the operation is one reversible edit.
  await page.evaluate(()=>fresh(Scene.blank()));
  await q('#svgImage').setInputFiles({name:'Sky.svg',mimeType:'image/svg+xml',
    buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#3099da"/></svg>')});
  await page.waitForFunction(()=>scene.layers.some(l=>l.name==='Sky'));
  const sky=await state();
  await arrange.click();await item('Fill canvas').click();
  const filled=await bounds(),covered=await state();
  near(filled.left,0);near(filled.width,1280);near(filled.height,960);near(filled.top,-120);
  assert.equal(covered.undo,sky.undo+1);
  assert.equal(covered.scene.layers.at(-1).asset,sky.scene.layers.at(-1).asset);
  await arrange.click();await item('Fill canvas').click();
  assert.deepEqual(await state(),covered,'filling an already covered frame should not create an undo step');
  await q('#undo').click();assert.deepEqual((await state()).scene,sky.scene);
  await page.evaluate(()=>{
    commit(Scene.apply(scene,[{id:focusLayer,set:{rotation:22,x:410,y:230},
      keys:{scale:[[0,.8],[90,1.4]]}}]),45);
  });
  await arrange.click();await item('Fill canvas').click();
  const rotated=(await state()).scene.layers.at(-1);
  near(rotated.x,640);near(rotated.y,360);assert.equal(rotated.rotation,22);
  near(rotated.keys.scale[1][1]/rotated.keys.scale[0][1],1.4/.8);
  const corners=await page.evaluate(()=>[[2,2],[1277,2],[1277,717],[2,717]].map(([x,y])=>
    [...canvas.getContext('2d').getImageData(x,y,1,1).data]));
  for(const color of corners)assert.deepEqual(color,[48,153,218,255]);

  // Right-click the cushion, then move the chair as one unit without
  // disturbing its drawing order, pivot, or the selected piece.
  await page.reload();
  const drawing=async name=>({name:name+'.svg',mimeType:'image/svg+xml',
    buffer:await readFile(new URL('../Examples/Fireplace/'+name+'.svg',import.meta.url))});
  await canvas.drop({files:[await drawing('Fireplace'),await drawing('Rocking chair'),await drawing('Grandma')]});
  await q('#fileNames button').filter({hasText:'Rocking chair'}).waitFor();
  const chair=await page.evaluate(()=>{
    const root=scene.layers.find(l=>l.name==='Rocking chair');
    const part=Rig.branch(scene,root).find(l=>l.name==='Frame and cushion');
    const p=Scene.pose(scene,part,frame),r=canvas.getBoundingClientRect();
    return {id:root.id,part:part.id,x:p.x*r.width/1280,y:p.y*r.height/720};
  });
  await canvas.click({button:'right',position:{x:chair.x,y:chair.y}});
  assert.equal(await menu.locator('.menuHeading').textContent(),'Rocking chair');
  const roots=s=>s.scene.layers.filter(l=>!l.parent).map(l=>l.name);
  const before=await state();
  assert.equal(before.focusLayer,chair.part);
  await item('Lower layer').click();
  const lowered=await state();
  assert.deepEqual(roots(lowered),['Background','Rocking chair','Fireplace','Grandma']);
  assert.equal(lowered.focusLayer,chair.part);
  for(const l of before.scene.layers)assert.deepEqual(lowered.scene.layers.find(p=>p.id===l.id),l);
  await arrange.click();await page.keyboard.press('Enter');
  assert.deepEqual(roots(await state()),roots(before));
  await page.setViewportSize({width:320,height:650});
  assert.ok(await page.evaluate(()=>$('#ideas').scrollWidth<=$('#ideas').clientWidth),
    'all selected-part controls should fit on a small phone');
  await arrange.click();
  const pop=await menu.boundingBox();assert.ok(pop.x>=0&&pop.x+pop.width<=320&&pop.y+pop.height<=650);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'arrange');
  await grip('nw').click({button:'right'});
  assert.equal(await menu.locator('.menuHeading').textContent(),'Rocking chair');
  await item('Send to back').click();assert.deepEqual(roots(await state()),roots(lowered));
  await q('#full').click();await grip('ne').click({button:'right'});
  assert.ok(await menu.isVisible());await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(()=>$('#app').classList.contains('big')),'Escape closes the menu first');
  await grip('se').click({button:'right'});await page.keyboard.press('Control+z');
  assert.ok(await menu.isHidden(),'a command menu must not retain old layer positions after undo');
  assert.deepEqual(roots(await state()),roots(before));

  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  phone.on('pageerror',e=>errors.push(e));phone.setDefaultTimeout(4000);
  await phone.goto(html);
  await phone.evaluate(()=>{
    fresh(Scene.apply(Scene.blank(),[{id:'star',add:'star'},
      {id:'sky',add:'rectangle',set:{width:320,height:180,color:'#3099da'}}]));
  });
  const touchCanvas=phone.locator('#preview'),r=await touchCanvas.boundingBox();
  const session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  // Ease into the destination. A one-event jump across the whole screen
  // can trigger Chromium's fling handling and swallow the next tap.
  async function swipe(x,y,toX,toY){
    await touch('touchStart',{x,y});
    for(let i=1;i<=14;i++){
      const t=1-(1-i/14)**2;
      await touch('touchMove',{x:x+(toX-x)*t,y:y+(toY-y)*t});
    }
    await touch('touchEnd');await phone.waitForFunction(()=>!drag);
  }
  const [mx,my]=await center(touchCanvas);
  await swipe(mx,my,mx-480*r.width/1280+3,my-270*r.height/720+4);
  const touchBounds=()=>phone.evaluate(()=>Workspace.bounds(scene,Scene.get(scene,focusLayer),frame));
  near((await touchBounds()).left,0);near((await touchBounds()).top,0);
  const [hx,hy]=await center(phone.locator('#resizeBox [data-corner="se"]'));
  await swipe(hx,hy,r.x+r.width-1,r.y+r.height-1);
  near((await touchBounds()).width,1280);near((await touchBounds()).height,720);
  await phone.locator('#arrange').tap();await phone.locator('#menu').getByText('Lower layer').tap();
  assert.equal(await phone.evaluate(()=>scene.layers.at(-1).id),'star');
  await phone.locator('#undo').tap();await phone.locator('#undo').tap();
  near((await touchBounds()).width,320);
  await phone.locator('#arrange').tap();await phone.locator('#menu').getByText('Fill canvas').tap();
  near((await touchBounds()).width,1280);near((await touchBounds()).height,720);
  assert.equal(await phone.locator('#surface').getAttribute('data-snap'),null);
  assert.deepEqual(errors,[]);
  console.log('Canvas and Advanced snapping, guides, modifier, rig order, locks, history, background fill and touch passed.');
}finally{await browser.close()}
