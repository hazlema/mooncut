// The stock catalog is shared for this tab. Opening a movie or playing an
// existing take needs neither the catalog nor a connection to Sound.
const SoundVoices=(()=>{
  let catalog;
  async function request(body,signal){
    let response;
    try{
      response=await fetch('sound',{method:'POST',signal,redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    }catch{
      throw Error(body.action==='speak'?'Lost the connection. Check Sound history before requesting another take.':
        'Could not reach Mooncut. Check that npm start is running.');
    }
    if(!response.ok){
      const data=await response.json().catch(()=>null);
      throw Error(data?.error||'OpenAI Sound is unavailable. Check your Codex login and Sound plugin.');
    }
    if(body.action==='voices')return (await response.json()).voices;
    if(response.headers.get('content-type')!=='audio/wav')throw Error('Sound did not return a WAV.');
    return response.arrayBuffer();
  }
  function entry({id,description},index){
    // Several stock voices share the same description. Keep their catalog
    // numbers visible, but always identify a saved voice by its actual ID.
    const phrase=description.split(/[.,;] /)[0].trim();
    const name=(phrase.length>=6?phrase:description).replace(/\s+/g,' ');
    const label=String(index+1).padStart(3,'0')+' · '+(name.length>52?name.slice(0,51)+'…':name);
    return {id,label,description};
  }
  function attach({signal,changed,controls,stop,message}){
    const provider=$('#talkProvider'),voice=$('#soundVoice'),search=$('#soundSearch');
    const direction=$('#soundDirection'),seconds=$('#soundSeconds'),sample=$('#soundSample'),browse=$('#soundBrowse');
    const description=$('#soundDescription'),notice=$('#soundNotice'),disclosure=notice.textContent;
    const active=()=>provider.value==='sound';
    let enabled=false,loading=false,saved,lookupError='',audition,playing,lastSample;
    const selected=()=>catalog?.find(v=>v.id===voice.value)||(saved?.id===voice.value?saved:null);
    function options(preferred){
      const words=search.value.trim().toLowerCase().split(/\s+/);
      const matches=(catalog||[]).filter(v=>words.every(w=>(v.label+' '+v.description).toLowerCase().includes(w)));
      voice.replaceChildren(...matches.map(v=>new Option(v.label,v.id)));
      if(!search.value&&saved&&!catalog?.some(v=>v.id===saved.id))
        voice.add(new Option(saved.label,saved.id));
      if(!voice.length)voice.add(new Option(loading?'Loading voices…':catalog?'No matching voices':'Choose a voice',''));
      if(preferred&&[...voice.options].some(o=>o.value===preferred))voice.value=preferred;
      $('#soundCount').textContent=catalog?'· '+matches.length:'';
    }
    async function load(){
      if(catalog||loading||!enabled)return;
      loading=true;lookupError='';options(voice.value);controls();
      try{
        const voices=await request({action:'voices'},signal);
        if(!signal.aborted)catalog=voices.map(entry);
      }catch(e){lookupError=e.message}
      finally{
        loading=false;
        if(!signal.aborted&&active()){
          const prior=voice.value;
          options(prior);
          if(prior===voice.value)controls();else changed();
        }
      }
    }
    function set(cast){
      const remote=Scene.speech.isSound(cast?.voice);
      provider.value=remote?'sound':'kokoro';
      saved=remote?{id:cast.voice,label:cast.voiceName}:null;
      direction.value=remote?cast.direction:'';
      seconds.value=remote&&cast.seconds!=null?cast.seconds:'';
      search.value='';lookupError='';
      options(saved?.id);
    }
    function settings(){
      return {voice:voice.value,voiceName:selected()?.label||'',direction:direction.value.trim(),
        ...(seconds.value?{seconds:seconds.valueAsNumber}:{})};
    }
    const duration=()=>seconds.value?seconds.valueAsNumber:Scene.speech.estimateSeconds($('#talkText').value);
    function update(busy,locked){
      const disabled=busy||locked,remote=active();
      provider.disabled=disabled;
      $('.voiceField').hidden=remote;
      $('#soundDelivery').hidden=$('#soundField').hidden=!remote;
      if(!remote)return;
      const current=selected(),available=!!current&&(!catalog||!!current.description);
      const offline=needsCodexSetup()?'Saved lines play offline. To generate a new take, set up Codex and enable its Sound plugin.':location.protocol==='file:'?
        'Run npm start and open http://127.0.0.1:4318 to generate speech. Saved lines play offline.':
        'Save your work, restart the Mooncut server with npm start and refresh to enable Sound.';
      notice.textContent=enabled?disclosure:offline;
      $('#soundField').hidden=!enabled&&!current;
      search.hidden=!catalog;
      voice.disabled=disabled||!catalog||!voice.value;
      search.disabled=disabled;
      browse.hidden=!enabled||loading||!!catalog||locked;
      browse.disabled=busy;
      sample.disabled=busy||!enabled||!available||loading;
      direction.disabled=seconds.disabled=disabled||!enabled;
      const text=$('#talkText').value;
      seconds.placeholder=text.trim()?'Auto '+Scene.speech.estimateSeconds(text).toFixed(1):'Auto';
      const note=lookupError||(loading?'Connecting to Sound through Codex…':
        current?.description||(catalog?(current?'Saved voice unavailable. Choose another to make a new take.':'Try another search.'):''));
      if(description.textContent!==note){description.textContent=note;description.scrollTop=0}
      description.hidden=!note;
      voice.title=current?.label||'';
      return enabled&&available&&!loading&&!disabled;
    }
    function stopSample(){
      audition?.abort();audition=null;
      if(playing){playing.onended=null;playing.stop();playing=null}
      sample.innerHTML=icon('play',13)+'Sample';
    }
    sample.onclick=async()=>{
      if(audition||playing){stopSample();return}
      stop();
      const id=voice.value,job=audition=new AbortController();
      sample.textContent='Cancel';
      try{
        audioInit();await context.resume();
        if(lastSample?.id!==id){
          const bytes=await request({action:'sample',voice:id},job.signal);
          const buffer=await context.decodeAudioData(bytes);
          if(job.signal.aborted)return;
          lastSample={id,buffer};
        }
        if(job.signal.aborted)return;
        playing=context.createBufferSource();playing.buffer=lastSample.buffer;playing.connect(context.destination);
        playing.onended=stopSample;playing.start();
        sample.innerHTML=icon('stop',13)+'Stop';
      }catch(e){if(!job.signal.aborted){stopSample();message(e.message,true)}}
    };
    signal.addEventListener('abort',stopSample,{once:true});
    AssetStore.config.then(config=>{
      if(signal.aborted)return;
      enabled=config.codexSound===true;
      if(!enabled&&needsCodexSetup()){
        const option=provider.querySelector('[value="sound"]');
        option.disabled=true;
        option.textContent='OpenAI Sound · Offline';
      }
      controls();
    });
    provider.onchange=()=>{
      if(active()){options(voice.value);load()}
      changed();
    };
    browse.onclick=load;
    search.oninput=()=>{options(voice.value);changed()};
    voice.onchange=direction.oninput=seconds.oninput=changed;
    return {active,get enabled(){return enabled},set,settings,duration,update,stopSample,
      async generate(text){
        const {voice,direction}=settings();
        const bytes=await request({action:'speak',voice,text,direction,seconds:duration()},signal);
        const source=await fileData(new Blob([bytes],{type:'audio/wav'}));
        const buffer=await context.decodeAudioData(bytes);
        return {source,buffer,cues:Scene.speech.cues(buffer)};
      }};
  }
  return {attach};
})();
