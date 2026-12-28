// Load the optional local voice pack only when the artist asks for a take.
// The recording and timing in a saved movie do not depend on this engine.
const VoicePack=(()=>{
  let catalog,loaded,idle;
  function resource(name){
    return new Promise((resolve,reject)=>{
      const tag=document.createElement('script');
      tag.src='Voices/'+name+'.js';
      tag.provide=resolve;
      tag.onload=tag.onerror=()=>{
        tag.remove();
        reject(Error('The local Kokoro voice pack is missing or incomplete.'));
      };
      document.head.append(tag);
    });
  }
  const manifest=()=>catalog??=resource('kokoro').catch(error=>{catalog=null;throw error});
  // The file:// page and its worker have opaque origins. Send blobs and
  // create URLs in the worker itself. Resolve only the packed resources.
  function mount(event){
    event.stopImmediatePropagation();
    const {files,scripts,base}=event.data;
    const url=text=>URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
    const paths=Object.fromEntries(Object.entries(files).map(([path,blob])=>[path,URL.createObjectURL(blob)]));
    const get=value=>{
      const path=String(value);
      if(path.startsWith('blob:'))return path;
      if(path.startsWith(base)&&Object.hasOwn(paths,path.slice(base.length)))return paths[path.slice(base.length)];
      throw Error('Missing local voice resource '+path);
    };
    const request=self.fetch.bind(self),include=self.importScripts.bind(self);
    self.fetch=(value,options)=>request(get(value.url||value),options);
    self.importScripts=(...urls)=>include(...urls.map(get));
    const inflect=url(scripts.inflect);
    self.modules={inflect,kokoro:url(scripts.kokoro),neural:url(scripts.neural.replaceAll('./inflect.js',inflect))};
    const ort='kokoro/ort/ort-wasm-simd-threaded.';
    self.runtimePaths={wasm:paths[ort+'wasm'],mjs:paths[ort+'mjs']};
  }
  async function load(progress,signal){
    const {files,scripts,config,vocab}=await manifest();
    const blobs={},total=Object.values(files).flat().length;
    let done=0;
    for(const [path,chunks] of Object.entries(files)){
      const parts=[];
      for(const chunk of chunks){
        signal?.throwIfAborted();
        const data=await resource(chunk);
        if(Uint8Array.fromBase64)parts.push(Uint8Array.fromBase64(data));
        else{
          const bytes=atob(data),part=new Uint8Array(bytes.length);
          for(let i=0;i<bytes.length;i++)part[i]=bytes.charCodeAt(i);
          parts.push(part);
        }
        progress('Loading local voices… '+Math.round(100*++done/total)+'%');
      }
      const type=path.endsWith('.wasm')?'application/wasm':/\.m?js$/.test(path)?'text/javascript':'application/octet-stream';
      blobs[path]=new Blob(parts,{type});
    }
    blobs['assets/config.json']=new Blob([JSON.stringify({vocab})]);
    blobs['kokoro/config.json']=new Blob([JSON.stringify(config)]);
    blobs['words.txt']=new Blob(['\n']);
    const urls=[];
    function url(text){
      const value=URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      urls.push(value);return value;
    }
    try{
      const worker=url("self.addEventListener('message',"+mount+",{once:true});\n"+scripts['voice-worker']);
      const api=await import(url(scripts.neural.replaceAll('./inflect.js',url(scripts.inflect))));
      signal?.throwIfAborted();
      api.connect(()=>{
        const w=new Worker(worker);
        w.postMessage({files:blobs,scripts,base:'https://voices.invalid/'});
        return w;
      });
      const engine=new api.NeuralVoice({...config,vocab},'https://voices.invalid/','kokoro/');
      progress('Starting Kokoro…');
      try{await untilDone(engine.load(),engine,signal)}finally{api.connect(null)}
      return engine;
    }finally{urls.forEach(u=>URL.revokeObjectURL(u))}
  }
  // Closing Talk during a long synthesis should stop the underlying work.
  // WASM holds the model in the worker even after a take has been saved.
  function untilDone(job,engine,signal){
    if(!signal)return job;
    return new Promise((resolve,reject)=>{
      const cancel=()=>{engine.worker.terminate();reject(signal.reason)};
      signal.addEventListener('abort',cancel,{once:true});
      job.then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
      if(signal.aborted)cancel();
    });
  }
  async function speak(text,settings,progress=()=>{},signal){
    clearTimeout(idle);
    const ready=loaded??=load(progress,signal);
    let engine;
    try{
      engine=await ready;
      signal?.throwIfAborted();
      if(!engine.names.includes(settings.voice))throw Error('Choose an installed voice.');
      progress('Recording the line…');
      const job=engine.speak(text,settings.voice,{tempo:settings.speed,pitch:settings.pitch,range:1,robot:0});
      const result=await untilDone(job,engine,signal);
      idle=setTimeout(()=>{engine.worker.terminate();loaded=null},3*60*1000);
      return result;
    }catch(error){
      if(loaded===ready){engine?.worker.terminate();loaded=null}
      throw error;
    }
  }
  return {speak,voices:async()=>(await manifest()).config.voices};
})();
