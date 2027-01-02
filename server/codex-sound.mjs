// One read-only, ephemeral Codex session per Sound operation. The thread
// scopes the app connection. There is no model turn, shell or user prompt.
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

export class SoundError extends Error {
  constructor(message,status=502){super(message);this.status=status}
}
const unavailable='OpenAI Sound is unavailable. Check codex login and enable the Sound plugin in Codex.';
const disconnected='Lost the Codex connection. If you generated a line, check Sound history before requesting another take.';

export async function withSound(run,{bin=process.env.MOONCUT_CODEX_BIN||'codex',signal}={}){
  signal?.throwIfAborted();
  const cwd=await mkdtemp(join(tmpdir(),'mooncut-sound-'));
  try{
    const child=spawn(bin,['app-server','--stdio','--log-dir',cwd,
      '--disable','hooks','--disable','shell_tool','--disable','image_generation'],
      {cwd,stdio:['pipe','pipe','ignore'],windowsHide:true});
    const lines=createInterface({input:child.stdout});
    const send=message=>child.stdin.write(JSON.stringify(message)+'\n');
    // Requests are strictly sequential. Never forward CLI logs, RPC errors,
    // notifications, credentials or attachment metadata to the browser.
    let serial=0,current,failure;
    function fail(error){
      failure=error;
      current?.reject(error);current=null;
    }
    const lost=()=>fail(new SoundError(disconnected));
    const cancel=()=>fail(signal.reason);
    child.on('error',e=>fail(new SoundError(e.code==='ENOENT'?
      'Codex CLI was not found. Install Codex or set MOONCUT_CODEX_BIN.':unavailable)));
    child.once('exit',lost);
    child.stdin.on('error',lost);
    lines.on('error',lost);
    signal?.addEventListener('abort',cancel,{once:true});
    lines.on('line',line=>{
      let message;
      try{message=JSON.parse(line)}catch{return lost()}
      if(!message||message.id==null)return;
      if(message.method){
        // Refuse any server-initiated request, including approval prompts.
        send({id:message.id,error:{code:-32601,message:'Unsupported request'}});
        return;
      }
      if(!current||message.id!==current.id)return;
      if(message.error)current.reject(new SoundError(current.submitted?disconnected:unavailable));
      else current.resolve(message.result);
      current=null;
    });
    function rpc(method,params){
      signal?.throwIfAborted();
      if(failure)throw failure;
      return new Promise((resolve,reject)=>{
        const id=++serial;
        current={id,resolve,reject,submitted:params.tool==='sound.extend_audio'||params.tool==='sound.get_audio_result'};
        send({method,id,params});
      });
    }
    try{
      await rpc('initialize',{clientInfo:{name:'mooncut',title:'MoonCut',version:'1.0.0'},capabilities:{experimentalApi:true}});
      send({method:'initialized'});
      const session=await rpc('thread/start',{cwd,sandbox:'read-only',approvalPolicy:'never',ephemeral:true});
      const threadId=session?.thread?.id,server='codex_apps';
      if(!threadId)throw new SoundError(unavailable);
      const list=await rpc('mcpServerStatus/list',{detail:'toolsAndAuthOnly',serverName:server,threadId});
      const tools=list?.data?.find(s=>s.name===server)?.tools;
      const call=(tool,args)=>{
        if(!tools?.[tool])throw new SoundError(unavailable);
        return rpc('mcpServer/tool/call',{threadId,server,tool,arguments:args});
      };
      return await run({
        voices:()=>call('sound.list_voices',{source:'voicecaster'}),
        sample:voice_id=>call('sound.get_voice',{voice_id,include_preview:true}),
        speak:args=>call('sound.extend_audio',args),
        result:task_id=>call('sound.get_audio_result',{task_id})
      });
    }finally{
      signal?.removeEventListener('abort',cancel);
      lines.close();child.stdin.end();child.kill();
    }
  }finally{await rm(cwd,{recursive:true,force:true,maxRetries:3})}
}
