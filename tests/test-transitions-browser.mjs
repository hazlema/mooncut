// Check the real scene controls, preview pixels and decoded WebM offline.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1320,height:820}});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(new URL('../Mooncut.html',import.meta.url).href);
  const q=s=>page.locator(s),click=s=>q(s).click(),open=i=>q('.sceneTransition').nth(i).click();
  const choose=type=>click('[data-effect="'+type+'"]'),length=q('#transitionDuration');
  const save=async()=>{
    const waiting=page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    return readFile(await (await waiting).path());
  };
  const exportMovie=async()=>{
    const download=page.waitForEvent('download',{timeout:30000});
    await click('#export');await q('#menu').getByText('Video · WebM').click();
    return (await download).path();
  };
  await page.evaluate(()=>{
    const film=Movie.create(Scene.blank(45),13);
    for(let i=1;i<4;i++){Movie.add(film);film.scenes[i].scene=Scene.blank(45)}
    film.scenes.forEach(({scene},i)=>scene.layers[0].color=['#ff0000','#00ff00','#0000ff','#ffff00'][i]);
    film.active=0;Scenes.load(film);
  });
  await click('#openScenes');
  assert.equal(await q('.sceneTransition:visible').count(),3);
  await open(0);
  assert.ok(await length.isHidden());
  await choose('static');
  assert.equal(await length.inputValue(),'33');
  assert.equal(await q('#transitionUnit').textContent(),'ms');
  await length.fill('100');
  assert.equal(await q('#transitionCount').textContent(),'3 frames');
  await length.fill('33');
  await click('#longerTransition');
  assert.equal(await q('#transitionCount').textContent(),'2 frames');
  await page.keyboard.press('Escape');
  assert.ok(await q('#sceneGrid').isVisible());
  assert.match(await q('.sceneTransition').first().textContent(),/No transition/);
  await open(0);await choose('static');await click('#applyTransition');
  await open(1);await choose('dissolve');
  assert.equal(await q('#transitionUnit').textContent(),'s');
  assert.match(await q('#transitionCount').textContent(),/43 frames \(max\)/);
  await length.fill('0.5');await length.press('Enter');
  await open(2);await choose('wipe');
  assert.equal(await length.inputValue(),'0.5');
  // The pair preview shows both scenes in the middle of every wipe.
  for(const direction of ['left','up','down','right']){
    await q('#wipeDirection select').selectOption(direction);
    const pixels=await page.evaluate(()=>{
      const scrub=$('#transitionScrub');
      scrub.value=111;scrub.dispatchEvent(new Event('input'));
      const c=$('#transitionCanvas').getContext('2d');
      return [[90,90],[1100,90],[90,600],[1100,600]].map(([x,y])=>c.getImageData(x,y,1,1).data[0]);
    });
    assert.deepEqual(pixels,{left:[0,255,0,255],right:[255,0,255,0],up:[0,0,255,255],down:[255,255,0,0]}[direction]);
  }
  for(const [width,height] of [[320,580],[390,760],[844,390],[1320,820]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>{
      const el=$('#dialog'),r=$('#applyTransition').getBoundingClientRect();
      return el.scrollWidth<=el.clientWidth&&r.bottom<=innerHeight&&r.right<=innerWidth;
    }),'Transition controls at '+width+' × '+height);
  }
  await click('#applyTransition');
  assert.match(await q('#sceneTotal').textContent(),/0:04.97/);
  const file=await save(),doc=JSON.parse(file);
  assert.deepEqual(doc.transitions,[{type:'static',length:1},{type:'dissolve',length:15},{type:'wipe',length:15,direction:'right'}]);
  await open(1);await choose('none');await click('#applyTransition');
  assert.equal(await page.evaluate(()=>Scenes.project().transitions[1]),null);
  await click('#doneScenes');await page.reload();
  await q('#load').setInputFiles({name:'Transitions.mooncut',mimeType:'application/json',buffer:file});
  await page.waitForFunction(()=>Scenes.count===4);
  assert.deepEqual(await page.evaluate(()=>Scenes.project().transitions),doc.transitions);
  assert.equal(await page.evaluate(()=>MovieFrames.advance(Movie.sequence(Scenes.project()),43,46)),44);
  await click('#openScenes');await click('#previewMovie');
  assert.equal(await q('#movieScrub').getAttribute('max'),'148');
  const frames=[43,44,45,81,111,148];
  const preview=await page.evaluate(frames=>frames.map(f=>{
    const s=$('#movieScrub');s.value=f;s.dispatchEvent(new Event('input'));
    const c=$('#movieCanvas').getContext('2d');
    return [90,1100].map(x=>[...c.getImageData(x,90,1,1).data].slice(0,3));
  }),frames);
  for(const [i,rgb] of [[0,[255,0,0]],[2,[0,255,0]],[3,[0,127,128]],[5,[255,255,0]]])
    assert.ok(preview[i][0].every((v,k)=>Math.abs(v-rgb[k])<=1),'movie frame '+frames[i]);
  assert.deepEqual(preview[4],[[255,255,0],[0,0,255]]);
  await click('#backScenes');await click('#doneScenes');
  assert.equal(await page.evaluate(()=>frame),13);

  // Even silent movies need every frame encoded or the TV snow can vanish.
  const silent=await exportMovie();
  const probe=spawnSync('ffprobe',['-v','error','-count_frames','-show_entries',
    'stream=codec_name,nb_read_frames','-of','json',silent],{encoding:'utf8'});
  if(probe.error?.code!=='ENOENT'){
    assert.equal(probe.status,0,probe.stderr);
    assert.deepEqual(JSON.parse(probe.stdout).streams.map(s=>[s.codec_name,+s.nb_read_frames]),[['vp8',149]]);
  }

  // Separate test signals in left and right channels expose the level of
  // each shot before, during and after the shared section of the movie.
  await page.evaluate(()=>{
    const film=Scenes.project();
    for(const i of [1,2]){
      const key='test'+i,source=new AudioBuffer({sampleRate:48000,length:45*1600,numberOfChannels:2});
      const channel=source.getChannelData(i-1);
      for(let n=0;n<channel.length;n++)channel[n]=.4*Math.sin(.056*n);
      assets.set(key,source);
      film.scenes[i].scene.layers.push(Scene.layer(key,'audio','Signal',45,{asset:key}));
    }
  });
  const bytes=await readFile(await exportMovie());
  const decoded=await page.evaluate(async({data,frames})=>{
    const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const audio=await new AudioContext({sampleRate:48000}).decodeAudioData(raw.buffer.slice(0));
    const levels=[51,81,97,111,139].map(f=>[0,1].map(i=>{
      const a=audio.getChannelData(i).slice(f*1600,(f+1)*1600);
      return Math.sqrt(a.reduce((sum,v)=>sum+v*v,0)/a.length);
    }));
    const video=document.createElement('video'),canvas=document.createElement('canvas');
    canvas.width=1280;canvas.height=720;
    const c=canvas.getContext('2d'),pixels=[];
    const listen=name=>new Promise((resolve,reject)=>{video['on'+name]=resolve;video.onerror=()=>reject(Error(video.error.message))});
    const ready=listen('loadeddata');
    video.muted=true;video.src=URL.createObjectURL(new Blob([raw],{type:'video/webm'}));
    try{
      await ready;
      for(const f of frames){
        const seek=listen('seeked');video.currentTime=(f+.25)/30;await seek;
        c.drawImage(video,0,0);
        if(f===44){
          const block=c.getImageData(20,30,64,64).data.filter((_,i)=>i%4===0);
          pixels.push([Math.min(...block),Math.max(...block)]);
        }else pixels.push([90,1100].map(x=>[...c.getImageData(x,90,1,1).data].slice(0,3)));
      }
      return {pixels,levels,duration:video.duration,audio:audio.duration};
    }finally{URL.revokeObjectURL(video.src)}
  },{data:bytes.toString('base64'),frames});
  assert.ok(Math.abs(decoded.duration-149/30)<.002&&Math.abs(decoded.audio-149/30)<.02);
  for(const [i,pixels] of decoded.pixels.entries()){
    if(i===1)assert.ok(pixels[1]-pixels[0]>130,'One full frame of TV snow survived encoding');
    else assert.ok(pixels.flat().every((v,k)=>Math.abs(v-preview[i].flat()[k])<10),'Decoded frame '+frames[i]);
  }
  const expected=[[.28,0],[.14,.14],[0,.28],[0,.14],[0,0]];
  assert.ok(decoded.levels.flat().every((v,i)=>Math.abs(v-expected.flat()[i])<.035),JSON.stringify(decoded.levels));
  assert.deepEqual(errors,[]);
  console.log('Transition controls, duration, wipe directions, preview, reopening, WebM pixels and crossfaded audio passed.');
}finally{await browser.close()}
