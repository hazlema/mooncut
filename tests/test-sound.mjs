// Exercise the Sound protocol without a login, an external download or a paid request.
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import S from '../src/scene.js';
import {makeHandler} from '../server/server.mjs';
import {makeSound} from '../server/sound.mjs';

const voice='voice_vc_example00001_abcdefabcdefabcdefabcdefabcdefab';
const take={action:'speak',voice,text:'Hello, "Mooncut"!\nOver here.',direction:'Dry and quiet.',seconds:3.2};
const voices={structuredContent:{voices:[{voice_id:voice,description:'Test host',secret:'excluded'}]}};
const pcm=Buffer.from(S.speech.wav({samples:new Float32Array([0,.05,-.05,0]),sampleRate:24000}));
const url='https://sdmnttest1.oaiusercontent.com/test.wav?private';
const link={type:'resource_link',uri:'sediment://example',mimeType:'audio/wav',size:pcm.length,
  name:'sound-3.2s-123456789abc.wav',_meta:{'openai/downloadUrl':url}};
const done={content:[link,{type:'text',text:'Task ID: example'}]};
const sample={content:[{type:'audio',mimeType:'audio/wav',data:pcm.toString('base64')}]};
const host='127.0.0.1:'+(process.env.PORT||4318);
async function post(handler,data,headers={}){
  const req={method:'POST',url:'/sound',headers:{host,origin:'http://'+host,'content-type':'application/json',...headers},
    setEncoding(){},async *[Symbol.asyncIterator](){yield JSON.stringify(data)}};
  const res={setHeader(){},once(){},writeHead(code,headers){this.code=code;this.headers=headers},
    end(body){this.body=Buffer.isBuffer(body)?body:JSON.parse(body)}};
  await handler(req,res);
  return res;
}

test('Sound profiles keep acting direction and omit take timing, words and unrelated data',()=>{
  const {isSound,validSettings,validSeconds,profile,estimateSeconds}=S.speech;
  const p={voice,voiceName:'Night host',direction:take.direction};
  assert.ok(isSound(voice)&&validSettings(p));
  assert.deepEqual(profile({...p,seconds:3.2,text:'private',pitch:5,speed:1,cues:[]}),p);
  assert.ok(!validSettings({...p,direction:'x'.repeat(501)}));
  assert.ok(!validSettings({...p,voiceName:''}));
  assert.ok(!validSettings({...p,voice:'voice_personal_private'}));
  assert.deepEqual(profile({...S.speech.defaults,...{direction:'unused'}}),S.speech.defaults);
  for(const n of [1,1.1,59.9,60])assert.ok(validSeconds(n));
  for(const n of [0,.9,1.01,'2',NaN,Infinity,60.1,null,{}])assert.ok(!validSeconds(n));
  assert.ok(estimateSeconds('Are you there? Yes!')>estimateSeconds('Are you there yes'));
  assert.ok(validSeconds(estimateSeconds('Hello!')));
});

test('loopback rejects cross-site, oversized and non-speech requests before invoking Codex',async()=>{
  let opened=0;
  const sound=makeSound({session:run=>{opened++;return run({voices:()=>voices})}});
  const handler=makeHandler({sound});
  for(const headers of [{host:'other:4318'},{origin:'https://example.invalid'},{'content-type':'text/plain'}])
    assert.equal((await post(handler,take,headers)).code,403);
  assert.equal((await post(handler,{...take,text:'a'.repeat(8193)})).code,413);
  for(const data of [null,[],{}, {action:'constructor'},{action:'get_audio_result',task_id:'id'},
    {...take,direction:null},{...take,text:'  '},{...take,voice:'voice_personal_xxx'},
    {...take,text:'x'.repeat(501)},{...take,seconds:60.01},{...take,source_state:'/tmp/no'},
    {...take,scene:{}},{action:'voices',source:'personal'},{action:'sample',voice,url}])
    assert.equal((await post(handler,data)).code,400);
  assert.equal(opened,0);
  assert.equal((await post(handler,{...take,voice:voice+'2'})).code,400);
  assert.equal(opened,1);
  const catalog=await post(handler,{action:'voices'});
  assert.deepEqual(catalog.body,{voices:[{id:voice,description:'Test host'}]});
  assert.equal(opened,1);
  const failure=await post(makeHandler({sound:()=>{throw Error('private credentials')}}),take);
  assert.equal(failure.code,502);assert.doesNotMatch(JSON.stringify(failure.body),/private/);
});

