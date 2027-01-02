// Exercise the same child process and pipe used by the native window. Run
// it outside the checkout so a cwd-dependent build can't pass accidentally.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

// Release checks run this file with the extracted Node executable and server.
const entry=process.env.MOONCUT_TEST_RESOURCES?
  join(process.env.MOONCUT_TEST_RESOURCES,'server','desktop.mjs'):
  fileURLToPath(new URL('../server/desktop.mjs',import.meta.url));
const examples=new URL('../Examples/',import.meta.url);

async function launch(t,home,port='0',env={}){
  const child=spawn(process.execPath,[entry],{
    cwd:home,env:{MOONCUT_HOME:home,MOONCUT_DESKTOP_PORT:port,PORT:'4318',HOME:home,
      MOONCUT_CODEX_BIN:join(home,'no-codex'),...env},
    stdio:['pipe','pipe','inherit']
  });
  const exited=once(child,'exit');
  t.after(async()=>{
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
    await exited;
  });
  const output=createInterface({input:child.stdout});
  const [message]=await once(output,'line',{signal:AbortSignal.timeout(5000)});
  output.close();
  return {message,exited,async close(){
    child.stdin.end();
    assert.deepEqual(await exited,[0,null]);
  }};
}

test('desktop advertises only available directors and voices',async t=>{
  const home=await mkdtemp(join(tmpdir(),'mooncut providers-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  async function config(env){
    const app=await launch(t,home,'0',env);
    try{
      const result=await (await fetch(new URL('config',app.message))).json();
      assert.equal(result.assetLibrary,'disk');
      assert.equal(result.workspaceProjects,true);
      assert.ok(!JSON.stringify(result).includes('private-status'));
      return [result.model,result.generateAssets,result.codexSound,result.codexStatus];
    }finally{await app.close()}
  }
  assert.deepEqual(await config({}),['',false,false,'missing']);
  assert.deepEqual(await config({MOONCUT_MODEL:'Studio'}),['Studio',true,false,'missing']);
  if(process.platform==='win32')return;
  const bin=join(home,'Codex CLI');
  const check=async code=>{
    await writeFile(bin,'#!/bin/sh\n[ "$*" = "login status" ] || exit 2\necho private-status >&2\nexit '+code+'\n',{mode:0o755});
    return config({MOONCUT_CODEX_BIN:bin});
  };
  assert.deepEqual(await check(1),['',false,false,'login']);
  assert.deepEqual(await check(2),['',false,false,'unavailable']);
  assert.deepEqual(await check(0),['Codex',true,true,'ready']);
});

test('desktop owns its port, isolates the editor URL, and reopens saved examples',{timeout:20000},async t=>{
  const home=await mkdtemp(join(tmpdir(),'mooncut desktop-'));
  try{
    await mkdir(join(home,'Voices'));
    await writeFile(join(home,'Voices','kokoro.js'),'// test pack');
    const first=await launch(t,home);
    const editor=new URL(first.message);
    assert.equal(editor.hostname,'127.0.0.1');
    assert.match(editor.pathname,/^\/[a-f0-9-]{36}\/$/);
    const page=await fetch(editor);
    assert.equal(page.status,200);
    assert.match(await page.text(),/<title>MoonCut/);
    const get=path=>fetch(new URL(path,editor));
    assert.equal((await get('/')).status,404);
    assert.equal((await get('/config')).status,404);
    assert.equal((await (await get('config')).json()).workspaceProjects,true);
    assert.equal(await (await get('Voices/kokoro.js')).text(),'// test pack');
    assert.equal((await get('server/desktop.mjs')).status,404);
    const post=(url,command,origin=url.origin)=>fetch(new URL('library',url),{
      method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(command)
    });
    assert.equal((await post(editor,{action:'workspaces'},'https://example.org')).status,403);
    const second=await launch(t,home,editor.port);
    assert.equal(second.message,'IN_USE');
    assert.deepEqual(await second.exited,[1,null]);
    async function library(url,command){
      const response=await post(url,command);
      const data=await response.json();
      assert.equal(response.status,200,data.error);
      return data.result;
    }
    const workspace='default',saved=[];
    for(const name of (await readdir(examples)).filter(f=>f.endsWith('.mooncut'))){
      const doc=JSON.parse(await readFile(new URL(name,examples),'utf8'));
      doc.library={workspace,episode:null};
      const file=(doc.name||doc.scene.name)+'.mooncut',source=JSON.stringify(doc);
      const save={action:'saveMovie',workspace,file,source,preview:'',revision:null};
      const revision=await library(editor,save);
      saved.push({file,source,revision:await library(editor,{...save,revision})});
    }
    assert.ok(saved.some(({file})=>file==='Talking Bear.mooncut'));
    await first.close();
    const next=await launch(t,home,editor.port);
    const reopened=new URL(next.message);
    assert.equal(reopened.origin,editor.origin);
    assert.notEqual(reopened.pathname,editor.pathname);
    assert.equal((await get('config')).status,404);
    for(const {file,source,revision} of saved){
      const copy=await library(reopened,{action:'loadMovie',workspace,file,revision});
      assert.equal(copy,source,file);
    }
    await next.close();
  }finally{await rm(home,{recursive:true,force:true})}
});
