// Voice presets belong to the browser, independently of the actor, movie
// and installed models. Run against a clean copy with no pack or network.
import assert from 'node:assert/strict';
import {copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const dir=await mkdtemp(join(tmpdir(),'mooncut-presets-')),html=join(dir,'MoonCut.html');
await copyFile(new URL('../MoonCut.html',import.meta.url),html);
const browser=await chromium.launch(),errors=[];
async function editor(options={},context){
  context??=await browser.newContext(options);
  const page=await context.newPage();
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(html).href);
  return page;
}
async function voices(page){
  await page.evaluate(()=>{
    window.takes=[];
    VoicePack.voices=async()=>['af_heart','am_puck','am_echo'];
    VoicePack.speak=async(text,settings)=>{
      takes.push({text,...settings});
      return {sampleRate:24000,toks:[{w:text,buf:new Float32Array(12000).fill(.2),vis:[{a:0,b:1,v:'open'}]}]};
    };
  });
}
async function bear(page){
  await page.locator('#newProject').click();
  await page.locator('#menu').getByText('Wave goodbye · rig demo',{exact:true}).click();
  await page.locator('#talk').click();
  await page.waitForFunction(()=>!$('#talkPreset').disabled);
}
const state=p=>p.evaluate(()=>({scene,undo:undoStack.length,media:files.size}));
const settings=p=>p.evaluate(()=>[$('#talkVoice').value,+$('#talkSpeed').value,+$('#talkPitch').value,
  $('#talkText').value,+$('#talkZoom').value]);