test('Codex RPC uses an ephemeral read-only thread and calls only the four Sound tools',{skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mooncut-rpc-test-')),bin=join(dir,'fake.cjs'),log=join(dir,'calls');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const responses={'sound.list_voices':voices,'sound.get_voice':sample,'sound.extend_audio':{
    structuredContent:{task_id:'example',status:'unknown'}},'sound.get_audio_result':done};
  const script=[
    '#!/usr/bin/env node',
    'const log='+JSON.stringify(log)+', tools='+JSON.stringify(responses)+';',
    'require("node:readline").createInterface({input:process.stdin}).on("line",line=>{',
    ' const {method,id,params}=JSON.parse(line);',
    ' require("node:fs").appendFileSync(log,JSON.stringify({method,params,args:process.argv.slice(2)})+"\\n");',
    ' if(method==="initialized")return;',
    ' const result=method==="thread/start"?{thread:{id:"test-thread"}}:',
    ' method==="mcpServerStatus/list"?{data:[{name:"codex_apps",tools}]}:',
    ' method==="mcpServer/tool/call"?tools[params.tool]:{};',
    ' console.log(JSON.stringify({id,result}));',
    '});'
  ].join('\n');
  await writeFile(bin,script,{mode:0o700});
  const requests=[];
  const sound=makeSound({bin,request:async (path,opts)=>{requests.push({path,opts});return new Response(pcm)}});
  const handler=makeHandler({sound});
  const audition=await post(handler,{action:'sample',voice}),line=await post(handler,take);
  assert.equal(audition.code,200);assert.equal(line.code,200);
  assert.equal(line.headers['Content-Type'],'audio/wav');
  assert.equal(line.headers['Cache-Control'],'no-store');
  assert.ok(line.body.equals(audition.body)&&line.body.length===pcm.length);
  assert.equal(line.body.readInt16LE(46),pcm.readInt16LE(46)*10);
  assert.equal(line.body.readInt16LE(48),-line.body.readInt16LE(46));
  assert.equal(requests.length,1);assert.equal(requests[0].path,url);
  assert.equal(requests[0].opts.redirect,'error');
  const calls=(await readFile(log,'utf8')).trim().split('\n').map(row=>JSON.parse(row));
  for(const {method,params,args} of calls){
    assert.ok(['initialize','initialized','thread/start','mcpServerStatus/list','mcpServer/tool/call'].includes(method));
    assert.deepEqual(args.slice(0,2),['app-server','--stdio']);
    assert.ok(!args.join(' ').includes('Mooncut'));
    if(method==='thread/start'){
      assert.ok(params.ephemeral);assert.equal(params.approvalPolicy,'never');
      assert.equal(params.sandbox,'read-only');assert.notEqual(params.cwd,process.cwd());
    }
    if(method==='mcpServer/tool/call'){
      assert.equal(params.threadId,'test-thread');assert.equal(params.server,'codex_apps');
    }
  }
  const actions=calls.filter(c=>c.method==='mcpServer/tool/call').map(c=>c.params);
  assert.deepEqual(actions.map(c=>c.tool),Object.keys(responses));
  assert.deepEqual(actions[0].arguments,{source:'voicecaster'});
  assert.deepEqual(actions[1].arguments,{voice_id:voice,include_preview:true});
  const args=actions[2].arguments;
  assert.deepEqual(Object.keys(args).sort(),['caption','seconds','transcript','voice_id']);
  assert.equal(args.voice_id,voice);assert.equal(args.seconds,take.seconds);
  assert.equal(args.transcript[0].text,take.text);
  assert.ok(args.transcript[0].start>0&&args.transcript[0].end<take.seconds);
  assert.ok(args.caption.description.includes(take.direction)&&!args.caption.description.includes(take.text));
  assert.deepEqual(actions[3].arguments,{task_id:'example'});
});

