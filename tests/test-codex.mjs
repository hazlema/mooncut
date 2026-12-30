import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {direct,makeHandler} from '../server/server.mjs';
import {directCodex} from '../server/codex.mjs';
import RequestTime from '../src/request-time.js';
import S from '../src/scene.js';

const host='127.0.0.1:'+(process.env.PORT||'4318');
async function request(handler,data,{origin='http://'+host,url='/direct'}={}){
  const req={url,method:data?'POST':'GET',headers:{host,origin,'content-type':'application/json'},
    setEncoding(){},async *[Symbol.asyncIterator](){yield JSON.stringify(data)}};
  const res={setHeader(){},once(){},writeHead(n){this.code=n},end(s){this.data=JSON.parse(s)}};
  await handler(req,res);
  return res;
}
const sample={scene:S.blank(),frame:20,selected:null,conversation:[],direction:'Make a moving shape'};

test('refresh serves the latest editor without restarting the loopback server',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mooncut-editor-')),editor=join(dir,'Mooncut.html');
  t.after(()=>rm(dir,{force:true,recursive:true}));
  await writeFile(editor,'original');
  const handle=makeHandler({editor});
  async function refresh(){
    const res={setHeader(){},writeHead(code,headers){this.code=code;this.headers=headers},end(data){this.body=String(data)}};
    await handle({method:'GET',url:'/',headers:{host}},res);
    return res;
  }
  const first=await refresh();
  assert.equal(first.code,200);
  assert.ok(first.body==='original');
  await writeFile(editor,'rebuilt');
  const updated=await refresh();
  assert.equal(updated.body,'rebuilt');
  assert.equal(updated.headers['Cache-Control'],'no-store');
  await rm(editor);
  assert.equal((await refresh()).code,503);
  await writeFile(editor,'restored');
  assert.equal((await refresh()).body,'restored');
});

test('loopback director advertises Codex and rejects foreign origins and media',async()=>{
  let calls=0;
  const handler=makeHandler({name:'Codex',run:()=>{calls++;return {edits:[]}}});
  assert.equal((await request(handler,null,{url:'/config'})).data.model,'Codex');
  assert.equal((await request(handler,sample,{origin:'https://elsewhere.invalid'})).code,403);
  assert.equal((await request(handler,{...sample,scene:{layers:[{data:'bytes'}]}})).code,400);
  assert.equal((await request(handler,{...sample,references:['data:image/png;base64,AAAA']})).code,400);
  assert.equal((await request(handler,{...sample,direction:'a'.repeat(256001)})).code,413);
  assert.equal(calls,0);
});
test('request limits accept 1 to 3600 whole seconds and default to ten minutes',()=>{
  for(const seconds of [undefined,'','0','-1','1.5','garbage','3601'])
    assert.equal(RequestTime.fromSeconds(seconds),600000);
  for(const seconds of ['1','900','3600'])
    assert.equal(RequestTime.fromSeconds(seconds),Number(seconds)*1000);
});
test('directors get the advertised time budget independently of drawings',async()=>{
  for(const settings of [{},{editTimeoutMs:900000,assetTimeoutMs:180000}]){
    let allotted;
    const handler=makeHandler({...settings,run:(data,{timeout})=>{allotted=timeout;return {edits:[]}}});
    const config=(await request(handler,null,{url:'/config'})).data;
    assert.equal(config.editTimeoutMs,settings.editTimeoutMs??RequestTime.fromSeconds(process.env.MOONCUT_EDIT_TIMEOUT_SECONDS));
    assert.equal(config.assetTimeoutMs,settings.assetTimeoutMs??RequestTime.fromSeconds(process.env.MOONCUT_ASSET_TIMEOUT_SECONDS));
    assert.equal((await request(handler,sample)).code,200);
    assert.equal(allotted,config.editTimeoutMs);
  }
});
test('a compatible director receives both the edit timeout and client cancellation',async()=>{
  const config={base:'http://localhost:8888/v1',model:'test'};
  const stall=(_,opts)=>new Promise((resolve,reject)=>{
    const guard=setTimeout(()=>reject(Error('Provider did not stop')),500);
    opts.signal.addEventListener('abort',()=>{clearTimeout(guard);reject(opts.signal.reason)},{once:true});
  });
  await assert.rejects(direct(sample,config,stall,undefined,20),{name:'TimeoutError'});
  const controller=new AbortController();
  const pending=direct(sample,config,stall,controller.signal,10000);
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
});
test('a slow director returns a safe, specific timeout and does not retry',async()=>{
  let calls=0;
  const handler=makeHandler({name:'Studio',editTimeoutMs:185000,run:()=>{
    calls++;
    throw Object.assign(Error('private scene contents'),{name:'TimeoutError'});
  }});
  const res=await request(handler,sample);
  assert.equal(res.code,504);
  assert.match(res.data.error,/Studio timed out after 3 minutes 5 seconds/);
  assert.doesNotMatch(res.data.error,/private/);
  assert.equal(calls,1);
});
test('missing executable returns an actionable error to the editor',async()=>{
  const handler=makeHandler({run:data=>directCodex(data,{bin:join(tmpdir(),'mooncut-cli-does-not-exist')})});
  const res=await request(handler,sample);
  assert.equal(res.code,502);
  assert.match(res.data.error,/MOONCUT_CODEX_BIN/);
});

