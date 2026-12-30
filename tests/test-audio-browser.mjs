// Only synthetic test tones. Use a right-channel recording so the waveform,
// timeline, audition and actual WebM cannot accidentally rely on channel 0.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';
import {signal} from './audio-fixture.mjs';

const browser=await chromium.launch(),errors=[];
const html=new URL('../Mooncut.html',import.meta.url).href;
try{
  const page=await browser.newPage({viewport:{width:1340,height:850}});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(html);
  const q=s=>page.locator(s),click=s=>q(s).click(),clip=q('.clip.wave'),panel=q('.audioPanel');
  const wave=q('#audioWave'),start=q('#audioStart'),end=q('#audioEnd');
  const shot=async name=>{
    if(process.env.MOONCUT_TEST_SHOTS)await page.screenshot({path:join(process.env.MOONCUT_TEST_SHOTS,name+'.png')});
  };
  const close=async button=>{
    if(button==='Escape')await page.keyboard.press('Escape');
    else await q('.foot button').getByText(button,{exact:true}).click();
    await panel.waitFor({state:'hidden'});
  };
  const edit=async(i=0)=>{await clip.nth(i).click();await panel.waitFor()};
  const state=()=>page.evaluate(()=>{
    const l=scene.layers.find(l=>l.type==='audio');
    const parts=Scene.segments(scene,l);
    return {layer:l,undo:undoStack.length,windows:parts.map(p=>Scene.audioRange(l,p,soundBuffer(l)).offset),
      levels:parts.map(p=>Scene.audioVolume(l,p))};
  });
  const drag=async(x,y,to)=>{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(to,y,{steps:6});await page.mouse.up();
  };
  const value=async(a,b)=>{
    assert.equal(await start.inputValue(),a);
    assert.equal(await end.textContent(),b);
  };
  // The original recording is immediately available in both views. Its
  // strip doesn't scroll or stretch with the timeline.
  const beforeImport=()=>page.evaluate(()=>[scene.layers.length,files.size,assets.size,undoStack.length]);
  const empty=await beforeImport();
  const source=q('#songWave'),span=q('#songRange');
  await q('#file').setInputFiles(signal(60));
  await source.waitFor();await page.evaluate(()=>AssetBrowser.ready());
  assert.ok(await panel.isHidden());
  assert.equal(await q('#songTotal').textContent(),'1:00');
  assert.equal(await span.textContent(),'0:00.00 – 0:05.00');
  await source.press('End');
  assert.equal(await span.textContent(),'0:55.00 – 1:00.00');
  await shot('canvas');
  await click('#undo');await click('#advanced');
  await clip.waitFor();
  const initial=await state(),oldArt=await clip.locator('path').getAttribute('d');
  assert.equal(initial.undo,empty[3]+1);
  assert.deepEqual(initial.windows,[0]);
  const grab=await q('#songWindow').boundingBox(),full=await source.boundingBox();
  assert.ok(Math.abs(grab.width/full.width-5/60)<.001);
  await click('#zoomIn');await click('#zoomIn');
  assert.deepEqual(await source.boundingBox(),full);
  const sx=grab.x+grab.width/2,sy=grab.y+grab.height/2;
  await page.mouse.move(sx,sy);await page.mouse.down();await page.mouse.move(sx+full.width/2,sy);
  assert.equal(await span.textContent(),'0:30.00 – 0:35.00');
  assert.notEqual(await clip.locator('path').getAttribute('d'),oldArt);
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.equal(await clip.locator('path').getAttribute('d'),oldArt);
  assert.deepEqual(await state(),initial);
  await drag(sx,sy,sx+full.width/2);
  assert.equal(await span.textContent(),'0:30.00 – 0:35.00');
  assert.equal((await state()).undo,initial.undo+1);
  assert.deepEqual((await state()).windows,[900]);
  assert.equal(await page.evaluate(()=>frame),0);
  await shot('import');
  await source.press('ArrowLeft');assert.deepEqual((await state()).windows,[899]);
  await source.press('Shift+ArrowRight');assert.deepEqual((await state()).windows,[929]);
  await click('#undo');await click('#undo');await click('#undo');await click('#fit');
  assert.deepEqual(await state(),initial);
  const trim=async(id,edge,delta)=>{
    const area=await q(id).boundingBox(),tab=await q(id+' [data-trim="'+edge+'"]').boundingBox();
    const x=tab.x+tab.width/2;
    await drag(x,tab.y+tab.height/2,x+area.width*delta);
  };
  await trim('#songWave','in',1/60);
  assert.deepEqual((await state()).windows,[30]);
  assert.equal((await state()).layer.to,119);
  await trim('#songWave','out',-2/60);
  assert.equal(await span.textContent(),'0:01.00 – 0:03.00');
  assert.equal((await state()).layer.to,59);
  await source.press('End');assert.deepEqual((await state()).windows,[1740]);
  await click('#undo');await click('#undo');await click('#undo');
  assert.deepEqual(await state(),initial);
  await click('#songEdit');await panel.waitFor();
  await value('0:00.00','0:05.00');
  await trim('#audioWave','out',-1/60);
  await value('0:00.00','0:04.00');
  await q('#audioDuration').fill('2.5');await wave.press('End');
  await value('0:57.50','1:00.00');
  await q('#audioDuration').fill('6');await click('dialog .foot .accent');
  assert.ok(await panel.isVisible());
  await q('#audioDuration').fill('2.5');
  await click('#audioPlay');await q('#audioCursor').waitFor();
  await close('Escape');assert.deepEqual(await state(),initial);
  // The director gets the frames where the chosen passage hits, never the recording.
  const heard=()=>page.evaluate(()=>snapshot('Flash on every beat').scene.layers.find(l=>l.type==='audio'));
  assert.deepEqual((await heard()).beats,[]);
  assert.equal(initial.layer.from,0);assert.equal(initial.layer.to,149);
  await page.evaluate(()=>{
    window.scheduled=[];
    const create=context.createBufferSource.bind(context);
    context.createBufferSource=()=>{
      const node=create(),start=node.start.bind(node),stop=node.stop.bind(node);
      const info={};
      node.start=(...args)=>{
        Object.assign(info,{args,loop:node.loop,in:node.loopStart,out:node.loopEnd});
        scheduled.push(info);return start(...args);
      };
      node.stop=(...args)=>{info.stopped=true;return stop(...args)};
      return node;
    };
  });
  await edit();
  await value('0:00.00','0:05.00');
  assert.ok(await q('#audioCursor').isHidden());
  const box=await wave.boundingBox(),window=await q('#audioWindow').boundingBox();
  assert.ok(Math.abs(window.width/box.width-5/60)<.001);
  await drag(window.x+window.width/2,window.y+42,window.x+window.width/2+box.width/2);
  await value('0:30.00','0:35.00');
  assert.ok(await page.evaluate(()=>scheduled.some(v=>v.args[2]<=.12)));
  await wave.press('ArrowRight');await value('0:30.03','0:35.03');
  await wave.press('Shift+ArrowLeft');await value('0:29.03','0:34.03');
  await wave.press('End');await value('0:55.00','1:00.00');
  await click('#audioPlay');
  await q('#audioCursor').waitFor();
  assert.deepEqual(await page.evaluate(()=>scheduled.at(-1).args.slice(1)),[55,5]);
  await click('#audioLoop');
  const repeating=await page.evaluate(()=>scheduled.at(-1));
  assert.ok(repeating.loop);assert.equal(repeating.in,55);assert.equal(repeating.out,60);
  await wave.press('Home');
  assert.deepEqual(await page.evaluate(()=>scheduled.at(-1).args.slice(1)),[0]);
  await close('Escape');
  await page.waitForFunction(()=>scheduled.at(-1).stopped);
  assert.deepEqual(await state(),initial);

  // Clicking the layer name gives the same controls. Timing edits refit
  // immediately, and the preview and settings commit together in one step.
  await click('[data-edit="'+initial.layer.id+'"]');
  await start.fill('12.5');await start.press('Enter');await value('0:12.50','0:17.50');
  await click('.audioSettings summary');
  await q('[name=from]').fill('60');await value('0:12.50','0:15.50');
  await q('[name=volume]').fill('0.75');
  await wave.press('End');await value('0:57.00','1:00.00');
  // Editing the start frame digit by digit should not move the user's
  // chosen passage permanently when only an intermediate value is longer.
  await q('[name=from]').fill('6');await value('0:55.20','1:00.00');
  await q('[name=from]').press('0');await value('0:57.00','1:00.00');
  await close('Apply');
  const late=await state();
  assert.equal(late.undo,initial.undo+1);assert.equal(late.layer.volume,.75);
  assert.deepEqual(late.windows,[1710]);
  const body=await clip.boundingBox();
  await drag(body.x+50,body.y+8,body.x-25);
  assert.ok(await panel.isHidden());
  assert.ok((await state()).layer.from<60);
  assert.deepEqual((await state()).windows,[1710]);
  await click('#undo');await click('#undo');assert.deepEqual(await state(),initial);
  await click('#redo');assert.deepEqual(await state(),late);
  await click('#undo');

  await edit();
  await start.fill('bad');await click('.foot .accent');assert.ok(await panel.isVisible());
  await start.fill('0:30');await start.press('Enter');
  await value('0:30.00','0:35.00');
  assert.equal(await q('#issue').textContent(),'');
  await shot('picker');
  for(const width of [390,320,740,1340]){
    await page.setViewportSize({width,height:width===740?390:810});
    assert.ok(await q('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'overflow at '+width);
    if(width===390)await shot('picker-mobile');
  }
  await close('Apply');
  assert.deepEqual((await state()).windows,[900]);
  // The tone jumps in pitch and volume 30 seconds in, where this passage starts.
  const sound=await heard();
  assert.deepEqual(sound.beats,[0]);assert.ok(!('asset' in sound)&&!JSON.stringify(sound).includes('data:'));
  assert.notEqual(await clip.locator('path').getAttribute('d'),oldArt);
  await page.evaluate(()=>seek(60));
  await click('#cutSegment');
  assert.deepEqual((await state()).windows,[900,960]);
  await edit(1);await value('0:32.00','0:35.00');
  await wave.press('End');await value('0:57.00','1:00.00');
  await shot('split');
  await close('Apply');
  const split=await state();
  assert.deepEqual(split.windows,[900,1710]);
  await edit(0);await value('0:30.00','0:32.00');
  await close('Cancel');
  assert.deepEqual(await state(),split);
  await click('[data-lock="'+initial.layer.id+'"]');
  await clip.first().click();assert.ok(await panel.isHidden());
  assert.equal(await source.getAttribute('aria-disabled'),'true');
  await source.press('End');
  assert.deepEqual((await state()).windows,split.windows);
  assert.ok(await source.locator('[data-trim=in]').isHidden());
  await click('[data-lock="'+initial.layer.id+'"]');

  // Duck the passage under a speaker. The other two pieces must keep both
  // their original recording positions and their original volume.
  await page.evaluate(()=>seek(105));await click('#cutSegment');
  const three=await state();
  assert.deepEqual(three.windows,[900,1710,1755]);
  // Fade from the command flyout and listen in Full song. The preview
  // should repeat the envelope at the beginning of every 1.5 s pass.
  await edit(1);await close('Cancel');
  await click('#quickCommands');await q('#commandPanel').getByText('Fade in segment').click();
  await click('#runCommand');
  assert.deepEqual((await state()).layer.segments.map(p=>p.fadeIn?.frames),[undefined,15,undefined]);
  await click('#quickCommands');await q('#commandPanel').getByText('Fade out segment').click();
  await click('#runCommand');
  assert.deepEqual((await state()).layer.segments.map(p=>p.fadeOut?.frames),[undefined,15,undefined]);
  await edit(1);await click('#audioLoop');
  const passes=await page.evaluate(()=>{
    const calls=[],create=context.createGain;
    context.createGain=function(){
      const node=create.call(this),param=node.gain;
      for(const name of ['setValueAtTime','linearRampToValueAtTime']){
        const original=param[name];
        param[name]=function(value,time){calls.push([value,time]);return original.call(this,value,time)};
      }
      return node;
    };
    try{$('#audioPlay').click()}finally{context.createGain=create}
    return calls.map(([v,t])=>[v,Math.round((t-calls[0][1])*1000)]);
  });
  assert.deepEqual(passes,[[0,0],[1,500],[1,1000],[0,1500],[0,1500],[1,2000],[1,2500],[0,3000]]);
  await close('Escape');await click('#undo');await click('#undo');assert.deepEqual(await state(),three);
  const waves=()=>clip.locator('path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d')));
  const loud=await waves();
  await edit(1);
  assert.equal(await q('#audioAll').isChecked(),false);
  await q('[name=volume]').fill('0.25');
  assert.equal(await q('#audioFader').inputValue(),'0.25');
  await shot('segment-volume');
  await close('Apply');
  const ducked=await state(),quiet=await waves();
  assert.deepEqual(ducked.levels,[1,.25,1]);
  assert.equal(ducked.undo,three.undo+1);
  assert.equal(ducked.layer.volume,1);
  assert.deepEqual(ducked.windows,three.windows);
  assert.equal(quiet[0],loud[0]);assert.notEqual(quiet[1],loud[1]);assert.equal(quiet[2],loud[2]);
  await click('#undo');assert.deepEqual(await state(),three);
  await click('#redo');assert.deepEqual(await state(),ducked);
  // Use the full file again, this time under the middle cut. Trimming
  // past the playhead should keep the edited piece available to extend.
  await page.evaluate(()=>seek(100));
  await source.press('Home');
  assert.deepEqual((await state()).windows,[900,0,1755]);
  assert.deepEqual((await state()).levels,ducked.levels);
  await trim('#songWave','out',-1/60);
  assert.equal((await state()).layer.segments[1].to,74);
  assert.equal(await page.evaluate(()=>frame),74);
  assert.equal(await span.textContent(),'0:00.00 – 0:00.50');
  await page.evaluate(()=>seek(95));
  assert.equal(await source.getAttribute('aria-disabled'),'true');
  assert.ok(await q('#songWindow').isHidden());
  await page.evaluate(()=>seek(74));
  await trim('#songWave','out',4/60);
  assert.equal((await state()).layer.segments[1].to,104);
  await click('#undo');await click('#undo');await click('#undo');
  assert.deepEqual(await state(),ducked);
  await edit(1);await q('#audioDuration').fill('0.5');await close('Apply');
  assert.equal((await state()).layer.segments[1].to,74);
  assert.deepEqual((await state()).levels,ducked.levels);
  await click('#undo');assert.deepEqual(await state(),ducked);
  for(const [i,expected] of ducked.levels.entries()){
    await edit(i);assert.equal(Number(await q('[name=volume]').inputValue()),expected);
    await close('Apply');assert.deepEqual(await state(),ducked);
  }
  await edit(1);await q('#audioFader').fill('0.5');await q('#audioAll').check();await close('Cancel');
  assert.deepEqual(await state(),ducked);
  await edit(1);assert.ok(!await q('#audioAll').isChecked());
  await q('#audioAll').check();await close('Apply');
  assert.deepEqual((await state()).levels,[.25,.25,.25]);
  await click('#undo');assert.deepEqual(await state(),ducked);

  // Place both cuts at the peak of a steady tone. A hard gain step would
  // have a much larger sample jump than the tone, especially at zero.
  const edges=await page.evaluate(async()=>{
    const rate=48000,samples=rate/fps,y=new AudioBuffer({sampleRate:rate,length:rate*5});
    const x=y.getChannelData(0);
    for(let i=0;i<x.length;i++)x[i]=.6*Math.cos(2*Math.PI*200*i/rate);
    const s=Scene.blank();
    s.layers.push(Scene.layer('tone','audio','Tone',s.length,{asset:'tone'}));
    assets.set('tone',y);
    try{
      const mix=Scene.apply(s,[{id:'tone',segment:{action:'cut',frame:45}},
        {id:'tone',segment:{action:'cut',frame:105}},{id:'tone',segment:{action:'volume',frame:45,volume:0}}]);
      const offline=new OfflineAudioContext(1,x.length,rate);
      scheduleSound(mix,0,0,offline);
      const data=(await offline.startRendering()).getChannelData(0);
      let jump=0;
      for(let i=1;i<data.length;i++)jump=Math.max(jump,Math.abs(data[i]-data[i-1]));
      return {jump,silent:data.subarray(45*samples,105*samples).every(n=>n===0),
        before:data[42*samples],after:data[108*samples]};
    }finally{assets.delete('tone')}
  });
  assert.ok(edges.silent&&edges.jump<.025&&edges.before>.59&&edges.after>.59,JSON.stringify(edges));

  // Render the exact gain of the middle segment, including a seek and a
  // second cut halfway through its fade. A constant input isolates gain.
  const fade=await page.evaluate(async()=>{
    const n=1600,rate=n*fps,buffer=new AudioBuffer({sampleRate:rate,length:rate*5});
    buffer.getChannelData(0).fill(.8);assets.set('fadeTest',buffer);
    const s=Scene.blank(),op=(action,frame,other)=>({id:'test',segment:{action,frame,...other}});
    s.layers.push(Scene.layer('test','audio','Test',s.length,{asset:'fadeTest'}));
    const mix=Scene.apply(s,[op('cut',30),op('cut',90),op('volume',30,{volume:.5}),
      op('fadeIn',30,{frames:20}),op('fadeOut',70,{frames:20}),op('cut',40),op('cut',80)]);
    const render=async (local,scene=mix)=>{
      const engine=new OfflineAudioContext(1,rate*5,rate);
      scheduleSound(scene,local,0,engine);
      return (await engine.startRendering()).getChannelData(0);
    };
    try{
      const data=await render(0),seeked=await render(35),ending=await render(77);
      const overlap=await render(0,Scene.apply(s,[op('fadeIn',0,{frames:100}),op('fadeOut',0,{frames:100})]));
      const sample=buffer=>f=>Math.round(100*buffer[f*n])/100;
      return {levels:[29,30,35,40,45,50,70,75,80,85,89,90,91].map(sample(data)),
        seek:[0,5,15].map(sample(seeked)),end:[0,3,8,12,13,14].map(sample(ending)),
        overlap:[0,50,75,100,125].map(sample(overlap))};
    }finally{assets.delete('fadeTest')}
  });
  assert.deepEqual(fade,{levels:[.8,0,.1,.2,.3,.4,.4,.3,.2,.1,.02,0,.8],seek:[.1,.2,.4],
    end:[.26,.2,.1,.02,0,.8],overlap:[0,.4,.6,.4,.2]});

  // Seeking into a piece starts partway into the chosen passage.
  const schedule=await page.evaluate(()=>{
    scheduled.length=0;
    scheduleSound(scene,75,context.currentTime+10);
    stopSound();
    return scheduled.map(s=>s.args.slice(1));
  });
  assert.deepEqual(schedule,[[57.5,1],[58.5,1.5]]);
  // Keep the fade on the middle piece through save, reopen and WebM
  // encoding. The next piece should immediately return to its own level.
  await edit(1);await close('Cancel');
  await click('#quickCommands');await q('#commandPanel').getByText('Fade out segment').click();
  await q('#commandFade').fill('24');await click('#runCommand');
  const download=page.waitForEvent('download');await exportProject(page);
  const path=await (await download).path();
  const doc=JSON.parse(await readFile(path,'utf8'));
  assert.equal(Object.keys(doc.media).length,1);
  assert.ok(Object.values(doc.media)[0]==='data:audio/wav;base64,'+signal(60).buffer.toString('base64'),'original recording changed');
  await page.reload();await click('#advanced');
  await q('#load').setInputFiles(path);
  await page.waitForFunction(()=>scene.layers.some(l=>l.type==='audio'));
  assert.deepEqual((await state()).windows,three.windows);
  assert.deepEqual((await state()).levels,ducked.levels);
  assert.deepEqual((await state()).layer.segments.map(p=>p.fadeOut?.frames),[undefined,24,undefined]);
  await edit(1);await value('0:57.00','0:58.50');await close('Escape');
  const fixed=await page.evaluate(()=>FrameExport.supported(true));
  const movie=page.waitForEvent('download',{timeout:25000});
  await click('#export');await q('#menu').getByText('Video · WebM').click();
  const moviePath=await (await movie).path(),bytes=await readFile(moviePath);
  if(fixed){
    const probe=spawnSync('ffprobe',['-v','error','-count_frames','-select_streams','v:0',
      '-show_entries','stream=nb_read_frames:format=duration','-of','json',moviePath],{encoding:'utf8'});
    if(probe.error?.code!=='ENOENT'){
      assert.equal(probe.status,0,probe.stderr);
      const {format,streams}=JSON.parse(probe.stdout);
      assert.equal(+format.duration,5);assert.equal(+streams[0].nb_read_frames,150);
    }
  }
  const decoded=await page.evaluate(async data=>{
    const file=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const audio=await context.decodeAudioData(file.buffer);
    const samples=audio.getChannelData(1),rate=audio.sampleRate;
    const levels=[];
    const tones=[.2,1.6,2.2,4.4].map(t=>{
      let crossings=0,energy=0;
      for(let i=Math.round(t*rate);i<Math.round((t+.25)*rate);i++){
        if(samples[i]<0&&samples[i+1]>=0)crossings++;
        energy+=samples[i]**2;
      }
      levels.push(Math.sqrt(energy/(rate*.25)));
      return crossings*4;
    });
    const tail=samples.slice(Math.round(3.25*rate),Math.round(3.45*rate));
    const ending=Math.sqrt(tail.reduce((sum,v)=>sum+v*v,0)/tail.length);
    return {tones,levels,ending,duration:audio.duration};
  },bytes.toString('base64'));
  assert.ok(Math.abs(decoded.duration-5)<(fixed ? .002 : .25),JSON.stringify(decoded));
  assert.ok(decoded.tones.every((n,i)=>Math.abs(n-(i<2?440:880))<14),JSON.stringify(decoded));
  assert.ok(decoded.levels.every((v,i)=>i===2?v>.04&&v<.13:v>.18),JSON.stringify(decoded));
  if(fixed)assert.ok(decoded.ending>.005&&decoded.ending<decoded.levels[2]*.45,JSON.stringify(decoded));

  // The library stays open and places the full recording immediately.
  // Closing it reveals the same source control as a file drop.
  await page.reload();await click('#advanced');
  await page.evaluate(()=>seek(45));
  await q('#file').setInputFiles([{...signal(12),name:'First recording.wav'},{...signal(10),name:'Second recording.wav'}]);
  await click('#placementWarning [value=start]');await clip.first().waitFor();
  assert.deepEqual(await page.evaluate(()=>[frame,...scene.layers.filter(l=>l.type==='audio').map(l=>[l.from,l.to])]),
    [45,[0,149],[0,149]]);
  await click('#undo');assert.equal(await clip.count(),0);
  await click('#openAssets');await click('#assetAudio');
  const song=q('.assetTile[aria-label="Add Test signal to the scene"]');
  const idle=()=>page.waitForFunction(()=>!$('.assetLayout').hasAttribute('aria-busy'));
  await song.waitFor();await idle();
  const before=await beforeImport();
  await song.click();
  assert.deepEqual(await beforeImport(),before);
  await click('#placementWarning .accent');await idle();
  assert.ok(await panel.isHidden());
  assert.equal(await q('#assetAdded').textContent(),'1 added');
  await click('#doneAssets');await clip.waitFor();
  assert.equal(await span.textContent(),'0:00.00 – 0:03.50');
  assert.equal((await state()).undo,before[3]+1);
  await click('#songEdit');
  await q('#audioDuration').fill('1.5');await start.fill('48.5');await start.press('Enter');
  await value('0:48.50','0:50.00');
  await q('#audioFader').fill('0.4');await close('Apply');
  const chosen=await state();
  assert.equal(chosen.layer.from,45);assert.equal(chosen.layer.to,89);
  assert.deepEqual(chosen.windows,[1455]);assert.deepEqual(chosen.levels,[.4]);
  assert.equal(chosen.undo,before[3]+2);
  await click('#openAssets');await click('#assetAudio');await song.waitFor();await idle();
  await song.click();await q('#placementWarning input').check();
  await click('#placementWarning .accent');await idle();await click('#doneAssets');
  assert.equal(await clip.count(),2);
  assert.equal(await span.textContent(),'0:00.00 – 0:03.50');
  await source.press('End');
  assert.equal(await span.textContent(),'0:56.50 – 1:00.00');
  assert.deepEqual(await page.evaluate(()=>scene.layers.filter(l=>l.type==='audio').map(l=>[l.audioIn,soundBuffer(l).duration,l.volume])),
    [[1455,60,.4],[1695,60,1]]);
  await click('#undo');await click('#undo');assert.deepEqual(await state(),chosen);
  await click('#undo');await click('#undo');assert.equal(await clip.count(),0);
  // A short recording extended by hand can have a cut entirely in silence.
  // Leave the silent tail alone unless the editor explicitly restarts it.
  await page.reload();await click('#advanced');
  await q('#file').setInputFiles(signal(2));await clip.waitFor();
  await trim('#songWave','in',.5);
  assert.equal(await span.textContent(),'0:01.00 – 0:02.00');
  await source.press('Home');
  assert.equal(await span.textContent(),'0:00.00 – 0:01.00');
  await click('#undo');await click('#undo');
  await edit();await click('.audioSettings summary');
  await q('[name=to]').fill('149');await close('Apply');
  await page.evaluate(()=>seek(90));await click('#cutSegment');
  await edit(1);
  assert.match(await q('#audioHint').textContent(),/starts after the recording ends/);
  assert.ok(await q('#audioPlay').isDisabled());
  assert.deepEqual((await state()).windows,[0,60]);
  await click('#audioReset');await value('0:00.00','0:02.00');
  assert.ok(await q('#audioPlay').isEnabled());
  await close('Apply');
  assert.deepEqual((await state()).windows,[0,0]);
  await click('#undo');assert.deepEqual((await state()).windows,[0,60]);

  // With only a single timeline frame left, the last frame of a much
  // longer song is still directly reachable. A batch imports in one step.
  await page.reload();await click('#advanced');await click('#last');
  await q('#file').setInputFiles([signal(12),{...signal(135),name:'Long recording.wav'}]);
  await source.waitFor();await page.evaluate(()=>AssetBrowser.ready());
  assert.ok(await panel.isHidden());
  assert.equal(await clip.count(),2);
  assert.equal(await q('#songTotal').textContent(),'2:15');
  assert.equal(await span.textContent(),'0:00.00 – 0:00.03');
  await source.press('End');
  assert.equal(await span.textContent(),'2:14.97 – 2:15.00');
  const lastWindow=await q('#songWindow').boundingBox(),track=await source.boundingBox();
  assert.ok(lastWindow.width>=3&&lastWindow.x+lastWindow.width<=track.x+track.width+.1);
  await page.mouse.click(lastWindow.x+1,lastWindow.y+lastWindow.height/2);
  assert.equal(await span.textContent(),'2:14.97 – 2:15.00');
  assert.deepEqual(await page.evaluate(()=>scene.layers.filter(l=>l.type==='audio').map(l=>
    [l.from,l.to,l.audioIn??0,soundBuffer(l).duration])),[[149,149,0,12],[149,149,4049,135]]);
  await click('#undo');await click('#undo');
  assert.equal(await clip.count(),0);
  assert.ok(await source.isHidden());

  // Changing from music to artwork must not rescale the canvas in the
  // middle of a mouse drag and introduce an unintended vertical move.
  await click('#advanced');
  await page.evaluate(()=>{
    const s=Scene.blank();
    s.layers.push(Scene.layer('disc','circle','Disc',s.length,{x:540,y:380,width:155,height:155}));
    fresh(s);
  });
  await q('#file').setInputFiles(signal(10));await source.waitFor();
  const canvas=await q('#preview').boundingBox(),cx=canvas.x+canvas.width*540/1280;
  await drag(cx,canvas.y+canvas.height*380/720,cx+15);
  assert.deepEqual(await q('#preview').boundingBox(),canvas);
  assert.equal(await page.evaluate(()=>Scene.get(scene,'disc').y),380);
  assert.ok(await page.evaluate(()=>Scene.get(scene,'disc').x>540));
  await source.press('End');assert.deepEqual((await state()).windows,[150]);

  // A shorter file cannot slip outside its bounds. A longer file inserted
  // at the playhead gets only the remaining space on the timeline.
  const phone=await browser.newPage({viewport:{width:390,height:775},hasTouch:true,isMobile:true});
  phone.setDefaultTimeout(8000);phone.on('pageerror',e=>errors.push(e));
  await phone.goto(html);
  const p=s=>phone.locator(s);
  await p('#advanced').tap();
  await p('#file').setInputFiles(signal(.5));
  await p('.clip.wave').tap();
  assert.ok(await p('#audioStart').isDisabled());
  assert.equal(await p('#audioEnd').textContent(),'0:00.50');
  assert.match(await p('#audioHint').textContent(),/whole recording/);
  await p('#audioPlay').tap();
  await p('#audioCursor').waitFor();
  await p('#audioCursor').waitFor({state:'hidden'});
  await p('.foot .accent').tap();
  await p('.audioPanel').waitFor({state:'hidden'});
  await phone.evaluate(()=>seek(90));
  await p('#file').setInputFiles(signal(60));
  await p('#placementWarning .accent').tap();
  await p('.clip.wave[data-from="90"]').waitFor();
  assert.equal(await p('.clip.wave').count(),2);
  assert.ok(await p('.audioPanel').isHidden());
  assert.equal(await p('#songRange').textContent(),'0:00.00 – 0:02.00');
  const touchBox=await p('#songWave').boundingBox(),session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const point=t=>({x:touchBox.x+touchBox.width*t,y:touchBox.y+touchBox.height/2});
  await touch('touchStart',point(.01));await touch('touchMove',point(.51));await touch('touchCancel');
  assert.equal(await p('#songRange').textContent(),'0:00.00 – 0:02.00');
  await touch('touchStart',point(.01));await touch('touchMove',point(.51));await touch('touchEnd');
  assert.equal(await p('#songRange').textContent(),'0:30.00 – 0:32.00');
  assert.equal(await phone.evaluate(()=>scene.layers.find(l=>l.from===90).audioIn),900);
  await p('.clip.wave[data-from="90"]').tap();
  assert.equal(await p('#audioStart').inputValue(),'0:30.00');
  assert.equal(await p('#audioEnd').textContent(),'0:32.00');
  assert.deepEqual(errors,[]);
  console.log('Full song, trims, drag, keys, audition, timing, individual cuts, undo, locks, touch, short tracks, reopening and decoded WebM passed.',decoded);
}finally{await browser.close()}
