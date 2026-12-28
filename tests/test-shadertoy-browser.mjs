// The real editor, shader compiler, server handler and temporary disk folders.
// Reject any model request. Set MOONCUT_TEST_SHADER to exercise a local Image pass.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {makeHandler} from '../server/server.mjs';
import {makeLibrary} from '../server/library.mjs';

const url='http://127.0.0.1:'+(process.env.PORT||'4318')+'/';
const temp=await mkdtemp(join(tmpdir(),'mooncut-toy-')),folder=join(temp,'Backgrounds');
const store=makeLibrary(join(temp,'Workspaces'),folder);
const noModel=()=>assert.fail('Unexpected provider call');
const handle=makeHandler({library:store,generate:noModel,run:noModel});
const sample=process.env.MOONCUT_TEST_SHADER?await readFile(process.env.MOONCUT_TEST_SHADER,'utf8'):
  `precision highp float;
#define COUNT 99
mat2 rot(float a){return mat2(cos(a), sin(a), -sin(a), cos(a));}
void mainImage(out vec4 color, in vec2 coord){
  vec2 p=(coord*2.-iResolution.xy)/iResolution.y;
  p=rot(iTime)*p;
  float v=0.;
  for(int i=0;i<COUNT;i++)v+=cos(p.x*3.+float(i)*.01);
  color=vec4(.4+.4*v/99.,.45+.35*sin(5.*p.y),.8,0.);
}
`;
const green='void mainImage(out vec4 c,in vec2 p){ c=vec4(0.,1.,0.,0.); }';
const problem='void mainImage(out vec4 c,in vec2 p){\n  c=ERROR_HERE;\n}';
const file=(name,data)=>({name,mimeType:'text/plain',buffer:Buffer.from(data)});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors=[];
try{
  await mkdir(folder);
  const put=(name,text)=>writeFile(join(folder,name),text);
  await put('Mirrors.glsl',sample);
  const page=await browser.newPage({viewport:{width:1350,height:850}});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  await page.route('**/*',async route=>{
    const request=route.request(),target=new URL(request.url());
    assert.equal(target.origin+'/',url);
    assert.ok(['/','/config','/library'].includes(target.pathname),target.pathname);
    const req={url:target.pathname,method:request.method(),headers:{...request.headers(),host:target.host},
      setEncoding(){},async *[Symbol.asyncIterator](){yield request.postData()}};
    const res={setHeader(){},once(){},writeHead(status,headers){this.status=status;this.headers=headers},end(body){this.body=body}};
    await handle(req,res);
    await route.fulfill({status:res.status,body:res.body,headers:res.headers});
  });
  const q=s=>page.locator(s),click=s=>q(s).click(),tile=name=>q('.shaderTile').filter({hasText:name});
  const ready=()=>q('dialog[open] .assetLayout:not([aria-busy])').waitFor();
  const refresh=async()=>{await click('#refreshShaders');await ready()};
  const done=async()=>{await click('#doneAssets');await q('dialog').waitFor({state:'hidden'})};
  const open=async()=>{await click('#openAssets');await ready();await click('#assetBackgrounds');await ready()};
  const state=()=>page.evaluate(()=>({scene,frame,undo:undoStack.length,media:files.size}));
  const shot=async name=>{if(process.env.MOONCUT_TEST_SHOTS)await page.screenshot({path:join(process.env.MOONCUT_TEST_SHOTS,name+'.png')})};
  const layout=async(width,selectors)=>{
    await page.setViewportSize({width,height:width>=1000?850:755});
    for(const sel of selectors)assert.ok(await q(sel).evaluate(el=>el.scrollWidth<=el.clientWidth+1),sel+' at '+width);
  };
  await page.goto(url);
  // Check both language versions and the actual uniforms on the GPU.
  // Even shaders that use alpha for intermediate values fill the layer.
  const pixels=await page.evaluate(()=>{
    const screen=document.createElement('canvas');screen.width=320;screen.height=180;
    const ctx=screen.getContext('2d');
    return ['100','300 es'].map(version=>{
      const source='#version '+version+'\nvoid mainImage(out vec4 c, in vec2 p){'+
        'bool ok=iTime==1.5 && iGlobalTime==iTime && iFrame==45 && iFrameRate==30. && abs(iTimeDelta-1./30.)<.0001'+
        ' && all(equal(iMouse,vec4(160.,90.,0.,0.))) && all(equal(iResolution,vec3(320.,180.,1.)))'+
        ' && all(equal(p,vec2(.5,179.5)));c=ok?vec4(1.,0.,1.,0.):vec4(0.);}';
      ShaderArt.paint(ctx,source,1.5,0,320);
      return [...ctx.getImageData(0,0,1,1).data];
    });
  });
  assert.deepEqual(pixels,[[255,0,255,255],[255,0,255,255]]);
  const before=await state();
  await open();
  await tile('Mirrors').locator('img').waitFor();
  assert.equal(await q('.shaderTile').count(),16);
  await shot('folder');
  for(const width of [390,320,760,1350]){
    await layout(width,['.assetTools','#backgroundTools','#assetResults']);
    if(width===390)await shot('folder-mobile');
  }
  await click('#pasteShader');
  assert.ok(await q('#assetPrompt').isHidden());
  assert.ok(await q('#generateSource').isHidden());
  assert.ok(await q('#assetReply').evaluate(t=>t===document.activeElement));
  await q('#assetReply').fill(sample);
  await q('#assetReply').press('Control+Enter');
  await q('#generatedShader').waitFor();
  await q('#generatedName').fill('My tunnel');
  await shot('paste');
  for(const width of [390,320,760,1350]){
    await layout(width,['.generateTop','.generateBody','#generatedActions']);
    await q('#useGenerated').scrollIntoViewIfNeeded();
    if(width===390)await shot('paste-mobile');
  }
  await q('#assetReply').fill(problem);
  assert.ok(await q('#useGenerated').isDisabled());
  await click('#previewReply');
  assert.match(await q('#generateStatus').innerText(),/Line 2/);
  assert.ok(await q('#saveGenerated').isDisabled());
  await q('#assetReply').fill(green.replace('1.','iChannel0'));
  await click('#previewReply');
  assert.match(await q('#generateStatus').innerText(),/iChannel0/);
  assert.deepEqual(await state(),before);
  await page.keyboard.press('Escape');
  assert.deepEqual((await store({action:'list'})).items,[]);
  // Direct paste while browsing must not swallow ordinary search text.
  const paste=(text,switchTab=false)=>page.evaluate(({text,switchTab})=>{
    if(switchTab)document.querySelector('#assetBackgrounds').click();
    const data=new DataTransfer();data.setData('text/plain',text);
    return document.activeElement.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  },{text,switchTab});
  await q('#assetSearch').focus();
  assert.equal(await paste('A regular search'),true);
  await click('#assetAll');await ready();
  assert.equal(await paste(sample),true);
  // Paste immediately as the tab switches, before folder scanning finishes.
  assert.equal(await paste(sample,true),false);
  await q('#generatedShader').waitFor();
  assert.equal(await q('#assetReply').inputValue(),sample);
  await q('#generatedName').fill('Saved tunnel');
  await click('#useGenerated');
  await page.waitForFunction(()=>scene.layers[0].name==='Saved tunnel');
  await ready();assert.equal(await tile('Mirrors').count(),0);
  const saved=(await store({action:'list'})).items;
  assert.equal(saved.length,1);assert.equal(saved[0].kind,'shader');
  assert.equal(await store({action:'read',id:saved[0].id}),sample);
  const original=await state();
  await put('Mirrors.glsl',green);
  await put('Faulty.frag',problem);
  await put('Missing-channel.glsl',green.replace('1.','iChannel0'));
  await refresh();
  await tile('Mirrors').locator('img').waitFor();
  await tile('Faulty').getByText('Check shader').waitFor();
  await tile('Faulty').click();await ready();
  assert.match(await q('#assetNotice').textContent(),/Line 2/);
  await tile('Missing channel').click();await ready();
  assert.match(await q('#assetNotice').textContent(),/iChannel0/);
  assert.deepEqual(await state(),original);
  await tile('Mirrors').click();await ready();
  assert.equal((await state()).scene.layers[0].name,'Mirrors');
  assert.equal((await store({action:'list'})).items.length,1);
  await click('#assetRecent');await ready();
  assert.deepEqual(await q('.assetLabel').allTextContents(),['Mirrors','Saved tunnel']);
  assert.equal(await tile('Mirrors').getAttribute('aria-pressed'),'true');
  await click('#assetBackgrounds');await ready();
  await unlink(join(folder,'Mirrors.glsl'));
  await refresh();assert.equal(await tile('Mirrors').count(),0);
  await click('#assetRecent');await ready();
  assert.deepEqual(await q('.assetLabel').allTextContents(),['Saved tunnel']);
  await done();
  const pixel=()=>page.evaluate(()=>[...canvas.getContext('2d').getImageData(8,8,1,1).data]);
  assert.deepEqual(await pixel(),[0,255,0,255]);
  const request=await page.evaluate(()=>snapshot('Slow the background'));
  assert.ok(request.scene.layers[0].shadertoy);
  assert.ok(!request.scene.layers[0].available.includes('accent'));
  assert.ok(!JSON.stringify(request).includes('mainImage'));
  await click('#advanced');await click('[data-edit=canvas]');
  assert.equal(await q('dialog [name=accent]').count(),0);
  assert.equal(await q('dialog [name=speed]').count(),1);
  assert.equal(await q('#issue').textContent(),'');
  await page.keyboard.press('Escape');
  const doc=await page.evaluate(()=>Movie.encode(Scenes.project(),files,AssetBrowser.location()));
  assert.deepEqual(Object.values(doc.media),[green]);
  await page.reload();
  await q('#load').setInputFiles(file('movie.mooncut',JSON.stringify(doc)));
  await page.waitForFunction(()=>scene.layers[0].name==='Mirrors');
  assert.deepEqual(await pixel(),[0,255,0,255]);
  await page.close();
  const offline=await browser.newPage();
  offline.on('pageerror',e=>errors.push(e));
  await offline.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return kind==='webgl2'?null:get.call(this,kind,...args);
    };
  });
  await offline.goto(new URL('../Mooncut.html',import.meta.url).href);
  await offline.locator('#openAssets').click();
  await offline.locator('#assetBackgrounds').click();
  await offline.locator('#pasteShader').click();
  assert.ok(await offline.locator('#refreshShaders').isHidden());
  await offline.locator('#assetReply').evaluate((el,code)=>{
    el.value=code;el.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste',bubbles:true}));
  },green);
  await offline.locator('#generatedShader').waitFor();
  await offline.locator('#saveGenerated').click();
  await offline.locator('#assetGenerator').waitFor({state:'hidden'});
  assert.ok(await offline.evaluate(()=>!Scene.isShader(scene.layers[0])));
  await offline.locator('#doneAssets').click();
  await offline.locator('#preview').drop({files:[file('Other.frag',green.replace('0.,1.,0.','1.,0.,0.'))]});
  await offline.waitForFunction(()=>scene.layers[0].name==='Other');
  await offline.evaluate(()=>AssetBrowser.ready());
  assert.deepEqual(errors,[]);
  console.log('Shadertoy preview, paste, save, disk refresh, per-file errors, standalone drop and portable movies passed.');
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