const current=p=>p.locator('#presetCurrent').textContent();
const open=p=>p.locator('#talkPreset').click();
const apply=(p,name)=>p.locator('.presetRow strong').getByText(name,{exact:true}).click();
async function save(p,name,submit='Save preset'){
  await p.locator('#saveVoicePreset').click();
  await p.locator('#presetName').fill(name);
  assert.equal(await p.locator('#storePreset').textContent(),submit);
  await p.locator('#presetName').press('Enter');
  await p.locator('#presetForm').waitFor({state:'hidden'});
}
async function load(p,buffer){
  await open(p);
  const chooser=p.waitForEvent('filechooser');
  await p.locator('#importVoicePreset').click();
  await (await chooser).setFiles({name:'Night.voice.json',mimeType:'application/json',buffer});
  await p.locator('#presetMenu').waitFor({state:'hidden'});
}
async function download(p){
  await open(p);
  const result=p.waitForEvent('download');
  await p.locator('#exportVoicePreset').click();
  const file=await result;
  assert.ok(file.suggestedFilename().endsWith('.voice.json'));
  return readFile(await file.path());
}
try{
  const p=await editor(),q=s=>p.locator(s),click=s=>q(s).click();
  await voices(p);await bear(p);
  const before=await state(p);
  await click('#saveVoicePreset');
  await q('#presetName').fill('  ');assert.ok(await q('#storePreset').isDisabled());
  await p.keyboard.press('Escape');
  assert.ok(await q('#presetForm').isHidden()&&await q('#talkText').isVisible());
  await q('#talkVoice').selectOption('am_puck');
  await q('#talkSpeed').fill('110');await q('#talkPitch').fill('2');
  await q('#talkZoom').fill('185');
  await save(p,'  Night host  ');
  assert.equal(await current(p),'Night host');
  await q('#talkText').fill('Stand by.');
  const data=await download(p);
  const config={format:'mooncut-voice-preset',version:1,name:'Night host',voice:'am_puck',speed:1.1,pitch:2};
  assert.deepEqual(JSON.parse(data),config);
  assert.deepEqual(await state(p),before);
  await q('#talkPitch').fill('-2');assert.equal(await current(p),'Custom');
  await save(p,'Warm');
  await q('#talkVoice').selectOption('af_heart');await q('#talkZoom').fill('145');
  await q('#talkPreset').press('ArrowDown');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
  assert.deepEqual(await settings(p),['am_puck',110,2,'Stand by.',145]);
  assert.equal(await current(p),'Night host');
  await click('#previewTalk');await p.waitForFunction(()=>!$('#talkScrub').disabled);
  await open(p);await apply(p,'Night host');
  assert.ok(await q('#talkScrub').isEnabled(),'Using the same recipe keeps its preview');
  await open(p);await apply(p,'Warm');
  assert.ok(await q('#talkScrub').isDisabled(),'Changing the voice invalidates the old preview');
  assert.deepEqual(await state(p),before);
  await click('#addTalk');await q('#dialog').waitFor({state:'hidden'});
  assert.deepEqual(await p.evaluate(()=>takes),[2,-2].map(pitch=>({voice:'am_puck',speed:1.1,pitch,text:'Stand by.'})));
  const after=await state(p),line=after.scene.layers.find(l=>l.speech);
  assert.equal(line.speech.pitch,-2);assert.equal(line.speech.zoom,1.45);
  assert.equal(after.undo,before.undo+1);
  assert.ok(!JSON.stringify(after.scene).includes('Warm'));
  assert.ok(await p.evaluate(()=>!JSON.stringify(snapshot('test')).includes('Night host')));
  await click('#talk');await open(p);await apply(p,'Night host');await click('#cancelTalk');
  assert.deepEqual(await state(p),after,'Cancelling leaves the saved take alone');
  await p.evaluate(id=>commit(Scene.apply(scene,[{id,segment:{action:'cut',frame:frame+3}}])),line.id);
  await click('#talk');assert.ok(await q('#talkPreset').isDisabled());await click('#cancelTalk');

  // Reopen a different project, use the same recipe on a second actor,
  // remove it, then verify that removing never resets the voice controls.
  await p.reload();await voices(p);
  await click('#attach');await q('#menu').getByText('Actors…',{exact:true}).click();
  await p.getByRole('button',{name:'Add Unit 404 to the scene',exact:true}).click();
  await q('dialog[open] .assetLayout:not([aria-busy])').waitFor();await click('#doneAssets');
  await click('#talk');await open(p);await apply(p,'Night host');
  assert.deepEqual(await settings(p),['am_puck',110,2,'',100]);
  const other=await state(p);
  await open(p);await click('[aria-label="Remove Night host"]');
  assert.equal(await q('.presetRow').count(),1);
  assert.deepEqual(await settings(p),['am_puck',110,2,'',100]);
  await click('.undoPreset');assert.equal(await current(p),'Night host');
  await click('[aria-label="Remove Night host"]');await p.keyboard.press('Escape');
  assert.equal(await current(p),'Custom');
  assert.deepEqual(await state(p),other);
  await p.reload();await voices(p);await bear(p);await open(p);
  assert.deepEqual(await q('.presetRow strong').allTextContents(),['Warm']);
  const otherTab=await editor({},p.context());
  await voices(otherTab);await bear(otherTab);await save(otherTab,'Other tab');
  await q('[aria-label="Remove Other tab"]').waitFor();
  await click('[aria-label="Remove Other tab"]');
  await otherTab.waitForFunction(()=>$('#presetCurrent').textContent==='Custom');
  await otherTab.close();

  // Transfer the small file into another browser profile. Store conflicts
  // separately. Invalid voice files never replace the current recipe.
  const phone=await editor({viewport:{width:390,height:815},isMobile:true,hasTouch:true});
  await voices(phone);await bear(phone);
  await phone.locator('#talkText').fill('Something else.');await phone.locator('#talkZoom').fill('200');
  await load(phone,data);await load(phone,data);
  assert.deepEqual(await settings(phone),['am_puck',110,2,'Something else.',200]);
  const json=obj=>Buffer.from(JSON.stringify(obj));
  await load(phone,json({...config,pitch:3}));await load(phone,json({...config,pitch:3}));
  assert.equal(await current(phone),'Night host (2)');
  await load(phone,json({...config,pitch:-3,name:'<b>New announcer</b>'}));
  await phone.locator('#talkPreset').tap();
  assert.equal(await phone.locator('.presetRow').count(),3);
  assert.equal(await phone.locator('.presetRow b').count(),0);
  await phone.locator('.presetRow strong').last().tap();
  assert.deepEqual(JSON.parse(await download(phone)),config);
  const original=await settings(phone);
  for(const bad of [Buffer.from('{'),Buffer.alloc(5000),...[
    {version:9},{format:'wrong'},{voice:'recording'},{name:'  '},{pitch:13},{speed:.811}
  ].map(values=>json({...config,...values}))]){
    await load(phone,bad);
    assert.ok(await phone.locator('#presetNotice.danger').isVisible());
    assert.deepEqual(await settings(phone),original);
  }
  await phone.locator('#talkPitch').fill('-3');await save(phone,'Night host','Replace preset');
  await open(phone);
  assert.equal(await phone.locator('.presetRow').count(),3);
  for(const [width,height] of [[320,580],[390,815],[844,390],[1280,800]]){
    await phone.setViewportSize({width,height});
    await phone.waitForFunction(()=>{
      const r=$('#presetMenu').getBoundingClientRect(),foot=$('.talkFoot').getBoundingClientRect();
      return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=foot.top&&
        $('#dialog').scrollWidth<=$('#dialog').clientWidth;
    });
    if(process.env.MOONCUT_TEST_SHOTS)
      await phone.screenshot({path:join(process.env.MOONCUT_TEST_SHOTS,'preset-'+width+'.png')});
  }
  await phone.keyboard.press('Escape');
  assert.equal(JSON.parse(await download(phone)).pitch,-3);

  // A preset never bundles a voice model or silently substitutes a voice.
  const offline=await editor();
  await bear(offline);await load(offline,data);
  assert.ok(await offline.locator('#saveVoicePreset').isDisabled());
  assert.match(await offline.locator('#presetNotice').textContent(),/Puck/);
  await open(offline);assert.ok(await offline.locator('.presetRow button').first().isDisabled());
  await offline.reload();await voices(offline);await bear(offline);await open(offline);
  await apply(offline,'Night host');assert.deepEqual(await settings(offline),['am_puck',110,2,'',100]);
  // If the browser denies persistence the user can still keep the file.
  const blocked=await editor();
  await blocked.evaluate(()=>{Object.defineProperty(window,'localStorage',{get(){throw Error('Storage disabled')}})});
  await voices(blocked);await bear(blocked);await load(blocked,data);
  assert.match(await blocked.locator('#presetNotice').textContent(),/Save voice file/);
  assert.deepEqual(JSON.parse(await download(blocked)),config);
  await blocked.locator('#cancelTalk').click();await blocked.locator('#talk').click();
  await open(blocked);await apply(blocked,'Night host');
  assert.deepEqual(await settings(blocked),['am_puck',110,2,'',100]);
  assert.deepEqual(errors,[]);
  console.log('Preset creation, switching, recording, removal, keyboard, touch, reload, portability and missing voices passed.');
}finally{
  await browser.close();
  await rm(dir,{recursive:true,force:true});
}
