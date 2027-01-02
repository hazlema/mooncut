// Run the bundled app with both GitHub and the local bridge intercepted.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const html=new URL('../MoonCut.html',import.meta.url),base='http://127.0.0.1:4319/private/';
const api='https://api.github.com/repos/hazlema/mooncut/releases/latest';
const browser=await chromium.launch(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e));
  const el=s=>page.locator(s),calls=[];
  let release={tag_name:'v0.10.0'},status=200;
  await page.route('**/*',route=>{
    const req=route.request(),url=req.url();
    if(url===base||url===html.href)return route.fulfill({path:fileURLToPath(html),contentType:'text/html'});
    if(url===base+'config')return route.fulfill({json:{}});
    if(url===base+'updates'||url===api){
      calls.push({url,headers:req.headers(),body:req.postData()});
      return route.fulfill({status:url===api?200:status,json:release,headers:{'Access-Control-Allow-Origin':'*'}});
    }
    return route.abort();
  });
  await page.addInitScript(()=>{window.mooncutDesktop=location.protocol==='http:'});
  const done=()=>page.waitForFunction(()=>!document.querySelector('#checkVersion').disabled);
  const open=async()=>{
    await el('#project').click();
    await el('#menu').getByText(/updates|available/).click();
  };
  await page.goto(base);
  await el('header .brand').click();
  const about=el('dialog .about');
  assert.deepEqual(await about.locator('a').evaluateAll(links=>links.map(a=>a.href)),[
    'https://github.com/hazlema/moondraw','https://github.com/hazlema/mooncut',
    'https://github.com/hazlema/moongen','https://www.frostyscorner.info/'
  ]);
  assert.deepEqual(await about.locator('.about-credits > *').allTextContents(),['Frosty ↗','Astra','Opus','Neon']);
  assert.ok(await about.getByRole('button',{name:'Make the cow jump again'}).isVisible());
  await page.emulateMedia({reducedMotion:'reduce'});
  await about.locator('button').waitFor({state:'hidden'});
  assert.equal(await about.evaluate(el=>el.getAnimations({subtree:true}).length),0);
  await page.keyboard.press('Escape');
  await el('#project').click();
  await el('#menu').getByText('About MoonCut').click();
  assert.ok(await about.locator('[data-part=cow]').isVisible());
  await el('dialog .foot button').click();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await el('#welcomeUpdates').click();
  assert.equal(await el('#autoUpdates').isChecked(),false);
  assert.equal(calls.length,0,'Browser automation should stay out of the usage tally');
  // Simulate an ordinary launch with all update requests still intercepted.
  await page.addInitScript(()=>Object.defineProperty(navigator,'webdriver',{value:false}));
  await page.reload();await el('#welcomeUpdates').click();await done();
  assert.equal(await el('#autoUpdates').isChecked(),true);
  assert.equal(await el('#releaseUrl').inputValue(),'https://github.com/hazlema/mooncut/releases/latest');
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,base+'updates');
  assert.equal(calls[0].headers.origin,new URL(base).origin);
  assert.equal(calls[0].body,'{}');
  assert.match(await el('#versionStatus').textContent(),/0\.10\.0 is available/);
  await el('#checkVersion').click();await done();
  assert.equal(calls[1].url,api);
  assert.equal(calls[1].headers.referer,undefined);
  assert.equal(calls[1].body,null);
  await page.reload();await open();
  assert.equal(await el('#autoUpdates').isChecked(),true);
  assert.equal(calls.length,2);
  assert.ok(await el('#project.hasUpdate').count());
  status=502;
  await page.evaluate(()=>localStorage.removeItem('mooncut.updates.day'));
  await page.reload();await open();await done();
  assert.match(await el('#versionStatus').textContent(),/Couldn’t/);
  assert.ok(await el('#project.hasUpdate').count());
  assert.equal(calls.length,3);
  await page.reload();await open();
  assert.equal(calls.length,3,'A failed startup check must not retry on every reload');
  for(const bad of [{tag_name:'v2.0.0',prerelease:true},{tag_name:'v2.0.0',draft:true},{tag_name:'<img>'}]){
    release=bad;
    await el('#checkVersion').click();await done();
    assert.match(await el('#versionStatus').textContent(),/Couldn’t/);
    assert.ok(await el('#project.hasUpdate').count());
  }
  status=404;release={tag_name:'v'+await page.evaluate(()=>mooncutVersion)};
  await page.evaluate(()=>localStorage.removeItem('mooncut.updates.day'));
  await page.reload();await open();await done();
  assert.deepEqual(calls.slice(-2).map(c=>c.url),[base+'updates',api]);
  assert.match(await el('#versionStatus').textContent(),/up to date/);
  await el('#autoUpdates').uncheck();
  const count=calls.length;
  await page.evaluate(()=>localStorage.removeItem('mooncut.updates.day'));
  await page.reload();await open();
  assert.equal(calls.length,count);
  assert.equal(await el('#autoUpdates').isChecked(),false);
  await page.goto(html.href);await open();await done();
  assert.equal(await el('#autoUpdates').isChecked(),true);
  assert.equal(calls.length,count+1);
  assert.equal(calls.at(-1).url,api);
  assert.equal(calls.at(-1).headers.referer,undefined);
  assert.match(await el('#versionStatus').textContent(),/up to date/);
  assert.deepEqual(errors,[]);
  console.log('Update settings, manual checks, daily limits, release validation and standalone fallback passed.');
}finally{await browser.close()}
