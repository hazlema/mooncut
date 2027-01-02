// Open a copy of the standalone editor with no Examples folder or server.
import assert from 'node:assert/strict';
import {copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import Movie from '../src/movie.js';

const examples=[
  ['Pip and the Spotlight','Pip-and-the-Spotlight'],['Pip starter scene','Pip-starter'],
  ['Northern Lights','Northern-Lights'],['Three Scenes','Three-Scenes'],
  ['Postcard','Postcard'],['Shooting Star','Shooting-Star'],
  ['Fireside break · 15 s demo','Fireside-break'],['Talking Bear · voice demo','Talking-Bear']
];
const read=name=>readFile(new URL('../Examples/'+name,import.meta.url),'utf8');
// Imports allocate fresh IDs. Compare the actual artwork and sound behind them.
function unpack(doc){
  const movie=Movie.read(doc);
  for(const {scene} of movie.scenes)for(const layer of scene.layers){
    for(const part of [layer,layer.svg]){
      if(part?.asset&&Object.hasOwn(doc.media,part.asset))part.asset=doc.media[part.asset];
    }
  }
  return movie;
}
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const dir=await mkdtemp(join(tmpdir(),'mooncut-examples-')),html=join(dir,'MoonCut.html');
try{
  await copyFile(new URL('../MoonCut.html',import.meta.url),html);
  const page=await browser.newPage(),errors=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(html).href);
  const button=page.locator('#newProject'),menu=page.locator('#menu');
  await page.locator('#openScenes:enabled').waitFor();
  const home={workspace:'Stage',episode:'Rehearsal'};
  await page.evaluate(where=>AssetBrowser.activate(where),home);
  for(const [width,height] of [[320,460],[844,390],[1366,768]]){
    await page.setViewportSize({width,height});
    await button.press('Enter');
    const r=await menu.boundingBox(),b=await button.boundingBox();
    assert.ok(r.y>=b.y+b.height&&r.x+r.width<=width&&r.y+r.height<=height);
    assert.equal(await menu.locator('button:focus').textContent(),'Blank video');
    await page.keyboard.press('End');
    assert.equal(await menu.locator('button:focus').textContent(),'Talking Bear · voice demo');
    await page.keyboard.press('Escape');
    assert.ok(await menu.isHidden()&&await button.evaluate(b=>b===document.activeElement));
  }
  async function open(label){
    await button.click();
    await menu.getByRole('button',{name:label,exact:true}).click();
    await page.locator('#openScenes:enabled').waitFor();
    assert.ok(await menu.isHidden());
    assert.deepEqual(await page.evaluate(()=>AssetBrowser.location()),home);
    return unpack(await page.evaluate(()=>Movie.encode(Scenes.project(),files)));
  }
  for(const [label,file] of examples){
    const expected=unpack(JSON.parse(await read(file+'.mooncut')));
    if(file==='Talking-Bear')expected.scenes[0].frame=expected.scenes[0].scene.layers.find(l=>l.speech).from;
    assert.deepEqual(await open(label),expected,label);
    assert.equal(await page.evaluate(()=>{$('#playScene').click();pause();return frame}),0);
  }
  const starter=await open('Pip starter scene');
  // Desktop playback can reuse a full-frame SVG. Check the backdrop
  // against publishing and count how often the original gets rasterized.
  assert.deepEqual(await page.evaluate(()=>{
    const stage=scene.layers.find(l=>l.id==='stage'),img=assets.get(stage.asset);
    const shot={...scene,layers:[scene.layers[0],stage]};
    const screen=document.createElement('canvas');screen.width=1280;screen.height=720;
    const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage;
    let paints=0;
    proto.drawImage=function(source,...rest){
      if(source===img)paints++;
      return draw.call(this,source,...rest);
    };
    function render(preview){
      Art.draw(screen,shot,0,assets,false,1280,{preview});
      return screen.toDataURL();
    }
    try{
      window.mooncutDesktop=true;
      const first=render(true),second=render(true),count=paints;
      const exact=render(false);
      delete window.mooncutDesktop;
      render(true);
      return [first===second,first===exact,count,paints];
    }finally{proto.drawImage=draw;delete window.mooncutDesktop}
  }),[true,true,1,3]);
  const box=page.locator('#chat textarea');
  await box.fill(await read('Pip-animation.json'));await box.press('Enter');
  await page.waitForFunction(()=>undoStack.length===1);
  const finished=JSON.parse(await read('Pip-and-the-Spotlight.mooncut'));
  assert.deepEqual(await page.evaluate(()=>scene.layers.map(l=>l.keys)),finished.scene.layers.map(l=>l.keys));
  assert.deepEqual(await open('Pip starter scene'),starter);
  assert.equal(await page.evaluate(()=>undoStack.length),0);
  // The director may use the existing Encore stars to finish Pip's dance.
  await page.evaluate(()=>{
    Object.defineProperty(window,'LanguageModel',{value:{async create(){
      return {async prompt(input){
        window.received=JSON.parse(input.split('\n').at(-1));
        return JSON.stringify({length:300,edits:[
          {id:'pip',keys:{rotation:[[0,0],[299,10]]}},
          {id:'spot',keys:{x:[[0,100],[299,600]]}},
          {id:'glitter',keys:{opacity:[[270,0],[299,1]]}}
        ]});
      },destroy(){}};
    }}});
    choose('browser');
  });
  const original=await page.evaluate(()=>scene);
  for(const ending of ['segment 10 seconds','video 10 seconds long']){
    await box.fill('@Pip tries to escape but the @Spotlight finds him again. @Pip then shrugs and starts dancing. Please make this '+ending);
    await box.press('Enter');
    await page.waitForFunction(()=>!busy);
    const {received,scene}=await page.evaluate(()=>({received:window.received,scene}));
    assert.equal(received.requestedLength,300);
    assert.equal(received.scene.length,300);
    assert.equal(scene.length,300);
    assert.deepEqual(scene.layers.find(l=>l.name==='Encore stars').keys.opacity,[[270,0],[299,1]]);
    await page.locator('#undo').click();
    assert.deepEqual(await page.evaluate(()=>scene),original);
  }
  assert.deepEqual(errors,[]);
  console.log('Offline New menu, keyboard navigation, example projects, media and fresh copies passed.');
}finally{await browser.close();await rm(dir,{recursive:true,force:true})}
