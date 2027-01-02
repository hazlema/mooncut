// The default suite runs without voice models or a server. Set MOONCUT_TEST_VOICES=1
// to run the text entry path against the actual installed Kokoro pack as well.
import assert from 'node:assert/strict';
import {copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';
import S from '../src/scene.js';

const html=new URL('../MoonCut.html',import.meta.url),real=process.env.MOONCUT_TEST_VOICES==='1';
const dir=await mkdtemp(join(tmpdir(),'mooncut-talk-')),copy=join(dir,'MoonCut.html');
await copyFile(html,copy);
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  const q=s=>page.locator(s),click=s=>q(s).click(),item=t=>q('#menu').getByText(t,{exact:true});
  const closed=()=>q('#dialog').waitFor({state:'hidden'});
  const project=async()=>{
    const saving=page.waitForEvent('download');
    await exportProject(page);
    return readFile(await (await saving).path());
  };
  const load=async buffer=>{
    await q('#load').setInputFiles({name:'Talk.mooncut',mimeType:'application/json',buffer});
    await page.waitForFunction(()=>scene.layers.some(l=>l.speech));
  };
  const point=async (selector,x=.5,y=.5)=>{
    const rect=await q(selector).boundingBox();
    return [rect.x+rect.width*x,rect.y+rect.height*y];
  };
  const state=()=>page.evaluate(()=>({frame,focusLayer,scene,camera:Art.view(canvas)}));
  await page.route(/^https?:/,route=>route.abort());
  await page.goto(real?html.href:pathToFileURL(copy).href);
  await click('#newProject');await item('Wave goodbye · rig demo').click();
  await q('#talk').waitFor();
  assert.equal(await q('#talk').textContent(),'Talk');
  if(!real)await page.evaluate(()=>{
    window.calls=0;
    VoicePack.voices=async()=>['af_heart','am_puck'];
    VoicePack.speak=async(text,{voice,pitch,speed})=>{
      ++window.calls;
      if(text!=='Did *you* call?'||voice!=='am_puck'||pitch!==2||speed!==1.1)throw Error('Incorrect voice settings');
      const word={w:'call',buf:new Float32Array(9600).fill(.3),vis:[{a:0,b:.6,v:'open'},{a:.6,b:1,v:'teeth'}]};
      return {sampleRate:24000,toks:[word,{p:'gap',sec:.2},word]};
    };
  });
  await click('#talk');
  await page.waitForFunction(()=>!$('#talkVoice').disabled);
  assert.ok(await q('#regenerateTalk').isHidden());
  if(real&&await q('#talkVoice option[value="af_jessica"]').count()){
    // Jessica carries the M of "time" well past the predicted comma.
    // A hard splice there used to sound like "ti ... me but".
    const result=await page.evaluate(async()=>{
      const line='It has been a long time <short pause> but I am back now.';
      const raw=await VoicePack.speak(line,{voice:'af_jessica',pitch:0,speed:1});
      const {samples,sampleRate,cues}=Scene.speech.recording(raw);
      const level=(a,b)=>{
        const x=samples.subarray(Math.round(a*sampleRate),Math.round(b*sampleRate));
        return Math.sqrt(x.reduce((n,v)=>n+v*v,0)/x.length);
      };
      return {tail:level(1.20,1.23),pause:level(1.29,1.61),next:level(1.65,1.68),
        mouth:cues[36][0],silent:cues.slice(39,48).every(([v])=>v==='rest')};
    });
    assert.ok(result.tail>.04&&result.pause===0&&result.next>.04,JSON.stringify(result));
    assert.equal(result.mouth,'closed');assert.ok(result.silent);
  }
  await q('#talkText').fill('Did you call?');
  await q('#talkText').evaluate(el=>el.setSelectionRange(4,7));
  await click('#talkStress');
  assert.equal(await q('#talkText').inputValue(),'Did *you* call?');
  await q('#talkVoice').selectOption('am_puck');
  await q('#talkPitch').fill('2');await q('#talkSpeed').fill('110');
  await q('#talkZoom').fill('185');
  if(real){
    // Run the installed synthesizer with settings restored from a preset.
    await click('#saveVoicePreset');await q('#presetName').fill('Test host');await click('#storePreset');
    await q('#talkPitch').fill('-4');await q('#talkSpeed').fill('80');
    await click('#talkPreset');await q('.presetRow').getByText('Test host',{exact:true}).click();
  }
  const before=await state();
  await click('#previewTalk');
  await page.waitForFunction(()=>!$('#previewTalk').disabled,null,{timeout:90000});
  assert.ok(await q('#talkScrub').isEnabled(),await q('#talkStatus').textContent());
  await q('#talkScrub').fill('4');
  assert.deepEqual(await state(),before,'Previewing a take cannot change the scene');
  assert.equal(await page.evaluate(()=>Art.view($('#talkCanvas')).z),1.85);
  await click('#addTalk');await closed();
  const first=await state(),line=first.scene.layers.find(l=>l.speech);
  assert.equal(line.from,57);assert.equal(line.id,first.focusLayer);
  assert.equal(line.speech.zoom,1.85);assert.equal(line.speech.text,'Did *you* call?');
  assert.equal(first.camera.z,1.85);
  assert.deepEqual(S.get(first.scene,line.speech.actor).voice,{voice:'am_puck',pitch:2,speed:1.1});
  assert.ok(line.speech.cues.some(c=>c[0]!=='rest'&&c[1]>0));
  assert.equal(await page.evaluate(()=>JSON.stringify(snapshot('Wave')).includes('Did *you* call?')),false);
  if(!real)assert.equal(await page.evaluate(()=>window.calls),1);
  await click('#undo');assert.ok(!(await state()).scene.layers.some(l=>l.speech));
  await click('#redo');
  await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.speech).id));
  await click('#talk');
  assert.equal(await q('#talkText').inputValue(),line.speech.text);
  await q('#talkZoom').fill('205');await click('#addTalk');await closed();
  const revised=(await state()).scene.layers.find(l=>l.speech);
  assert.equal(revised.asset,line.asset);assert.equal(revised.speech.zoom,2.05);
  assert.deepEqual(revised.speech.cues,line.speech.cues);
  if(!real)assert.equal(await page.evaluate(()=>window.calls),1);
  // Refresh a saved take without changing the script or overwriting the
  // original until the artist confirms the new preview.
  await click('#talk');await click('#regenerateTalk');
  await page.waitForFunction(()=>!$('#previewTalk').disabled,null,{timeout:90000});
  assert.ok(await q('#regenerateTalk').isHidden(),await q('#talkStatus').textContent());
  assert.deepEqual((await state()).scene.layers.find(l=>l.speech),revised);
  await click('#addTalk');await closed();
  const refreshed=(await state()).scene.layers.find(l=>l.speech);
  assert.notEqual(refreshed.asset,revised.asset);assert.equal(refreshed.id,revised.id);
  assert.equal(refreshed.speech.text,revised.speech.text);assert.equal(refreshed.from,revised.from);
  if(!real)assert.equal(await page.evaluate(()=>window.calls),2);
  await click('#undo');assert.deepEqual((await state()).scene.layers.find(l=>l.speech),revised);
  // Save selection keeps the cast, separately from the words in this shot.
  const actor=await page.evaluate(async()=>{
    const who=Scene.get(scene,scene.layers.find(l=>l.speech).speech.actor);
    const asset=await AssetMedia.fromLayer(scene,who);
    const d=await SvgRig.read(asset.source,asset.name);
    return {kind:asset.kind,cast:Scene.get(d.draft,d.actorId).voice,xml:asset.source};
  });
  assert.equal(actor.kind,'actor');assert.equal(actor.cast.voice,'am_puck');
  assert.ok(!actor.xml.includes(line.speech.text));
  const saved=await project();
  assert.ok(saved.length<1000000,'The movie contains only the take and its timing, never the model');
  // Selecting the speaker during a line offers a new line after the active
  // take. The speaker's last cast is already selected.
  await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.speech).speech.actor));
  await click('#talk');await q('#talkLine').selectOption({index:0});
  assert.equal(await q('#talkText').inputValue(),'');
  assert.equal(await q('#talkVoice').inputValue(),'am_puck');
  assert.equal(await q('#talkPitch').inputValue(),'2');
  await q('#talkText').fill('Did *you* call?');
  await click('#addTalk');await closed();
  const next=(await state()).scene.layers.filter(l=>l.speech);
  assert.equal(next.length,2);assert.equal(next[1].from,line.to+1);
  assert.equal(next[1].speech.actor,line.speech.actor);
  await click('#duration');
  const seconds=q('dialog input[type="number"]');
  await seconds.fill('12');await seconds.press('Enter');await closed();
  const extended=await state();
  assert.equal(extended.scene.length,360);
  assert.deepEqual(extended.scene.layers.filter(l=>l.speech),next);
  await page.goto(pathToFileURL(copy).href);
  // A legacy project can be fixed with no synthesizer. The last sound
  // continues past the exact 350 ms block of silence in its saved WAV.
  const legacy=JSON.parse(saved),oldLine=legacy.scene.layers.find(l=>l.speech);
  const pcm=new Float32Array(24000).fill(.25);
  pcm.fill(0,7200,15600);pcm.fill(.002,17640,17880);pcm.fill(-.2,17880);
  oldLine.to=oldLine.from+29;oldLine.speech.text='time <short pause> but';
  oldLine.speech.cues=Array.from({length:30},(_,i)=>i>=9&&i<20?['rest',0]:['closed',60]);
  legacy.media[oldLine.asset]='data:audio/wav;base64,'+Buffer.from(S.speech.wav({samples:pcm,sampleRate:24000})).toString('base64');
  await load(Buffer.from(JSON.stringify(legacy)));
  await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.speech).id));
  const broken=(await state()).scene;
  await click('#talk');await q('#talkEngine').waitFor();
  await page.getByRole('button',{name:'Fix pauses'}).click();
  await page.waitForFunction(()=>$('#previewTalk').textContent==='Stop');
  assert.deepEqual((await state()).scene,broken);
  await click('#addTalk');await closed();
  const fixed=(await state()).scene.layers.find(l=>l.speech);
  assert.equal(fixed.to,oldLine.to);assert.equal(fixed.from,oldLine.from);
  assert.equal(fixed.speech.cues[10][0],'closed');assert.equal(fixed.speech.cues[20][0],'rest');
  await click('#talk');await q('#talkEngine').waitFor();
  assert.ok(await q('#regenerateTalk').isHidden());
  await click('#cancelTalk');await closed();await click('#undo');
  assert.deepEqual((await state()).scene,broken);
  await page.reload();
  await load(saved);
  await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.speech).id));
  await click('#talk');await q('#talkEngine').waitFor();
  assert.ok(await q('#regenerateTalk').isHidden());
  assert.ok(await q('#previewTalk').isEnabled());assert.ok(await q('#talkVoice').isDisabled());
  assert.equal(await q('#talkText').inputValue(),line.speech.text);
  for(const [width,height] of [[320,580],[390,815],[844,390],[1280,800]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>{
      const el=$('#dialog'),r=$('#addTalk').getBoundingClientRect();
      return el.scrollWidth<=el.clientWidth&&r.bottom<=innerHeight&&r.right<=innerWidth;
    }),'Talk fits at '+width+' × '+height);
  }
  await click('#previewTalk');await page.waitForFunction(()=>$('#previewTalk').textContent==='Stop');
  await click('#cancelTalk');await closed();
  await page.evaluate(()=>{
    const l=scene.layers.find(l=>l.speech);
    commit(Scene.apply(scene,[{id:l.id,segment:{action:'cut',frame:l.from+6}}]),l.from+7);
    inspector(l.id);
  });
  await click('#editLine');await q('#talkText').waitFor();
  assert.ok(await q('#talkText').isDisabled());
  assert.equal(await q('#talkScrub').getAttribute('max'),String(line.speech.cues.length-7));
  await q('#talkZoom').fill('130');await click('#addTalk');await closed();
  assert.equal((await state()).scene.layers.find(l=>l.speech).segments.length,2);

  // Start with an ordinary rig. Turn it into an actor on the canvas and
  // verify the marker follows the drawing, including SVG export and reload.
  const drawing=(mouth='')=>({name:'Avatar.svg',mimeType:'image/svg+xml',buffer:Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">'+
    '<g data-part="" aria-label="Face" data-pivot="150 150"><rect x="10" y="10" width="280" height="280" fill="#fad177"/></g>'+
    mouth+'</svg>')});
  const addDrawing=async file=>{
    await page.evaluate(()=>fresh(Scene.blank(60)));
    await q('#file').setInputFiles(file);
    await page.waitForFunction(()=>scene.layers.some(l=>l.svg));
  };
  await addDrawing(drawing());
  assert.equal(await q('#talk').count(),0);
  assert.ok(await q('#setupActor').isVisible());
  await page.mouse.click(...await point('#preview'),{button:'right'});
  await item('Set up actor…').click();
  await page.mouse.move(...await point('#mouthCanvas',.45,.6));await page.mouse.down();
  await page.mouse.move(...await point('#mouthCanvas',.55,.6),{steps:4});await page.mouse.up();
  await q('#mouthCanvas').press('ArrowDown');
  await q('#mouthStyle').selectOption('original');
  // Stretching the solid yellow face used to leave it perfectly still.
  // Observe the pixels in the live setup loop, not just the selected pose.
  assert.equal(await q('#mouthShape').inputValue(),'talk');
  const readMouth=()=>q('#mouthCanvas').evaluate(el=>{
    const data=el.getContext('2d').getImageData(550,380,180,140).data;
    let ink=0;
    for(let i=0;i<data.length;i+=4)if(data[i]<150)ink++;
    return ink;
  });
  await page.waitForFunction(()=>{
    const screen=$('#mouthCanvas'),c=screen.getContext('2d');
    const red=c.getImageData(640,454,1,1).data[0];
    screen.firstRed??=red;
    return Math.abs(red-screen.firstRed)>50;
  });
  await q('#mouthShape').selectOption('closed');
  const atRest=await readMouth();
  await q('#mouthShape').selectOption('open');
  assert.ok(await readMouth()>atRest+300);
  await click('#applyMouth');await q('#talkText').waitFor();
  assert.equal(await q('#talkName').textContent(),'Avatar');
  await click('#cancelTalk');await closed();
  const marker=await page.evaluate(async()=>{
    const face=scene.layers.find(l=>l.lips);
    const item=await AssetMedia.fromLayer(scene,face);
    const reloaded=await SvgRig.read(item.source,'Test');
    const saved=reloaded.draft.layers.find(l=>l.lips);
    return {kind:item.kind,mark:face.lips,again:saved.lips,style:saved.lipStyle};
  });
  assert.equal(marker.kind,'actor');
  assert.equal(marker.style,'original');
  assert.ok(marker.mark[1]>0&&marker.mark[2]>50);
  assert.ok(marker.mark.every((n,i)=>Math.abs(n-marker.again[i])<.001));
  await click('#studio');await item('Adjust mouth…').click();
  await q('#mouthWidth').fill('56');await click('#cancelMouth');await closed();
  assert.deepEqual((await state()).scene.layers.find(l=>l.lips).lips,marker.mark);
  await click('#undo');assert.ok(!(await state()).scene.layers.some(l=>l.lips));
  await click('#redo');

  const samples=Float32Array.from({length:19200},(_,i)=>.4*Math.sin(i*.12));
  const wav={name:'Read.wav',mimeType:'audio/wav',buffer:Buffer.from(S.speech.wav({samples,sampleRate:24000}))};
  const timing=(duration=.8)=>({name:'Read.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
    format:'unit404-performance',version:1,text:'Hello there',duration,segments:[{kind:'word',t0:0,t1:.8,span:[0,1],
      visemes:[{from:0,to:.5,viseme:'open'},{from:.5,to:1,viseme:'closed'}]}]}))});
  const upload=(...files)=>q('#talkFiles').setInputFiles(files);
  const curved='<path aria-label="Smile" d="M126 149Q150 175 174 149" stroke="#441f21" stroke-width="3" fill="none"/>';
  const openMouth='<ellipse id="mouth-open" cx="150" cy="175" rx="24" ry="22" fill="#aa1232"/>';
  const closedMouth=curved.replace('Smile','mouth-closed');
  const mouthChanged=preview=>page.evaluate(preview=>{
    const capture=f=>{
      if(preview){
        const slider=$('#talkScrub');
        slider.value=f;slider.dispatchEvent(new Event('input'));
      }else seek(f);
      const screen=preview?$('#talkCanvas'):canvas;
      return screen.getContext('2d').getImageData(578,320,124,152).data;
    };
    const a=capture(3),b=capture(18);
    let count=0;
    for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])>40)count++;
    return count>300;
  },preview);
  for(const [name,art] of [
    ['separate outline',curved],
    ['one named open pose',openMouth],
    ['one named closed pose',closedMouth],
    ['closed and teeth poses only',closedMouth+openMouth.replace('mouth-open','mouth-teeth')],
    ['idle mouth plus open pose',curved.replace('Smile','mouth')+openMouth]
  ]){
    await addDrawing(drawing(art));
    if(art===curved){
      await click('#setupActor');
      // The transparent gap inside the smile overlaps the solid face.
      await page.mouse.click(...await point('#mouthCanvas',.5,.51));
      await click('#applyMouth');await q('#talkText').waitFor();
      assert.equal((await state()).scene.layers.find(l=>l.lips).name,'Smile');
    }else await click('#talk');
    await upload(timing(),wav);
    await page.waitForFunction(()=>$('#talkText').value==='Hello there');
    assert.ok(await mouthChanged(true),name+' must visibly change while previewing');
    await click('#addTalk');await closed();
    const movie=await project();
    await page.evaluate(()=>fresh(Scene.blank()));
    await load(movie);
    assert.ok(await mouthChanged(false),name+' must move after reopening the saved movie');
  }

  // A timed take drives two separate SVG drawings. The first is the
  // quiet pose. The second starts hidden in the source SVG.
  await addDrawing(drawing('<ellipse id="mouth-closed" cx="150" cy="175" rx="24" ry="5" fill="#102272"/>'+
    '<g id="mouth-open" style="display:none"><ellipse cx="150" cy="175" rx="24" ry="22" fill="#aa1232"/></g>'));
  await page.evaluate(()=>seek(6));
  await page.mouse.click(...await point('#preview'));
  await click('#talk');await q('#talkEngine').waitFor();
  await upload(wav,timing(2));await q('#talkStatus.danger').waitFor();
  assert.match(await q('#talkStatus').textContent(),/matching/);
  await upload(wav);
  await page.waitForFunction(()=>$('#talkVoice').value==='recording');
  assert.ok(await q('#addTalk').isEnabled());
  await upload(timing(),wav);
  await page.waitForFunction(()=>$('#talkText').value==='Hello there');
  await q('#talkZoom').fill('200');await click('#addTalk');await closed();
  const audio=(await state()).scene.layers.find(l=>l.speech);
  assert.equal(audio.from,6);assert.equal(audio.to,29);
  assert.equal(audio.speech.cues[0][0],'open');assert.equal(audio.speech.cues[13][0],'closed');
  // Cut some dead air out of one recording. The waveform dialog, toolbar
  // and keyboard all remove just the piece between the two cuts.
  await click('#advanced');
  const clip='[data-clip="'+audio.id+'"]',grip='[data-grip="'+audio.id+'"]';
  const lines=async()=>(await state()).scene.layers.filter(l=>l.speech);
  assert.equal(await q('#segmentTools #deleteLayer').count(),0);
  assert.ok(await q('aside #deleteLayer').isVisible());
  for(const f of [14,22]){
    await page.evaluate(f=>seek(f),f);
    await click('#cutSegment');
  }
  await click(clip+'[data-from="14"]');
  assert.match(await q('#audioLength').textContent(),/Segment 2 of 3/);
  assert.equal(await q('dialog .foot').getByText('Delete layer').count(),0);
  await q('#audioStart').fill('0.1');
  await q('dialog .foot').getByText('Delete segment').click();await closed();
  const trimmed=await lines();
  assert.deepEqual(trimmed[0].segments,[{from:6,to:13,source:6},{from:22,to:29,source:22}]);
  assert.ok(await q('#deleteSegment').isDisabled());
  await page.keyboard.press('Delete');assert.deepEqual(await lines(),trimmed);
  await click('#undo');assert.equal(await q(clip).count(),3);
  await click('#deleteSegment');assert.deepEqual(await lines(),trimmed);
  await click('#undo');await page.keyboard.press('Backspace');assert.deepEqual(await lines(),trimmed);
  // Even a single sound row has a menu. It acts on that row, regardless
  // of the current selection, and the entire deletion takes one undo.
  await page.evaluate(id=>selectLayer(id),audio.speech.actor);
  await click(grip);await item('Delete layer').click();
  assert.deepEqual(await lines(),[]);assert.equal((await state()).focusLayer,audio.speech.actor);
  await click('#undo');assert.deepEqual(await lines(),trimmed);
  await page.evaluate(id=>{selectLayer(id);seek(22);revealSelection()},audio.id);
  for(let i=0;i<10;i++)await page.keyboard.press('Alt+ArrowRight');
  const moved=await lines();
  assert.deepEqual(moved[0].segments[1],{from:32,to:39,source:22});
  await click('#duration');
  assert.match(await q('dialog p').textContent(),/1\.33 s/);
  await seconds.fill('1');await seconds.press('Enter');
  assert.ok(await seconds.isVisible());assert.equal((await state()).scene.length,60);
  await seconds.fill('3');await seconds.press('Enter');await closed();
  assert.equal((await state()).scene.length,90);assert.equal((await state()).frame,32);
  assert.deepEqual(await lines(),moved);
  await click('#advanced');
  const frames=[2,12,18,34,46];
  const preview=await page.evaluate(frames=>frames.map(f=>{
    seek(f);
    const {x,y,z}=Art.view(canvas),p=Scene.pose(scene,scene.layers.find(l=>l.lips==='closed'),f);
    const sample=[Math.floor(x+p.x*z),Math.floor(y+p.y*z)];
    const rgb=[...canvas.getContext('2d').getImageData(...sample,1,1).data].slice(0,3);
    return {z,sample,rgb};
  }),frames);
  assert.deepEqual(preview.map(p=>p.z),[1,2,1,2,1]);
  assert.ok(preview[1].rgb[0]>150&&preview[3].rgb[0]<40,'Only the speaking drawing is visible');
  // Hit-testing a speaking drawing must undo the camera transform.
  await page.evaluate(()=>seek(12));
  await page.mouse.click(...await point('#preview',preview[1].sample[0]/1280,preview[1].sample[1]/720),{button:'right'});
  await item('Talk').click();await q('#talkText').waitFor();
  assert.equal(await q('#talkText').inputValue(),'Hello there');
  await click('#cancelTalk');await closed();
  const savedTake=await project();
  await page.reload();await load(savedTake);
  // Reopening remaps the local media IDs.
  const [reopened]=await lines();
  assert.deepEqual(reopened,{...moved[0],asset:reopened.asset});
  assert.equal(await page.evaluate(id=>files.get(id),reopened.asset),JSON.parse(savedTake).media[moved[0].asset]);
  const downloading=page.waitForEvent('download',{timeout:30000});
  await click('#export');await item('Video · WebM').click();
  const raw=await readFile(await (await downloading).path());
  const decoded=await page.evaluate(async({data,preview,frames})=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const sound=await new AudioContext({sampleRate:48000}).decodeAudioData(bytes.buffer.slice(0));
    const video=document.createElement('video'),target=document.createElement('canvas');
    target.width=1280;target.height=720;
    const c=target.getContext('2d'),values=[];
    const waitFor=name=>new Promise((resolve,reject)=>{video['on'+name]=resolve;video.onerror=()=>reject(Error(video.error.message))});
    const ready=waitFor('loadeddata');
    video.muted=true;video.src=URL.createObjectURL(new Blob([bytes],{type:'video/webm'}));
    try{
      await ready;
      for(const [i,f] of frames.entries()){
        const seek=waitFor('seeked');video.currentTime=(f+.25)/30;await seek;c.drawImage(video,0,0);
        const rgb=[...c.getImageData(...preview[i].sample,1,1).data].slice(0,3);
        const level=Math.max(...sound.getChannelData(0).subarray(f*1600,(f+1)*1600));
        values.push({rgb,level});
      }
      return values;
    }finally{URL.revokeObjectURL(video.src)}
  },{data:raw.toString('base64'),frames,preview});
  for(const [i,{rgb,level}] of decoded.entries()){
    assert.ok(rgb.every((v,k)=>Math.abs(v-preview[i].rgb[k])<15),'Mouth and zoom in WebM frame '+frames[i]);
    assert.ok(i===1||i===3?level>.2:level<.01,'Audio in WebM frame '+frames[i]);
  }
  // Another copy of the same SVG can speak independently at the same time.
  await page.evaluate(()=>seek(12));
  await q('#file').setInputFiles(drawing('<ellipse id="mouth" cx="150" cy="175" rx="20" ry="12" fill="#662244"/>'));
  await click('#placementWarning .accent');
  await page.waitForFunction(()=>scene.layers.some(l=>l.lips==='single'));
  await click('#talk');await q('#talkEngine').waitFor();await upload(wav);
  await page.waitForFunction(()=>$('#talkVoice').value==='recording');
  await q('#talkZoom').fill('145');await click('#addTalk');await closed();
  const both=await page.evaluate(()=>{
    const lines=scene.layers.filter(l=>l.speech);
    const a=scene.layers.find(l=>l.lips==='open'),b=scene.layers.find(l=>l.lips==='single');
    const {poses,camera}=LipArt.performance(scene,12,assets);
    return {speakers:lines.map(l=>l.speech.actor),a:poses.get(a.id)!==false,b:poses.get(b.id)[0],z:camera.z};
  });
  assert.equal(new Set(both.speakers).size,2);assert.ok(both.a);
  assert.equal(both.b,'open');assert.equal(both.z,1.45);
  const conversation=await lines();
  await click('#advanced');
  await q('#chat textarea').fill('Make the video 2 seconds long');
  await q('#chat textarea').press('Enter');await page.waitForFunction(()=>duration===60);
  assert.deepEqual(await lines(),conversation);
  await page.evaluate(id=>selectLayer(id),audio.id);
  await page.setViewportSize({width:1150,height:650});
  await click('aside #deleteLayer');
  assert.deepEqual(await lines(),conversation.slice(1));
  await click('#undo');assert.deepEqual(await lines(),conversation);
  await page.evaluate(id=>selectLayer(id),audio.id);
  await page.keyboard.press('Shift+Delete');
  assert.deepEqual(await lines(),conversation.slice(1));
  await click('#undo');assert.deepEqual(await lines(),conversation);
  await page.setViewportSize({width:1280,height:800});
  await click('#advanced');
  await click('#newProject');await item('Talking Bear · voice demo').click();
  await page.waitForFunction(()=>scene.name==='Talking Bear');
  // Exercise the packaged movie itself. It must show an open vowel, a
  // shut mouth during M/B, and the bear's smile in the pause. Head and
  // star movement alone cannot make the tongue appear.
  const demo=await page.evaluate(()=>{
    const line=scene.layers.find(l=>l.speech),who=Scene.get(scene,line.speech.actor);
    const mouths=Scene.speech.mouths(scene,who);
    const poses=mouths.map(m=>m.lips).sort();
    const spoken=[...new Set(line.speech.cues.map(c=>c[0]))].sort();
    const samples=spoken.map(shape=>{
      const f=line.from+line.speech.cues.findIndex(c=>c[0]===shape);
      const {poses}=LipArt.performance(scene,f,assets);
      return mouths.filter(m=>poses.get(m.id)!==false).map(m=>m.lips);
    });
    return {poses,spoken,samples};
  });
  assert.deepEqual(demo.poses,['closed','fv','mid','open','rest','round','teeth','wide']);
  assert.deepEqual(demo.spoken,demo.poses);
  assert.deepEqual(demo.samples,demo.spoken.map(s=>[s]));
  const watchBear=async selector=>{
    for(const open of [true,false])await page.waitForFunction(({selector,open})=>{
      const line=scene.layers.find(l=>l.speech);
      const i=selector==='#preview'?frame-line.from:+$('#talkScrub').value;
      const shape=line.speech.cues[i]?.[0];
      if(!(open?['open','wide']:['closed','rest']).includes(shape))return false;
      const d=$(selector).getContext('2d').getImageData(588,435,104,64).data;
      let pink=0;
      for(let i=0;i<d.length;i+=4)
        if(d[i]>245&&d[i+1]>120&&d[i+1]<155&&d[i+2]>d[i+1])pink++;
      return open?pink>400:pink<20;
    },{selector,open});
  };
  await click('#talk');await q('#talkEngine').waitFor();
  assert.match(await q('#talkText').inputValue(),/sandwiches/);
  assert.ok(await q('#previewTalk').isEnabled());
  await click('#previewTalk');await watchBear('#talkCanvas');
  await click('#cancelTalk');await closed();
  await click('#play');await watchBear('#preview');await click('#play');

  // Bear & Moon uses the original canvas illustration. Hold the head still
  // so only the mouth can change between the three samples.
  await click('#newProject');await item('Bear & Moon demo').click();
  const changes=await page.evaluate(()=>{
    const screen=document.createElement('canvas');screen.width=1280;screen.height=720;
    const paint=shape=>{
      Art.draw(screen,scene,90,assets,false,1280,{take:{actor:'bear',cue:[shape,90],zoom:1.9}});
      return screen.getContext('2d').getImageData(530,360,220,200).data;
    };
    const rest=paint('rest');
    return ['closed','wide'].map(shape=>{
      const data=paint(shape);
      let count=0;
      for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-rest[i])>55)count++;
      return count;
    });
  });
  assert.ok(changes[0]>200&&changes[1]>1500,'Pressed lips and a wide vowel must differ from the idle smile');
  assert.deepEqual(errors,[]);
  console.log('Actor setup, voice casting, both Bear drawings, dialogue cuts, offline reuse, imported timings and decoded WebM lips and audio passed.');
}finally{
  await browser.close();
  await rm(dir,{recursive:true,force:true});
}
