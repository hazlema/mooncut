// Only synthetic test tones. Use a right-channel recording so the waveform,
// timeline, audition and actual WebM cannot accidentally rely on channel 0.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';

function signal(seconds){
  const rate=8000,count=rate*seconds,wav=Buffer.alloc(44+count*4);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);
  wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(count*4,40);
  for(let i=0;i<count;i++){
    const t=i/rate,hz=t>=55?880:t>=30&&t<35?440:220;
    const amp=hz===220?.12:.48+.11*Math.cos(t*9);
    wav.writeInt16LE(Math.round(30000*amp*Math.sin(2*Math.PI*t*hz)),46+4*i);
  }
  return {name:'Test signal.wav',mimeType:'audio/wav',buffer:wav};
}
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
    return {layer:l,undo:undoStack.length,windows:Scene.segments(scene,l).map(p=>Scene.audioRange(l,p,soundBuffer(l)).offset)};
  });
  const drag=async(x,y,to)=>{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(to,y,{steps:6});await page.mouse.up();
  };
  const value=async(a,b)=>{
    assert.equal(await start.inputValue(),a);
    assert.equal(await end.textContent(),b);
  };
  await click('#advanced');
  await q('#file').setInputFiles(signal(60));
  await clip.waitFor();await page.evaluate(()=>AssetBrowser.ready());
  const initial=await state(),oldArt=await clip.locator('path').getAttribute('d');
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
  await click('[data-lock="'+initial.layer.id+'"]');

  // Seeking into a piece starts partway into the chosen passage.
  const schedule=await page.evaluate(()=>{
    scheduled.length=0;
    scheduleSound(scene,75,context.currentTime+10);
    stopSound();
    return scheduled.map(s=>s.args.slice(1));
  });
  assert.deepEqual(schedule,[[57.5,2.5]]);
  const download=page.waitForEvent('download');await page.keyboard.press('Control+s');
  const path=await (await download).path();
  const doc=JSON.parse(await readFile(path,'utf8'));
  assert.equal(Object.keys(doc.media).length,1);
  assert.ok(Object.values(doc.media)[0]==='data:audio/wav;base64,'+signal(60).buffer.toString('base64'),'original recording changed');
  await page.reload();await click('#advanced');
  await q('#load').setInputFiles(path);
  await page.waitForFunction(()=>scene.layers.some(l=>l.type==='audio'));
  assert.deepEqual((await state()).windows,[900,1710]);
  await edit(1);await value('0:57.00','1:00.00');await close('Escape');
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
    const tones=[.2,1.6,2.2,4.4].map(t=>{
      let crossings=0;
      for(let i=Math.round(t*rate);i<Math.round((t+.25)*rate);i++)if(samples[i]<0&&samples[i+1]>=0)crossings++;
      return crossings*4;
    });
    return {tones,duration:audio.duration};
  },bytes.toString('base64'));
  assert.ok(Math.abs(decoded.duration-5)<(fixed ? .002 : .25),JSON.stringify(decoded));
  assert.ok(decoded.tones.every((n,i)=>Math.abs(n-(i<2?440:880))<14),JSON.stringify(decoded));
  // A short recording extended by hand can have a cut entirely in silence.
  // Leave the silent tail alone unless the editor explicitly restarts it.
  await page.reload();await click('#advanced');
  await q('#file').setInputFiles(signal(2));await clip.waitFor();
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
  await p('.clip.wave').nth(1).waitFor();
  await phone.locator('.clip.wave[data-from="90"]').tap();
  assert.equal(await p('#audioLength').textContent(),'2.00 s clip');
  const touchBox=await p('#audioWave').boundingBox(),session=await phone.context().newCDPSession(phone);
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const point=t=>({x:touchBox.x+touchBox.width*t,y:touchBox.y+touchBox.height/2});
  await touch('touchStart',point(.01));await touch('touchMove',point(.51));await touch('touchCancel');
  assert.equal(await p('#audioStart').inputValue(),'0:00.00');
  await touch('touchStart',point(.01));await touch('touchMove',point(.51));await touch('touchEnd');
  assert.equal(await p('#audioStart').inputValue(),'0:30.00');
  assert.equal(await p('#audioEnd').textContent(),'0:32.00');
  await p('.foot .accent').tap();
  await p('.audioPanel').waitFor({state:'hidden'});
  assert.equal(await phone.evaluate(()=>scene.layers.find(l=>l.from===90).audioIn),900);
  await p('.clip.wave[data-from="90"]').tap();
  assert.equal(await p('#audioStart').inputValue(),'0:30.00');
  assert.equal(await p('#audioEnd').textContent(),'0:32.00');
  assert.deepEqual(errors,[]);
  console.log('Audio picker, drag, keys, audition, timing, individual cuts, undo, locks, touch, short tracks, reopening and decoded WebM passed.',decoded);
}finally{await browser.close()}
