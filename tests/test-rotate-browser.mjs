// Standalone editor, local sample drawings, and real pointer events.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';

const html=new URL('../Mooncut.html',import.meta.url).href;
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(4000);page.on('pageerror',e=>{errors.push(e);console.error(e)});
  const q=s=>page.locator(s),canvas=q('#preview'),grip=q('#rotateHandle');
  const state=()=>page.evaluate(()=>({scene,frame,focusLayer,undo:undoStack.length,redo:redoStack.length}));
  const near=(a,b,tol=.15)=>assert.ok(Math.abs(a-b)<tol,a+' should be near '+b);
  const center=async el=>{const r=await el.boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
  const angleAt=([x,y],[a,b],degrees)=>{
    const t=degrees*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    return [a+(x-a)*c-(y-b)*s,b+(x-a)*s+(y-b)*c];
  };
  async function turn(pivot,degrees,shift=false){
    const start=await center(grip);
    await page.mouse.move(...start);await page.mouse.down();
    if(shift)await page.keyboard.down('Shift');
    const n=Math.ceil(Math.abs(degrees)/10);
    for(let i=1;i<=n;i++)await page.mouse.move(...angleAt(start,pivot,degrees*i/n));
    if(shift)await page.keyboard.up('Shift');
  }
  await page.goto(html);
  assert.ok(await grip.isHidden());
  await page.evaluate(()=>{
    fresh(Scene.apply(Scene.blank(),[{id:'tile',add:'rectangle',set:{width:310,height:140}}]),35);
    selectLayer('tile');
  });
  assert.ok(await grip.isVisible(),'selecting a drawing should show a rotation handle');
  assert.ok((await center(grip))[1]<(await q('#resizeBox').boundingBox()).y);
  const start=await state();
  await grip.click();assert.deepEqual(await state(),start,'clicking alone should not rotate');
  await turn(await center(canvas),90);
  assert.ok(await q('#turnAngle').isVisible());
  assert.equal(await q('#turnAngle').textContent(),'90°');
  assert.equal(await q('#surface').getAttribute('data-snap'),null);
  const pixels=await page.evaluate(()=>canvas.toDataURL());
  await page.mouse.up();
  const changed=await state(),tile=changed.scene.layers.at(-1);
  assert.equal(changed.undo,start.undo+1);
  assert.equal(changed.frame,35);near(tile.rotation,90);near(tile.x,640);near(tile.y,360);
  assert.ok(await q('#turnAngle').isHidden());
  assert.ok(await page.evaluate(()=>canvas.toDataURL())===pixels,'the guide stays off the video');
  await q('#undo').click();assert.deepEqual((await state()).scene,start.scene);
  await q('#redo').click();assert.deepEqual((await state()).scene,changed.scene);
  await turn(await center(canvas),-43);
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.deepEqual(await state(),changed);
  await grip.press('ArrowLeft');near((await state()).scene.layers.at(-1).rotation,89);
  await grip.press('Shift+ArrowRight');near((await state()).scene.layers.at(-1).rotation,104);
  assert.equal((await state()).frame,35);
  await q('#advanced').click();
  await turn(await center(canvas),18,true);await page.mouse.up();
  near((await state()).scene.layers.at(-1).rotation,120);
  await q('#play').click();assert.ok(await grip.isHidden());
  await q('#play').click();assert.ok(await grip.isVisible());
  await q('[data-lock="tile"]').click();assert.ok(await grip.isHidden());
  await q('[data-lock="tile"]').click();assert.ok(await grip.isVisible());
  await q('#advanced').click();
  await canvas.click({position:{x:10,y:10}});assert.ok(await grip.isHidden());

  // A full turn is a placement no-op. Reversing across ±180° must not
  // introduce a spurious spin or a second undo entry.
  await canvas.click();const fullStart=await state();
  await turn(await center(canvas),360);await page.mouse.up();
  assert.deepEqual(await state(),fullStart);

  // Give the real rocking chair its full motion and put a sound beneath
  // it. Turning the cushion must affect the whole actor and preserve both.
  await page.reload();await q('#openAssets').click();
  await q('.assetTile').filter({hasText:'Rocking chair'}).click();await q('#doneAssets').click();
  await q('#dialog').waitFor({state:'hidden'});
  const chair=await page.evaluate(()=>{
    const root=Scene.get(scene,focusLayer),r=canvas.getBoundingClientRect();
    const next=Scene.apply(scene,[{id:root.id,keys:{rotation:[[0,-10],[60,10],[149,-10]]}}]);
    next.layers.push(Scene.layer('sound','audio','Sound',scene.length,{asset:'chime',from:5,to:82}));
    commit(next,60);selectLayer(null);
    const piece=scene.layers.find(l=>l.name==='Frame and cushion'),p=Scene.pose(scene,piece,frame);
    return {id:root.id,piece:piece.id,x:r.x+p.x*r.width/1280,y:r.y+p.y*r.height/720};
  });
  const pose=()=>page.evaluate(id=>{
    const root=Scene.get(scene,id),p=Scene.pose(scene,root,frame),r=canvas.getBoundingClientRect();
    const [x,y]=Rig.point(Rig.matrix(p),...root.pivot);
    return {angle:p.rotation,pivot:[r.x+x*r.width/1280,r.y+y*r.height/720]};
  },chair.id);
  await page.mouse.click(chair.x,chair.y);
  const before=await state(),initial=await pose();
  assert.equal(before.focusLayer,chair.piece);assert.equal(initial.angle,10);
  assert.equal(await grip.getAttribute('aria-label'),'Rotate Rocking chair');
  await turn(initial.pivot,34,true);
  assert.equal(await q('#turnAngle').textContent(),'45°');
  await page.mouse.up();
  const after=await state(),placed=await pose();
  near(placed.angle,45);near(placed.pivot[0],initial.pivot[0]);near(placed.pivot[1],initial.pivot[1]);
  assert.equal(after.undo,before.undo+1);assert.equal(after.focusLayer,chair.piece);
  for(const l of before.scene.layers){
    const result=after.scene.layers.find(p=>p.id===l.id);
    if(l.id===chair.id){assert.deepEqual(result.keys,l.keys);assert.deepEqual(result.limits,l.limits)}
    else assert.deepEqual(result,l);
  }
  await page.evaluate(()=>seek(0));near((await pose()).angle,25);
  await page.evaluate(()=>seek(60));
  const save=page.waitForEvent('download');
  await exportProject(page);const project=await (await save).path();
  const saved=JSON.parse(await readFile(project,'utf8'));
  assert.deepEqual(saved.scene,after.scene);
  const rendered=await page.evaluate(()=>canvas.toDataURL());
  await page.evaluate(()=>fresh(Scene.blank()));await q('#load').setInputFiles(project);
  await page.waitForFunction(id=>!!Scene.get(scene,id),chair.id);
  near((await pose()).angle,45);
  assert.ok((await page.evaluate(()=>canvas.toDataURL()))===rendered,'reopened frame should match the tilted drawing');
  await q('#advanced').click();await q('[data-edit="'+chair.id+'"]').click();
  assert.equal(await q('dialog [name=placementAngle]').inputValue(),'35');
  await q('dialog summary').filter({hasText:'Timing & placement'}).click();
  await q('dialog [name=placementAngle]').fill('-25');
  await q('dialog .foot').getByText('Apply',{exact:true}).click();
  await q('#dialog').waitFor({state:'hidden'});
  near((await pose()).angle,-15);
  await page.evaluate(()=>seek(0));near((await pose()).angle,-35);
  await page.evaluate(()=>seek(60));
  await q('[data-edit="'+chair.id+'"]').click();
  await q('[data-restore=angle]').click();await q('#dialog').waitFor({state:'hidden'});
  near((await pose()).angle,10);
  await page.evaluate(()=>seek(0));near((await pose()).angle,-10);

  // A lopsided group's screen-aligned bounding box changes center as it
  // turns. Several small turns must share the same pivot as one big turn.
  await q('#advanced').click();
  await page.evaluate(()=>{
    const tiles=[['one',500,240,100,100],['two',540,510,140,60],['three',765,405,200,120]];
    fresh(Scene.apply(Scene.blank(),tiles.map(([id,x,y,width,height])=>
      ({id,add:'rectangle',set:{x,y,width,height,group:'Tiles'}}))));
    selectLayer('two');
  });
  const tiles=(await state()).scene.layers.slice(1);
  for(let i=0;i<6;i++)await grip.press('Shift+ArrowRight');
  const quarter=(await state()).scene.layers.slice(1);
  for(const [i,l] of tiles.entries()){
    const [x,y]=angleAt([l.x,l.y],[657.5,365],90);
    near(quarter[i].x,x,1e-7);near(quarter[i].y,y,1e-7);
  }
  for(let i=0;i<6;i++)await grip.press('Shift+ArrowLeft');
  const returned=(await state()).scene.layers.slice(1);
  for(const [i,l] of tiles.entries()){
    near(returned[i].x,l.x,1e-7);near(returned[i].y,l.y,1e-7);
    near(returned[i].rotation,l.rotation,1e-7);
  }

  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  phone.setDefaultTimeout(4000);phone.on('pageerror',e=>errors.push(e));await phone.goto(html);
  const phoneGrip=phone.locator('#rotateHandle'),phoneCanvas=phone.locator('#preview');
  const setup=props=>phone.evaluate(props=>{
    fresh(Scene.apply(Scene.blank(),[{id:'art',add:'rectangle',set:{width:300,height:140,...props}}]));
    selectLayer('art');
  },props);
  const mobile=()=>phone.evaluate(()=>{
    const r=canvas.getBoundingClientRect(),g=$('#rotateHandle').getBoundingClientRect();
    const [x,y]=[g.x+g.width/2,g.y+g.height/2];
    return {inFrame:g.left>=r.left&&g.right<=r.right&&g.top>=r.top&&g.bottom<=r.bottom,
      accessible:document.elementFromPoint(x,y)?.id==='rotateHandle',
      movable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===canvas,
      angle:Scene.get(scene,'art').rotation,undo:undoStack.length,drag:!!drag};
  });
  const session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  async function touchTurn(degrees,end){
    const hand=await center(phoneGrip),pivot=await center(phoneCanvas);
    await touch('touchStart',{x:hand[0],y:hand[1]});
    for(let i=1;i<=12;i++){
      const [x,y]=angleAt(hand,pivot,degrees*i/12);
      await touch('touchMove',{x,y});
    }
    assert.ok((await mobile()).drag);await touch(end);await phone.waitForFunction(()=>!drag);
  }
  await setup({});
  const original=await mobile();
  await touchTurn(75,'touchEnd');
  const tilted=await mobile();near(tilted.angle,75);assert.equal(tilted.undo,original.undo+1);
  assert.ok(tilted.movable,'the grip must leave room to grab the drawing by its center');
  await touchTurn(-44,'touchCancel');assert.deepEqual(await mobile(),tilted);
  for(const props of [{x:30,y:20,width:40,height:40},{x:1270,y:700,width:25,height:16},
    {width:1280,height:720},{width:80,height:720},{width:1260,height:140}]){
    await setup(props);
    const info=await mobile();
    assert.ok(info.inFrame&&info.accessible&&info.movable,'unreachable grip or covered center '+JSON.stringify(props));
  }
  assert.deepEqual(errors,[]);
  console.log('Rotation handle, angle snapping, keyboard, undo, cancellation, locks, animated chair, sound, reopen and touch passed.');
}finally{await browser.close()}
