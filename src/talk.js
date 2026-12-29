const Talk=(()=>{
  const speech=Scene.speech;
  function show(id,title){
    pause();menu.hidden=true;Workspace.history(false);
    dialog.replaceChildren($(id).content.cloneNode(true));
    dialog.setAttribute('aria-labelledby',title);
    const panel=$('.talkLayout');
    renderIcons(panel);
    dialog.addEventListener('close',()=>{
      if(!panel.isConnected||dialog.open)return;
      dialog.removeAttribute('aria-labelledby');dialog.replaceChildren();
    },{once:true});
    dialog.showModal();
    return panel;
  }
  function open(actor,line){
    if(dialog.open||drag||recording||!actor)return;
    if(Rig.locked(scene,actor)||line?.locked){toast('Unlock the actor and line in the timeline first.');return}
    const base=scene,at=frame,panel=show('#talkTemplate','talkTitle'),who=actor.id;
    const text=$('#talkText'),voice=$('#talkVoice'),speed=$('#talkSpeed'),pitch=$('#talkPitch'),zoom=$('#talkZoom');
    const screen=$('#talkCanvas'),scrub=$('#talkScrub'),play=$('#previewTalk'),apply=$('#addTalk'),status=$('#talkStatus');
    const choose=$('#talkLine'),upload=$('#talkFiles'),file=$('#talkImport'),tips=$('#talkTips');
    const regenerate=$('#regenerateTalk');
    const alive=()=>dialog.open&&panel.isConnected;
    const lines=base.layers.filter(l=>l.speech?.actor===who).sort((a,b)=>Scene.start(base,a)-Scene.start(base,b));
    let free=at;
    for(const p of lines.flatMap(l=>Scene.segments(base,l)).sort((a,b)=>a.from-b.from))
      if(p.from<=free&&p.to>=free)free=p.to+1;
    const where=l=>l?Scene.start(base,l):free;
    $('#talkName').textContent=actor.name;
    choose.add(new Option('New line · '+timecode(free),''));
    for(const l of lines)choose.add(new Option(timecode(where(l))+' · '+(l.speech.text||'Recording').slice(0,64),l.id));
    choose.hidden=!lines.length;
    const names=[],controller=new AbortController();
    let editing,original,imported,repair,take,node,raf,start=at,room,busy=false,ready=false;
    const compare=$('#soundTakes'),recent=[];
    let takeNumber=0;
    const sound=SoundVoices.attach({signal:controller.signal,changed,controls,stop,message});
    const settings=()=>sound.active()?sound.settings():{voice:voice.value,speed:+speed.value/100,pitch:+pitch.value};
    const signature=({voice,text,direction,seconds})=>JSON.stringify([voice,text.trim(),direction,seconds]);
    function choices(){
      const list=original?.recipe?[original,...recent]:recent;
      return list.filter(t=>t.recipe.text===text.value.trim());
    }
    compare.onchange=()=>{
      const selected=choices()[compare.selectedIndex];
      if(!selected)return;
      stop();sound.set(selected.recipe);take=selected;
      controls();paint();run(false);
    };
    const label=id=>id==='recording'?'Imported recording':id.slice(3,4).toUpperCase()+id.slice(4);
    const presets=VoicePresets.attach(panel,{settings,label,signal:controller.signal,
      available:id=>speech.isSound(id)?sound.enabled:names.includes(id),apply(preset){
      sound.set({...preset,seconds:settings().seconds});
      if(!sound.active()){
        voice.value=preset.voice;
        speed.value=Math.round(preset.speed*100);pitch.value=preset.pitch;
      }
      changed();
    }});
    function message(note,error=false){
      status.textContent=note;status.classList.toggle('danger',error);
    }
    function playLabel(){
      const generate=sound.active()&&!take;
      play.innerHTML=icon('play',14)+(generate?'Generate':'Preview');
      play.title=generate?'Generate and preview with OpenAI Sound (Ctrl + Enter)':'Preview this line (Ctrl + Enter)';
    }
    function controls(){
      const remote=sound.active(),recorded=!remote&&voice.value==='recording';
      const locked=!!(editing?.locked||editing?.segments||editing?.follow);
      const installed=!remote&&names.includes(voice.value);
      const canSpeak=sound.update(busy,locked);
      for(const el of [speed,pitch])el.disabled=busy||recorded||locked||!installed;
      text.disabled=busy||locked;
      text.placeholder=recorded?'Optional transcript':'What should '+actor.name+' say?';
      tips.hidden=recorded||locked||!installed;
      for(const b of tips.children)b.disabled=busy;
      voice.disabled=busy||locked||!ready||!names.length;
      presets.update(busy,locked,ready||remote);
      choose.disabled=busy;file.disabled=busy||locked;
      zoom.disabled=!!editing?.locked;
      const words=text.value.trim(),duration=remote?sound.duration():0;
      const invalid=remote&&!!words&&(!speech.validSeconds(duration)||!$('#soundSeconds').validity.valid);
      const tooLong=remote&&!!words&&Math.round(duration*fps)>room;
      const canMake=!!words&&(remote?canSpeak&&!invalid&&!tooLong&&words.length<=500:installed);
      regenerate.hidden=remote?!take||!canMake:locked||recorded||!original||take!==original||(!repair&&!canMake);
      regenerate.disabled=busy;
      const choicesNow=remote?choices():[];
      compare.hidden=choicesNow.length<2||!take;
      if(!compare.hidden){
        compare.replaceChildren(...choicesNow.map(t=>new Option(t.label)));
        compare.selectedIndex=choicesNow.indexOf(take);compare.disabled=busy;
      }
      regenerate.textContent=remote?'New take':repair?'Fix pauses':'Regenerate';
      regenerate.title=remote?'Generate a new performance through OpenAI Sound':
        repair?'Preview smoother pauses in this recording without changing the take length':
        'Generate and preview this line again with the same settings';
      if(!node)playLabel();
      play.disabled=busy||(take?!take.cues.length:!canMake);
      apply.disabled=play.disabled||remote&&!take||!!editing?.locked||start+(take?.cues.length||1)>60*fps;
      apply.textContent=editing?'Update line':'Add line';
      scrub.disabled=busy||!take;
      scrub.max=Math.max(0,(take?.cues.length||1)-1);
      $('#talkDelivery').hidden=recorded||remote;
      const info=$('#talkEngine');
      info.hidden=!ready||installed||remote;
      if(!info.hidden)info.textContent=recorded?'Your recording supplies the voice and mouth timing.':
        needsCodexSetup()?'Use a recording or install the local Kokoro pack. OpenAI Sound needs Codex and the Sound plugin.':
        'Install the local pack with npm run voices, choose OpenAI Sound or use a recording.';
      if(!busy){
        const end=start+(take?.cues.length||0);
        if(editing?.locked)message('Unlock this line in the timeline to edit it.');
        else if(take&&!take.cues.length)message('Choose a piece with audio in the timeline.',true);
        else if(locked)message('This clip was cut or linked. You can adjust its zoom.');
        else if(remote&&!take&&words.length>500)message('Use up to 500 characters for a Sound line.',true);
        else if(!take&&invalid)message('Set the length from 1 to 60 seconds in tenths of a second.',true);
        else if(!take&&tooLong)message(start+room<60*fps?
          'Only '+movieTime(room)+' before this actor’s next line. Shorten the take or move the next line.':
          'Past 60 seconds. Shorten the take or start earlier.',true);
        else if(take?.repaired)message('Pauses fixed in preview. Choose Update line to keep them.');
        else if(end>60*fps||start>=60*fps)message('Past 60 seconds. Shorten the line or start earlier.',true);
        else if(end>base.length)message('Extends this scene to '+movieTime(end)+'.');
        else message('Starts at '+timecode(start)+(take?' · '+movieTime(take.cues.length)+' long':''));
      }
    }
    function paint(i=0){
      const f=Math.min(base.length-1,start+i),cue=take?.cues[i]||['rest',0];
      Art.draw(screen,base,f,assets,false,640,{take:{actor:who,cue,zoom:+zoom.value/100}});
      scrub.value=i;
      $('#talkTime').textContent=movieTime(node?i:take?.cues.length||0);
    }
    function stop(){
      sound.stopSample();
      cancelAnimationFrame(raf);
      if(node){node.onended=null;node.stop();node=null}
      playLabel();
    }
    function preview(){
      stop();
      node=context.createBufferSource();node.buffer=take.buffer;
      const volume=context.createGain();
      volume.gain.value=editing?Scene.audioVolume(editing,Scene.segmentAt(base,editing,start)):1;
      node.connect(volume);volume.connect(context.destination);
      const now=context.currentTime;
      play.innerHTML=icon('stop',14)+'Stop';
      node.onended=()=>{stop();paint()};
      node.start(now,(take.offset||0)/fps,take.cues.length/fps);
      function tick(){
        const i=clamp(Math.floor((context.currentTime-now)*fps),0,take.cues.length-1);
        if(i!==+scrub.value)paint(i);
        raf=requestAnimationFrame(tick);
      }
      paint();raf=requestAnimationFrame(tick);
    }
    function readout(){
      $('#talkSpeedValue').value=(+speed.value/100).toFixed(2)+'×';
      $('#talkPitchValue').value=(+pitch.value>0?'+':'')+pitch.value+' st';
      $('#talkZoomValue').value=zoom.value+'%';
      for(const el of [speed,pitch,zoom])el.setAttribute('aria-valuetext',$('#'+el.id+'Value').value);
    }
    function changed(){
      stop();readout();
      const old=editing?.speech;
      if(sound.active()){
        const key=signature({...settings(),text:text.value});
        if(take?.key!==key)take=choices().findLast(t=>t.key===key)||null;
      }else take=voice.value==='recording'?imported:
        old&&text.value===old.text&&Object.entries(settings()).every(([k,v])=>old[k]===v)?original:null;
      controls();paint();
    }
    function options(preferred){
      if(speech.isSound(preferred))preferred=speech.defaults.voice;
      voice.replaceChildren();
      if(imported)voice.add(new Option(label('recording'),'recording'));
      if(preferred&&preferred!=='recording'&&!names.includes(preferred)&&editing)
        voice.add(new Option(label(preferred)+' · saved take',preferred));
      for(const id of names)voice.add(new Option(label(id),id));
      if(!voice.options.length)voice.add(new Option(ready?'No voice pack':'Checking voices…',''));
      if([...voice.options].some(o=>o.value===preferred))voice.value=preferred;
    }
    function select(l){
      editing=l;start=where(l);
      choose.value=l?.id||'';
      const saved=l?.speech,cast=saved||actor.voice||speech.defaults;
      text.maxLength=Math.max(500,saved?.text.length||0);
      text.value=saved?.text||'';
      recent.length=0;takeNumber=0;take=original=repair=null;
      if(l){
        const buffer=soundBuffer(l),part=Scene.segmentAt(base,l,at)||Scene.segments(base,l)[0];
        const {offset,length}=part?Scene.audioRange(l,part,buffer):{offset:0,length:0};
        if(part)start=part.from;
        original={buffer,offset,cues:saved.cues.slice(offset,offset+length)};
        if(speech.isSound(saved.voice)){
          original.recipe={...speech.profile(saved),text:saved.text.trim(),seconds:saved.seconds};
          original.key=signature(saved);original.label='Saved';
        }
        if(!l.locked&&!l.segments&&!l.follow&&!offset&&length===saved.cues.length)
          repair=speech.repairPauses(saved,files.get(l.asset));
      }
      imported=saved?.voice==='recording'?original:null;
      // Avoid spending a generation on a take that cannot fit here.
      room=60*fps-start;
      for(const other of lines)if(other!==editing)for(const part of Scene.segments(base,other))
        if(part.from>=start)room=Math.min(room,part.from-start);
      sound.set(cast);
      speed.value=Math.round((cast.speed??1)*100);pitch.value=cast.pitch??0;zoom.value=Math.round((saved?.zoom||1)*100);
      options(cast.voice);changed();
    }
    function save(){
      if(base!==scene)throw Error('The scene changed. Open Talk again.');
      let next,id;
      const content=text.value.trim(),amount=+zoom.value/100;
      const asset=take===original?null:'file'+(++serial);
      if(editing&&(take===original||take.repaired)){
        next=structuredClone(base);id=editing.id;
        const line=Scene.get(next,id);
        Object.assign(line.speech,{text:content,zoom:amount});
        if(take.repaired){line.asset=asset;line.speech.cues=take.cues}
      }else{
        const data={...settings(),text:content,zoom:amount,cues:take.cues};
        const result=speech.place(base,who,start,asset,data,editing?.id);
        next=result.scene;id=result.line.id;
      }
      if(asset){files.set(asset,take.source);assets.set(asset,take.buffer)}
      commit(next,start);selectLayer(id);revealSelection();revealPlayhead();dialog.close();
      toast((editing?'Updated':'Added')+' '+actor.name+'’s line. Press Play to hear it in the scene.');
    }
    async function performTask(task){
      if(busy)return;
      stop();busy=true;controls();panel.setAttribute('aria-busy','true');
      let error;
      try{await task()}catch(e){error=e}
      finally{
        busy=false;panel.removeAttribute('aria-busy');
        if(alive()){
          controls();
          if(error)message(error.message||'Could not prepare that line. Try again.',true);
        }
      }
    }
    function run(add,retake=false){
      if(node&&!add&&!retake){stop();paint();return}
      performTask(async()=>{
        audioInit();await context.resume();
        if(sound.active()&&(!take||retake)){
          const recipe={...settings(),text:text.value.trim()};
          const since=Date.now(),tick=()=>message('Generating with OpenAI Sound… '+RequestTime.elapsed(since));
          tick();
          const timer=setInterval(tick,1000);
          const result=await sound.generate(recipe.text).finally(()=>clearInterval(timer));
          if(!alive())return;
          take={...result,recipe,key:signature(recipe),label:'Take '+(++takeNumber)};
          recent.push(take);if(recent.length>2)recent.shift();
        }else if(!take||retake){
          const repaired=retake&&!!repair;
          const data=repaired?repair:speech.recording(await VoicePack.speak(
            text.value.trim(),settings(),note=>message(note),controller.signal));
          if(!alive())return;
          const bytes=speech.wav(data);
          const source=await fileData(new Blob([bytes],{type:'audio/wav'}));
          const buffer=await context.decodeAudioData(bytes);
          take={buffer,source,cues:data.cues,repaired};
        }
        if(!alive())return;
        if(add)save();else preview();
      });
    }
    function importTake(list){
      const timing=list.find(f=>/\.json$/i.test(f.name)),audio=list.find(f=>f!==timing);
      return performTask(async()=>{
        if(!audio||list.length!==(timing?2:1)||/\.json$/i.test(audio.name))
          throw Error('Choose one audio file and optionally its Unit 404 timing JSON.');
        if(audio.size>32*1024*1024||timing?.size>4*1024*1024)throw Error('Use audio under 32 MB and timing under 4 MB.');
        message('Reading recording…');
        const source=await fileData(audio),buffer=await decode('audio',source);
        const perf=timing?JSON.parse(await timing.text()):undefined;
        const cues=speech.cues(buffer,perf);
        if(!alive())return;
        imported=take={source,buffer,cues};
        text.value=typeof perf?.text==='string'?perf.text.slice(0,2000):'';
        text.maxLength=Math.max(500,text.value.length);
        sound.set();options('recording');paint();
      });
    }
    function mark(before,after){
      if(text.disabled)return;
      const {selectionStart:a,selectionEnd:b}=text;
      const body=after?text.value.slice(a,b):'';
      if(text.value.length+before.length+after.length>text.maxLength)return;
      text.setRangeText(before+body+after,a,after?b:a,'end');
      text.focus();if(after)text.setSelectionRange(a+before.length,b+before.length);
      changed();
    }
    $('#talkStress').onclick=()=>mark('*','*');
    $('#talkWhisper').onclick=()=>mark('<whisper>','</whisper>');
    $('#talkPause').onclick=()=>mark(' <short pause> ','');
    for(const el of [text,speed,pitch,voice])el.oninput=changed;
    zoom.oninput=()=>{readout();paint(+scrub.value)};
    scrub.oninput=()=>{stop();paint(+scrub.value)};
    choose.onchange=()=>select(lines.find(l=>l.id===choose.value));
    play.onclick=()=>run(false);apply.onclick=()=>run(true);
    regenerate.onclick=()=>run(false,true);
    file.onclick=()=>upload.click();
    upload.onchange=()=>{if(upload.files.length)importTake([...upload.files]);upload.value=''};
    $('#closeTalk').onclick=$('#cancelTalk').onclick=()=>{stop();dialog.close()};
    panel.onkeydown=e=>{
      if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();if(!e.repeat)play.click()}
    };
    dialog.addEventListener('close',()=>{controller.abort();stop()},{once:true});
    select(line||lines.find(l=>Scene.segmentAt(base,l,at)));
    text.focus({preventScroll:true});
    VoicePack.voices().then(ids=>names.push(...ids)).catch(()=>{}).finally(()=>{
      if(!alive())return;
      ready=true;
      options(voice.value||editing?.speech.voice||actor.voice?.voice||speech.defaults.voice);
      controls();
    });
  }
  function actions(layer){
    const root=speech.drawing(scene,layer);
    if(!root)return [];
    const parts=speech.mouths(scene,root),items=[];
    if(parts.length)items.push(['Talk',()=>open(root),'talk']);
    if(root.svg&&parts.every(l=>Array.isArray(l.lips)))
      items.push([parts.length?'Adjust mouth…':'Set up actor…',()=>setup(root),'talk']);
    return items;
  }
  // A face label is only a hint to offer setup. It never turns a prop
  // into a speaker or changes a drawing as a side effect of import.
  function suggestSetup(layer){
    const root=speech.drawing(scene,layer);
    if(root?.svg&&scene.layers.some(l=>l.svg?.asset===root.svg.asset&&
      /\b(face|eyes?|mouth|muzzle|smile|smiling|lips?)\b/i.test(l.name+' '+(l.role||''))))
      return ()=>setup(root);
  }
  function setup(root){
    if(dialog.open||drag||recording)return;
    const base=scene,at=frame,parts=Rig.branch(base,root).filter(p=>p.svg?.asset===root.svg.asset);
    const area=Workspace.bounds(base,root,at,{parts,skipTransparent:true});
    if(!area){toast('Move the playhead to a frame where the drawing is visible.');return}
    const prior=parts.find(l=>Array.isArray(l.lips));
    if(Rig.locked(base,prior||root)){toast('Unlock this drawing in the timeline first.');return}
    const draft=structuredClone(base),visible=new Set([...parts,...Rig.ancestors(base,root)].map(l=>l.id));
    for(const l of draft.layers)if(!visible.has(l.id))l.hidden=true;
    const z=Math.min(1120/area.width,640/area.height);
    const view={x:640-z*(area.left+area.width/2),y:360-z*(area.top+area.height/2),z};
    show('#mouthTemplate','mouthTitle');
    $('#mouthName').textContent=root.name;
    const screen=$('#mouthCanvas'),width=$('#mouthWidth'),shape=$('#mouthShape'),save=$('#applyMouth');
    const status=$('#mouthStatus'),style=$('#mouthStyle');
    if(prior?.lipStyle||!prior&&parts.some(l=>/\b(muzzle|smile|smiling)\b/i.test(l.name)))style.value='original';
    let layer=prior&&Scene.get(draft,prior.id),begin;
    const demo=['open','mid','closed','round','teeth','wide','mid','rest','rest'];
    let step=0,timer;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)shape.value='open';
    function showPose(){
      const pose=shape.value==='talk'?demo[step]:shape.value;
      Art.draw(screen,draft,at,assets,true,640,{view,take:{actor:root.id,cue:[pose,pose==='rest'?0:90]}});
    }
    dialog.addEventListener('close',()=>clearInterval(timer),{once:true});
    function point(e){
      const r=screen.getBoundingClientRect();
      return [((e.clientX-r.left)*1280/r.width-view.x)/z,((e.clientY-r.top)*720/r.height-view.y)/z];
    }
    function paint(){
      if(layer){
        if(style.value==='original')layer.lipStyle='original';else delete layer.lipStyle;
        width.value=Math.round(layer.lips[2]*100/layer.crop[2]);
        status.textContent='Use the arrow keys to fine-tune the mouth on '+layer.name+'.';
      }
      $('#mouthWidthValue').value=width.value+'%';
      save.disabled=!layer;
      clearInterval(timer);step=0;showPose();
      if(layer&&shape.value==='talk')timer=setInterval(()=>{
        step=(step+1)%demo.length;showPose();
      },145);
    }
    function place(e){
      const end=point(e),[x,y]=end.map((v,i)=>(v+begin[i])/2);
      const smile=LipArt.findSmile(base,parts,at,x,y);
      const part=smile||Art.hit(base,at,assets,x,y,l=>parts.includes(l)&&l.type==='image');
      if(!part||Rig.locked(base,part)){
        status.textContent=part?'That part is locked. Choose an unlocked part.':'Click on a painted part of the face.';
        return;
      }
      const pose=Scene.pose(base,part,at);
      const span=Math.hypot(end[0]-begin[0],end[1]-begin[1]);
      const size=span*z>8?clamp(span/pose.scale,part.crop[2]*.02,part.crop[2]):part.crop[2]*width.value/100;
      if(layer){delete layer.lips;delete layer.lipStyle}
      layer=Scene.get(draft,part.id);
      layer.lips=smile&&span*z<=8?[0,0,part.crop[2]]:[...Rig.point(Rig.inverse(Rig.matrix(pose)),x,y),size];
      paint();
    }
    screen.onpointerdown=e=>{
      if(e.button||!e.isPrimary)return;
      screen.focus();screen.setPointerCapture(e.pointerId);begin=point(e);
    };
    screen.onpointermove=e=>{if(begin&&e.isPrimary)place(e)};
    screen.onpointerup=e=>{if(begin&&e.isPrimary){place(e);begin=null}};
    screen.onlostpointercapture=()=>{begin=null};
    screen.onkeydown=e=>{
      if(!layer||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();
      const m=Rig.inverse(Rig.matrix(Scene.pose(base,Scene.get(base,layer.id),at)));
      const step=(e.shiftKey?10:1)/z;
      const [dx,dy]=Rig.vector(m,(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))*step,
        (Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp'))*step);
      layer.lips[0]+=dx;layer.lips[1]+=dy;paint();
    };
    width.oninput=()=>{if(layer)layer.lips[2]=layer.crop[2]*width.value/100;paint()};
    shape.onchange=style.onchange=paint;
    $('#closeMouth').onclick=$('#cancelMouth').onclick=()=>dialog.close();
    save.onclick=()=>{
      if(!layer||base!==scene)return;
      const next=structuredClone(base);
      if(prior){
        const old=Scene.get(next,prior.id);
        delete old.lips;delete old.lipStyle;
      }
      const part=Scene.get(next,layer.id);
      part.lips=layer.lips;
      if(layer.lipStyle)part.lipStyle=layer.lipStyle;
      try{commit(next)}catch(e){status.textContent=e.message;return}
      selectLayer(root.id);
      dialog.addEventListener('close',()=>open(Scene.get(scene,root.id)),{once:true});
      dialog.close();
    };
    paint();screen.focus();
  }
  return {open,actions,suggestSetup};
})();
