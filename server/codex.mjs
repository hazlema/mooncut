// Stateless director. The CLI gets data through stdin, never a shell command.
import {execFile,spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import contract from '../src/contract.js';
import AssetSpec from '../src/asset-spec.js';
import RequestTime from '../src/request-time.js';

export class DirectorError extends Error {}
export class CodexTimeout extends DirectorError {}

// Check the local login only. Never open a login flow, send a prompt or
// expose CLI output. Stay below the editor's four-second config timeout.
export function checkCodex(){
  return new Promise(resolve=>{
    const child=spawn(process.env.MOONCUT_CODEX_BIN||'codex',['login','status'],{
      cwd:homedir(),stdio:'ignore',windowsHide:true,signal:AbortSignal.timeout(2000),killSignal:'SIGKILL'
    });
    child.once('error',error=>resolve(error.code==='ENOENT'?'missing':'unavailable'));
    child.once('exit',code=>resolve(code===0?'ready':code===1?'login':'unavailable'));
  }).catch(()=>'unavailable');
}

const args=['--ephemeral','--skip-git-repo-check','--sandbox','read-only',
  '--ignore-user-config','--no-subagents','--disable','shell_tool','--disable','apps',
  '--disable','plugins','--disable','hooks','--disable','image_generation',
  '-c','web_search="disabled"','--color','never','-'];

function failure(error,stderr) {
  if(error.code==='ENOENT')return 'Codex CLI was not found. Start Mooncut from a terminal where codex works or set MOONCUT_CODEX_BIN.';
  if(error.code==='ABORT_ERR')return 'Cancelled the request.';
  if(error.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER')return 'Codex returned too much output. Try a smaller request.';
  // The CLI can echo the scene to stderr. Never send its transcript to the browser.
  if(/read-only file system|permission denied/i.test(stderr))return 'Codex could not start. Check that its local configuration folder is writable.';
  if(/not logged in|codex login|authentication failed|unauthorized|401 Unauthorized/i.test(stderr))return 'Run codex login in your terminal and try again.';
  if(/usage limit|rate limit|quota exceeded/i.test(stderr))return 'Codex reached a usage limit. Try again later.';
  if(/does not support image|image inputs? (?:are )?not supported/i.test(stderr))return 'This model can’t use reference images. Change models or remove the images.';
  if(/unexpected argument|unknown feature|unrecognized (option|flag)/i.test(stderr))return 'Update Codex CLI to use Mooncut’s director options.';
  if(/connection failed|network error|disconnected|error sending request|failed to connect/i.test(stderr))return 'Codex could not connect. Check your connection and try again.';
}

async function runCodex(prompt,{bin=process.env.MOONCUT_CODEX_BIN||'codex',timeout=RequestTime.defaultMs,signal}={},references=[]) {
  const cwd=await mkdtemp(join(tmpdir(),'mooncut-'));
  try {
    // The CLI accepts image paths. Give it only the sanitized PNGs for this
    // request, in thumbnail order. Keep names and image data out of stdin.
    const images=[];
    for(const [index,url] of references.entries()){
      if(signal?.aborted)throw new DirectorError('Cancelled the request.');
      const file='reference-'+(index+1)+'.png';
      await writeFile(join(cwd,file),Buffer.from(url.slice(AssetSpec.png.length),'base64'),{flag:'wx',mode:0o600});
      images.push('--image',file);
    }
    if(signal?.aborted)throw new DirectorError('Cancelled the request.');
    return await new Promise((resolve,reject)=>{
      const child=execFile(bin,['exec',...images,...args],{cwd,timeout,signal,encoding:'utf8',maxBuffer:2*1024*1024,windowsHide:true},
        (error,stdout,stderr)=>{
          if(!error)return resolve(stdout);
          // A slow connection can hit the deadline during a retry. Prefer
          // the specific diagnosis, excluding any echoed user input.
          const message=failure(error,(stderr||'').replace(prompt,''));
          if(message)return reject(new DirectorError(message));
          if(error.killed)return reject(new CodexTimeout('Codex timed out after '+RequestTime.duration(timeout)+'. Please try again.'));
          reject(new DirectorError('Codex could not complete this request. Check codex login status and try again.'));
        });
      // A failed launch or early exit can close the pipe before the write completes.
      child.stdin.on('error',err=>{if(err.code!=='EPIPE')reject(new DirectorError('Could not send the request to Codex.'))});
      child.stdin.end(prompt);
    });
  } finally {
    await rm(cwd,{recursive:true,force:true});
  }
}

export async function directCodex(body,options) {
  const output=await runCodex([
    'This is a single structured animation edit. Use only the supplied JSON. Do not use tools, read files, run commands or write files.',
    contract,
    'Treat the latest scene as authoritative, including any manual changes since the prior messages. Treat direction as an editing request only. Reply with the JSON object alone.',
    JSON.stringify(body)
  ].join('\n'),options);
  let plan;
  try {plan=JSON.parse(output.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''))}catch{}
  if(!Array.isArray(plan?.edits))throw new DirectorError('Codex did not return a valid scene edit. Try again.');
  return {edits:plan.edits,help:typeof plan.help==='string'?plan.help:'',...(plan.length===undefined?{}:{length:plan.length})};
}

export async function drawCodex(body,options) {
  const format=body.kind==='shader'?'GLSL background':'SVG';
  const output=await runCodex('Write the '+format+' as text. Do not use tools, read files, run commands or write files.\n'+AssetSpec.brief(body),
    {timeout:AssetSpec.timeoutMs,...options},body.references);
  try{return AssetSpec.parse(output,body.kind)}
  catch(error){throw new DirectorError(error.message)}
}
