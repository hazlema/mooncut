// Optional loopback bridge. No credential or media bytes are stored in HTML.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import contract from '../src/contract.js';
import AssetSpec from '../src/asset-spec.js';
import RequestTime from '../src/request-time.js';
import {checkCodex,directCodex,drawCodex,DirectorError,CodexTimeout} from './codex.mjs';
import {makeLibrary} from './library.mjs';
import {makeSound} from './sound.mjs';
import {SoundError} from './codex-sound.mjs';
const {MOONCUT_MODEL:model='',MOONCUT_API_KEY:key='',MOONCUT_BASE_URL:base='http://127.0.0.1:11434/v1',PORT='4318'}=process.env;
const drawingLimit=RequestTime.fromSeconds(process.env.MOONCUT_ASSET_TIMEOUT_SECONDS);
const editLimit=RequestTime.fromSeconds(process.env.MOONCUT_EDIT_TIMEOUT_SECONDS);
async function complete(instructions,body,config,request,signal,timeoutMs,references=[]) {
  const headers={'Content-Type':'application/json'};
  if(config.key)headers.Authorization='Bearer '+config.key;
  const timeout=AbortSignal.timeout(timeoutMs);
  const text=JSON.stringify(body);
  const content=references.length?[{type:'text',text},...references.map(url=>({type:'image_url',image_url:{url}}))]:text;
  const response=await request(config.base.replace(/\/$/,'')+'/chat/completions',{
    method:'POST',headers,signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'error',
    body:JSON.stringify({model:config.model,messages:[{role:'system',content:instructions},{role:'user',content}],response_format:{type:'json_object'}})
  });
  if(references.length&&[400,415,422].includes(response.status))
    throw new DirectorError('The drawing model rejected this request. Check that it accepts images or try fewer references.');
  if(!response.ok) throw Error('Model responded with HTTP '+response.status);
  return (await response.json()).choices[0].message.content;
}
export async function direct(body,config,request=fetch,signal,timeout=editLimit) {
  const plan=JSON.parse(await complete(contract,body,config,request,signal,timeout));
  if(!Array.isArray(plan?.edits))throw Error('Invalid edit');
  return {edits:plan.edits,help:plan.help,...(plan.length===undefined?{}:{length:plan.length})};
}
export async function draw(body,config,request=fetch,signal,timeout=AssetSpec.timeoutMs){
  const {prompt,references=[],kind}=AssetSpec.request(body);
  return AssetSpec.parse(await complete(AssetSpec.directions(references.length,kind),{prompt},config,request,signal,timeout,references),kind);
}
// An explicit compatible model opts into the previous HTTP provider.
export function makeHandler({name=model||'Codex',port=PORT,library=makeLibrary(),sound=makeSound(),assetTimeoutMs=drawingLimit,editTimeoutMs=editLimit,
  fetchVersion=fetch,
  editor=new URL('../MoonCut.html',import.meta.url),voices=new URL('../Voices/',import.meta.url),
  run=model?(data,{signal,timeout})=>direct(data,{model,base,key},fetch,signal,timeout):directCodex,
  generate=model?(data,{signal,timeout})=>draw(data,{model,base,key},fetch,signal,timeout):drawCodex}={}) {
  const suffix=Number(port)===80?'':':'+port;
  let login;
  return async function handle(req,res) {
    function send(code,obj){
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));
    }
    const host=req.headers.host;
    if(!['127.0.0.1'+suffix,'localhost'+suffix].includes(host))return send(403,{});
    res.setHeader('X-Frame-Options','DENY');
    const chunk=/^\/Voices\/((?:kokoro|data-\d{1,3})\.js)$/.exec(req.url);
    if(req.method==='GET'&&chunk){
      const bytes=await readFile(new URL(chunk[1],voices)).catch(()=>null);
      if(!bytes)return send(404,{});
      res.writeHead(200,{'Content-Type':'text/javascript','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-cache'});
      return res.end(bytes);
    }
    if(req.method==='GET'&&req.url==='/') {
      // Read on navigation so rebuilding never forces a restart or disrupts an open tab.
      const html=await readFile(editor).catch(()=>null);
      if(!html?.length)return send(503,{error:'The editor is unavailable. Rebuild MoonCut.html and refresh.'});
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      return res.end(html);
    }
    if(req.method==='GET'&&req.url==='/config'){
      // Share one check across this server's windows. A configured HTTP
      // director can edit and draw independently of Codex and Sound.
      const codexStatus=await (login??=checkCodex()),ready=codexStatus==='ready';
      return send(200,{model:ready||run!==directCodex?name:'',codexStatus,codexSound:ready&&!!sound,
        generateAssets:ready||generate!==drawCodex,assetLibrary:'disk',workspaceMovies:true,workspaceProjects:true,
        shaderBackgrounds:true,shaderFolder:true,assetReferences:true,assetTimeoutMs,editTimeoutMs});
    }
    const local=req.url==='/library',art=req.url==='/generate-asset',talk=!!sound&&req.url==='/sound';
    if(req.method!=='POST'||(!local&&!art&&!talk&&req.url!=='/direct'&&req.url!=='/updates'))return send(404,{});
    if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403,{});
    if(req.url==='/updates'){
      // Release downloads redirect across origins. Fetch only the public version
      // file, without forwarding any part of the editor request to GitHub.
      try{
        const response=await fetchVersion('https://github.com/hazlema/mooncut/releases/latest/download/mooncut-version.json',
          {signal:AbortSignal.timeout(8000)});
        if(!response.ok)return send(response.status===404?404:502,{});
        const {tag_name}=await response.json();
        return send(200,{tag_name});
      }catch{return send(502,{})}
    }
    let shader=false;
    try {
      let body='';req.setEncoding('utf8');
      for await (const piece of req){
        body+=piece;
        if(talk&&body.length>8192)return send(413,{error:'Use a shorter line and acting direction.'});
        if(art&&body.length>AssetSpec.requestLimit)return send(413,{error:'These images are too large. Try fewer references.'});
        if(!art&&body.length>(local?46*1024*1024:256000))return send(413,{error:local?
          'Too large for the workspace. Use Publish → Project Export to keep an editable copy, or choose an asset under 32 MB.':
          'This scene is too large to send. Simplify it or use fewer layers.'});
      }
      let data;
      try{data=JSON.parse(body)}catch{return send(400,{error:'Invalid request.'})}
      if(local){
        if(!data||typeof data.action!=='string')return send(400,{error:'Invalid library request.'});
        return send(200,{result:await library(data)});
      }
      const controller=new AbortController();
      res.once('close',()=>{if(!res.writableEnded)controller.abort()});
      if(talk){
        const result=await sound(data,{signal:controller.signal});
        if(res.destroyed)return;
        if(!Buffer.isBuffer(result))return send(200,result);
        res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':result.length,'Cache-Control':'no-store'});
        return res.end(result);
      }
      if(art){
        shader=data?.kind==='shader';
        if(body.length>16000&&!data?.references?.length)return send(413,{error:'Describe one asset in up to 2,000 characters.'});
        try{data=AssetSpec.request(data)}catch(error){return send(400,{error:error.message})}
      }else if(data?.references!==undefined||typeof data?.direction!=='string'||!data.direction.trim()||!Array.isArray(data.scene?.layers)||
        data.scene.layers.some(m=>!m||typeof m!=='object'||'data' in m||'asset' in m||'source' in m))
        return send(400,{error:'Expected a direction and scene metadata.'});
      const options={signal:controller.signal,timeout:art?assetTimeoutMs:editTimeoutMs};
      const result=art?AssetSpec.parse(await generate(data,options),data.kind):await run(data,options);
      if(!res.destroyed)send(200,result);
    }catch(err){
      if(local)return send(400,{error:err.code==='ENOENT'?'This file is missing from Workspaces. Import it again to restore it.':
        (err.code||err instanceof SyntaxError)?'Check the Workspaces folder and its permissions.':err.message});
      if(res.destroyed)return;
      if(talk)return err instanceof SoundError?send(err.status,{error:err.message}):send(502,{error:'Could not reach OpenAI Sound.'});
      if(err instanceof CodexTimeout||err.name==='TimeoutError')
        return send(504,{error:art?AssetSpec.timeoutMessage(name,assetTimeoutMs):RequestTime.editTimeout(name,editTimeoutMs)});
      send(502,{error:err instanceof DirectorError?err.message:
        shader?'The model did not return a complete GLSL background. Try a simpler description.':
        art?'The model did not return a complete SVG. Try a simpler description.':'No valid edit returned by the configured model.'});
    }
  };
}
export const handle=makeHandler();
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  http.createServer(handle).listen(Number(PORT),'127.0.0.1',()=>{
    console.log('MoonCut on http://127.0.0.1:'+PORT+(model?' · '+model:''));
  });
}
