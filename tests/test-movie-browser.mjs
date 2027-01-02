// Round-trip a project with an animated SVG, sound and three colored shots.
// Decode the downloaded WebM to verify what actually got recorded.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';

const html=new URL('../MoonCut.html',import.meta.url).href;
const wav=Buffer.alloc(44+8000);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(8000,40);
for(let n=0;n<4000;n++)wav.writeInt16LE(Math.round(9500*Math.sin(n*.35)),44+2*n);

const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:830}});
  page.setDefaultTimeout(6000);page.on('pageerror',e=>{errors.push(e);console.error(e)});
  const q=s=>page.locator(s),tiles=q('.sceneSelect');
  const open=()=>q('#openScenes').click(),done=()=>q('#doneScenes').click();
  const state=()=>page.evaluate(()=>({scene,frame,focusLayer,folded:[...folded],undo:undoStack.length,
    files:files.size,assets:assets.size,pixels:canvas.toDataURL()}));
  const shot=async(color,add=true)=>{
    if(add){await open();await q('#newScene').click();await done()}
    await page.evaluate(color=>commit(Scene.apply(Scene.resize(scene,30),[{id:'canvas',set:{color}}]),0),color);
  };
  const project=async()=>{
    const saving=page.waitForEvent('download');
    await exportProject(page);
    return JSON.parse(await readFile(await (await saving).path(),'utf8'));
  };
  const load=doc=>q('#load').setInputFiles({name:'Three.mooncut',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(doc))});
  const video=async()=>{
    await q('#export').click();await q('#menu').getByText('Video · WebM').click();
  };
  await page.goto(html);
  await shot('#ee2233',false);await shot('#33bb55');
  await q('#openAssets').click();
  await q('.assetTile').filter({hasText:'Rocking chair'}).click();await q('#doneAssets').click();
  await q('#dialog').waitFor({state:'hidden'});
  await page.evaluate(()=>{
    commit(Scene.apply(scene,[{id:focusLayer,keys:{rotation:[[0,-10],[29,10]]}}]),6);
  });
  await q('#file').setInputFiles({name:'Test signal.wav',mimeType:'audio/wav',buffer:wav});
  await q('#placementWarning .accent').click();
  await page.waitForFunction(()=>scene.layers.some(l=>l.type==='audio'));
  const middle=await state();
  await shot('#2233ee');await page.evaluate(()=>seek(21));
  await open();await tiles.nth(0).click();
  const doc=await project();
  assert.ok(Object.values(doc.media).some(m=>m.includes('data-mooncut-rig')));
  assert.ok(Object.values(doc.media).some(m=>m.startsWith('data:audio/wav')));
  // A missing sound in a nonselected scene cannot corrupt the current edit.
  const broken=structuredClone(doc),before=await state();
  delete broken.media[broken.scenes[1].scene.layers.find(l=>l.type==='audio').asset];
  await load(broken);
  await page.waitForFunction(()=>$('#toast').textContent.includes('Couldn’t open'));
  assert.deepEqual(await state(),before);
  await page.reload();await load(doc);await page.waitForFunction(()=>scene.length===30);
  await open();await tiles.nth(1).click();
  const reopened=await state();
  assert.equal(reopened.frame,6);assert.deepEqual(reopened.folded,middle.folded);
  assert.ok(reopened.pixels===middle.pixels,'the inactive rig should open in the same pose');
  await open();await tiles.nth(2).click();
  assert.equal((await state()).frame,21);
  await q('#chat textarea').fill('{"edits":[{"id":"canvas","set":{"color":"#ffc511"}}]}');
  await q('#chat textarea').press('Enter');
  await open();await tiles.nth(2).press('Alt+ArrowLeft');await tiles.nth(1).press('Alt+ArrowLeft');
  await tiles.nth(2).press('Alt+ArrowLeft');
  assert.match(await q('#sceneTotal').textContent(),/3 scenes .*0:03/);
  const editing=await state();
  assert.equal(editing.scene.layers[0].color,'#ffc511');
  await q('#previewMovie').click();await q('#movieCanvas').waitFor();
  await page.waitForFunction(()=>+$('#movieScrub').value>0);
  await q('#moviePlay').click();
  for(const [frame,color] of [[0,[255,197,17]],[29,[255,197,17]],[30,[51,187,85]],[59,[51,187,85]],[60,[238,34,51]]]){
    const pixel=await page.evaluate(f=>{
      const scrub=$('#movieScrub');scrub.value=f;scrub.dispatchEvent(new Event('input'));
      return [...$('#movieCanvas').getContext('2d').getImageData(8,8,1,1).data].slice(0,3);
    },frame);
    assert.deepEqual(pixel,color,'cut at movie frame '+frame);
  }
  await q('#moviePlay').click();await page.keyboard.press('Escape');
  assert.ok(await q('#sceneGrid').isVisible());
  assert.deepEqual(await state(),editing);
  await tiles.nth(2).click();await page.evaluate(()=>seek(13));
  const third=await state();
  assert.equal(await q('#currentScene').textContent(),'Scene 3');
  assert.equal(third.scene.layers[0].color,'#ee2233');
  // Function keys work from the grid and from the prompt. Holding F5
  // doesn't toggle repeatedly, and F6 always starts with the first shot.
  await open();await page.keyboard.press('F6');
  await q('#backScenes').click();
  assert.ok(await q('#sceneGrid').isVisible());
  await page.keyboard.press('F5');
  assert.ok(await q('#dialog').isHidden());
  assert.ok(await page.evaluate(()=>playing&&Scenes.project().active===2));
  await page.keyboard.press('F5');assert.ok(!await page.evaluate(()=>playing));
  await q('#chat textarea').focus();
  await page.keyboard.down('F5');await page.keyboard.down('F5');await page.keyboard.up('F5');
  assert.ok(await page.evaluate(()=>playing&&Scenes.project().active===2));
  await page.keyboard.press('F6');
  assert.equal(await q('#movieCounter').textContent(),'Scene 1 of 3');
  assert.equal(await q('#backScenes').count(),0);
  assert.ok(!await page.evaluate(()=>playing));
  await page.keyboard.press('Escape');await page.evaluate(()=>seek(13));
  assert.deepEqual(await state(),third);
  // The two scene controls share playback. All has its own clock, one
  // click away even while the editor is playing the last shot.
  await q('#playScene').click();
  await page.waitForFunction(()=>playing&&frame!==13);
  assert.equal(await q('#play').getAttribute('aria-label'),'Pause');
  assert.equal(await q('#playScene').getAttribute('aria-label'),'Pause current scene');
  assert.ok(await q('#dialog').isHidden());
  await q('#play').click();
  assert.equal(await q('#playScene').getAttribute('aria-label'),'Play current scene');
  await q('#play').click();await q('#playScene').click();
  assert.ok(!await page.evaluate(()=>playing));
  await q('#playScene').click();await q('#playAll').click();
  await q('#movieCanvas').waitFor();
  await page.waitForFunction(()=>+$('#movieScrub').value>0);
  assert.ok(!await page.evaluate(()=>playing));
  assert.equal(await q('#movieScrub').getAttribute('max'),'89');
  assert.equal(await q('#backScenes').count(),0);
  const paused=await state();
  await q('#movieScrub').fill('31');
  assert.equal(await q('#movieCounter').textContent(),'Scene 2 of 3');
  await q('#closeMovie').click();
  assert.ok(await q('#dialog').isHidden());
  assert.deepEqual(await state(),paused);
  await page.evaluate(()=>seek(13));
  const fromStart=await page.evaluate(()=>{
    $('#playAll').click();
    return [$('#movieCounter').textContent,$('#movieScrub').value];
  });
  assert.deepEqual(fromStart,['Scene 1 of 3','0']);
  await page.keyboard.press('Escape');
  assert.ok(await q('#dialog').isHidden());
  assert.deepEqual(await state(),third);
  await video();await q('#cancelMovie').click();
  assert.deepEqual(await state(),third);
  await q('#mute').click(); // muting a preview must not silence the file
  const download=page.waitForEvent('download',{timeout:12000});
  await video();
  assert.equal(await q('dialog progress').getAttribute('max'),'90');
  const file=await download;
  assert.equal(file.suggestedFilename(),'Untitled.webm');
  assert.deepEqual(await state(),third);
  const bytes=await readFile(await file.path());
  const {colors,levels,seconds}=await page.evaluate(async data=>{
    const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const sound=await context.decodeAudioData(raw.buffer.slice(0));
    const levels=[.25,1.35,2.25].map(t=>{
      const samples=sound.getChannelData(0).slice(t*sound.sampleRate,(t+.2)*sound.sampleRate);
      return Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
    });
    const video=document.createElement('video'),screen=document.createElement('canvas');
    const c=screen.getContext('2d'),colors=[];
    video.muted=true;video.src=URL.createObjectURL(new Blob([raw],{type:'video/webm'}));
    await video.play();
    try{
      const deadline=performance.now()+8000;
      for(const at of [.45,1.45,2.45]){
        while(video.currentTime<at&&!video.ended){
          if(performance.now()>deadline)throw Error('The downloaded video stopped at '+video.currentTime);
          await new Promise(requestAnimationFrame);
        }
        c.drawImage(video,0,0);colors.push([...c.getImageData(8,8,1,1).data].slice(0,3));
      }
    }finally{video.pause();URL.revokeObjectURL(video.src)}
    return {colors,levels,seconds:sound.duration};
  },bytes.toString('base64'));
  assert.ok(seconds>2.8&&seconds<3.3,'unexpected movie duration '+seconds);
  assert.ok(levels[0]<.01&&levels[1]>.08&&levels[2]<.01,'unexpected audio windows '+levels);
  const wanted=[[255,197,17],[51,187,85],[238,34,51]];
  for(const [i,sample] of colors.entries())assert.ok(sample.every((v,j)=>Math.abs(v-wanted[i][j])<15),'shot '+i+' was '+sample);
  // Save a nonselected shot without switching away from the current edit.
  await open();await q('.sceneMore').nth(1).click();
  const savingShot=page.waitForEvent('download');
  await q('#saveScene').click();
  const shotFile=await savingShot,standalone=JSON.parse(await readFile(await shotFile.path(),'utf8'));
  assert.equal(shotFile.suggestedFilename(),'Untitled - Scene 2.mooncut');
  assert.equal(standalone.version,2);assert.equal(standalone.rig,false);
  assert.equal(standalone.frame,middle.frame);assert.deepEqual(standalone.folded,middle.folded);
  assert.deepEqual(Object.values(standalone.media).sort(),Object.values(doc.media).sort());
  assert.deepEqual(await state(),third);
  // Duplicate the inactive rig with its audio. Its saved session includes
  // live DOM nodes, which must stay with the original scene.
  await q('.sceneMore').nth(1).click();await q('#duplicateScene').click();await done();
  const copy=await state(),duplicated=await project();
  assert.equal(duplicated.active,2);
  assert.deepEqual(duplicated.scenes[2],duplicated.scenes[1]);
  assert.equal(copy.pixels,middle.pixels);
  assert.equal(Object.keys(duplicated.media).length,Object.keys(doc.media).length);
  await page.reload();await load(duplicated);await page.waitForFunction(()=>Scenes.count===4);
  assert.equal((await state()).pixels,middle.pixels);
  const resaved=await project();
  assert.equal(Object.keys(resaved.media).length,Object.keys(doc.media).length,'Reopening must not multiply shared media');
  await page.reload();await load(standalone);await page.waitForFunction(()=>frame===6);
  assert.equal(await page.evaluate(()=>Scenes.count),1);
  assert.ok((await state()).pixels===middle.pixels,'Saved scene restores the original pose');
  assert.equal(await page.evaluate(()=>soundBuffer(scene.layers.find(l=>l.type==='audio')).duration),.5);
  assert.deepEqual(errors,[]);
  console.log('Reopened rig and audio, movie preview, cancellation, and decoded WebM passed.',{colors,levels,seconds});
}finally{await browser.close()}