test('Sound checks the same receipt once for a stale link and never re-renders a failure',async()=>{
  let jobs=0,checks=0,gets=0;
  const session=run=>run({voices:()=>voices,speak(){jobs++;return done},result(id){checks++;assert.equal(id,'example');return done}});
  const bridge=makeSound({session,request:async()=>++gets===1?new Response(null,{status:403}):new Response(pcm)});
  assert.ok(Buffer.isBuffer(await bridge(take)));
  assert.deepEqual([jobs,checks,gets],[1,1,2]);
  for(const [result,expected] of [
    [{isError:true,content:[{type:'text',text:'moderation_blocked hidden-data'}]},/blocked this clip/],
    [{structuredContent:{status:'failed',error:{code:'resource_exhausted'}}},/usage limit/],
    [{structuredContent:{status:'pending',task_id:'example',retry_after_seconds:1000}},/confirm completion/]
  ]){
    const bad=makeSound({session:run=>run({voices:()=>voices,speak(){jobs++;return result},result(){checks++}})});
    await assert.rejects(bad(take),expected);
  }
  assert.deepEqual([jobs,checks],[4,1]);
});

test('Sound downloads only exact, complete WAVs from the trusted plugin shard',async()=>{
  for(const changes of [{uri:'file:///test'},{name:'../track.wav'},{size:1e9},{mimeType:'application/octet-stream'},
    ...['https://sdmnt1.oaiusercontent.com@other.invalid/','http://sdmnt1.oaiusercontent.com/',
      'https://sdmnt1.oaiusercontent.com.other.invalid/','file:///tmp/no'].map(value=>({_meta:{'openai/downloadUrl':value}}))]){
    let fetched=false;
    const sound=makeSound({session:run=>run({voices:()=>voices,speak:()=>({content:[{...link,...changes}]})}),
      request:()=>{fetched=true;throw Error('unexpected download')}});
    await assert.rejects(sound(take),/usable WAV/);assert.ok(!fetched);
  }
  for(const bytes of [pcm.subarray(1),Buffer.alloc(pcm.length),Buffer.concat([pcm,pcm])]){
    const sound=makeSound({session:run=>run({voices:()=>voices,speak:()=>({content:[link]})}),
      request:async()=>new Response(bytes)});
    await assert.rejects(sound(take),/usable WAV/);
  }
});

test('Sound cancels before launch and reports a missing CLI without disclosing paths',async()=>{
  const sound=makeSound({bin:'/missing/private-path/mooncut-codex'});
  await assert.rejects(sound(take,{signal:AbortSignal.abort()}),{name:'AbortError'});
  await assert.rejects(sound({action:'voices'}),/Codex CLI was not found/);
});

test('an unconfirmed Sound submission resumes its own ID once with identical inputs',async()=>{
  const calls=[];
  const sound=makeSound({session:run=>run({voices:()=>voices,speak(args){
    calls.push(args);
    return {structuredContent:{status:'unconfirmed',task_id:'existing'}};
  }})});
  await assert.rejects(sound(take),/confirm completion/);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],{...calls[0],retry_task_id:'existing'});
});

test('cancelling a pending Sound generation stops status checks and does not submit a replacement',async()=>{
  const controller=new AbortController();
  let submitted,attempts=0,polls=0;
  const started=new Promise(resolve=>{submitted=resolve});
  const sound=makeSound({session:run=>run({voices:()=>voices,speak(){
    attempts++;submitted();
    return {structuredContent:{status:'pending',task_id:'existing',wait_seconds:30}};
  },result(){polls++;return done}})});
  const response=sound(take,{signal:controller.signal});
  await started;
  controller.abort();
  await assert.rejects(response,{name:'AbortError'});
  assert.deepEqual([attempts,polls],[1,0]);
});
