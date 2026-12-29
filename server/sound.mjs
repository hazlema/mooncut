import {setTimeout as wait} from 'node:timers/promises';
import Scene from '../src/scene.js';
import {SoundError,withSound} from './codex-sound.mjs';

const {isSound,validSeconds}=Scene.speech;
const maxBytes=32*1024*1024;
const missing='Sound did not return a usable WAV. Check Sound history before generating another take.';
const unknown='Could not confirm completion. Check Sound history before generating another take.';

function validate(data){
  const fields={voices:[],sample:['voice'],speak:['voice','text','direction','seconds']};
  const bad=()=>{throw new SoundError('Invalid Sound request.',400)};
  if(!data||typeof data.action!=='string'||!Object.hasOwn(fields,data.action)||
    Object.keys(data).some(k=>k!=='action'&&!fields[data.action].includes(k)))bad();
  if(data.action!=='voices'&&!isSound(data.voice))bad();
  if(data.action==='speak'&&(typeof data.text!=='string'||!data.text.trim()||data.text.length>500||
    typeof data.direction!=='string'||data.direction.length>500||!validSeconds(data.seconds)))bad();
}

function errorFor(text){
  if(/moderation_blocked|content_policy_violation/i.test(text))return 'Sound blocked this clip.';
  if(/resource_exhausted|rate.limit|quota exceeded/i.test(text))return 'Sound is busy or has reached a usage limit.';
  if(/duration_exceeded/i.test(text))return 'Sound needs a shorter take for this voice.';
  return 'Sound could not complete the request. Check your Codex login and Sound connection.';
}

// Some Codex versions expose the receipt as text beside the resource links.
function receipt(response){
  const content=response?.content||[];
  const text=content.filter(c=>c.type==='text').map(c=>c.text).join('\n');
  let data=response?.structuredContent;
  if(!data)try{data=JSON.parse(text)}catch{}
  const status=data?.status||text.match(/\b(pending|unconfirmed|unknown)\b/i)?.[1]?.toLowerCase();
  const id=data?.task_id||text.match(/\btask[ _-]?id\s*:\s*([a-z0-9_-]+)/i)?.[1];
  const delay=data?.retry_after_seconds??data?.wait_seconds??text.match(/(?:wait|after|in)\s+(\d+(?:\.\d+)?)\s*s/i)?.[1];
  if(response?.isError||data?.error||['failed','blocked','cancelled'].includes(status))
    throw new SoundError(errorFor(text+JSON.stringify(data)));
  return {content,status,id,delay};
}

function wav(bytes){
  if(bytes.length<44||bytes.length>maxBytes||bytes.toString('ascii',0,4)!=='RIFF'||
    bytes.toString('ascii',8,12)!=='WAVE'||bytes.readUInt32LE(4)+8!==bytes.length)throw new SoundError(missing);
  // The stock samples can be float32, generated lines PCM16. Quiet takes
  // have peaked below -24 dB. Raise those in the copy we send to the editor
  // without changing the channel balance, pauses, sample count or clock.
  let format,bits;
  for(let pos=12;pos+8<=bytes.length;){
    const kind=bytes.toString('ascii',pos,pos+4),size=bytes.readUInt32LE(pos+4);
    pos+=8;
    if(pos+size>bytes.length)break;
    if(kind==='fmt '&&size>=16){
      format=bytes.readUInt16LE(pos);bits=bytes.readUInt16LE(pos+14);
    }
    if(kind==='data'&&size&&format){
      if(format===1&&bits===16&&size%2===0)level(new Int16Array(bytes.buffer,bytes.byteOffset+pos,size/2),32768);
      if(format===3&&bits===32&&size%4===0&&(bytes.byteOffset+pos)%4===0)
        level(new Float32Array(bytes.buffer,bytes.byteOffset+pos,size/4),1);
      return bytes;
    }
    pos+=size+(size%2);
  }
  throw new SoundError(missing);
}
function level(samples,scale){
  let peak=0;
  for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
  if(!peak||peak>=.5*scale)return;
  const gain=Math.min(10,.7*scale/peak);
  for(let i=0;i<samples.length;i++)samples[i]*=gain;
}

