// A synthetic signal makes a restart, doubled sound or a crossfade audible
// in the measurements without relying on a machine's speakers or assets.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';
import {signal} from './audio-fixture.mjs';

const browser=await chromium.launch(),errors=[];
const html=new URL('../MoonCut.html',import.meta.url).href;
try{
  const page=await browser.newPage({viewport:{width:1320,height:840}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  await page.route(/^https?:/,request=>request.abort());
  await page.goto(html);
  const q=s=>page.locator(s),click=s=>q(s).click();
  const shot=async name=>{
    if(process.env.MOONCUT_TEST_SHOTS)await page.screenshot({path:join(process.env.MOONCUT_TEST_SHOTS,name+'.png')});
  };
  const mix=await page.evaluate(async()=>{
    const rate=48000,n=rate/fps,buffer=new AudioBuffer({sampleRate:rate,length:4*rate});
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.1+.4*i/data.length;
    const film=Movie.create(Scene.blank(60));
    for(let i=1;i<3;i++){Movie.add(film);film.scenes[i].scene=Scene.blank(60)}
    film.transitions=[{type:'dissolve',length:15},{type:'static',length:9,volume:0}];
    const source=new Map([['music',buffer]]);
    const cases=[
      {from:11,audioIn:13,length:47,volume:.68,fadeIn:57,fadeOut:52,loop:true},
      {from:25,audioIn:33,fadeIn:8,fadeOut:20},
      {from:43,audioIn:2,length:61,fadeIn:61},
      {from:0,audioIn:7,fadeIn:76,fadeOut:91,loop:true},
      {from:6,audioIn:12,length:32,loop:true,muted:true}
    ];
    let error=0,count=0;
    for(const params of cases){
      film.soundtrack=Movie.soundtrack({name:'Test',asset:'music',...params});
      const reel=Movie.sequence(film,source),music=reel.music;
      async function measure(from,to,block){
        const engine=new OfflineAudioContext(1,(to-from)*n,rate);
        if(block)scheduleMusic(music,from,to,0,engine);
        else scheduleMovieSound(reel,from,0,engine);
        const samples=(await engine.startRendering()).getChannelData(0);
        for(let j=0;j<samples.length;j++){
          const f=from+j/n;
          const expected=f<music.from||f>=music.end?0:Movie.musicLevel(music,f)*
            data[Math.round(Movie.musicPosition(music,f)*n)];
          error=Math.max(error,Math.abs(samples[j]-expected));
        }
        count+=samples.length;
      }
      for(const from of [0,23,53,78,121])await measure(from,reel.length,false);
      for(const c of reel.clips)await measure(c.from,c.from+c.scene.length-c.fadeOut,true);
    }
    return {error,count};
  });
  assert.ok(mix.error<.00002,JSON.stringify(mix));
  console.log('Cross-scene soundtrack samples',mix);

  // A right-channel sweep has a different frequency at each movie time.
  // Put a five-second movie well past the first minute of the recording.
  const wav=signal(72,t=>.55*Math.sin(2*Math.PI*t*(200+10*t)));
  const track=()=>page.evaluate(()=>Scenes.soundtrack);
  const dialog=q('#soundtrackDialog'),wave=q('#scoreWave');
  const close=async button=>{await click('#score'+button);await dialog.waitFor({state:'detached'})};
  const set=async(name,value)=>q('#score'+name).fill(String(value));
  const tiles=q('#sceneGrid .sceneSelect');
  const download=async action=>{
    const event=page.waitForEvent('download',{timeout:30000});
    await action();
    return (await event).path();
  };
  const save=()=>download(()=>exportProject(page));
  await page.evaluate(()=>{
    const film=Movie.create(Scene.blank(60));
    for(let i=1;i<3;i++){Movie.add(film);film.scenes[i].scene=Scene.blank(60)}
    film.active=1;film.scenes[1].frame=30;
    film.transitions=[{type:'dissolve',length:15},{type:'wipe',length:15,direction:'right'}];
    Scenes.load(film);
    const start=AudioBufferSourceNode.prototype.start;
    window.cues=[];
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.context===context&&this.buffer?.duration>60)cues.push(args.slice(1));
      return start.apply(this,args);
    };
  });
  const cues=()=>page.evaluate(()=>cues.splice(0));
  await click('#openScenes');await click('#soundtrack');
  assert.ok(await q('#scoreApply').isDisabled());
  await q('#scoreFile').setInputFiles({...wav,buffer:Buffer.from('bad recording')});
  await page.waitForFunction(()=>$('#scoreStatus').textContent.includes('Couldn’t open'));
  await q('#scoreFile').setInputFiles(wav);await wave.waitFor();
  await close('Cancel');
  assert.deepEqual(await page.evaluate(()=>[files.size,assets.size,undoStack.length]),[0,0,0]);
  await click('#soundtrack');await q('#scoreFile').setInputFiles(wav);await wave.waitFor();
  assert.equal(await q('#scoreLength').textContent(),'1:12.00');
  assert.equal(await q('#scoreLocation').textContent(),'Scene 2');
  assert.equal(await q('#scoreSeek').inputValue(),'75');
  const strip=q('#scoreStrip');
  const dragMix=async (a,b,cancel=false)=>{
    const r=await strip.boundingBox(),move=x=>page.mouse.move(r.x+x*r.width,r.y+r.height/2);
    await move(a);await page.mouse.down();await move(b);
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  await dragMix(.2,.4);
  assert.equal(await q('#scoreFrom').inputValue(),'0:01.00');
  assert.equal(await q('#scoreDuration').inputValue(),'4.00');
  assert.equal(await q('#scoreSeek').inputValue(),'75');
  await dragMix(.4,.75,true);
  assert.equal(await q('#scoreFrom').inputValue(),'0:01.00');
  await dragMix(.75,.75);
  assert.equal(await q('#scoreSeek').inputValue(),'112');
  await dragMix(.75,.25);
  assert.equal(await q('#scoreSeek').inputValue(),'37');
  assert.equal(await q('#scoreFrom').inputValue(),'0:01.00');
  await q('#scoreSeek').press('ArrowRight');
  assert.equal(await q('#scoreSeek').inputValue(),'38');
  await set('Seek',15);await click('#scorePlace');
  assert.equal(await q('#scoreFrom').inputValue(),'0:00.50');
  await set('In','1:13');await click('#scoreApply');
  assert.ok(await dialog.isVisible()&&!await track());
  await set('In','1:05');await wave.press('Shift+ArrowRight');
  assert.equal(await q('#scoreIn').inputValue(),'1:06.00');
  await wave.press('Shift+ArrowLeft');
  await q('#scoreScenes button').nth(2).click();
  assert.equal(await q('#scoreSeek').inputValue(),'90');
  await click('#scoreEnd');
  assert.equal(await q('#scoreDuration').inputValue(),'2.50');
  assert.equal(await q('#scoreSeek').inputValue(),'15');
  await set('Duration',1.5);await q('#scoreLoop').check();
  await q('#scoreScenes button').nth(1).click();
  assert.equal(await q('#scoreSeek').inputValue(),'45');
  assert.ok(await q('#scoreEnd').isDisabled());
  await set('Seek',75);await click('#scorePlay');
  assert.deepEqual(await cues(),[[65.5,2.5]]);
  await click('#scorePlay');await q('#scoreLoop').uncheck();await click('#scoreFit');
  await set('Volume',50);await set('FadeIn',.6);await set('FadeOut',.8);
  await click('#scorePlay');
  await set('Volume',48);await set('Volume',50);
  assert.deepEqual(await cues(),[[67,2.5]],'live volume must not restart the mix');
  await click('#scorePlay');
  assert.equal(await q('#scoreRange').textContent(),'1:05.00 – 1:09.50');
  await shot('score-mix');
  for(const [width,height] of [[390,825],[320,650],[812,375]]){
    await page.setViewportSize({width,height});
    assert.ok(await dialog.evaluate(el=>el.scrollWidth===el.clientWidth));
    const rect=await q('#scoreApply').boundingBox();
    assert.ok(rect.y>=0&&rect.y+rect.height<=height);
    assert.ok((await q('#scoreVolume').boundingBox()).width>135);
    if(width===390)await shot('score-narrow');
  }
  await page.setViewportSize({width:1320,height:840});
  await close('Apply');
  await page.evaluate(()=>AssetBrowser.ready());
  const score=await track(),{asset}=score;
  assert.deepEqual(score,{type:'audio',asset,name:'Test signal',from:15,audioIn:1950,length:null,
    volume:.5,fadeIn:18,fadeOut:24,muted:false,loop:false});
  assert.equal(await q('#sceneSoundtrack .scoreMarks span').count(),3);
  await shot('score-scenes');
  // Reorder with the active shot selected. Its local playhead stays put,
  // but the sound in that scene must move to its new movie time.
  await tiles.nth(1).press('Alt+ArrowRight');
  assert.deepEqual(await page.evaluate(()=>[Scenes.timing().from,frame]),[90,30]);
  assert.deepEqual(await track(),score);
  await click('#doneScenes');
  assert.ok(await q('#play').isVisible(),'an otherwise empty scene with music has transport controls');
  const summary=await page.evaluate(()=>snapshot('on the beat').scene);
  assert.ok(Array.isArray(summary.soundtrackBeats));
  assert.ok(!JSON.stringify(summary).includes('Test signal')&&!JSON.stringify(summary).includes('data:audio'));
  await click('#play');assert.deepEqual(await cues(),[[68.5,1]]);await click('#play');
  await click('#advanced');await shot('score-timeline');
  await click('#soundtrackRow .scoreMute');
  assert.ok((await track()).muted);
  await click('#play');assert.deepEqual(await cues(),[]);await click('#play');
  await click('#undo');assert.deepEqual(await track(),score);
  await click('#soundtrackRow .scoreStrip');
  await q('#scoreFile').setInputFiles({...signal(1),name:'Replacement.wav'});
  await page.waitForFunction(()=>$('#scoreName').textContent==='Replacement');
  await close('Cancel');assert.deepEqual(await track(),score);
  assert.equal(await page.evaluate(()=>files.size),1);
  await click('#openScenes');await click('#previewMovie');
  await page.waitForFunction(()=>$('#moviePlay').title==='Pause movie');
  assert.deepEqual(await cues(),[[65,4.5]]);
  await q('#movieScrub').fill('75');await click('#moviePlay');
  assert.deepEqual(await cues(),[[67,2.5]]);
  await click('#backScenes');
  await q('.sceneMore').first().click();
  const single=JSON.parse(await readFile(await download(()=>click('#saveScene')),'utf8'));
  assert.ok(!single.soundtrack&&Object.keys(single.media).length===0);
  await click('#doneScenes');
  const path=await save(),doc=JSON.parse(await readFile(path,'utf8'));
  assert.deepEqual(doc.soundtrack,score);
  assert.deepEqual(Object.keys(doc.media),[asset]);
  assert.ok(doc.media[asset]==='data:audio/wav;base64,'+wav.buffer.toString('base64'));
  await page.reload();await q('#load').setInputFiles(path);
  await page.waitForFunction(()=>Scenes.count===3&&Scenes.soundtrack?.audioIn===1950);
  assert.deepEqual({...await track(),asset},score);
  assert.deepEqual(await page.evaluate(()=>[Scenes.timing().from,assets.size,files.size]),[90,1,1]);
  await click('#mute'); // Muting editor playback must leave the export alone.
  const exact=await page.evaluate(()=>FrameExport.supported(true));
  const webm=await download(async()=>{await click('#export');await q('#menu').getByText('Video · WebM').click()});
  const decoded=await page.evaluate(async data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const audio=await context.decodeAudioData(bytes.buffer);
    const samples=audio.getChannelData(1),rate=audio.sampleRate;
    const windows=[.2,.7,1.25,1.5,1.75,2.5,3,3.25,4,4.8].map(t=>{
      const a=Math.round((t-.06)*rate),b=Math.round((t+.06)*rate);
      let sum=0,crossings=0;
      for(let i=a;i<b;i++){
        sum+=samples[i]*samples[i];
        if(samples[i]<0&&samples[i+1]>=0)crossings++;
      }
      return {t,hz:crossings*rate/(b-a),rms:Math.sqrt(sum/(b-a))};
    });
    return {duration:audio.duration,windows};
  },(await readFile(webm)).toString('base64'));
  console.log('Decoded soundtrack',decoded);
  assert.ok(Math.abs(decoded.duration-5)<(exact ? .002 : .25));
  for(const {t,hz,rms} of decoded.windows){
    if(t<.5){assert.ok(rms<.002);continue}
    if(!exact&&(t<1||t>4))continue;
    assert.ok(Math.abs(hz-(200+20*(65+t-.5)))<14,'unexpected passage at '+t);
    const expected=.178*Math.min(1,(t-.5)/.6,(5-t)/.8);
    assert.ok(Math.abs(rms-expected)<.025,'unexpected volume at '+t);
  }
  // The source is also on the shelf. It can score a one-scene project,
  // then grow into the next scene without another import.
  await page.reload();await click('#openScenes');await click('#soundtrack');
  await q('#scoreLibrary').selectOption({label:'Test signal'});await wave.waitFor();
  await set('In','1:05');await close('Apply');await click('#doneScenes');
  const solo=JSON.parse(await readFile(await save(),'utf8'));
  assert.equal(solo.version,2);assert.equal(solo.soundtrack.audioIn,1950);
  await click('#openScenes');await click('#newScene');
  await click('#sceneSoundtrack .scoreEdit');
  assert.equal(await q('#scoreRange').textContent(),'1:05.00 – 1:12.00');
  assert.match(await q('#scoreNote').textContent(),/Music ends/);
  await q('#scoreLoop').check();await close('Apply');
  assert.deepEqual(await page.evaluate(()=>[Scenes.timing().music.end,Scenes.timing().music.period]),[300,210]);
  await click('#sceneSoundtrack .scoreMute');assert.ok((await track()).muted);
  await click('#sceneSoundtrack .scoreStrip');await close('Remove');
  assert.ok(await q('#sceneSoundtrack').isHidden());
  await click('#doneScenes');await click('#undo');assert.ok((await track()).muted);
  await click('#redo');assert.equal(await track(),undefined);

  // Insert at the playhead, then promote to a full movie soundtrack.
  await page.reload();await page.evaluate(()=>openExample('Pip-starter'));
  await page.evaluate(()=>seek(90));
  await click('#openAssets');await click('#assetAudio');
  await click('.assetTile[aria-label="Add Test signal to the scene"]');
  await click('#placementWarning .accent');
  await click('#doneAssets');await click('#songEdit');
  const local=()=>page.evaluate(()=>scene.layers.find(l=>l.type==='audio'));
  assert.equal((await local()).from,90);
  await click('#makeSoundtrack');
  assert.equal(await q('#scoreRange').textContent(),'0:00.00 – 0:12.00');
  await close('Apply');
  assert.equal((await track()).from,0);
  await click('#openScenes');await click('#soundtrack');
  await dragMix(.2,.45);await close('Apply');
  assert.equal((await track()).from,90);
  await click('#doneScenes');await click('#undo');
  assert.equal((await track()).from,0);

  // Move the middle of a ducked, three-piece scene song onto the movie
  // clock. Keep the cuts for undo and keep only one copy of the media.
  await page.reload();await click('#advanced');
  await page.evaluate(()=>{
    Scenes.change(Movie.add);Scenes.change(Movie.add);
    Scenes.change(film=>{film.active=1});
  });
  await q('#file').setInputFiles(wav);await q('#songWave').waitFor();
  await page.evaluate(()=>{
    const l=scene.layers.find(l=>l.type==='audio'),id=l.id;
    commit(Scene.apply(Scene.withAudioIn(scene,id,0,1500,soundBuffer(l)),[
      {id,segment:{action:'cut',frame:45}},{id,segment:{action:'cut',frame:105}},
      {id,segment:{action:'volume',frame:45,volume:.25}}]),62);
    selectLayer(id);
  });
  const original=await local();
  await click('#songEdit');await shot('score-shortcut');await click('#makeSoundtrack');
  assert.equal(await q('#scoreIn').inputValue(),'0:51.50');
  assert.equal(await q('#scoreFrom').inputValue(),'0:00.00');
  assert.equal(await q('#scoreSeek').inputValue(),'0');
  assert.equal(await q('#scorePercent').textContent(),'25%');
  assert.match(await q('#scoreNote').textContent(),/mutes the original layer in Scene 2/);
  await dragMix(.3,.6);
  assert.equal(await q('#scoreFrom').inputValue(),'0:04.50');
  assert.equal(await q('#scoreIn').inputValue(),'0:51.50');
  await close('Cancel');assert.ok(await q('.audioPanel').isVisible());
  assert.deepEqual(await local(),original);assert.equal(await track(),undefined);
  await click('#makeSoundtrack');await shot('score-adopt');await close('Apply');
  assert.deepEqual(await local(),{...original,hidden:true});
  const adopted=await track();
  assert.equal(adopted.asset,original.asset);assert.equal(adopted.volume,.25);
  assert.equal(adopted.audioIn,1545);assert.equal(adopted.from,0);
  assert.ok(await q('#songSource').isHidden());
  await shot('score-promoted');
  await click('#undo');assert.deepEqual(await local(),original);assert.equal(await track(),undefined);
  await click('#redo');assert.deepEqual(await local(),{...original,hidden:true});
  assert.deepEqual(await track(),adopted);
  // A different scene can change the music. Undoing the adoption in
  // the old scene must not overwrite the newer movie-wide edit.
  await click('#openScenes');await tiles.last().click();await click('#openScenes');await click('#soundtrack');
  await set('Volume',37);await close('Apply');await tiles.nth(1).click();
  await click('#undo');assert.equal((await track()).volume,.37);assert.deepEqual(await local(),original);
  await click('#redo');assert.equal((await track()).volume,.37);assert.ok((await local()).hidden);

  await page.evaluate(()=>WorkspacePicker.save());
  await q('#projectName').fill('Soundtrack test');
  await q('#projectName').press('Enter');
  await page.waitForFunction(()=>!dialog.open);
  assert.match(await q('#toast').textContent(),/Saved to default/);
  await page.reload();
  await page.waitForFunction(()=>Scenes.count===3&&Scenes.soundtrack?.volume===.37);
  assert.equal((await local()).asset,(await track()).asset);
  assert.deepEqual((await local()).segments,original.segments);
  const shared=JSON.parse(await readFile(await save(),'utf8'));
  assert.deepEqual(Object.keys(shared.media),[shared.soundtrack.asset]);
  assert.equal(shared.scenes[1].scene.layers.at(-1).asset,shared.soundtrack.asset);

  // A file dropped with no MIME type still gets a usable library entry.
  // Scrubbing with a finger must neither scroll the dialog nor add a layer.
  const phone=await browser.newPage({viewport:{width:390,height:775},hasTouch:true,isMobile:true});
  phone.setDefaultTimeout(8000);phone.on('pageerror',e=>errors.push(e.message));
  await phone.route(/^https?:/,r=>r.abort());await phone.goto(html);
  const p=s=>phone.locator(s);
  await p('#openScenes').tap();await p('#newScene').tap();await p('#soundtrack').tap();
  await p('#scoreDrop').evaluate((el,data)=>{
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'Touch.wav'));
    el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
  },signal(30).buffer.toString('base64'));
  await p('#scoreWave').waitFor();
  const touch=await phone.context().newCDPSession(phone);
  let rect=await p('#scoreWave').boundingBox();
  const finger=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:
    [{x:rect.x+rect.width*x,y:rect.y+rect.height/2}]});
  await finger('touchStart',.1);await finger('touchMove',.6);await finger('touchCancel');
  assert.equal(await p('#scoreIn').inputValue(),'0:00.00');
  await finger('touchStart',.1);await finger('touchMove',.6);await finger('touchEnd');
  assert.equal(await p('#scoreIn').inputValue(),'0:15.00');
  rect=await p('#scoreStrip').boundingBox();
  await finger('touchStart',.2);await finger('touchMove',.6);await finger('touchCancel');
  assert.equal(await p('#scoreFrom').inputValue(),'0:00.00');
  await finger('touchStart',.2);await finger('touchMove',.6);await finger('touchEnd');
  assert.equal(await p('#scoreFrom').inputValue(),'0:04.00');
  await finger('touchStart',.7);await finger('touchMove',.1);await finger('touchEnd');
  assert.equal(await p('#scoreFrom').inputValue(),'0:00.00');
  await p('#scoreScenes button').last().tap();await p('#scoreEnd').tap();await p('#scoreApply').tap();
  await p('#doneScenes').tap();
  assert.deepEqual(await phone.evaluate(async()=>{
    await AssetBrowser.ready();
    const {items}=await AssetStore.send({action:'list',workspace:'default'});
    return [Scenes.soundtrack.audioIn,Scenes.soundtrack.length,scene.layers.length,items[0]?.name];
  }),[450,150,1,'Touch']);
  assert.deepEqual(errors,[]);
  console.log('Soundtrack editing, preview, shared media, workspace and decoded export passed.');
}finally{await browser.close()}
