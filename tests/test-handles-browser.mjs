// Exercise the actual pointer capture, layout, undo stack and audio paths.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';
import {signal} from './audio-fixture.mjs';

const html=new URL('../MoonCut.html',import.meta.url).href;
const browser=await chromium.launch(),errors=[];
async function open(options){
  const page=await browser.newPage(options);
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>{errors.push(error);console.error(error)});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(html);
  await page.locator('#advanced').click();
  return page;
}
const shot=async(page,name)=>{
  if(process.env.MOONCUT_TEST_SHOTS)await page.locator('#timeline').screenshot({path:join(process.env.MOONCUT_TEST_SHOTS,'handles-'+name+'.png')});
};
const point=async locator=>{
  const box=await locator.boundingBox();
  return {x:box.x+box.width/2,y:box.y+box.height/2};
};
const scale=page=>page.evaluate(()=>$('#ruler').getBoundingClientRect().width/duration);
const spans=(page,id)=>page.evaluate(id=>Scene.segments(scene,Scene.get(scene,id)).map(p=>[p.from,p.to]),id);
try{
  const page=await open({viewport:{width:1400,height:900}});
  const q=s=>page.locator(s),clip=id=>q('[data-clip="'+id+'"]');
  const edge=(id,side,i=0)=>clip(id).nth(i).locator('[data-edge="'+side+'"]');
  const start=(id,i)=>edge(id,'from',i),end=(id,i)=>edge(id,'to',i);
  const range=id=>spans(page,id),undo=()=>q('#undo').click();
  const history=()=>page.evaluate(()=>undoStack.length);
  const move=async(el,delta,during)=>{
    const {x,y}=await point(el),dx=delta*await scale(page);
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y,{steps:5});
    if(during)await during();
    await page.mouse.up();
  };
  await page.evaluate(()=>fresh(Scene.apply(Scene.blank(),[
    {id:'tiny',add:'star',set:{from:13,to:13}},
    {id:'tile',add:'rectangle',set:{from:18,to:125},keys:{rotation:[[18,0],[64,90],[125,180]]}},
    {id:'title',add:'text',set:{from:15,to:129,text:'Moonrise'}}
  ]),44));
  assert.equal(await clip('canvas').locator('[data-edge]').count(),0);
  await move(start('title'),15,async()=>{
    assert.deepEqual(await range('title'),[[30,129]]);
    assert.equal(await history(),0);
    assert.match(await q('#trimHint').textContent(),/30–129.*100f.*3.33s/);
    await shot(page,'preview');
    await page.keyboard.press('Escape');
  });
  assert.deepEqual(await range('title'),[[15,129]]);
  assert.equal(await page.evaluate(()=>frame),44);
  assert.ok(await q('#trimHint').isHidden());
  await move(start('title'),15);
  await move(end('title'),-20);
  assert.equal(await history(),2);
  assert.deepEqual(await range('title'),[[30,109]]);
  await move(clip('title'),10);
  assert.deepEqual(await range('title'),[[40,119]]);
  await undo();await undo();assert.deepEqual(await range('title'),[[30,129]]);
  await q('#redo').click();assert.deepEqual(await range('title'),[[30,109]]);
  await q('[data-lock="title"]').click();
  assert.equal(await clip('title').locator('[data-edge]').count(),0);
  await q('[data-lock="title"]').click();

  // An end key and a resize control can share the same timeline frame.
  await move(end('tile'),-12);
  assert.deepEqual(await range('tile'),[[18,113]]);
  await move(start('tile'),6);
  assert.deepEqual(await range('tile'),[[24,113]]);
  assert.equal(await q('[data-id="tile"] .key').count(),1);
  await move(q('[data-key="64"]'),5);
  assert.equal(await q('[data-key="69"]').count(),1);
  await move(end('tiny'),12);
  assert.deepEqual(await range('tiny'),[[13,25]]);
  await move(start('tiny'),22);
  assert.deepEqual(await range('tiny'),[[25,25]]);
  await move(start('tiny'),-10);
  assert.deepEqual(await range('tiny'),[[15,25]]);
  await page.evaluate(()=>{selectLayer('title');seek(60)});
  await q('#cutSegment').click();
  await move(start('title',1),-10);
  assert.deepEqual(await range('title'),[[30,59],[60,109]]);
  await move(end('title'),-8);
  await move(start('title',1),-20);
  assert.deepEqual(await range('title'),[[30,51],[52,109]]);
  await start('title',1).press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-valuenow')),'53');
  await page.keyboard.press('Shift+ArrowRight');
  assert.deepEqual(await range('title'),[[30,51],[83,109]]);
  await page.keyboard.press('Home');
  assert.deepEqual(await range('title'),[[30,51],[52,109]]);
  await page.evaluate(()=>{seek(52);setZoom(4)});
  await move(start('title',1),7);
  assert.deepEqual(await range('title'),[[30,51],[59,109]]);
  await q('#fit').click();
  await shot(page,'cuts');

  // A one-frame bar can be narrower than a pixel. Both grips stay on
  // screen, with a path to extend back into the scene from either end.
  await page.evaluate(()=>fresh(Scene.apply(Scene.blank(1800),[
    {id:'first',add:'circle',set:{from:0,to:0}},
    {id:'last',add:'circle',set:{from:1799,to:1799}}
  ])));
  assert.ok(await page.evaluate(()=>$('#scroll').scrollWidth===$('#scroll').clientWidth));
  await move(end('first'),120);
  assert.deepEqual(await range('first'),[[0,120]]);
  await page.evaluate(()=>{seek(1799);setZoom(4)});
  await move(start('last'),-100);
  assert.deepEqual(await range('last'),[[1699,1799]]);
  const before=await page.evaluate(()=>$('#scroll').scrollLeft);
  const grip=await point(start('last')),left=await q('#frames').boundingBox();
  await page.mouse.move(grip.x,grip.y);await page.mouse.down();
  await page.mouse.move(left.x+left.width+4,grip.y);
  await page.waitForFunction(x=>$('#scroll').scrollLeft<x-30,before);
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.equal(await page.evaluate(()=>$('#scroll').scrollLeft),before);
  assert.deepEqual(await range('last'),[[1699,1799]]);
  await q('#fit').click();

  await page.evaluate(()=>fresh(Scene.blank()));
  await q('#file').setInputFiles(signal(60));await q('.clip.wave').waitFor();
  const id=await q('.clip.wave').getAttribute('data-clip');
  await q('#songWave').press('End');
  await move(start(id),30);
  await move(end(id),-30);
  assert.deepEqual(await range(id),[[30,119]]);
  assert.equal(await q('#songRange').textContent(),'0:56.00 – 0:59.00');
  await start(id).click();
  assert.ok(await q('.audioPanel').isHidden());
  await clip(id).click();
  assert.equal(await q('#audioStart').inputValue(),'0:56.00');
  await page.keyboard.press('Escape');
  await shot(page,'audio');
  const saved=page.waitForEvent('download');await exportProject(page);
  const path=await (await saved).path();
  await page.reload();await q('#advanced').click();
  await q('#load').setInputFiles(path);await clip(id).waitFor();
  assert.deepEqual(await range(id),[[30,119]]);
  await start(id).click();
  assert.equal(await q('#songRange').textContent(),'0:56.00 – 0:59.00');
  const movie=page.waitForEvent('download',{timeout:25000});
  await q('#export').click();await q('#menu').getByText('Video · WebM').click();
  const bytes=await readFile(await (await movie).path());
  const levels=await page.evaluate(async data=>{
    const buffer=await context.decodeAudioData(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer);
    const samples=buffer.getChannelData(1),rate=buffer.sampleRate;
    return [.5,1.15,3.65,4.4].map(t=>{
      let energy=0;
      for(let i=Math.round(t*rate);i<Math.round((t+.2)*rate);i++)energy+=samples[i]**2;
      return Math.sqrt(energy/(rate*.2));
    });
  },bytes.toString('base64'));
  assert.ok(levels.every((v,i)=>i===0||i===3?v<.001:v>.18),JSON.stringify(levels));

  await q('#load').setInputFiles(fileURLToPath(new URL('../Examples/Talking-Bear.mooncut',import.meta.url)));
  await clip('line1').waitFor();
  await page.evaluate(()=>{selectLayer('line1');seek(80)});
  await move(end('line1'),-10);
  await move(start('line1'),15);
  assert.deepEqual(await range('line1'),[[72,133]]);
  assert.ok(await page.evaluate(()=>{
    const l=Scene.get(scene,'line1');
    return Array.from({length:duration},(_,i)=>same(Scene.speech.sample(scene,l,i,assets),
      i>=72&&i<=133?l.speech.cues[i-57]:undefined)).every(Boolean);
  }));
  await shot(page,'bear');
  const actor=await page.evaluate(()=>Scene.get(scene,'line1').speech.actor);
  await move(start(actor),15);
  await move(end(actor),-12);
  assert.deepEqual(await range(actor),[[15,167]]);
  assert.ok(await page.evaluate(id=>{
    const child=Rig.branch(scene,Scene.get(scene,id)).find(l=>l.type==='image'&&Rig.visible(scene,l,80));
    return !Rig.visible(scene,child,14)&&Rig.visible(scene,child,15)&&Rig.visible(scene,child,167)&&!Rig.visible(scene,child,168);
  },actor));
  assert.deepEqual(await range('line1'),[[72,133]]);
  await shot(page,'actor');
  await move(clip(actor),-15);
  assert.deepEqual(await range(actor),[[0,152]]);
  await undo();assert.deepEqual(await range(actor),[[15,167]]);

  // A folded actor contains nested groups and pinned artwork. The voice is
  // a separate timeline row, and the menu targets its own row, not focus.
  const snapshot=()=>page.evaluate(()=>scene);
  const beforeDelete=await snapshot(),count=await history();
  const branch=await page.evaluate(id=>Rig.branch(scene,Scene.get(scene,id)).map(l=>l.id),actor);
  assert.ok(branch.length>2);
  await page.evaluate(()=>selectLayer('line1'));
  await q('[data-grip="'+actor+'"]').click();
  const remove=q('#menu').getByText('Delete group',{exact:true});
  assert.ok(await q('#menu').getByText('Ungroup',{exact:true}).isVisible());
  assert.ok(await remove.isVisible());
  await remove.click();
  const afterDelete=await snapshot();
  assert.equal(await history(),count+1);
  assert.equal(await page.evaluate(()=>focusLayer),'line1');
  const expected=structuredClone(beforeDelete);
  expected.layers=expected.layers.filter(l=>!branch.includes(l.id));
  delete expected.layers.find(l=>l.id==='line1').speech;
  assert.deepEqual(afterDelete,expected);
  await undo();assert.deepEqual(await snapshot(),beforeDelete);
  await q('#redo').click();assert.deepEqual(await snapshot(),afterDelete);
  await undo();

  // A newly placed actor has an editable one-second bar. Moving and
  // reopening it must bring every drawing along without a second import.
  await page.evaluate(()=>fresh(Scene.blank(),47));
  await q('#openAssets').click();
  await q('.assetLayout:not([aria-busy])').waitFor();
  await q('#assetActors').click();
  await page.getByRole('button',{name:'Add Grandma to the scene',exact:true}).click();
  await q('#placementWarning .accent').click();
  await q('.assetLayout:not([aria-busy])').waitFor();
  await q('#doneAssets').click();
  const grandma=await page.evaluate(()=>focusLayer);
  assert.deepEqual(await range(grandma),[[47,76]]);
  await move(clip(grandma),10);
  await move(start(grandma),-20);
  await move(end(grandma),30);
  assert.deepEqual(await range(grandma),[[37,116]]);
  assert.deepEqual(await page.evaluate(id=>[36,37,116,117].map(f=>!!Workspace.bounds(scene,Scene.get(scene,id),f)),grandma),
    [false,true,true,false]);

  const phone=await open({viewport:{width:390,height:775},hasTouch:true,isMobile:true});
  await phone.evaluate(()=>fresh(Scene.apply(Scene.blank(),[{id:'dot',add:'circle',set:{from:10,to:139}}])));
  const session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const touchTrim=async(side,amount,finish)=>{
    const p=await point(phone.locator('[data-clip="dot"] [data-edge="'+side+'"]'));
    await touch('touchStart',p);
    await touch('touchMove',{...p,x:p.x+amount*await scale(phone)});
    await touch(finish);
  };
  await touchTrim('from',22,'touchCancel');
  assert.deepEqual(await spans(phone,'dot'),[[10,139]]);
  await touchTrim('from',22,'touchEnd');
  await touchTrim('to',-30,'touchEnd');
  assert.deepEqual(await spans(phone,'dot'),[[32,109]]);
  await shot(phone,'phone');
  assert.deepEqual(errors,[]);
  console.log('Clip edges, keys, cuts, zoom, undo, touch, audio, save, exported sound and Bear mouth cues passed.');
}finally{await browser.close()}
