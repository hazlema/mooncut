// Run the built editor. No generation, speech or network services are used.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const browser=await chromium.launch(),errors=[],requests=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const url='http://127.0.0.1:4318/';
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  await page.route(/^https?:/,r=>r.abort());
  await page.route(url,r=>r.fulfill({path:fileURLToPath(new URL('../Mooncut.html',import.meta.url)),contentType:'text/html'}));
  await page.route(url+'config',r=>r.fulfill({json:{model:'Codex'}}));
  const shift=req=>({edits:[{id:req.scene.layers[1].id,set:{x:req.scene.layers[1].x+15}}]});
  let respond=shift;
  await page.route(url+'direct',async route=>{
    const req=route.request().postDataJSON();requests.push(req);
    const reply=await respond(req);
    if(reply)await route.fulfill({json:reply});
    else await route.abort();
  });
  const q=s=>page.locator(s),click=s=>q(s).click(),panel=q('#commandPanel'),box=q('#chat textarea');
  const settle=()=>page.waitForFunction(()=>!busy);
  const open=async()=>{
    await page.goto(url);
    await page.waitForFunction(()=>mode==='server'&&!busy);
    await click('#advanced');
    await page.evaluate(()=>{
      const movie=Movie.create();
      movie.scenes=[0,1,2].map(i=>{
        const project=Scene.blank(90+i*30);
        project.name='Shot '+(i+1);
        project.layers.push(Scene.layer('star'+i,'star','Comet',project.length,{x:100+i*100}));
        return {scene:Scene.apply(project,[{id:'star'+i,segment:{action:'cut',frame:20+i}}]),frame:40+i,folded:[]};
      });
      movie.active=1;movie.transitions=[null,{type:'static',length:4,volume:.2}];
      Scenes.load(movie);selectLayer('star1');
      seek(7);$('#region').click();seek(13);$('#region').click();seek(41);setZoom(2);
      conversation.push({role:'user',text:'A previous chat in shot two'});
    });
    await box.fill('Keep my unsent draft');
  };
  const state=()=>page.evaluate(()=>({
    data:Movie.encode(Scenes.project(),files),focusLayer,region:Region.selected(duration),zoom:$('#zoom').value,
    draft:promptBox.value,undo:undoStack.length,redo:redoStack.length,conversation
  }));
  const show=async name=>{
    await click('#quickCommands');
    await panel.locator('.commandItem').filter({hasText:name}).click();
  };
  const positions=()=>page.evaluate(()=>Scenes.project().scenes.map(e=>e.scene.layers[1].x));
  const run=async()=>{await click('#runCommand');await settle()};
  const newCommand=async(name,text)=>{
    await click('#quickCommands');await click('#newCommand');
    assert.equal(await q('#commandStep0').inputValue(),await box.inputValue());
    await q('#commandName').fill(name);await q('#commandStep0').fill(text);
  };
  await open();
  const before=await state();
  await show('Smooth & enhance');
  assert.equal(await q('#runCommand').innerText(),'Run on 3 scenes');
  assert.match(await q('#commandNote').innerText(),/3 requests/);
  assert.equal(requests.length,0);
  await run();
  assert.deepEqual(requests.map(r=>r.scene.name),['Shot 1','Shot 2','Shot 3']);
  assert.deepEqual(requests.map(r=>r.frame),[40,41,42]);
  for(const req of requests){
    assert.match(req.direction,/smooth and enhance this scene/i);
    assert.equal(req.allowRetime,false);assert.equal(req.selected,null);
    assert.ok(!('region' in req)&&!('selectedSegment' in req));
    assert.deepEqual(req.conversation,[]);
  }
  const after=await state();
  assert.deepEqual(await positions(),[115,215,315]);
  assert.deepEqual(after.data.transitions,before.data.transitions);
  for(const k of ['focusLayer','region','zoom','draft','conversation'])assert.deepEqual(after[k],before[k]);
  assert.equal(after.data.active,1);assert.equal(after.undo,1);
  await click('#undo');assert.deepEqual((await state()).data,before.data);
  await click('#redo');assert.deepEqual((await state()).data,after.data);
  await page.evaluate(()=>Scenes.change(m=>m.active=0));
  await click('#undo');assert.deepEqual(await positions(),[100,200,300]);
  await click('#redo');assert.deepEqual(await positions(),[115,215,315]);
  await page.evaluate(()=>Scenes.change(m=>m.active=1));
  assert.equal(await box.inputValue(),before.draft);

  // A later edit in a different scene must survive. Wait for that edit
  // to be undone instead of silently rolling back only part of the batch.
  await page.evaluate(()=>{
    Scenes.change(m=>m.active=0);
    commit(Scene.apply(scene,[{id:'star0',set:{x:460}}]));
    Scenes.change(m=>m.active=1);
  });
  await click('#undo');assert.deepEqual(await positions(),[460,215,315]);
  await page.evaluate(()=>Scenes.change(m=>m.active=0));
  await click('#undo');await click('#undo');assert.deepEqual(await positions(),[100,200,300]);
  await click('#redo');assert.deepEqual(await positions(),[115,215,315]);
  await page.evaluate(()=>Scenes.change(m=>m.active=1));

  // A failure on the second shot must leave the first one unmodified.
  const safe=await state();
  requests.length=0;
  respond=req=>requests.length===2?{edits:[{id:'nonexistent',remove:true}]}:shift(req);
  await show('Smooth & enhance');await run();
  assert.match(await q('dialog').innerText(),/Scene 2 of 3/);
  assert.equal(requests.length,2);assert.deepEqual(await state(),safe);
  await q('dialog .foot button').click();

  // Cancel a live second request. A late response can't overwrite anything.
  requests.length=0;
  let release,started;
  const pending=new Promise(resolve=>started=resolve);
  respond=req=>requests.length===2?new Promise(resolve=>{release=resolve;started()}):shift(req);
  await show('Smooth & enhance');await click('#runCommand');
  await q('#commandProgress strong').getByText('Scene 2 of 3').waitFor();
  await pending;
  await q('dialog .foot button').click();await settle();
  release(null);assert.equal(requests.length,2);
  assert.deepEqual(await state(),safe);
  assert.ok(await q('#openScenes').isEnabled());

  // Simulate an asynchronous edit finishing while the director is busy.
  requests.length=0;
  respond=async req=>{
    if(requests.length===2)await page.evaluate(()=>commit(Scene.apply(scene,[{id:'star1',set:{x:504}}])));
    return shift(req);
  };
  await show('Smooth & enhance');await run();
  assert.match(await q('dialog').innerText(),/movie changed/);
  assert.deepEqual(await positions(),[115,504,315]);
  assert.equal(requests.length,2);await q('dialog .foot button').click();
  await click('#undo');assert.deepEqual(await positions(),[115,215,315]);

  requests.length=0;respond=shift;
  await newCommand('Follow the comet','Make %segment% drift at frame %frame%');
  await click('#saveCommand');
  assert.match(await q('#commandPreview').innerText(),/@Comet \(frames 21–119\) drift at frame 41/);
  await run();
  assert.equal(requests.length,1);
  assert.equal(requests[0].selected,'star1');
  assert.deepEqual(requests[0].region,{from:21,to:119,frameCount:99});
  assert.deepEqual(requests[0].selectedSegment,{from:21,to:119,source:21});
  assert.deepEqual(await positions(),[115,230,315]);
  assert.equal(await box.inputValue(),before.draft);
  await click('#undo');

  // Steps use the preceding result and each scene's own segment boundaries.
  await show('Follow the comet');await click('#editCommand');
  await click('.commandScope button:last-child');await click('#addCommandStep');
  await q('#commandStep1').fill('Lift');await panel.getByText('%layer%',{exact:true}).click();
  assert.equal(await q('#commandStep1').inputValue(),'Lift %layer%');
  await click('#saveCommand');assert.match(await q('#commandNote').innerText(),/6 requests/);
  assert.equal(await q('#commandPreviewScene').inputValue(),'1');
  await q('#commandPreviewScene').selectOption('2');
  assert.match(await q('#commandPreview').innerText(),/frames 22–149/);
  assert.equal((await state()).data.active,1);
  requests.length=0;await run();
  assert.deepEqual(requests.map(r=>r.scene.layers[1].x),[115,130,215,230,315,330]);
  assert.deepEqual(requests.map(r=>r.selected),['star0','star0','star1','star1','star2','star2']);
  assert.deepEqual(requests.map(r=>r.conversation.length),[0,2,0,2,0,2]);
  assert.match(requests[0].direction,/20–89/);assert.match(requests[4].direction,/22–149/);
  await click('#undo');assert.deepEqual(await positions(),[115,215,315]);

  // The command stays local to the browser, with unresolved macros.
  await open();await show('Follow the comet');await click('#editCommand');
  assert.equal(await q('#commandStep1').inputValue(),'Lift %layer%');
  await click('#removeCommand');assert.equal(await panel.getByText('Follow the comet').count(),0);
  await click('#undoCommandRemove');await panel.getByText('Follow the comet').click();
  await click('#editCommand');await click('#removeCommand');await click('#closeCommands');
  await open();await click('#quickCommands');
  assert.equal(await panel.getByText('Follow the comet').count(),0);
  await click('#closeCommands');
  await page.evaluate(()=>choose('quick'));
  await newCommand('Color the cast','Make %layer% blue');
  await click('.commandScope button:last-child');await click('#saveCommand');await run();
  assert.deepEqual(await page.evaluate(()=>Scenes.project().scenes.map(e=>e.scene.layers[1].color)),Array(3).fill('#368bff'));
  await click('#undo');assert.deepEqual((await state()).data,before.data);
  requests.length=0;
  await page.evaluate(()=>choose('server'));
  await show('Fade in segment');await q('#commandFade').fill('10');await run();
  assert.equal(requests.length,0);
  assert.deepEqual(await page.evaluate(()=>[19,21,26,31,39].map(f=>Scene.pose(scene,Scene.get(scene,'star1'),f).opacity)),[1,0,.5,1,1]);
  assert.equal(await q('.clipFade').count(),1);
  await show('Fade out segment');
  assert.equal(await panel.getByLabel('Fade out (frames)').inputValue(),'15');
  await q('#commandFade').fill('12');await run();
  assert.equal(requests.length,0);
  assert.deepEqual(await page.evaluate(()=>[19,21,26,31,107,113,119].map(f=>Scene.pose(scene,Scene.get(scene,'star1'),f).opacity)),[1,0,.5,1,1,.5,0]);
  assert.equal(await q('.clipFade.fadeIn').count(),1);
  assert.equal(await q('.clipFade.fadeOut').count(),1);
  const outMark=await q('.clipFade.fadeOut').boundingBox(),clip=await q('.clip[data-from="21"]').boundingBox();
  assert.ok(Math.abs((outMark.x+outMark.width)-(clip.x+clip.width))<3);
  await show('Fade out segment');assert.equal(await q('#commandFade').inputValue(),'12');
  await q('#commandFade').fill('0');await run();
  assert.equal(await q('.clipFade.fadeIn').count(),1);
  assert.equal(await q('.clipFade.fadeOut').count(),0);
  await show('Fade in segment');assert.equal(await q('#commandFade').inputValue(),'10');
  await q('#commandFade').fill('0');await run();
  assert.deepEqual((await state()).data,before.data);
  await show('Fade out segment');await click('.commandScope button:last-child');await run();
  assert.deepEqual(await page.evaluate(()=>Scenes.project().scenes.map(e=>e.scene.layers[1].segments.map(p=>p.fadeOut?.frames))),
    Array(3).fill([undefined,15]));
  assert.equal(requests.length,0);
  await click('#undo');assert.deepEqual((await state()).data,before.data);
  await newCommand('Soften both ends','Fade in the segment %segment% over 8 frames');
  await click('#addCommandStep');await q('#commandStep1').fill('Fade out the segment %segment% over 20 frames');
  await click('#saveCommand');assert.equal(await q('#commandNote').innerText(),'On device');
  await run();assert.equal(requests.length,0);
  assert.deepEqual(await page.evaluate(()=>[25,50,109,119].map(f=>Scene.pose(scene,Scene.get(scene,'star1'),f).opacity)),[.5,1,.5,0]);
  await click('#undo');assert.deepEqual((await state()).data,before.data);
  // Copy the duration, then mix the local operation with a director step.
  // Only the second step needs a request, and it sees the faded clip.
  await show('Fade in segment');await q('#commandFade').fill('12');await click('#editCommand');
  assert.equal(await q('#commandStep0').inputValue(),'Fade in the segment %segment% over 12 frames');
  await q('#commandName').fill('Fade in segment');await click('#saveCommand');
  assert.match(await q('#commandError').innerText(),/already in use/);
  await q('#commandName').fill('Fade then drift');
  await click('#addCommandStep');await q('#commandStep1').fill('Drift %layer% gently');
  await click('#saveCommand');assert.match(await q('#commandNote').innerText(),/1 request$/);
  await run();assert.equal(requests.length,1);
  assert.deepEqual(requests[0].selectedSegment.fadeIn,{frames:12,elapsed:0});
  assert.deepEqual(await positions(),[100,215,300]);
  await click('#undo');assert.deepEqual((await state()).data,before.data);

  // A request for more detail must not commit a provisional scene length.
  respond=req=>({edits:[],length:req.scene.length,help:'Which way?'});
  await newCommand('Extend and move','Make a 10 second scene and move %layer%');
  await click('#saveCommand');await run();
  assert.equal(requests.at(-1).scene.length,300);
  assert.deepEqual((await state()).data,before.data);
  assert.match(await q('#messages .agent').last().innerText(),/Which way/);
  // The browser director and the copy/paste route get the same macro context.
  await page.evaluate(()=>{
    Object.defineProperty(window,'LanguageModel',{value:{async create(){
      return {async prompt(input){window.received=JSON.parse(input.split('\n').at(-1));return '{"edits":[]}'},
        destroy(){window.disposed=true}};
    }}});
    choose('browser');
  });
  await newCommand('A short beat','Hold %layer% in %scene% for %region%');
  await click('#saveCommand');await click('.commandScope button:last-child');
  assert.equal(await q('#runCommand').isDisabled(),true);
  assert.match(await q('#commandNote').innerText(),/This scene/);
  await click('.commandScope button:first-child');await run();
  assert.equal(await page.evaluate(()=>window.disposed),true);
  const received=await page.evaluate(()=>window.received);
  assert.equal(received.direction,'Hold @Comet in Scene 2 for frames 7–13');
  assert.deepEqual(received.region,before.region);
  await box.fill('Turn %segment% gently');await click('#engine');
  await q('dialog').getByText('Use another chat',{exact:true}).click();
  const pasted=JSON.parse((await q('dialog textarea').inputValue()).split('\n').at(-1));
  assert.equal(pasted.direction,'Turn @Comet (frames 21–119) gently');
  assert.deepEqual(pasted.region,{from:21,to:119,frameCount:99});
  await page.keyboard.press('Escape');
  requests.length=0;
  await page.evaluate(()=>choose('quick'));
  await box.fill('Fade in the segment %segmen%');await box.press('Enter');
  assert.equal(await q('.clipFade').count(),1);
  await box.fill('Fade out the segment %segment% over 9 frames');await box.press('Enter');
  assert.equal(await q('.clipFade').count(),2);
  assert.match(await q('.clip[data-from="21"]').getAttribute('title'),/Fade out 9 frames/);
  assert.match(await q('#messages .agent').last().innerText(),/Comet .*fade-out/);
  await click('#undo');
  await click('#undo');
  await page.evaluate(()=>selectLayer(null));
  await show('Fade in segment');assert.ok(await q('#runCommand').isDisabled());
  assert.match(await q('#commandNote').innerText(),/Select a segment/);
  await click('#closeCommands');

  // A whole-scene preset must not mistake "sound" in the direction for a
  // request to edit only the Sparkle FX tag in the real second shot.
  await page.evaluate(()=>choose('server'));
  await q('#load').setInputFiles(fileURLToPath(new URL('../Examples/Three-Scenes.mooncut',import.meta.url)));
  await page.waitForFunction(()=>Scenes.name==='Three scenes');
  const movie=await state();
  const target=req=>req.scene.layers.find(l=>!l.parent&&l.type!=='background'&&l.type!=='audio');
  respond=req=>({edits:[{id:target(req).id,set:{opacity:.73}}]});
  await show('Smooth & enhance');await run();
  assert.deepEqual(requests.map(r=>r.scene.name),['Postcard','Shooting Star','Fireside break']);
  const edited=await state();
  requests.forEach((req,i)=>{
    const shot=edited.data.scenes[i].scene;
    assert.equal(shot.layers.find(l=>l.id===target(req).id).opacity,.73);
    assert.deepEqual(shot.layers.filter(l=>l.type==='audio'),movie.data.scenes[i].scene.layers.filter(l=>l.type==='audio'));
  });
  await click('#undo');assert.deepEqual((await state()).data,movie.data);
  // Reject a director that tries to remove an asset while polishing.
  respond=req=>({edits:[{id:target(req).id,remove:true}]});
  await show('Smooth & enhance');await run();
  assert.match(await q('dialog').innerText(),/No changes were applied/);
  await q('dialog .foot button').click();assert.deepEqual((await state()).data,movie.data);
  await page.evaluate(()=>selectLayer('light0'));
  requests.length=0;
  await show('Color the cast');
  assert.ok(await q('#runCommand').isDisabled());
  assert.match(await q('#commandNote').innerText(),/Scene 2 · No matching layer/);
  assert.equal(requests.length,0);
  await click('#closeCommands');

  // The picker in a saved step edits that step alone. A literal @ name
  // and dynamic macros can coexist without moving the current selection.
  await newCommand('A named target','');
  await q('#commandStep0').pressSequentially('Change @sky haze 2');
  await q('#commandStep0').press('Enter');
  assert.equal(await q('#commandStep0').inputValue(),'Change @Sky haze 2 ');
  assert.equal(await page.evaluate(()=>focusLayer),'light0');
  await click('#closeCommands');
  // A narrow flyout stays on screen in both views, including its save action.
  await page.setViewportSize({width:320,height:560});
  for(const view of ['Timeline','Canvas']){
    if(view==='Canvas')await click('#advanced');
    await click('#quickCommands');await click('#newCommand');
    for(const selector of ['#commandPanel','#saveCommand','#commandStep0','#commandMacros']){
      const r=await q(selector).boundingBox();
      assert.ok(r.x>=0&&r.x+r.width<=320&&r.y>=0&&r.y+r.height<=560,view+' '+selector+JSON.stringify(r));
    }
    await click('#closeCommands');
  }
  assert.deepEqual(errors,[]);
  console.log('Quick commands, scoped macros, multi-step batches, cancellation, all-scene undo and local storage passed.');
}finally{await browser.close()}
