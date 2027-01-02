// Network-free Talk regression. Intercept the entire local origin and use
// different short PCM patterns for the audition and generated takes.
import assert from 'node:assert/strict';
import {readFile,copyFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';
import S from '../src/scene.js';

const dir=await mkdtemp(join(tmpdir(),'mooncut-sound-ui-')),file=join(dir,'MoonCut.html');
await copyFile(new URL('../MoonCut.html',import.meta.url),file);
const html=await readFile(file),url='http://127.0.0.1:4318/';
const voices=[
  {id:'voice_vc_test_one',description:'Radio host, a gentle bass voice.'},
  {id:'voice_vc_test_two',description:'Unit Seven, a mining robot. Read <voice> as plain text.'}
];
const text='The bear is flying it.',direction='Dry, then amazed & amused.',voice=voices[1].id;
const profile={voice,voiceName:'002 · Unit Seven',direction};
const clip=second=>{
  const samples=new Float32Array(36000);
  for(let i=0;i<samples.length;i++)if(second?i>18000:i<18000)samples[i]=Math.sin(i*.1)*.3;
  return Buffer.from(S.speech.wav({samples,sampleRate:24000}));
};
const events=[],errors=[],browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  const q=s=>page.locator(s),click=s=>q(s).click(),fill=(s,v)=>q(s).fill(v);
  const seen=()=>events.map(e=>e.action);
  const idle=()=>q('.talkLayout:not([aria-busy])').waitFor();
  const closed=()=>q('#dialog').waitFor({state:'hidden'});
  const bear=async()=>{
    await click('#newProject');await q('#menu').getByText('Wave goodbye · rig demo',{exact:true}).click();
    await click('#talk');
  };
  const download=async action=>{
    const saving=page.waitForEvent('download');
    await action();
    return readFile(await (await saving).path());
  };
  let failure='',pending,finish,config={codexSound:true};
  await page.route(/^https?:/,async route=>{
    const req=route.request();
    if(req.url()===url)return route.fulfill({contentType:'text/html',body:html});
    if(req.url()===url+'config')return route.fulfill({json:config});
    if(req.url()!==url+'sound')return route.abort();
    const data=req.postDataJSON();
    events.push(data);
    if(pending)await pending;
    if(failure)return route.fulfill({status:502,json:{error:failure}});
    if(data.action==='voices')return route.fulfill({json:{voices}});
    return route.fulfill({contentType:'audio/wav',body:clip(seen().filter(a=>a==='speak').length===2)}).catch(()=>{});
  });
  await page.goto(url);
  // No local voice pack is installed.
  await bear();await q('#talkEngine').waitFor();
  assert.deepEqual(seen(),[]);
  await q('#talkProvider').selectOption('sound');await q('#soundSearch').waitFor();
  assert.deepEqual(seen(),['voices']);
  assert.ok(await q('#talkTips').isHidden()&&await q('#talkDelivery').isHidden());
  await fill('#soundSearch','nothing matches');
  assert.ok(await q('#soundSample').isDisabled()&&await q('#previewTalk').isDisabled());
  await fill('#soundSearch','mining seven');
  assert.equal(await q('#soundVoice').inputValue(),voice);
  assert.ok((await q('#soundDescription').textContent()).includes('<voice>'));
  assert.equal(await q('#soundDescription voice').count(),0);
  await click('#soundSample');await page.waitForFunction(()=>$('#soundSample').textContent==='Stop');await click('#soundSample');
  assert.equal(await q('#previewTalk').textContent(),'Generate');
  assert.deepEqual(events[1],{action:'sample',voice});
  await fill('#talkText',text);await fill('#soundDirection',direction);
  await fill('#soundSeconds','59');assert.ok(await q('#previewTalk').isDisabled());
  await fill('#soundSeconds','1.5');
  assert.ok(await q('#addTalk').isDisabled());assert.equal(await q('#previewTalk').textContent(),'Generate');
  await click('#saveVoicePreset');await fill('#presetName','Dry robot');await click('#storePreset');
  await click('#talkPreset');
  const preset=await download(()=>click('#exportVoicePreset'));
  assert.deepEqual(JSON.parse(preset),{format:'mooncut-voice-preset',version:1,name:'Dry robot',...profile});
  await q('#talkProvider').selectOption('kokoro');
  await click('#talkPreset');await click('.presetRow button:first-child');
  assert.equal(await q('#talkProvider').inputValue(),'sound');assert.equal(await q('#soundDirection').inputValue(),direction);
  assert.equal(await q('#talkText').inputValue(),text);
  await fill('#soundSeconds','1.5');
  const before=await page.evaluate(()=>scene);
  await click('#previewTalk');await idle();
  assert.deepEqual(events[2],{action:'speak',voice,text,direction,seconds:1.5});
  assert.deepEqual(await page.evaluate(()=>scene),before);
  await fill('#talkScrub','5');await fill('#talkZoom','145');
  await fill('#soundDirection','A different direction.');
  assert.ok(await q('#addTalk').isDisabled());
  await fill('#soundDirection',direction);
  assert.ok(await q('#addTalk').isEnabled());
  await click('#regenerateTalk');await idle();
  assert.equal(await q('#soundTakes option').count(),2);
  await q('#soundTakes').selectOption({label:'Take 1'});await idle();
  await fill('#talkScrub','2');
  assert.deepEqual(seen(),['voices','sample','speak','speak']);
  // Errors leave the selected take intact and are never retried implicitly.
  failure='Sound blocked this clip.';
  await click('#regenerateTalk');await idle();
  assert.equal(await q('#talkStatus').textContent(),failure);
  failure='';
  assert.ok(await q('#addTalk').isEnabled());assert.equal(await q('#soundTakes').inputValue(),'Take 1');
  await page.setViewportSize({width:390,height:800});
  assert.ok(await page.evaluate(()=>dialog.scrollWidth===dialog.clientWidth));
  await page.setViewportSize({width:1280,height:800});
  await click('#addTalk');await closed();
  const result=await page.evaluate(async()=>{
    const line=scene.layers.find(l=>l.speech),who=Scene.get(scene,line.speech.actor);
    const asset=await AssetMedia.fromLayer(scene,who);
    const rig=await SvgRig.read(asset.source,asset.name);
    return {line,profile:who.voice,rig:Scene.get(rig.draft,rig.actorId).voice,source:asset.source,
      director:JSON.stringify(snapshot('Move the bear'))};
  });
  const speech=result.line.speech;
  assert.deepEqual(result.profile,profile);assert.deepEqual(result.rig,profile);
  assert.equal(speech.zoom,1.45);assert.equal(speech.seconds,1.5);
  assert.equal(speech.cues.length,45);assert.notEqual(speech.cues[4][0],'rest');assert.equal(speech.cues[40][0],'rest');
  assert.ok(!result.source.includes(text));
  for(const secret of [text,direction,voice,'data:audio/'])assert.ok(!result.director.includes(secret));
  const project=await download(()=>exportProject(page));
  assert.ok(project.includes('data:audio/wav;base64,'));
  const requests=events.length;
  await click('#talk');await click('#previewTalk');await idle();
  await fill('#talkZoom','180');await click('#addTalk');await closed();
  assert.equal(await page.evaluate(()=>scene.layers.find(l=>l.speech).asset),result.line.asset);
  assert.equal(events.length,requests);
  await click('#talk');await q('#talkLine').selectOption({index:0});
  assert.equal(await q('#talkText').inputValue(),'');assert.equal(await q('#soundDirection').inputValue(),direction);
  assert.equal(await q('#soundSeconds').inputValue(),'');
  // Closing a pending generate operation may never insert a clip later.
  pending=new Promise(resolve=>{finish=resolve});
  await fill('#talkText','One more line.');await click('#previewTalk');
  await q('.talkLayout[aria-busy=true]').waitFor();
  await click('#cancelTalk');await closed();finish();pending=null;
  assert.equal(await page.evaluate(()=>scene.layers.filter(l=>l.speech).length),1);

  // Reopen a saved take both as a portable file and on a server without Codex.
  config={codexSound:false,codexStatus:'missing',model:''};
  const sent=events.length;
  for(const address of [pathToFileURL(file).href,url]){
    await page.goto(address);
    await q('#load').setInputFiles({name:'Sound.mooncut',mimeType:'application/json',buffer:project});
    await page.waitForFunction(()=>scene.layers.some(l=>l.speech));
    await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.speech).id));
    await click('#talk');
    assert.equal(await q('#talkProvider').inputValue(),'sound');
    assert.equal(await q('#talkText').inputValue(),text);assert.equal(await q('#soundDirection').inputValue(),direction);
    assert.ok(await q('#regenerateTalk').isHidden());assert.ok(await q('#soundSample').isDisabled());
    if(address===url)assert.match(await q('#soundNotice').innerText(),/Saved lines play offline/);
    await click('#previewTalk');await idle();await fill('#talkScrub','38');await fill('#talkZoom','200');
    await click('#addTalk');await closed();
    assert.deepEqual(await page.evaluate(()=>scene.layers.find(l=>l.speech).speech),{...speech,zoom:2});
  }
  assert.equal(events.length,sent);assert.deepEqual(errors,[]);
  console.log('Sound stock voice search, audition, presets, take comparison, lips, cancellation, actor and offline movie round trip passed.');
}finally{
  await browser.close();await rm(dir,{recursive:true,force:true});
}
