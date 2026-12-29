// No real model, voice pack or credentials. Exercise the editor through
// the same private URL and provider states as the standalone app.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const html=await readFile(new URL('../Mooncut.html',import.meta.url));
const url='http://127.0.0.1:4319/desktop/',requests=[],errors=[];
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:1024,height:700}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  let config={model:'',codexStatus:'missing',codexSound:false,generateAssets:false};
  await page.addInitScript(()=>{window.mooncutDesktop=true});
  await page.route(/^https?:/,route=>{
    const path=route.request().url();
    if(path===url)return route.fulfill({contentType:'text/html',body:html});
    if(path===url+'config')return route.fulfill({json:config});
    if(path===url+'Voices/kokoro.js')return route.fulfill({status:404});
    requests.push(path);
    return route.abort();
  });
  const q=s=>page.locator(s);
  async function open(){
    await page.goto(url);
    await page.evaluate(()=>AssetStore.config);
    await q('#openScenes:enabled').waitFor();
  }
  await open();
  assert.equal(await q('#engine span').textContent(),'Quick edits');
  const setupButton=q('#ideas').getByRole('button',{name:'Set up Codex'});
  await setupButton.click();
  const setup=q('#dialog');
  assert.match(await setup.innerText(),/codex login/);
  assert.doesNotMatch(await setup.innerText(),/npm start/);
  assert.equal(await q('#codexGuide').inputValue(),'https://developers.openai.com/codex/cli/');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});
  });
  await q('#copyCodexGuide').click();
  assert.equal(await page.evaluate(()=>window.copied),'https://developers.openai.com/codex/cli/');
  assert.equal(await setup.getByRole('button',{name:'Codex',exact:true}).count(),0);
  await setup.getByRole('button',{name:'Quick edits'}).click();
  await q('#newProject').click();
  await q('#menu').getByText('Wave goodbye · rig demo',{exact:true}).click();
  await q('#talk').waitFor();
  assert.ok(await setupButton.isHidden());
  await q('#talk').click();
  await q('#talkEngine').waitFor();
  assert.ok(await q('#talkProvider option[value="sound"]').isDisabled());
  assert.ok(await q('#talkImport').isEnabled());
  await q('#cancelTalk').click();
  const prompt=q('#chat textarea');
  await prompt.fill('Make the spaceship bigger');
  await prompt.press('Enter');
  await page.waitForFunction(()=>undoStack.length>0);
  await q('#openAssets').click();
  await q('dialog[open] .assetLayout:not([aria-busy])').waitFor();
  await q('#newAsset').click();
  await q('#assetMenu').getByText('Generate asset').click();
  assert.equal(await q('#generateSource option[value="server"]').count(),0);
  assert.ok(await q('#copyAssetBrief').isVisible());
  assert.doesNotMatch(await q('#generateInfo').innerText(),/open Mooncut through the local server/);
  // Browser AI may be present, but it should only be used by choice.
  await page.addInitScript(()=>Object.defineProperty(window,'LanguageModel',{
    value:{availability:async()=>'available'},configurable:true
  }));
  config.codexStatus='login';
  await open();
  await page.waitForFunction(()=>nativeState==='available');
  assert.equal(await q('#engine span').textContent(),'Quick edits');
  await q('#engine').click();
  assert.match(await setup.innerText(),/codex login/);
  assert.equal(await q('#codexGuide').count(),0);
  assert.ok(await setup.getByRole('button',{name:'Browser AI'}).isVisible());
  config.codexStatus='unavailable';
  await open();
  await setupButton.click();
  assert.equal(await q('#engine span').textContent(),'Quick edits');
  assert.match(await setup.innerText(),/couldn’t check your Codex login/);
  config={...config,model:'Studio',generateAssets:true};
  await open();
  assert.equal(await q('#engine span').textContent(),'Studio');
  assert.ok(await setupButton.isHidden());
  config={model:'Codex',codexStatus:'ready',codexSound:true,generateAssets:true};
  await open();
  assert.equal(await q('#engine span').textContent(),'Codex');
  await q('#engine').click();
  assert.doesNotMatch(await setup.innerText(),/codex login/);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log('Offline editing, setup instructions and director selection passed.');
}finally{await browser.close()}
