// Exercise the shipped HTML. Intercept the loopback requests so the test
// never calls a live provider or requires a login.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const html=new URL('../MoonCut.html',import.meta.url);
const sample=JSON.parse(await readFile(new URL('../Examples/Fireside-break.mooncut',import.meta.url),'utf8'));
const url='http://127.0.0.1:4318/';
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  page.setDefaultTimeout(5000);
  const el=s=>page.locator(s),box=el('#chat textarea');
  const state=()=>page.evaluate(()=>({scene,frame,focusLayer,undo:undoStack.length,redo:redoStack.length,
    draft:promptBox.value,zoom:$('#zoom').value,folds:[...folded],conversation}));
  const settled=()=>page.waitForFunction(()=>!busy);
  const toggle=async()=>{
    const before=await state();
    const visible=await el('#timeline').isVisible();
    await el('#advanced').click();
    assert.equal(await el('#timeline').isVisible(),!visible);
    assert.equal(await el('#advanced').getAttribute('aria-pressed'),String(!visible));
    assert.deepEqual(await state(),before,'Switching views must be lossless');
  };
  const save=async label=>{
    const waiting=page.waitForEvent('download',{timeout:12000});
    await el('#export').click();await el('#menu').getByText(label).click();
    return waiting;
  };
  const open=async()=>{
    await page.goto(url);
    await page.waitForFunction(()=>mode==='server'&&!busy);
  };
  const prompt=async text=>{await box.fill(text);await box.press('Enter')};
  const incoming=[];
  let editTimeoutMs;
  await page.route(url,route=>route.fulfill({path:fileURLToPath(html),contentType:'text/html'}));
  await page.route(url+'config',route=>route.fulfill({json:{model:'Codex',editTimeoutMs}}));
  await page.route(url+'direct',route=>{incoming.push(route)});
  async function pending(){
    await el('#cancelPlan').waitFor();
    const route=incoming.shift()||await new Promise((resolve,reject)=>{
      const start=Date.now();
      const poll=()=>{
        if(incoming.length)resolve(incoming.shift());
        else if(Date.now()-start>2500)reject(Error('No direction received.'));
        else setTimeout(poll,10);
      };
      poll();
    });
    return {request:route.request().postDataJSON(),abort:()=>route.abort(),
      finish:async json=>{await route.fulfill({json});await settled()}};
  }
  await open();
  assert.equal(await el('#welcome').isVisible(),true);
  assert.equal(await el('#timeline').isVisible(),false);
  assert.equal(await el('#send').isDisabled(),true);
  assert.equal((await state()).scene.layers.length,1);
  await toggle();await toggle();
  await el('#examples').click();
  await el('#examplePrompt').waitFor();
  const staged=await state();
  assert.equal(staged.undo,1);assert.equal(staged.focusLayer,null);
  assert.equal(await page.evaluate(()=>document.activeElement===promptBox),true);
  assert.deepEqual(await el('#fileNames button').allTextContents(),['Fireplace','Rocking chair','Grandma']);
  assert.equal(await el('#status').innerText(),'3 rigs ready');
  await el('#examplePrompt').click();
  assert.equal(await el('#lengthHint').innerText(),'15 s');
  await toggle();await toggle();
  await el('#send').click();
  const plan=await pending(),request=plan.request;
  assert.equal(request.staged,true);
  assert.equal(request.requestedLength,450);
  assert.equal(request.scene.length,450);
  assert.equal(request.selected,null);
  assert.equal(request.scene.layers.length,24);
  assert.ok(request.scene.layers.every(l=>l.to===449&&!l.asset&&!l.svg&&!l.source));
  assert.doesNotMatch(JSON.stringify(request),/data:image|<svg|base64,/);
  const roots=request.scene.layers.filter(l=>!l.parent&&l.type==='folder');
  for(const [i,l] of roots.entries()){
    const b=l.world.bounds;
    assert.ok(b.top>=0&&b.left>=0&&b.top+b.height<=720&&b.left+b.width<=1280);
    if(i)assert.ok(b.left>roots[i-1].world.bounds.left+roots[i-1].world.bounds.width);
  }
  assert.deepEqual((await state()).scene,staged.scene,'A pending request must leave the project untouched');
  await toggle();await toggle();
  await box.fill('Make the rocking slower.');
  // Replay the real example's layout and tracks using the same operations
  // available to a director, including seating Grandma on the rocking chair.
  const id=name=>request.scene.layers.find(l=>l.name===name).id;
  const chair=id('Rocking chair'),grandma=id('Grandma');
  const edits=sample.scene.layers.filter(l=>l.type==='folder').map(({name,x,y,scale})=>({id:id(name),set:{x,y,scale}}));
  edits.push({id:grandma,parent:chair,at:0});
  for(const l of sample.scene.layers)if(Object.keys(l.keys).length)edits.push({id:id(l.name),keys:l.keys});
  await plan.finish({edits,help:'Grandma rocks by the fire.'});
  await page.waitForFunction(()=>playing&&frame>0);
  await el('#play').click();
  const done=await state();
  assert.equal(done.scene.length,450);assert.equal(done.undo,2);
  assert.equal(done.draft,'Make the rocking slower.');
  assert.equal(done.scene.layers.find(l=>l.id===grandma).parent,chair);
  assert.deepEqual(done.scene.layers.filter(l=>l.pin).map(l=>l.pin),staged.scene.layers.filter(l=>l.pin).map(l=>l.pin));
  assert.equal(await el('#scrub').getAttribute('max'),'449');
  assert.equal(await el('#fileNames button').count(),0);
  await el('#status').click();assert.match(await el('#messages').innerText(),/Grandma rocks by the fire/);
  await el('#closeHistory').click();
  await el('#undo').click();assert.deepEqual((await state()).scene,staged.scene);
  await el('#redo').click();assert.deepEqual((await state()).scene,done.scene);
  await el('#scrub').press('End');assert.equal((await state()).frame,449);
  await el('#scrub').press('ArrowLeft');assert.equal((await state()).frame,448);
  await toggle();
  await el('#zoomIn').click();
  await el('[data-edit="'+chair+'"]').click();
  await el('dialog summary').filter({hasText:'Animation'}).click();
  await el('#channel').selectOption('rotation');
  await el('#keyValue').fill('2.5');
  await el('#recordKey').click();
  await el('dialog').waitFor({state:'hidden'});
  const manual=await state();
  assert.equal(manual.undo,3);assert.equal(manual.frame,448);
  assert.equal(manual.scene.layers.find(l=>l.id===chair).keys.rotation.at(-2)[1],2.5);
  assert.equal(await el('[data-id="'+chair+'"] [data-key="448"]').count(),1);
  await toggle();
  await page.keyboard.press('Delete');
  assert.deepEqual(await state(),manual,'Hidden timeline shortcuts cannot cut the scene');
  await page.keyboard.press('t');assert.equal(await el('#timeline').isVisible(),true);
  await el('#full').click();assert.equal(await el('#timeline').isVisible(),false);
  await page.keyboard.press('Escape');assert.equal(await el('#timeline').isVisible(),true);
  assert.deepEqual(await state(),manual);
  await toggle();
  const project=await save('Project Export');
  await open();
  await el('#load').setInputFiles(await project.path());
  await page.waitForFunction(()=>scene.length===450);
  const reopened=await state();
  assert.equal(reopened.frame,448);assert.equal(reopened.scene.layers.length,24);
  assert.deepEqual(reopened.scene.layers.find(l=>l.id===chair).keys,manual.scene.layers.find(l=>l.id===chair).keys);
  await toggle();await toggle();
  await prompt('Make a 10 second video with a gentler rocking chair.');
  const retry=await pending();
  assert.equal(retry.request.scene.length,300);
  assert.equal(retry.request.frame,298);
  assert.ok(retry.request.scene.layers.find(l=>l.id===chair).keys.rotation.some(([t,v])=>t===298&&v===2.5));
  await retry.finish({edits:[{id:chair,keys:{rotation:[[0,1],[300,2]]}}]});
  assert.deepEqual((await state()).scene,reopened.scene);
  assert.match(await box.inputValue(),/gentler/);
  assert.match(await el('#messages').innerText(),/keyframes/);
  await box.press('Enter');
  const cancel=await pending();
  await el('#cancelPlan').click();await settled();
  await cancel.abort().catch(()=>{});
  assert.match(await el('#messages').innerText(),/cancelled/);
  assert.deepEqual((await state()).scene,reopened.scene);
  await box.press('Enter');
  const clarify=await pending();
  await clarify.finish({length:300,edits:[],help:'How far should it rock?'});
  assert.match(await el('#messages').innerText(),/How far/);
  assert.deepEqual((await state()).scene,reopened.scene);
  await prompt('Make the rocking chair swing for 2 seconds.');
  const cue=await pending();assert.equal(cue.request.scene.length,450);
  await cue.finish({length:60,edits:[{id:chair,set:{x:500}}]});
  assert.deepEqual((await state()).scene,reopened.scene);
  await prompt('Create a slower video. Choose the pacing.');
  const flexible=await pending();assert.equal(flexible.request.allowRetime,true);
  await flexible.finish({length:600,edits:[{id:chair,keys:{rotation:[[0,1],[599,1]]}}]});
  await page.waitForFunction(()=>scene.length===600);
  await el('#undo').click();assert.deepEqual((await state()).scene,reopened.scene);
  await prompt('Please make a 12 second video with a slower chair.');
  const stale=await pending();
  await toggle();await el('[data-lock="'+chair+'"]').click();await toggle();
  const locked=await state();
  await stale.finish({edits:[{id:chair,set:{scale:2}}]});
  assert.deepEqual((await state()).scene,locked.scene);
  assert.match(await el('#messages').innerText(),/scene changed/i);
  await box.press('Enter');await settled();
  assert.match(await el('#messages').innerText(),/locked/i);
  assert.deepEqual((await state()).scene,locked.scene);
  await el('#undo').click();
  await prompt('Set the video length to 1 second');
  assert.equal(incoming.length,0);
  assert.equal((await state()).scene.length,30);
  const png=await save('Current frame');
  assert.equal((await readFile(await png.path())).toString('ascii',1,4),'PNG');
  const video=await save('Video · WebM');
  const bytes=await readFile(await video.path());
  assert.ok(bytes.length>4000);assert.equal(bytes.toString('hex',0,4),'1a45dfa3');
  assert.equal(await page.evaluate(()=>!!recording||playing),false);

  // Directly opening the portable HTML keeps the working example and manual
  // controls accessible even without a director.
  await page.goto(html.href);
  for(const [width,height] of [[320,650],[390,844],[768,810],[1024,720],[1440,900]]){
    await page.setViewportSize({width,height});
    for(const selector of ['#advanced','#importFiles','#examples','#send']){
      const rect=await el(selector).boundingBox();
      assert.ok(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,selector+' at '+width);
    }
    assert.ok(await el('#advanced span').isVisible());
  }
  await el('#examples').click();await el('#examplePrompt').click();
  await el('#send').click();
  assert.equal((await state()).scene.length,150);
  assert.match(await box.inputValue(),/15 second/);
  await el('#messages').getByText('Open finished example').click();
  await page.waitForFunction(()=>scene.name==='Fireside break');
  await toggle();await toggle();
  // The sign lives several levels inside the initially folded chair.
  const point=await page.evaluate(()=>{
    const l=scene.layers.find(l=>l.name==='Hands and sign'),p=Scene.pose(scene,l,frame);
    const rect=canvas.getBoundingClientRect();
    return {id:l.id,x:rect.x+p.x*rect.width/1280,y:rect.y+p.y*rect.height/720};
  });
  await page.mouse.click(point.x,point.y);
  assert.equal((await state()).focusLayer,point.id);
  const beforeReveal=await state();
  await el('#advanced').click();
  assert.equal(await el('#rows .selected [data-edit] span').textContent(),'Grandma');
  assert.equal(await el('#rows .row').count(),4);
  await el('#partTracks').click();
  assert.ok(await page.evaluate(id=>{
    const r=$('#rows .selected').getBoundingClientRect(),scroll=$('#scroll');
    return $('#rows .selected').dataset.id===id&&r.top>=$('#ruler').getBoundingClientRect().bottom-1&&
      r.bottom<=scroll.getBoundingClientRect().top+scroll.clientHeight+1&&
      folded.has(scene.layers.find(l=>l.name==='Fireplace').id);
  },point.id));
  assert.equal((await state()).undo,beforeReveal.undo);
  await toggle();
  await el('#newProject').click();await el('#menu').getByText('Blank video').click();
  const drawing=async name=>({name:name+'.svg',mimeType:'image/svg+xml',
    buffer:await readFile(new URL('../Examples/Fireplace/'+name+'.svg',import.meta.url))});
  await el('#preview').drop({files:[await drawing('Grandma')]});
  await page.waitForFunction(()=>scene.layers.length===9);
  const solo=await state();
  await el('#preview').drop({files:[await drawing('Rocking chair')]});
  await page.waitForFunction(()=>scene.layers.length===12);
  assert.equal(await el('#fileNames button').count(),2);
  await el('#undo').click();assert.deepEqual((await state()).scene,solo.scene);
  await el('#redo').click();
  await el('#fileNames button').first().click();
  assert.equal((await state()).focusLayer,solo.focusLayer);
  await page.evaluate(()=>{commit(Scene.translate(scene,scene.layers.find(l=>l.name==='Grandma').id,10,15))});
  const positioned=await state();
  await el('#preview').drop({files:[await drawing('Fireplace')]});
  await page.waitForFunction(()=>scene.layers.length===24);
  assert.deepEqual((await state()).scene.layers.slice(0,12),positioned.scene.layers);
  // The @ picker takes focus away from the prompt. Choosing a layer should
  // replace only the selection and put typing back at the insertion point.
  async function mention(before,selected,after,name,inserted){
    await box.fill(before+selected+after);
    await box.evaluate((el,[start,end])=>el.setSelectionRange(start,end),[before.length,before.length+selected.length]);
    await el('#mention').click();await el('#menu').getByText(name,{exact:true}).click();
    assert.equal(await box.inputValue(),before+inserted+after);
    const pos=before.length+inserted.length;
    assert.deepEqual(await box.evaluate(el=>[document.activeElement===el,el.selectionStart,el.selectionEnd]),[true,pos,pos]);
    assert.equal(await page.evaluate(()=>Scene.get(scene,focusLayer).name),name);
  }
  await mention('Make ','','rock slowly.','Rocking chair','@Rocking chair ');
  await page.keyboard.type('gently ');
  assert.equal(await box.inputValue(),'Make @Rocking chair gently rock slowly.');
  await mention('Hold for 2 seconds.\nMove ','the chair',' beside the fire.','Grandma','@Grandma');
  await toggle();
  await mention('Turn toward ','the light',', then wave.','Fireplace','@Fireplace');
  await mention('','','waves.','Grandma','@Grandma ');
  await mention('Move','',' to the left.','Grandma',' @Grandma');
  await mention('Turn @','','slowly.','Rocking chair','Rocking chair ');
  await mention('Look at ','','','Fireplace','@Fireplace ');
  // Completing a typed @ keeps focus in the prompt. Enter accepts the
  // result without submitting a direction to the server.
  await box.fill('Move the sign, then wave.');
  await box.evaluate(el=>el.setSelectionRange(5,13));
  await page.keyboard.type('@rock');
  assert.deepEqual(await el('#menu [role=option]').allTextContents(),['Rocking chair']);
  await box.press('q');
  assert.ok(await el('#menu').isHidden());
  await box.press('Backspace');
  assert.deepEqual(await el('#menu:visible [role=option]').allTextContents(),['Rocking chair']);
  await box.press('Enter');
  assert.equal(await box.inputValue(),'Move @Rocking chair, then wave.');
  assert.equal(await box.evaluate(el=>el.selectionStart),19);
  assert.equal(await page.evaluate(()=>Scene.get(scene,focusLayer).name),'Rocking chair');
  assert.equal(incoming.length,0);
  await box.fill('Look toward ');
  await page.keyboard.type('@');
  const options=el('#menu [role=option]');
  const second=await options.nth(1).textContent();
  await box.press('ArrowDown');
  assert.equal(await el('#menu [aria-selected=true]').textContent(),second);
  await box.press('Tab');
  assert.equal(await box.inputValue(),'Look toward @'+second+' ');
  await page.keyboard.type('@gr');await options.getByText('Grandma',{exact:true}).click();
  assert.equal(await box.inputValue(),'Look toward @'+second+' @Grandma ');
  await page.keyboard.type('@');await box.press('Escape');
  assert.equal(await el('#menu').isVisible(),false);
  assert.equal(await box.evaluate(el=>el===document.activeElement),true);
  await box.fill('contact');await page.keyboard.type('@');
  assert.equal(await el('#menu').isVisible(),false);
  // Keep the actual browser request pending while advancing only the clock.
  // Test the default and an independent server override for animation edits.
  await page.clock.install();
  await open();
  await prompt('Add a small star.');
  const late=await pending();
  const timer=el('#planElapsed');
  assert.ok(await timer.isVisible());
  assert.equal(await el('#cancelPlan').innerText(),'Cancel');
  await page.clock.fastForward(155000);
  assert.match(await timer.innerText(),/2:3[56]/);
  assert.ok(await el('#openScenes').isDisabled());
  await toggle();
  assert.ok(await timer.isHidden());
  assert.match(await el('#messages').innerText(),/10 minutes/);
  assert.match(await el('#messages .planElapsed').innerText(),/2:3[56]/);
  await toggle();
  assert.ok(await timer.isVisible());
  // A final redundant color reset used to discard an entire animation.
  const flash=[[0,0],[3,1],[6,0.85],[10,1]];
  await late.finish({edits:[
    {id:'star',add:'star',set:{color:'#ffd682'}},
    {id:'star',keys:{color:null,opacity:flash}}
  ]});
  const star=(await state()).scene.layers.find(l=>l.id==='star');
  assert.equal(star.color,'#ffd682');
  assert.deepEqual(star.keys,{opacity:flash});
  await el('#undo').click();
  assert.equal((await state()).scene.layers.length,1);
  assert.equal(await el('#planElapsed').textContent(),'');
  assert.ok(await el('#openScenes').isEnabled());
  editTimeoutMs=240000;
  await open();
  const original=await state(),direction='Add a star and a moon.';
  await prompt(direction);
  const lost=await pending();
  await page.clock.fastForward(245000);
  assert.ok(await el('#cancelPlan').isVisible(),'allow the server to finish delivering its reply');
  await page.clock.fastForward(15000);
  await settled();
  assert.match(await el('#messages').innerText(),/Codex timed out after 4 minutes/);
  assert.ok(await timer.isHidden());
  assert.equal(await box.inputValue(),direction);
  assert.ok(await el('#openScenes').isEnabled());
  assert.ok(await el('#send').isEnabled());
  await lost.finish({edits:[{id:'stale',add:'star'}]}).catch(()=>{});
  assert.deepEqual((await state()).scene,original.scene);
  assert.equal((await state()).undo,original.undo);
  assert.equal(incoming.length,0,'never retry paid requests automatically');
  await box.press('Enter');
  const stopped=await pending();
  await page.clock.fastForward(155000);
  await box.fill('A newer draft.');
  await toggle();await el('#messages .planElapsed').click();await settled();
  await stopped.abort().catch(()=>{});
  assert.match(await el('#messages').innerText(),/cancelled/);
  assert.equal(await box.inputValue(),'A newer draft.');
  assert.deepEqual((await state()).scene,original.scene);
  assert.equal(await el('#planElapsed').textContent(),'');
  // Browser AI can take time to load as well as to answer. Its clock
  // should keep counting through both stages, even on a narrow canvas.
  await toggle();
  await page.setViewportSize({width:320,height:640});
  await page.evaluate(()=>{
    Object.defineProperty(window,'LanguageModel',{value:{create(){
      return new Promise(resolve=>{
        window.readyModel=()=>resolve({
          prompt(_, {signal}){return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))},
          destroy(){window.disposed=true}
        });
      });
    }}});
    choose('browser');
  });
  await prompt(direction);
  await timer.waitFor();
  assert.match(await el('#status').innerText(),/Starting Browser AI/);
  await page.clock.fastForward(5000);
  await page.evaluate(()=>window.readyModel());
  await page.clock.fastForward(6000);
  assert.match(await el('#status').innerText(),/Planning the edit/);
  assert.match(await timer.innerText(),/0:1[12]/);
  const clockRect=await timer.boundingBox(),cancelRect=await el('#cancelPlan').boundingBox();
  assert.ok(clockRect.x>=0&&clockRect.x+clockRect.width<cancelRect.x&&cancelRect.x+cancelRect.width<=320);
  await el('#cancelPlan').click();await settled();
  assert.ok(await timer.isHidden());
  assert.equal(await page.evaluate(()=>window.disposed),true);
  assert.equal(await box.inputValue(),direction);
  assert.deepEqual(errors,[]);
  console.log('Canvas, SVG staging, duration, director, cancellation, manual adjustments, mode switching, save/reopen, PNG and WebM passed.');
}finally{await browser.close()}