// Only the plugin can supply a link. A caller cannot supply a URL, file,
// credential or task ID. Never follow a redirect or proxy arbitrary content.
async function download(link,request,signal){
  const raw=link?._meta?.['openai/downloadUrl'];
  if(link?.type!=='resource_link'||link.mimeType!=='audio/wav'||!link.uri?.startsWith('sediment://')||
    !/^(?:music|sound)-\d{1,3}(?:\.\d{1,2})?s-[a-f0-9]{12}\.wav$/.test(link.name)||
    !Number.isSafeInteger(link.size)||link.size<44||link.size>maxBytes||
    typeof raw!=='string'||!/^https:\/\/sdmnt[a-z0-9]+\.oaiusercontent\.com\//.test(raw))throw new SoundError(missing);
  const response=await request(raw,{redirect:'error',signal});
  if(response.status!==200||!response.body)throw new SoundError(missing);
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>link.size)throw new SoundError(missing);
    chunks.push(chunk);
  }
  if(size!==link.size)throw new SoundError(missing);
  return wav(Buffer.concat(chunks,size));
}

async function generate(sound,{voice,text,direction,seconds},request,signal){
  const args={voice_id:voice,seconds,
    caption:{language:'en',description:'One clear, close-miked speaking voice in a quiet studio. No music or effects. '+
      (direction.trim()||'Use a natural conversational delivery.')+' Finish every word clearly and leave a beat of silence at the end.'},
    transcript:[{text:text.trim(),start:0.15,end:+(seconds-Math.min(.7,seconds*.2)).toFixed(2)}]};
  const start=Date.now();
  let result=receipt(await sound.speak(args)),id=result.id;
  let checked=false,resumed=false,recovered=false;
  for(;;){
    signal.throwIfAborted();
    const link=result.content.find(c=>c.type==='resource_link'&&c.mimeType==='audio/wav');
    if(link){
      try{return await download(link,request,signal)}
      catch{if(!id||recovered||signal.aborted)throw new SoundError(missing)}
    }
    if(!id)throw new SoundError(missing);
    // Never submit a second generation to recover an uncertain or expired one.
    if(result.status==='unconfirmed'){
      if(resumed||Date.now()-start>=600000)throw new SoundError(unknown);
      resumed=true;
      result=receipt(await sound.speak({...args,retry_task_id:id}));
      continue;
    }
    if(result.status==='pending'){
      const ms=Math.max(1000,Number(result.delay??5)*1000);
      if(!Number.isFinite(ms)||Date.now()+ms-start>960000)throw new SoundError(unknown);
      await wait(ms,null,{signal});
    }else if(result.status==='unknown'){
      if(checked)throw new SoundError(unknown);
      checked=true;
    }else{
      if(recovered)throw new SoundError(missing);
      recovered=true;
    }
    result=receipt(await sound.result(id));
  }
}

export function makeSound({session=withSound,request=fetch,bin}={}){
  let catalog,expires=0;
  return async function sound(data,{signal}={}){
    validate(data);
    const {action,voice}=data;
    const timeout=AbortSignal.timeout(action==='speak'?17*60000:60000);
    signal=signal?AbortSignal.any([timeout,signal]):timeout;
    signal.throwIfAborted();
    if(Date.now()>=expires)catalog=null;
    if(action==='voices'&&catalog)return {voices:catalog};
    try{
      return await session(async api=>{
        if(!catalog){
          const list=await api.voices();
          receipt(list);
          const stock=list.structuredContent?.voices;
          if(!Array.isArray(stock)||!stock.length||stock.some(v=>!isSound(v?.voice_id)||typeof v.description!=='string'))
            throw new SoundError('No stock voices found. Check that Sound is enabled in Codex.');
          catalog=stock.map(v=>({id:v.voice_id,description:v.description.trim().slice(0,1500)}));
          expires=Date.now()+3600000;
        }
        if(action==='voices')return {voices:catalog};
        if(!catalog.some(v=>v.id===voice))throw new SoundError('Choose an available Sound voice.',400);
        if(action==='sample'){
          const {content}=receipt(await api.sample(voice));
          const clip=content.find(c=>c.type==='audio'&&c.mimeType==='audio/wav');
          if(!clip?.data||clip.data.length>maxBytes*1.4)throw new SoundError('This voice has no audition available.');
          return wav(Buffer.from(clip.data,'base64'));
        }
        return generate(api,data,request,signal);
      },{bin,signal});
    }catch(error){
      if(timeout.aborted)throw new SoundError(action==='speak'?unknown:'Sound took too long to connect.',504);
      if(error instanceof SoundError||signal.aborted)throw error;
      throw new SoundError(action==='speak'?unknown:'Could not connect to OpenAI Sound through Codex.');
    }
  };
}
