// Exercise the built editor and inspect each director's actual input offline.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const url='http://127.0.0.1:4318/',errors=[],requests=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>errors.push(error));
  await page.route(/^https?:/,route=>route.abort());
  await page.route(url,route=>route.fulfill({path:fileURLToPath(new URL('../Mooncut.html',import.meta.url)),contentType:'text/html'}));
  await page.route(url+'config',route=>route.fulfill({json:{model:'Codex'}}));
  await page.route(url+'direct',route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{edits:[]}});
  });
  await page.goto(url);
  await page.waitForFunction(()=>mode==='server'&&!busy);
  const q=s=>page.locator(s),button=q('#region'),range=q('#regionRange'),box=q('#chat textarea');
  const send=async text=>{
    await box.fill(text);await box.press('Enter');
    await page.waitForFunction(()=>!busy);
  };
  await q('#advanced').click();
  await q('#newProject').click();
  await q('#menu').getByText('Bear & Moon demo').click();
  await page.evaluate(()=>selectLayer('bear'));
  const original=await page.evaluate(()=>scene);
  const ruler=await q('#ruler').boundingBox();
  const x=f=>ruler.x+f*ruler.width/original.length,y=ruler.y+10;
  await page.mouse.click(x(30),y);
  assert.equal(await button.textContent(),'Start Region');
  await button.click();
  assert.equal(await button.textContent(),'End Region');
  assert.equal(await range.textContent(),'30 · 1 frame · 0.03s');
  const cut=await q('#cutSegment').boundingBox();
  await page.mouse.click(x(0),y);
  assert.equal(await range.textContent(),'0–30 · 31 frames · 1.03s');
  await page.mouse.move(x(30),y);await page.mouse.down();
  await page.mouse.move(x(59),y,{steps:5});
  assert.equal(await range.textContent(),'30–59 · 30 frames · 1.00s');
  assert.equal((await q('#cutSegment').boundingBox()).x,cut.x);
  await page.mouse.up();
  await send('Animate the scene');
  assert.ok(!('region' in requests[0]),'An unfinished region must stay local');
  await button.click();
  assert.equal(await button.textContent(),'Clear Region');
  await page.mouse.click(x(90),y);
  assert.equal(await range.textContent(),'30–59 · 30 frames · 1.00s');
  await send('Animate the scene');
  const region={from:30,to:59,frameCount:30};
  assert.deepEqual(requests[1].region,region);
  assert.equal(requests[1].allowRetime,false);
  assert.equal(requests[1].frame,90);
  assert.equal(requests[1].selected,'bear');
  assert.equal(requests[1].direction,'Animate the scene');
  assert.deepEqual(await page.evaluate(()=>scene),original);
  await page.evaluate(()=>setZoom(3));
  for(const selector of ['#ruler','#cursorArea']){
    const band=await page.evaluate(selector=>{
      const el=$(selector),style=getComputedStyle(el,'::before'),rect=el.getBoundingClientRect();
      return {left:rect.x+parseFloat(style.left),width:parseFloat(style.width)};
    },selector);
    const r=await q('#ruler').boundingBox();
    assert.ok(Math.abs(band.left-r.x-.2*r.width)<.5&&Math.abs(band.width-.2*r.width)<.5);
  }
  await q('#advanced').click();
  assert.ok(await q('#regionHint').isVisible());
  assert.equal(await q('#regionHint span').textContent(),'AI region · Frames 30–59 · 1.00s');
  await box.fill('Make the bear wave');
  await q('#engine').click();await q('dialog').getByText('Use another chat',{exact:true}).click();
  const prompt=await q('dialog textarea').inputValue();
  assert.match(prompt,/region\.from through region\.to/);
  assert.deepEqual(JSON.parse(prompt.split('\n').at(-1)).region,region);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    Object.defineProperty(window,'LanguageModel',{value:{async create(){
      return {async prompt(input){window.received=JSON.parse(input.split('\n').at(-1));return '{"edits":[]}'},destroy(){}};
    }}});
    choose('browser');
  });
  await send('Make the bear wave');
  assert.deepEqual(await page.evaluate(()=>window.received.region),region);
  await q('#advanced').click();
  await page.evaluate(()=>choose('server'));
  await send('Make a 10 second scene and have the bear wave');
  assert.deepEqual(requests[2].region,{from:60,to:118,frameCount:59});
  assert.equal(await range.textContent(),'30–59 · 30 frames · 1.00s','A proposed retime leaves the current selection intact');
  await box.fill('Make this segment 10 seconds');
  assert.ok(await q('#lengthHint').isHidden());
  await button.click();
  assert.equal(await q('#lengthHint').innerText(),'10 s');
  assert.equal(await button.textContent(),'Start Region');
  assert.ok(!await q('#regionHint').isVisible());
  assert.equal(await range.textContent(),'');
  await send('Animate the scene');
  assert.ok(!('region' in requests[3]));
  assert.equal(requests[3].allowRetime,true);

  // Mark backwards, retime the scene, then undo without rounding away the selection.
  await q('#last').click();await button.click();await q('#first').click();await button.click();
  assert.equal(await range.textContent(),'0–149 · 150 frames · 5.00s');
  // Selecting a shader keeps the region readout clear of the segment and zoom controls.
  await page.evaluate(()=>{
    const [name,shader]=exampleBackgrounds[0];
    assets.set('testBackdrop',shader);
    commit(Scene.withShader(Scene.resize(scene,1800),'testBackdrop',name));
    selectLayer(scene.layers[0].id);
  });
  assert.equal(await range.textContent(),'0–1799 · 1800 frames · 60.00s');
  for(const width of [1440,1280,1259,1160,1024,881,640,586,540,410,375,341,320]){
    await page.setViewportSize({width,height:820});
    assert.ok(await page.evaluate(()=>{
      const bar=$('.toolbar'),readout=$('#regionRange').getBoundingClientRect();
      const clear=selector=>{
        const b=$(selector).getBoundingClientRect();
        return b.right<=readout.left||b.left>=readout.right||b.bottom<=readout.top||b.top>=readout.bottom;
      };
      return bar.scrollWidth<=bar.clientWidth&&readout.width>0&&readout.bottom<=bar.getBoundingClientRect().bottom&&
        ['#add','#cutSegment','#trackModes','#zoomIn'].every(clear);
    }),'Toolbar at '+width+'px');
  }
  assert.match(await q('#regionTools').ariaSnapshot(),/0–1799 · 1800 frames · 60\.00s/);
  await page.setViewportSize({width:1440,height:900});
  await q('#undo').click();
  assert.equal(await range.textContent(),'0–149 · 150 frames · 5.00s');
  await button.click();await button.press('Space');await button.press('Space');
  assert.equal(await range.textContent(),'0 · 1 frame · 0.03s');
  assert.equal(await page.evaluate(()=>playing),false);
  await page.evaluate(()=>Scenes.change(Movie.add));
  assert.equal(await button.textContent(),'Start Region');
  assert.equal(await page.evaluate(()=>snapshot('Next scene').region),undefined);
  assert.deepEqual(errors,[]);
  console.log('Region scrubbing, agent inputs, zoom, retiming, layouts and scene changes passed.');
}finally{await browser.close()}
