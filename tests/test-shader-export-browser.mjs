// Decode actual downloads with Chromium and, where installed, count frames
// with ffprobe. Everything runs on the local file with a disposable profile.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const html=new URL('../Mooncut.html',import.meta.url).href;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors=[],downloads=[];
try{
  const page=await browser.newPage({viewport:{width:1320,height:810}});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  page.on('download',d=>downloads.push(d.suggestedFilename()));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(html);
  const q=s=>page.locator(s);
  const start=async()=>{
    await q('#export').click();
    await q('#menu').getByText('Video · WebM').click();
  };
  const snapshot=()=>page.evaluate(()=>JSON.stringify({scene,frame,focusLayer,undo:undoStack.length,muted,playing,pixels:canvas.toDataURL()}));
  const movie=async()=>{
    const saving=page.waitForEvent('download',{timeout:45000});
    await start();
    const file=await saving;
    assert.equal(file.suggestedFilename(),'Untitled.webm');
    return file.path();
  };
  function probe(path,count,sound){
    const check=spawnSync('ffprobe',['-v','error','-count_frames','-show_entries',
      'frame=media_type,best_effort_timestamp_time:stream=codec_name,width,height,nb_read_frames,r_frame_rate,sample_rate:format=duration',
      '-of','json',path],{encoding:'utf8'});
    if(check.error?.code==='ENOENT')return;
    assert.equal(check.status,0,check.stderr);
    const {frames,streams,format}=JSON.parse(check.stdout),[picture,track]=streams;
    const video=frames.filter(f=>f.media_type==='video');
    assert.equal(video.length,count);
    assert.ok(video.every((f,i)=>Math.abs(f.best_effort_timestamp_time-i/30)<.00051),'A frame moved on the movie clock');
    assert.deepEqual([picture.codec_name,picture.width,picture.height,picture.r_frame_rate,+picture.nb_read_frames],
      ['vp8',1280,720,'30/1',count]);
    assert.ok(Math.abs(format.duration-count/30)<.001);
    assert.equal(streams.length,sound?2:1);
    if(sound)assert.deepEqual([track.codec_name,+track.sample_rate],['opus',48000]);
  }
  assert.ok(await page.evaluate(()=>FrameExport.supported(true)),'This test needs WebCodecs VP8 and Opus');
  await page.evaluate(()=>{
    const [name,shader]=exampleBackgrounds.find(([n])=>n==='Context Window');
    assets.set('paper',shader);
    const shot=Scene.withShader(Scene.blank(31),'paper',name);
    const movie=Movie.create(shot,11);
    const mid=Scene.withShader(Scene.blank(37),'meter','Meter');
    assets.set('meter','vec3 bg(vec2 p,float t,float lvl,vec3 a,vec3 b){return vec3(.1,lvl,.35);}');
    // Only the chosen passage beyond the first minute has a signal. Both
    // the shader and the offline mix need to follow its file position.
    const probe=new AudioBuffer({length:8000*63,sampleRate:8000,numberOfChannels:1});
    const data=probe.getChannelData(0);
    for(let i=8000*62;i<data.length;i++)data[i]=.4*Math.sin(.48*i);
    assets.set('sound',probe);
    mid.layers.push(Scene.layer('test','audio','Test',37,{asset:'sound',segments:[{from:5,to:24,source:3}]}));
    mid.layers.push(Scene.layer('dot','circle','Dot',37,{color:'#ff8800',width:150,height:150}));
    const last=Scene.blank(30);last.layers[0].color='#dc2879';
    const picked=Scene.withAudioIn(mid,'test',6,62*30,probe);
    movie.scenes.push({scene:picked,frame:6,folded:[]},{scene:last,frame:0,folded:[]});
    Scenes.load(movie);
  });
  await q('#mute').click();
  const before=await snapshot();
  await start();
  await q('.movieLayout p').filter({hasText:'every frame'}).waitFor();
  await q('#cancelMovie').click();
  assert.equal(await snapshot(),before);
  // Lose the display canvas partway through a pass. The re-encoded movie
  // must still contain the correct picture, timestamps and audio exactly once.
  await page.evaluate(()=>{
    const original=MovieFrames.paint;
    window.exportTargets=[];
    MovieFrames.paint=(screen,reel,f,exporting)=>{
      if(exporting&&f===0)window.exportTargets.push(screen.isConnected);
      if(exporting&&f===7&&screen.isConnected)screen.dispatchEvent(new Event('contextlost'));
      return original(screen,reel,f,exporting);
    };
    window.restorePaint=()=>{MovieFrames.paint=original};
  });
  const path=await movie();
  assert.deepEqual(await page.evaluate(()=>{restorePaint();return exportTargets}),[true,false]);
  assert.deepEqual(downloads,['Untitled.webm']);
  assert.equal(await snapshot(),before);
  probe(path,98,true);
  // Seeking to the third shot and back exercises the WebM cluster index.
  const decoded=await page.evaluate(async data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const audio=await new AudioContext({sampleRate:48000}).decodeAudioData(bytes.buffer.slice(0));
    const levels=[20,33,46,62,85].map(f=>{
      const samples=audio.getChannelData(0).slice(f*1600,(f+2)*1600);
      return Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
    });
    const video=document.createElement('video'),screen=document.createElement('canvas');
    const c=screen.getContext('2d'),pixels=[];
    screen.width=1280;screen.height=720;
    const listen=name=>new Promise((resolve,reject)=>{video['on'+name]=resolve;video.onerror=()=>reject(Error(video.error.message))});
    const canplay=listen('loadeddata');
    video.muted=true;video.src=URL.createObjectURL(new Blob([bytes],{type:'video/webm'}));
    try{
      await canplay;
      for(const frame of [68,31,48,67,97,9]){
        const ready=listen('seeked');
        video.currentTime=(frame+.25)/30;await ready;
        c.drawImage(video,0,0);
        const rgb=(x,y)=>[...c.getImageData(x,y,1,1).data].slice(0,3);
        pixels.push([rgb(12,12),rgb(640,360)]);
      }
      return {pixels,levels,audio:audio.duration,duration:video.duration};
    }finally{URL.revokeObjectURL(video.src)}
  },(await readFile(path)).toString('base64'));
  assert.ok(Math.abs(decoded.duration-98/30)<.002,JSON.stringify(decoded));
  assert.ok(Math.abs(decoded.audio-98/30)<.022,JSON.stringify(decoded));
  assert.equal(decoded.levels.filter(v=>v>.005).length,1);assert.ok(decoded.levels[2]>.1);
  const near=(actual,wanted)=>assert.ok(actual.every((n,i)=>Math.abs(n-wanted[i])<14),actual+' vs '+wanted);
  const [cut,quiet,lit,tail,end]=decoded.pixels;
  near(cut[0],[220,40,121]);near(end[1],[220,40,121]);
  near(quiet[0],[26,0,89]);near(lit[0],[26,250,89]);near(lit[1],[255,136,0]);near(tail[0],[26,6,89]);
  const png=page.waitForEvent('download');
  await q('#export').click();await q('#menu').getByText('Current frame').click();
  const file=await png;
  assert.ok((await readFile(await file.path())).equals(Buffer.from(await page.evaluate(()=>canvas.toDataURL().split(',')[1]),'base64')));
  // With no soundtrack, the same path writes video alone.
  await page.evaluate(()=>Scenes.load(Movie.create(scene,frame)));
  probe(await movie(),31,false);
  // A browser without WebCodecs still has the existing live recorder.
  await page.evaluate(()=>{window.originalEncoder=window.VideoEncoder;window.VideoEncoder=undefined});
  await start();await q('.movieLayout p').filter({hasText:'real time'}).waitFor();
  await q('#cancelMovie').click();
  const fallback=await movie();
  assert.ok((await readFile(fallback)).length>500);
  // A silent, plain project still publishes when only WebCodecs can write WebM.
  await page.evaluate(()=>{
    window.VideoEncoder=window.originalEncoder;
    window.MediaRecorder={isTypeSupported:()=>false};
    Scenes.load(Movie.create(Scene.blank(30)));
  });
  probe(await movie(),30,false);
  assert.deepEqual(errors,[]);
  console.log('Shader export passed. 98-frame movie, two cuts, seek, audio, still, silent movie, cancellation and fallback.',decoded);
}finally{await browser.close()}
