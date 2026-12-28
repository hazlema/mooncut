// The drawing model, browser model and clipboard are replaced with local
// fixtures. No paid requests, user files or model downloads are needed.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const html=new URL('../Mooncut.html',import.meta.url);
const url='http://127.0.0.1:4318/';
const fan="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 264'><title>Desk fan</title><g data-part='' aria-label='Stand'><path d='M130 71h40v149q76 9 76 28H54q0-19 76-28Z' fill='#8edbc7' stroke='#312d47' stroke-width='6'/><path d='M130 192h40v25h-40Z' fill='#58968f'/><circle cx='150' cy='109' r='98' fill='#a5dfcd' stroke='#312d47' stroke-width='6'/><circle cx='150' cy='109' r='86' fill='#326377' stroke='#312d47' stroke-width='4'/></g><g data-part='' aria-label='Blades' fill='#f39770' stroke='#312d47' stroke-width='5'><path d='M150 109C77 -3 214 17 162 109Z'/><path d='M150 109C77 -3 214 17 162 109Z' transform='rotate(120 150 109)'/><path d='M150 109C77 -3 214 17 162 109Z' transform='rotate(240 150 109)'/></g><g data-part='' aria-label='Hub'><circle cx='150' cy='109' r='19' fill='#fad276' stroke='#312d47' stroke-width='5'/></g></svg>";
const request='A mint-green desk fan with three orange blades that rotate as a unit.';
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1366,height:800}});
  page.setDefaultTimeout(5500);
  await page.clock.install();
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  const q=s=>page.locator(s);
  const ready=()=>q('dialog[open] .assetLayout:not([aria-busy])').waitFor();
  const open=async()=>{await q('#openAssets').click();await ready()};
  const create=async()=>{
    await q('#newAsset').click();
    await q('#assetMenu').getByText('Generate asset').click();
    await q('#assetGenerator').waitFor();
  };
  const result=()=>q('#saveGenerated:enabled').waitFor();
  const state=()=>page.evaluate(()=>({scene,undo:undoStack.length,frame,focusLayer,media:files.size,draft:promptBox.value}));
  const catalog=()=>page.evaluate(async()=>(await AssetStore.send({action:'list'})).items.map(({name,kind,episode,uses})=>({name,kind,episode,uses})));
  const requests=[],pending=[],other=[];
  await page.route('**/*',route=>{
    const req=route.request(),path=req.url();
    if(path===url)return route.fulfill({path:fileURLToPath(html),contentType:'text/html'});
    if(path===url+'config')return route.fulfill({json:{model:'Codex',generateAssets:true,assetReferences:true,assetTimeoutMs:240000}});
    if(path!==url+'generate-asset'){other.push(path);return route.abort()}
    const body=req.postDataJSON();
    requests.push(body);
    if(body.prompt==='Slow'){pending.push(route);return}
    if(body.prompt==='Error')return route.fulfill({status:502,json:{error:'Try again later.'}});
    if(body.prompt==='Invalid')return route.fulfill({json:{name:'Bad',svg:fan.replace('</svg>','<script>boom()</script></svg>')}});
    return route.fulfill({json:{name:'Desk fan',svg:fan}});
  });
  await page.goto(url);
  await q('#chat textarea').fill('Private animation direction');
  await open();
  await q('.assetTile').filter({hasText:'Lamp'}).click();await ready();
  await q('#newEpisode').click();await q('#assetName').fill('Workshop');await q('#assetName').press('Enter');await ready();
  const before=await state(),library=await catalog();
  assert.equal(library.length,1);
  await create();
  assert.equal(await q('#generateSource').inputValue(),'server');
  assert.equal(await q('#generateFolder').innerText(),'default / Workshop');
  assert.equal(await q('#generateAsset').isDisabled(),true);
  assert.ok(await q('#generateWait').isVisible());
  assert.match(await q('#generateWait').innerText(),/few minutes/);
  assert.ok(await q('#referenceList').isHidden());
  assert.deepEqual(requests,[]);
  // A real drawing can take longer than the old 120 s CLI and 130 s UI limits.
  // Only advance the browser clock. Keep the actual fetch pending until delivery.
  async function slowRequest(){
    await q('#assetPrompt').fill('Slow');
    const incoming=page.waitForRequest(url+'generate-asset');
    await q('#generateAsset').click();await incoming;await q('#stopGenerating').waitFor();
    return pending.shift();
  }
  const late=await slowRequest();
  await page.clock.fastForward(155000);
  assert.ok(await q('#stopGenerating').isVisible(),'still drawing after the old browser cutoff');
  assert.match(await q('#stopGenerating').innerText(),/2:3[56]/);
  assert.match(await q('#generateStatus').innerText(),/4 minutes/);
  await late.fulfill({json:{name:'Detailed fan',svg:fan}});
  await result();
  assert.equal(await q('#generatedName').inputValue(),'Detailed fan');
  await q('#assetPrompt').fill(request);await q('#generateAsset').click();await result();
  assert.deepEqual(requests,[{prompt:'Slow'},{prompt:request}]);
  assert.equal(await q('#generatedName').inputValue(),'Desk fan');
  assert.match(await q('#generateParts').innerText(),/3 parts/);
  assert.ok(await q('#generatedArt').evaluate(img=>img.complete&&img.naturalWidth>0));
  await q('#generateContrast').click();
  assert.equal(await q('#generateContrast').getAttribute('aria-pressed'),'true');
  const original=await q('#generatedArt').getAttribute('src');
  // The source files and their names must never be added to the library, the
  // project or the text prompt. Reference order is the order the artist sees.
  const lamp={name:'Private lamp.svg',mimeType:'image/svg+xml',
    buffer:await readFile(new URL('../Examples/Lamp-rigged.svg',import.meta.url))};
  const png={name:'Private palette.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#1b89e8';ctx.fillRect(0,0,1024,1024);
    return canvas.toDataURL().split(',')[1];
  }),'base64')};
  const thumbs=q('.referenceThumb img');
  const urls=()=>thumbs.evaluateAll(images=>images.map(img=>img.src));
  const attached=n=>page.waitForFunction(n=>document.querySelectorAll('.referenceThumb').length===n&&
    [...document.querySelectorAll('.referenceThumb img')].every(img=>img.naturalWidth>0),n);
  await q('#referenceFiles').setInputFiles({...lamp,buffer:Buffer.from(fan.replace('</svg>','<script>bad()</script></svg>'))});
  await q('#referenceIssue').waitFor();assert.match(await q('#referenceIssue').innerText(),/scripts/);
  assert.equal(await thumbs.count(),0);
  const choose=page.waitForEvent('filechooser');
  await q('#addReferences').click();
  const chooser=await choose;assert.ok(chooser.isMultiple());
  await chooser.setFiles([lamp,png]);await attached(2);
  assert.ok(await q('#referenceIssue').isHidden());
  assert.match(await q('#generateInfo').innerText(),/2 reference images.*Codex/);
  const chosen=await urls();
  assert.ok(chosen.every(url=>url.startsWith('data:image/png;base64,')));
  assert.deepEqual(await thumbs.nth(1).evaluate(img=>[img.naturalWidth,img.naturalHeight]),[1024,512]);
  await q('.generateStage').drop({files:[png]});await attached(3);
  await q('#assetPrompt').evaluate((box,xml)=>{
    const data=new DataTransfer();
    data.items.add(new File([xml],'Clipboard.svg',{type:'image/svg+xml'}));
    const event=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});
    box.dispatchEvent(event);
    if(!event.defaultPrevented)throw Error('Image paste was not handled');
  },fan);
  await attached(4);
  assert.equal(await q('#assetPrompt').inputValue(),request);
  assert.equal(await q('#referenceHint').textContent(),'4 / 4');
  assert.ok(await q('#addReferences').isDisabled());
  for(const [width,height] of [[320,640],[390,844],[560,320],[680,320],[730,650],[1440,900]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>{
      const box=selector=>$(selector).getBoundingClientRect();
      return ['.generateInputs','#addReferences','#referenceList'].every(s=>$(s).scrollWidth===$(s).clientWidth)&&
        box('#referenceList').right<=box('.generateInputs').right&&
        box('#generateWait').bottom<=Math.min(innerHeight,box('.generateInputs').bottom);
    }),'references fit at '+width);
  }
  await q('.generateStage').drop({files:[lamp]});await q('#referenceIssue').waitFor();
  assert.match(await q('#referenceIssue').innerText(),/up to 4/);
  assert.equal(await thumbs.count(),4);
  await q('.referenceThumb button').nth(2).click();
  assert.deepEqual(await q('.referenceThumb span').allTextContents(),['1','2','3']);
  await q('.referenceThumb button').last().press('Enter');await attached(2);
  assert.deepEqual(await urls(),chosen);assert.equal(requests.length,2);
  assert.deepEqual(await state(),before);assert.deepEqual(await catalog(),library);
  // A hung connection must eventually release the controls. Do not spend
  // another generation or replace the previous preview with a stale reply.
  const lost=await slowRequest();
  assert.ok(await q('#addReferences').isDisabled());assert.ok(await q('.referenceThumb button').first().isDisabled());
  assert.deepEqual(Object.keys(requests.at(-1)),['prompt','references']);
  assert.deepEqual(requests.at(-1).references,chosen);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)),/Private lamp|Private palette|Workshop|Private animation/);
  await page.clock.fastForward(265000);
  await q('#generateStatus.problem').waitFor();await result();
  assert.match(await q('#generateStatus').innerText(),/Codex.*4 minutes/);
  assert.equal(await q('#assetPrompt').inputValue(),'Slow');
  assert.deepEqual(await urls(),chosen);
  await lost.fulfill({json:{name:'Expired',svg:fan}}).catch(()=>{});
  assert.equal(await q('#generatedName').inputValue(),'Desk fan');
  assert.equal(await q('#generatedArt').getAttribute('src'),original);
  assert.equal(requests.length,3);
  for(const [description,problem] of [['Error',/Try again later/],['Invalid',/scripts/]]){
    await q('#assetPrompt').fill(description);await q('#generateAsset').click();
    await q('#generateStatus.problem').waitFor();await result();
    assert.match(await q('#generateStatus').innerText(),problem);
    assert.equal(await q('#generatedArt').getAttribute('src'),original);
  }
  for(const stop of ['button','escape']){
    const stopped=await slowRequest();
    assert.ok(await q('#saveGenerated').isDisabled());
    if(stop==='escape')await page.keyboard.press('Escape');else await q('#stopGenerating').click();
    await result();
    assert.match(await q('#generateStatus').innerText(),/Stopped/);
    assert.equal(await q('#assetPrompt').inputValue(),'Slow');
    await stopped.fulfill({json:{name:'Expired',svg:fan}}).catch(()=>{});
    assert.equal(await q('#generatedName').inputValue(),'Desk fan');
  }
  assert.deepEqual(await state(),before);
  assert.deepEqual(await catalog(),library);
  await q('#assetPrompt').fill(request);
  await q('#generateAsset').click();await result();
  assert.deepEqual(requests.at(-1),{prompt:request,references:chosen});
  await q('#generatedName').fill('Breeze');
  await q('#rigGenerated').click();
  await q('#rigCanvas').waitFor();
  assert.deepEqual(await q('#svgParts button').allTextContents(),['Breeze','Hub','Blades','Stand']);
  const sent=requests.length;
  await page.keyboard.press('Escape');
  await result();
  assert.equal(await q('#assetPrompt').inputValue(),request);
  assert.equal(await q('#generatedName').inputValue(),'Breeze');
  assert.deepEqual(await urls(),chosen);
  assert.equal(await q('#generatedArt').getAttribute('src'),original);
  assert.equal(requests.length,sent,'backing out of rigging should restore the existing draft');
  await q('#rigGenerated').click();
  await q('#svgParts button').filter({hasText:'Blades'}).click();
  await q('#centerPivot').click();await q('#svgStartAngle').fill('27');
  await q('#saveAssetRig').click();await ready();
  assert.ok(await q('#assetGenerator').isHidden());
  assert.equal(await q('#assetAdded').innerText(),'1 added');
  assert.deepEqual((await catalog()).at(-1),{name:'Breeze',kind:'rig',episode:'Workshop',uses:0});
  assert.deepEqual(await state(),before);
  const tile=q('.assetTile').filter({hasText:'Breeze'});
  await tile.click();await ready();await tile.click();await ready();
  assert.equal(await q('#assetAdded').innerText(),'3 added');
  const scene=(await state()).scene;
  const blades=scene.layers.filter(l=>l.name==='Blades');
  assert.equal(blades.length,2);
  assert.ok(blades.every(l=>l.startAngle===27&&!!l.pivot));
  assert.notEqual(blades[0].svg.asset,blades[1].svg.asset);
  assert.equal((await catalog()).at(-1).uses,2);

  // Preview and save plain SVGs as well. Cover the manual workflow without
  // touching a real clipboard and reject active or non-reusable markup.
  await create();await q('#generateSource').selectOption('chat');
  assert.equal(await thumbs.count(),0,'a new draft cannot inherit reference images');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async text=>{window.copiedBrief=text}
  }}));
  await q('#assetPrompt').fill(request);await q('#copyAssetBrief').click();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(window.copiedBrief.split('\n').at(-1))),{prompt:request});
  assert.doesNotMatch(await page.evaluate(()=>window.copiedBrief),/Private animation|Workshop|Breeze/);
  await q('#referenceFiles').setInputFiles([png]);await attached(1);
  await q('#copyAssetBrief').click();
  const brief=await page.evaluate(()=>window.copiedBrief);
  assert.match(brief,/1 attached reference image/);
  assert.doesNotMatch(brief,/base64|Private palette/);
  assert.match(await q('#generateStatus').innerText(),/separately/);
  for(const xml of ['bad reply','<svg></svg>',fan.replace('</svg>','<image href="https://example.invalid/tracker.png"/></svg>'),
    fan.replace('</svg>','<foreignObject/></svg>'),fan.replace('<path ','<path onclick="boom()" '),
    fan.replace('<path ','<path style="fill:red" '),fan.replace("viewBox='0 0 300 264'","viewBox='0 0 0 0'")]){
    await q('#assetReply').fill(xml);await q('#previewReply').click();
    await q('#generateStatus.problem').waitFor();assert.ok(await q('#generatedActions').isHidden());
  }
  await q('#assetReply').fill(fan);await q('#previewReply').click();await result();
  assert.equal(await q('#generatedName').inputValue(),'Desk fan');
  assert.equal(requests.length,sent);
  await q('#saveGenerated').click();
  await q('#assetGenerator').waitFor({state:'hidden'});await ready();
  assert.deepEqual((await catalog()).at(-1),{name:'Desk fan',kind:'svg',episode:'Workshop',uses:0});
  assert.deepEqual((await state()).scene,scene);
  await q('.assetTile').filter({hasText:'Desk fan'}).click();await ready();
  await q('#doneAssets').click();
  const last=await state();
  assert.equal(last.scene.layers.at(-1).type,'image');
  assert.equal(last.draft,before.draft);
  assert.equal(last.undo,before.undo+3);

  // Stub the optional on-device API. There must be no silent call to a
  // provider if a local model fails, or any extra generation on save.
  await page.evaluate(xml=>{
    nativeState='available';
    window.localCalls=[];
    Object.defineProperty(window,'LanguageModel',{configurable:true,value:{
      async create({signal}){
        window.localCalls.push('created');
        return {async prompt(input,opts){
          if(signal!==opts.signal||signal.aborted)throw Error('Missing signal');
          window.localCalls.push(JSON.parse(input.split('\n').at(-1)));
          return JSON.stringify({name:'Local drawing',svg:xml});
        },destroy(){window.localCalls.push('closed')}};
      }
    }});
  },fan);
  await open();await create();await q('#generateSource').selectOption('browser');
  await q('#assetPrompt').fill(request);await q('#assetPrompt').press('Control+Enter');await result();
  assert.equal(await q('#generatedName').inputValue(),'Local drawing');
  assert.deepEqual(await page.evaluate(()=>window.localCalls),['created',{prompt:request},'closed']);
  await q('#referenceFiles').setInputFiles([lamp,png]);await attached(2);
  await page.evaluate(()=>{window.LanguageModel.availability=async()=>'unavailable'});
  await q('#generateAsset').click();await q('#generateStatus.problem').waitFor();
  assert.match(await q('#generateStatus').innerText(),/can’t use images/);
  assert.deepEqual(await urls(),chosen);
  await page.evaluate(xml=>{
    window.LanguageModel.availability=async()=>'available';
    window.LanguageModel.create=async({expectedInputs})=>({
      async prompt([{content}]){
        window.imageRequest={expectedInputs,parts:content.map(({type,value})=>
          [type,type==='image'?value.naturalWidth:value.split('\n').at(-1)])};
        return {name:'Local with references',svg:xml};
      },destroy(){}
    });
  },fan);
  await q('#generateAsset').click();await result();
  assert.equal(await q('#generatedName').inputValue(),'Local with references');
  const local=await page.evaluate(()=>window.imageRequest);
  assert.deepEqual(local.expectedInputs.map(i=>i.type),['text','image']);
  assert.deepEqual(local.parts,[['text',JSON.stringify({prompt:request})],['image',await thumbs.first().evaluate(i=>i.naturalWidth)],['image',1024]]);
  await q('.referenceThumb button').last().click();await q('.referenceThumb button').last().click();
  assert.ok(await q('#referenceList').isHidden());
  for(const [width,height] of [[320,640],[390,844],[560,320],[680,320],[730,650],[1024,720],[1440,900]]){
    await page.setViewportSize({width,height});
    for(const selector of ['dialog','.generateInputs','.generateOutput','#generatedActions']){
      assert.ok(await q(selector).evaluate(el=>el.scrollWidth===el.clientWidth),selector+' at '+width);
    }
    for(const selector of ['#backToAssets','#generateAsset','#generatedArt','#rigGenerated','#saveGenerated']){
      const rect=await q(selector).boundingBox();
      assert.ok(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,
        selector+' at '+width+'x'+height+' '+JSON.stringify(rect));
    }
  }
  // Return to Assets while a large image is decoding. Its result must not
  // appear in another brief or silently get included in a future request.
  await page.evaluate(()=>{
    const read=AssetMedia.reference;
    AssetMedia.reference=()=>new Promise(resolve=>{
      window.releaseReference=()=>{AssetMedia.reference=read;resolve('stale')};
    });
  });
  await q('#referenceFiles').setInputFiles(png);
  await page.waitForFunction(()=>!!window.releaseReference);
  assert.ok(await q('#generateAsset').isDisabled());
  await q('#backToAssets').click();await ready();await create();
  await page.evaluate(()=>window.releaseReference());
  assert.equal(await thumbs.count(),0);
  assert.equal(await q('#assetPrompt').inputValue(),'');
  await q('#backToAssets').click();await ready();await q('#closeAssets').click();
  assert.deepEqual(await state(),last,'leaving generation must not change the scene');
  assert.equal(requests.length,sent);
  assert.deepEqual(other,[]);
  assert.deepEqual(errors,[]);
  console.log('Reference attachments, prompt isolation, retries, cancellation, manual handoff, Browser AI, rigging, reuse and layouts passed.');
}finally{await browser.close()}

