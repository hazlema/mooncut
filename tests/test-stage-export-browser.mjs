// Exercise real PNG, offline WebM and MediaRecorder downloads. Use only
// synthetic audio in an isolated browser. Requires ffmpeg and ffprobe.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

const browser=await chromium.launch(),errors=[],downloads=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e));
  page.on('download',file=>downloads.push(file.suggestedFilename()));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(new URL('../MoonCut.html',import.meta.url).href);
  const q=s=>page.locator(s);
  async function open(){
    await q('#project').click();
    await q('#menu').getByText('2.5D stage preview').click();
    await q('#stageOutput').waitFor();
  }
  async function save(button){
    const event=page.waitForEvent('download',{timeout:30000});
    await q(button).click();
    const path=await (await event).path();
    await q('#stageOutput').waitFor();
    return path;
  }
  const view=()=>page.evaluate(()=>JSON.stringify([frame,scene,undoStack.length,$('#stageScrub').value,
    $('#stageYaw').value,$('#stageFoot').value,$('#stageOutput').toDataURL()]));
  // A cancelled render of the example must return to the same preview.
  await open();
  await q('#stageScrub').fill('190');
  await q('#stageYaw').fill('-30');
  const before=await view();
  await q('#stageVideo').click();
  await q('#cancelMovie').click();
  await q('#stageOutput').waitFor();
  assert.ok(await view()===before);
  await q('#stageClose').click();
  await q('.stagePreview').waitFor({state:'detached'});

  await page.evaluate(()=>{
    const film=Movie.create(Scene.blank(30));
    Movie.add(film);
    const shot=Scene.blank(30);
    film.scenes[1].scene=shot;film.scenes[1].frame=12;
    shot.layers.push(Scene.layer('box','rectangle','Box',30,{color:'#ff4422',y:500,keys:{x:[[0,280],[29,980]]}}));
    const signal=new AudioBuffer({length:96000,sampleRate:48000,numberOfChannels:2});
    const voice=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:2});
    // Only the second scene has a signal on the movie track, left channel.
    for(let i=0;i<48000;i++){
      signal.getChannelData(0)[48000+i]=.4*Math.sin(i*.05);
      voice.getChannelData(1)[i]=.25*Math.sin(i*.09);
    }
    assets.set('score',signal);assets.set('voice',voice);
    film.soundtrack=Movie.soundtrack({name:'Score',asset:'score'});
    shot.layers.push(Scene.layer('voice','audio','Voice',30,{asset:'voice'}));
    Scenes.load(film);
  });
  await open();
  await q('#stageYaw').fill('-42');
  await q('#stageFoot').fill('570');
  await q('#stageGrid').uncheck();
  const expected=await page.evaluate(()=>$('#stageOutput').toDataURL().split(',')[1]);
  await q('#stageGrid').check();
  const configured=await view();
  const png=await save('#stagePng');
  assert.ok((await readFile(png)).equals(Buffer.from(expected,'base64')),'PNG must match the projected frame without grid');
  const webm=await save('#stageVideo');
  assert.ok(await view()===configured,'Export changed the camera, playhead or original scene');
  assert.deepEqual(downloads,['Untitled-stage-12.png','Untitled-stage.webm']);
  function probe(path){
    const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',path]));
    const [video,audio]=streams;
    assert.deepEqual([video.width,video.height,audio.codec_name],[1280,1024,'opus']);
    return +video.nb_read_frames;
  }
  assert.equal(probe(webm),30);
  const bytes=execFileSync('ffmpeg',['-v','error','-i',webm,'-map','0:a','-f','s16le','-']);
  const samples=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
  assert.equal(samples.length,96000);
  for(const channel of [0,1]){
    assert.ok(samples.some((v,i)=>i%2===channel&&Math.abs(v)>5000),'Missing audio channel '+channel);
  }
  await page.evaluate(()=>{window.VideoEncoder=undefined});
  assert.ok(probe(await save('#stageVideo'))>0);
  assert.ok(await view()===configured);
  assert.deepEqual(errors,[]);
  console.log('Stage PNG, exact scene frames, soundtrack offset, local audio, fallback recording and cancellation passed.');
}finally{await browser.close()}
