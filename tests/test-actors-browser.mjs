// Test the self-contained editor, without the source SVGs or the voice pack.
// Use the Bear example's actual WAV so this also works on a clean checkout.
import assert from 'node:assert/strict';
import {copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const cast=['Unit 404','Channel Zero','Santa 404','Anna','Anna with paper','Frosty','Claude','Hootie','Rex'];
const demo=JSON.parse(await readFile(new URL('../Examples/Talking-Bear.mooncut',import.meta.url)));
const take=demo.scene.layers.find(l=>l.speech);
const audio={name:'Line.wav',mimeType:'audio/wav',buffer:Buffer.from(demo.media[take.asset].split(',')[1],'base64')};
const dir=await mkdtemp(join(tmpdir(),'mooncut-cast-')),html=join(dir,'Mooncut.html');
await copyFile(new URL('../Mooncut.html',import.meta.url),html);
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(html).href);
  const q=s=>page.locator(s),click=s=>q(s).click();
  const ready=()=>q('dialog[open] .assetLayout:not([aria-busy])').waitFor();
  const open=async()=>{await click('#openAssets');await ready();await click('#assetActors');await ready()};
  const done=async()=>{await click('#doneAssets');await q('dialog').waitFor({state:'hidden'})};
  const names=()=>q('.assetLabel').allTextContents();
  const pick=async name=>{
    await page.getByRole('button',{name:'Add '+name+' to the scene',exact:true}).click();
    await ready();assert.match(await q('#assetNotice').innerText(),/^Added /);
  };
  await page.evaluate(()=>fresh(Scene.blank()));
  await click('#attach');await q('#menu').getByText('Actors…',{exact:true}).click();await ready();
  assert.deepEqual(await names(),[...cast,'Bear','Grandma']);
  assert.equal(await q('#assetActors').getAttribute('aria-selected'),'true');
  assert.equal(await q('[data-asset-id]').count(),0);
  await q('#assetSearch').fill('anna');assert.deepEqual(await names(),['Anna','Anna with paper']);
  await click('#assetBackgrounds');await ready();
  assert.equal(await q('#assetActors').getAttribute('aria-selected'),'false');
  assert.ok(await q('#backgroundTools').isVisible());
  await click('#assetActors');await ready();
  assert.ok(await q('#backgroundTools').isHidden());
  assert.deepEqual(await names(),['Anna','Anna with paper'],'tab changes keep the typed search');
  await q('#assetSearch').fill('');
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:800});
    assert.ok(await q('.assetTools').evaluate(e=>e.scrollWidth<=e.clientWidth),'toolbar at '+width);
  }
  // Every tile is first serialized to a Mooncut SVG, then inserted as a
  // fresh rig. Check the actual pixels at two points in a real line.
  for(const [index,name] of cast.entries()){
    if(index){await page.evaluate(()=>fresh(Scene.blank()));await open()}
    assert.equal((await names()).length,cast.length+2,'Saved copies replace their example');
    await pick(name);await done();
    await click('#talk');
    assert.equal(await q('#talkName').innerText(),name);
    await q('#talkFiles').setInputFiles(audio);
    await page.waitForFunction(()=>$('#talkVoice').value==='recording');
    await click('#addTalk');await q('dialog').waitFor({state:'hidden'});
    const check=await page.evaluate(()=>{
      const line=scene.layers.find(l=>l.speech),root=Scene.get(scene,line.speech.actor);
      const head=scene.layers.find(l=>l.joint==='Neck'),body=scene.layers.find(l=>l.role==='Torso');
      const branch=Rig.branch(scene,head),mouths=Scene.speech.mouths(scene,root);
      const features=branch.filter(l=>/^(Left|Right) (eye|brow)$/.test(l.role));
      const related=[...features,...mouths].every(l=>branch.includes(l)&&Scene.speech.actor(scene,l)===root);
      const at=l=>Scene.pose(scene,l,0),point=l=>Rig.point(Rig.matrix(at(l)),...l.pivot);
      const pivot=point(head),torso=at(body),eye=at(features[0]);
      const box=Workspace.bounds(scene,root,0);
      const screen=document.createElement('canvas');screen.width=1280;screen.height=720;
      const ctx=screen.getContext('2d',{willReadFrequently:true});
      const pixels=shape=>{
        const i=line.speech.cues.findIndex(c=>c[0]===shape);
        if(i<0)throw Error('Missing cue '+shape);
        Art.draw(screen,scene,line.from+i,assets);
        const center=at(mouths[0]);
        return ctx.getImageData(center.x-110,center.y-70,220,140).data;
      };
      const rest=pixels('rest'),open=pixels('open');
      let changed=0;
      for(let i=0;i<open.length;i+=4)if(Math.abs(open[i]-rest[i])+Math.abs(open[i+1]-rest[i+1])+Math.abs(open[i+2]-rest[i+2])>45)changed++;
      const turned=Scene.apply(scene,[{id:head.id,set:{rotation:15}}]);
      const moved=l=>Scene.pose(turned,Scene.get(turned,l.id),0);
      const fixed=Rig.point(Rig.matrix(moved(head)),...head.pivot);
      const behind=scene.layers.filter(l=>/^(antenna|ray-|pencil)/.test(l.name));
      return {features:features.length,related,shapes:mouths.map(m=>m.lips).sort(),changed,
        anchored:box.top+box.height>=720&&box.top>0,
        steady:Math.hypot(fixed[0]-pivot[0],fixed[1]-pivot[1])<1e-6&&moved(body).rotation===torso.rotation,
        tilt:Math.abs(moved(features[0]).x-eye.x)>5&&behind.every(l=>moved(l).rotation===15),
        neck:Math.abs(pivot[0]-640)<35&&pivot[1]>eye.y&&pivot[1]<720};
    });
    assert.deepEqual(check.shapes,name==='Channel Zero'?['single']:['closed','fv','mid','open','round','teeth','wide'],name);
    assert.ok(check.changed>150,name+' should visibly speak');
    assert.ok(check.features===4&&check.related&&check.steady&&check.tilt&&check.neck&&check.anchored,name+' '+JSON.stringify(check));
  }
  await page.evaluate(()=>fresh(Scene.blank(),47));
  await open();
  assert.deepEqual((await q('[data-asset-id] .assetLabel').allTextContents()).sort(),[...cast].sort());
  await page.getByRole('button',{name:'Add Frosty to the scene'}).click();
  await click('#placementWarning [value=start]');await ready();await done();
  assert.deepEqual(await page.evaluate(()=>{
    const actor=Scene.get(scene,focusLayer);
    return [Scene.start(scene,actor),Scene.finish(scene,actor),frame];
  }),[0,29,47]);
  await click('#undo');await open();
  await page.getByRole('button',{name:'Add Unit 404 to the scene'}).click();
  assert.match(await q('#placementNote').innerText(),/Unit 404.*frame 47/);
  await q('#placementWarning input').check();
  await click('#placementWarning .accent');await ready();
  await pick('Channel Zero');await pick('Frosty');await done();
  const boxes=await page.evaluate(()=>scene.layers.filter(l=>l.svg&&!l.parent).map(l=>Workspace.bounds(scene,l,frame)));
  assert.equal(boxes.length,3);assert.ok(boxes.slice(1).every((b,i)=>boxes[i].left+boxes[i].width<b.left));
  assert.ok(boxes.every(b=>b.top+b.height>=720));
  const spans=()=>page.evaluate(()=>scene.layers.filter(l=>l.svg&&!l.parent).map(l=>[Scene.start(scene,l),Scene.finish(scene,l)]));
  assert.deepEqual(await spans(),[[47,76],[47,76],[47,76]]);
  await page.evaluate(()=>{fresh(Scene.blank());seek(143)});
  await open();await pick('Bear');await done();
  assert.deepEqual(await spans(),[[143,149]]);
  assert.deepEqual(await page.evaluate(()=>[frame,duration]),[143,150]);
  await click('#undo');assert.deepEqual(await spans(),[]);
  await click('#redo');assert.deepEqual(await spans(),[[143,149]]);
  assert.deepEqual(errors,[]);
  console.log('All nine Unit 404 actors speak offline, hold their neck pivots and reopen from Assets.');
}finally{
  await browser.close();
  await rm(dir,{recursive:true,force:true});
}
