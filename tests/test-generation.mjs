import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import AssetSpec from '../src/asset-spec.js';
import RequestTime from '../src/request-time.js';
import {draw,makeHandler} from '../server/server.mjs';
import {drawCodex} from '../server/codex.mjs';

const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 68"><circle cx="34" cy="34" r="32"/></svg>';
const drawing={name:'Ink',svg};
const body={prompt:'A circle of ink. Keep it transparent around the outside.'};
// Two distinct one-pixel PNGs from a browser canvas.
const references=[
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWI6YmL+HwAAAP//1nB9pQAAAAZJREFUAwAFKAIx1AruvAAAAABJRU5ErkJggg==',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWIyrV/wHwAAAP//7C7MOQAAAAZJREFUAwAEnwJWf3GVtwAAAABJRU5ErkJggg=='
];
const host='127.0.0.1:'+(process.env.PORT||4318);
async function send(handle,payload,options={}){
  const req={url:options.config?'/config':'/generate-asset',method:options.config?'GET':'POST',headers:{host,origin:'http://'+host,'content-type':'application/json',...options.headers},
    setEncoding(){},async *[Symbol.asyncIterator](){yield JSON.stringify(payload)}};
  const res={setHeader(){},once(method,fn){if(method==='close')this.close=fn},writeHead(n){this.status=n},end(s){this.result=JSON.parse(s)}};
  await handle(req,res);
  return res;
}
test('drawing briefs carry one description and parse either SVG or structured text',()=>{
  const brief=AssetSpec.brief(body);
  assert.match(brief,/data-part/);
  assert.deepEqual(JSON.parse(brief.split('\n').at(-1)),body);
  assert.deepEqual(AssetSpec.parse('\x60\x60\x60json\n'+JSON.stringify(drawing)+'\n\x60\x60\x60'),drawing);
  assert.deepEqual(AssetSpec.parse('<?xml version="1.0"?>\n'+svg),{name:'',svg});
  assert.deepEqual(AssetSpec.parse({...drawing,edits:[{}]}),drawing);
  for(const invalid of [{edits:[]},'text',null,'<svg><rect/>','<svg>'+'a'.repeat(200000)+'</svg>'])
    assert.throws(()=>AssetSpec.parse(invalid),/complete SVG/);
});
test('local drawing route isolates provider requests from scene and storage',async()=>{
  const calls=[];
  const fail=()=>{throw Error('Unexpected scene or library access')};
  const handler=makeHandler({run:fail,library:fail,generate:async(data,{signal})=>{
    calls.push(data);assert.ok(!signal.aborted);return {...drawing,edits:[]};
  }});
  for(const headers of [{host:'site.invalid'},{origin:'https://site.invalid'},{'content-type':'text/plain'}])
    assert.equal((await send(handler,body,{headers})).status,403);
  for(const data of [null,{},[],{prompt:'  '},{prompt:'x'.repeat(2001)},{...body,scene:{}},{...body,media:'art'}])
    assert.equal((await send(handler,data)).status,400);
  assert.equal((await send(handler,{prompt:'X'.repeat(17000)})).status,413);
  assert.deepEqual(calls,[]);
  const result=await send(handler,{prompt:'  '+body.prompt+'  '});
  assert.equal(result.status,200);
  assert.deepEqual(result.result,drawing);
  assert.deepEqual(calls,[body]);
  const bad=await send(makeHandler({generate:()=>({edits:[]})}),body);
  assert.equal(bad.status,502);assert.match(bad.result.error,/SVG/);
  const error=await send(makeHandler({generate:()=>{throw Error('private provider logs')}}),body);
  assert.equal(error.status,502);assert.doesNotMatch(error.result.error,/private/);
});
test('background generation uses the chosen provider and the same explicit reference boundary',async()=>{
  const data={kind:'shader',prompt:'Waves in the moonlight',references};
  const glsl='vec3 bg(vec2 p,float t,float lvl,vec3 a,vec3 b){return mix(a,b,.5+.5*sin(t+p.x+lvl));}';
  const art={name:'Moon waves',glsl};
  const calls=[];
  const handler=makeHandler({generate:request=>{calls.push(request);return {...art,edits:[{}]}}});
  assert.ok((await send(handler,null,{config:true})).result.shaderBackgrounds);
  for(const invalid of [{...data,kind:'script'},{...data,scene:{}},{...data,source:glsl}])
    assert.equal((await send(handler,invalid)).status,400);
  assert.deepEqual((await send(handler,data)).result,art);
  assert.deepEqual(calls,[data]);
  const bad=await send(makeHandler({generate:()=>drawing}),data);
  assert.equal(bad.status,502);assert.match(bad.result.error,/GLSL/);
  const brief=AssetSpec.brief(data);
  assert.match(brief,/vec3 bg\(vec2 p, float t, float lvl, vec3 a, vec3 b\)/);
  assert.doesNotMatch(brief,/base64|data-part|iVBOR/);
  assert.deepEqual(JSON.parse(brief.split('\n').at(-1)),{prompt:data.prompt});
  const provider=await draw(data,{base:'http://localhost:4319',model:'test'},async(_,opts)=>{
    const {messages}=JSON.parse(opts.body);
    assert.match(messages[0].content,/2 attached reference images/);
    assert.match(messages[0].content,/GLSL/);
    assert.deepEqual(messages[1].content.slice(1).map(i=>i.image_url.url),references);
    return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(art)}}]})};
  });
  assert.deepEqual(provider,art);
});
test('drawing references are ordered, bounded PNGs, never filenames, arbitrary URLs or parts of the text prompt',async()=>{
  const calls=[];
  const handle=makeHandler({generate:data=>{calls.push(data);return drawing}});
  assert.equal((await send(handle,null,{config:true})).result.assetReferences,true);
  const brief=AssetSpec.brief({...body,references});
  assert.match(brief,/2 attached reference images.*numbered from 1/);
  assert.doesNotMatch(brief,/base64|iVBOR/);
  assert.deepEqual(JSON.parse(brief.split('\n').at(-1)),body);
  assert.deepEqual(AssetSpec.request({...body,references:[]}),body);
  const tooWide=Buffer.from(references[0].split(',')[1],'base64');
  tooWide.writeUInt32BE(AssetSpec.referenceSize+1,16);
  for(const invalid of [null,{},'local.png',[{file:'test.png'}],['https://example.invalid/other.png'],
    ['data:image/svg+xml;base64,AAAA'],['data:image/png;base64,AAAA'],[references[0].slice(0,-4)],
    [AssetSpec.png+tooWide.toString('base64')],Array(AssetSpec.maxReferences+1).fill(references[0])]){
    const res=await send(handle,{...body,references:invalid});
    assert.equal(res.status,400);assert.match(res.result.error,/reference/i);
  }
  assert.equal((await send(handle,{...body,references,scene:{}})).status,400);
  assert.deepEqual(calls,[]);
  for(const images of [references.slice(0,1),references,Array(AssetSpec.maxReferences).fill(references[1])]){
    const request={...body,references:images};
    assert.equal((await send(handle,request)).status,200);
    assert.deepEqual(calls.pop(),request);
  }
});
test('compatible models get image content separately from the text, without a silent text-only retry',async()=>{
  const config={base:'http://localhost:8888/v1',model:'vision-test'};
  const result=await draw({...body,references},config,async(url,opts)=>{
    const {messages}=JSON.parse(opts.body);
    assert.match(messages[0].content,/2 attached reference images/);
    assert.deepEqual(messages[1].content,[{type:'text',text:JSON.stringify(body)},
      ...references.map(url=>({type:'image_url',image_url:{url}}))]);
    return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(drawing)}}]})};
  });
  assert.deepEqual(result,drawing);
  let attempts=0;
  await assert.rejects(draw({...body,references},config,async()=>{attempts++;return {ok:false,status:400}}),/accepts images/);
  assert.equal(attempts,1);
});
test('Codex receives private PNG files in thumbnail order and cleans up after success, failure and cancellation',
  {skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mooncut-reference-test-')),bin=join(dir,'codex');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const stub=function(){
    const fs=require('node:fs'),args=process.argv.slice(2),text=fs.readFileSync(0,'utf8');
    const {prompt}=JSON.parse(text.trim().split('\n').at(-1));
    const paths=args.filter((_,i)=>args[i-1]==='--image');
    const files=paths.map(file=>({mode:fs.statSync(file).mode&0o777,url:'data:image/png;base64,'+fs.readFileSync(file,'base64')}));
    const state={cwd:process.cwd(),names:fs.readdirSync('.'),args,text,files};
    fs.writeFileSync(__dirname+'/capture.tmp',JSON.stringify(state));
    fs.renameSync(__dirname+'/capture.tmp',__dirname+'/'+prompt+'.json');
    if(prompt==='cancel')setTimeout(()=>process.exit(1),5000);
    else if(prompt==='error')process.exit(1);
    else fs.writeSync(1,JSON.stringify({name:'Ink',svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle r="1"/></svg>'}));
  };
  await writeFile(bin,'#!/usr/bin/env node\n('+stub.toString()+')();',{mode:0o700});
  for(const prompt of ['draw','error','cancel']){
    const controller=new AbortController(),file=join(dir,prompt+'.json');
    const job=drawCodex({prompt,references},{bin,signal:controller.signal});
    if(prompt==='draw')assert.equal((await job).name,'Ink');
    else if(prompt==='error')await assert.rejects(job,/could not complete/);
    else{
      for(let i=0;i<100&&!await readFile(file).catch(()=>null);i++)await new Promise(resolve=>setTimeout(resolve,10));
      controller.abort();await assert.rejects(job,/Cancelled/);
    }
    const {cwd,names,args,text,files}=JSON.parse(await readFile(file,'utf8'));
    assert.deepEqual(names,['reference-1.png','reference-2.png']);
    assert.deepEqual(files,references.map(url=>({url,mode:0o600})));
    assert.equal(args[0],'exec');assert.equal(args.at(-1),'-');
    assert.ok(args.includes('--ephemeral')&&args.includes('read-only')&&args.includes('--no-subagents'));
    assert.deepEqual(JSON.parse(text.split('\n').at(-1)),{prompt});
    assert.doesNotMatch(text,/base64|\.png/);
    await assert.rejects(readFile(cwd),{code:'ENOENT'});
  }
});
test('drawings get the limit advertised to the editor, including a local override',async()=>{
  for(const settings of [{},{assetTimeoutMs:240000}]){
    let allotted;
    const handle=makeHandler({...settings,generate:async(data,{timeout})=>{allotted=timeout;return drawing}});
    const config=(await send(handle,null,{config:true})).result;
    const result=await send(handle,body);
    assert.equal(result.status,200);
    assert.equal(allotted,settings.assetTimeoutMs??RequestTime.fromSeconds(process.env.MOONCUT_ASSET_TIMEOUT_SECONDS));
    assert.equal(allotted,config.assetTimeoutMs);
  }
});
test('an upstream drawing timeout reports the model and duration without exposing its response',async()=>{
  const handler=makeHandler({name:'Studio',assetTimeoutMs:60000,generate:async()=>{
    throw Object.assign(Error('sensitive model details'),{name:'TimeoutError'});
  }});
  const response=await send(handler,body);
  assert.equal(response.status,504);
  assert.match(response.result.error,/Studio.*1 minute\b/);
  assert.doesNotMatch(response.result.error,/sensitive/);
});
test('compatible provider draws SVG through the existing JSON transport and accepts cancellation',async()=>{
  const config={base:'http://localhost:8888/v1/',model:'drawing-test',key:'test-only'};
  const controller=new AbortController();
  const result=await draw(body,config,async(url,opts)=>{
    assert.equal(url,'http://localhost:8888/v1/chat/completions');
    const data=JSON.parse(opts.body);
    assert.equal(data.response_format.type,'json_object');
    assert.equal(data.messages[0].content,AssetSpec.instructions);
    assert.deepEqual(JSON.parse(data.messages[1].content),body);
    assert.equal(opts.headers.Authorization,'Bearer test-only');
    assert.equal(opts.redirect,'error');
    return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(drawing)}}]})};
  },controller.signal);
  assert.deepEqual(result,drawing);
  await assert.rejects(draw(body,config,async(url,{signal})=>{
    controller.abort();assert.ok(signal.aborted);throw Error('stopped');
  },controller.signal),/stopped/);
});
test('Codex drawing runs in an empty directory without tools or a scene',{skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mooncut-drawing-cli-'));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const bin=join(dir,'codex');
  const stub=function(){
    const fs=require('node:fs'),args=process.argv.slice(2),input=fs.readFileSync(0,'utf8');
    const request=JSON.parse(input.trim().split('\n').at(-1));
    if(args[0]!=='exec'||args.at(-1)!=='-'||args[args.indexOf('--sandbox')+1]!=='read-only'||
      !args.includes('--ephemeral')||!args.includes('--no-subagents')||!args.includes('shell_tool')||
      args.includes(request.prompt)||Object.keys(request).length!==1||!input.includes(request.prompt==='sky'?'vec3 bg(':'data-part')||
      input.includes('animation director')||fs.readdirSync('.').length)process.exit(4);
    if(request.prompt==='slow'||request.prompt==='offline'){
      fs.writeSync(2,input+'\n');
      if(request.prompt==='offline')fs.writeSync(2,'ERROR: failed to connect, retrying. Private details\n');
      setTimeout(()=>process.exit(3),5000);
    }
    else if(request.prompt==='sky')fs.writeSync(1,JSON.stringify({name:'Sky',glsl:'vec3 bg(vec2 p,float t,float lvl,vec3 a,vec3 b){return b;}'}));
    else if(request.prompt==='bad')fs.writeSync(1,'{"edits":[]}');
    else fs.writeSync(1,JSON.stringify({name:'CLI asset',svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1Z"/></svg>'}));
  };
  await writeFile(bin,'#!/usr/bin/env node\n('+stub.toString()+')();',{mode:0o700});
  const art=await drawCodex(body,{bin});
  assert.equal(art.name,'CLI asset');
  assert.match(art.svg,/path/);
  assert.equal((await drawCodex({kind:'shader',prompt:'sky'},{bin})).name,'Sky');
  await assert.rejects(drawCodex({prompt:'bad'},{bin}),/complete SVG/);
  const controller=new AbortController();
  const task=drawCodex({prompt:'slow'},{bin,signal:controller.signal});
  setTimeout(()=>controller.abort(),60);
  await assert.rejects(task,/Cancelled/);
  const handler=makeHandler({name:'Codex',assetTimeoutMs:240,
    generate:(data,options)=>drawCodex(data,{bin,timeout:500,...options})});
  const late=await send(handler,{prompt:'slow'});
  assert.equal(late.status,504);
  assert.match(late.result.error,/Codex.*1 second\b/);
  const offline=await send(handler,{prompt:'offline'});
  assert.equal(offline.status,502);
  assert.match(offline.result.error,/connect/i);
  assert.doesNotMatch(offline.result.error,/Private details|offline|data-part/);
});