// Real child process for the transport, deterministic responses instead of a paid turn.
test('Codex CLI protocol and scene round trip',{skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'test-mooncut-'));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const bin=join(dir,'codex');
  await writeFile(bin,`#!/usr/bin/env node
const fs=require('node:fs');
const args=process.argv.slice(2);
const src=fs.readFileSync(0,'utf8');
const payload=JSON.parse(src.trim().split('\\n').at(-1));
if(args[0]!=='exec'||args.at(-1)!=='-'||!args.includes('--ephemeral')||
  args[args.indexOf('--sandbox')+1]!=='read-only'||args.includes('-p')||
  args.join(' ').includes(payload.direction)||fs.readdirSync('.').length||
  !src.includes('animation director'))process.exit(3);
if(payload.direction==='bad')fs.writeSync(1,'unexpected text');
else if(payload.direction==='longer')fs.writeSync(1,JSON.stringify({length:450,edits:[]}));
else if(payload.direction==='slow')setTimeout(()=>process.exit(1),5000);
else if(payload.direction==='fail'){fs.writeSync(2,'private scene contents');process.exit(1)}
else if(payload.selected){
  const layer=payload.scene.layers.find(l=>l.id===payload.selected);
  fs.writeSync(1,JSON.stringify({edits:[{id:layer.id,set:{color:'#ffbb22'}}],
    help:JSON.stringify([payload.frame,layer.keys.y,payload.conversation])}));
}else{
  fs.writeSync(1,JSON.stringify({edits:[{id:'dot',add:'circle',set:{from:0,to:40},
    keys:{x:[[0,1210],[40,60]],y:[[0,100],[40,150]]}}],help:payload.direction}));
}`,{mode:0o700});
  const handler=makeHandler({run:(body,opts)=>directCodex(body,{bin,...opts})});
  const direction='fly right to left "quoted" $HOME & ; |\nthen stop';
  const first=await request(handler,{...sample,direction});
  assert.equal(first.code,200);
  assert.equal(first.data.help,direction);
  assert.equal((await request(handler,{...sample,direction:'longer'})).data.length,450);
  const added=S.apply(sample.scene,first.data.edits);
  const moved=S.apply(added,[{id:'dot',set:{y:S.get(added,'dot').y+47}}]);
  const conversation=[{role:'user',text:direction}];
  const next=await request(handler,{...sample,direction:'Make it gold',selected:'dot',scene:moved,conversation});
  assert.deepEqual(JSON.parse(next.data.help),[20,[[0,147],[40,197]],conversation]);
  const final=S.apply(moved,next.data.edits);
  assert.equal(S.get(final,'dot').color,'#ffbb22');
  assert.deepEqual(S.get(final,'dot').keys,S.get(moved,'dot').keys);
  for(const direction of ['fail','bad']){
    const res=await request(handler,{...sample,direction});
    assert.equal(res.code,502);assert.doesNotMatch(res.data.error,/private scene contents/);
  }
  await assert.rejects(directCodex({...sample,direction:'slow'},{bin,timeout:100}),/timed out/);
  const short=makeHandler({editTimeoutMs:150,run:(body,opts)=>directCodex(body,{bin,...opts})});
  const timedOut=await request(short,{...sample,direction:'slow'});
  assert.equal(timedOut.code,504);
  assert.match(timedOut.data.error,/Codex timed out after 1 second\b/);
  const controller=new AbortController();
  const pending=directCodex({...sample,direction:'slow'},{bin,signal:controller.signal});
  setTimeout(()=>controller.abort(),60);
  await assert.rejects(pending,/Cancelled/);
});

test('update checks require a local POST and forward no editor data to GitHub',async()=>{
  const calls=[],url='/updates';
  const handle=makeHandler({fetchVersion:async(target,options)=>{
    calls.push({target,options});
    return Response.json({tag_name:'v1.2.3',extra:'ignored'});
  }});
  assert.equal((await request(handle,null,{url})).code,404);
  assert.equal((await request(handle,{}, {url,origin:'https://example.org'})).code,403);
  assert.equal(calls.length,0);
  const response=await request(handle,{url:'https://example.org',prompt:'private'},{url});
  assert.equal(response.code,200);
  assert.deepEqual(response.data,{tag_name:'v1.2.3'});
  assert.equal(calls.length,1);
  assert.equal(calls[0].target,'https://github.com/hazlema/mooncut/releases/latest/download/mooncut-version.json');
  assert.deepEqual(Object.keys(calls[0].options),['signal']);
  for(const [status,expected] of [[404,404],[500,502],[200,502]]){
    const broken=makeHandler({fetchVersion:async()=>new Response('invalid',{status})});
    assert.equal((await request(broken,{},{url})).code,expected);
  }
});
