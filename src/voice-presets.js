// Presets are local recipes for Talk. Never store a line, an actor, a
// recording, a camera setting or the contents of the voice pack here.
const VoicePresets=(()=>{
  const key='mooncut.voicePresets.v1',format='mooncut-voice-preset';
  const sound=p=>Scene.speech.isSound(p.voice);
  const valid=p=>Scene.speech.validSettings(p)&&p.voice!=='recording'&&
    (sound(p)||Number.isInteger(p.speed*20)&&Number.isInteger(p.pitch));
  const validName=name=>typeof name==='string'&&name.trim()&&name.length<=48&&!/[\x00-\x1f]/.test(name);
  const sameVoice=(a,b)=>a.voice===b.voice&&(sound(a)?a.direction===b.direction:a.speed===b.speed&&a.pitch===b.pitch);
  const sameName=(a,b)=>a.name.toLowerCase()===b.toLowerCase();
  function preset(name,settings){
    if(!validName(name)||!valid(settings))throw Error('Choose a voice preset saved by MoonCut.');
    return {name:name.trim(),...Scene.speech.profile(settings)};
  }
  // If browser storage is blocked, keep working in this tab and let the
  // artist keep a portable copy through Save voice file.
  let saved=[],temporary=false;
  function read(){
    if(temporary)return;
    try{
      const data=JSON.parse(localStorage.getItem(key)||'[]');
      saved=data.map(p=>preset(p.name,p));
    }catch{temporary=true}
  }
  function write(list){
    saved=list;
    if(!temporary)try{localStorage.setItem(key,JSON.stringify(saved))}catch{temporary=true}
  }
  function attach(panel,{settings,label,available,apply,signal}){
    const field=$('.presetField'),picker=$('#talkPreset'),save=$('#saveVoicePreset');
    const menu=$('#presetMenu'),list=$('#presetList'),form=$('#presetForm'),name=$('#presetName');
    const file=$('#voicePresetFile'),load=$('#importVoicePreset'),exportFile=$('#exportVoicePreset');
    const notice=$('#presetNotice'),current=$('#presetCurrent'),store=$('#storePreset');
    let selected,removed;
    read();
    const summary=p=>sound(p)?'Sound · '+p.voiceName+(p.direction?' · '+p.direction:''):
      label(p.voice)+' · '+p.speed.toFixed(2)+'× · '+(p.pitch>0?'+':'')+p.pitch+' st';
    function note(message='',error=false){
      notice.textContent=message;
      notice.classList.toggle('danger',error);notice.hidden=!message;
    }
    function storageNote(){
      note(temporary?'Browser storage is unavailable. Use Save voice file to keep a copy before reloading.':'',temporary);
    }
    function sync(){
      const value=settings();
      selected=saved.find(p=>p.name===selected?.name&&sameVoice(p,value))||saved.find(p=>sameVoice(p,value));
      current.textContent=selected?.name||'Custom';
      picker.title=selected?summary(selected):'Choose a voice preset';
    }
    function update(busy,locked,ready){
      sync();
      picker.disabled=busy||locked||!ready;
      save.disabled=exportFile.disabled=picker.disabled||!valid(settings());
      save.title=save.disabled?'Choose an editable voice to save its settings':'Save the current voice and delivery';
      if(busy)close();
    }
    function close(focus){
      menu.hidden=form.hidden=true;
      picker.setAttribute('aria-expanded','false');save.setAttribute('aria-expanded','false');
      focus?.focus({preventScroll:true});
    }
    function position(popup){
      const top=dialog.getBoundingClientRect().top+10,bottom=$('.talkFoot').getBoundingClientRect().top-10;
      const initial=field.getBoundingClientRect();
      if(initial.bottom>bottom)dialog.scrollTop+=initial.bottom-bottom;
      else if(initial.top<top)dialog.scrollTop-=top-initial.top;
      const box=field.getBoundingClientRect(),above=box.top-top,below=bottom-box.bottom;
      const up=below<310&&above>below;
      popup.classList.toggle('above',up);
      // In landscape the engine selector can leave less than one full
      // menu below the field. Scroll the rows inside the available space.
      popup.style.maxHeight=clamp(up?above:below,0,310)+'px';
    }
    function use(p){
      close(picker);storageNote();
      const matches=sameVoice(settings(),p);
      if(!matches&&!available(p.voice)){
        const soundHelp=needsCodexSetup()?'Set up Codex and enable the Sound plugin to use OpenAI Sound.':
          'Open MoonCut with npm start to use OpenAI Sound.';
        note(sound(p)?soundHelp:
          'Install '+label(p.voice)+' in your voice pack to use “'+p.name+'”.',true);
        return;
      }
      selected=p;
      if(matches)sync();else apply(p);
    }
    function put(p){
      write([p,...saved.filter(old=>!sameName(old,p.name))]);
      use(p);
    }
    function rows(){
      list.replaceChildren();
      for(const p of saved){
        const row=document.createElement('div'),item=document.createElement('button'),remove=document.createElement('button');
        row.className='presetRow';
        item.disabled=!available(p.voice);
        item.setAttribute('aria-pressed',String(p===selected));
        item.title=item.disabled?'Voice unavailable':p.name;
        const title=document.createElement('strong'),details=document.createElement('small');
        title.textContent=p.name;
        details.textContent=item.disabled?(sound(p)?'OpenAI Sound · Offline':label(p.voice)+' · Not installed'):summary(p);
        item.append(title,details);item.onclick=()=>use(p);
        remove.title='Remove '+p.name;remove.setAttribute('aria-label',remove.title);
        remove.innerHTML=icon('close',15);
        remove.onclick=()=>{
          removed=p;write(saved.filter(item=>item!==p));
          sync();rows();list.querySelector('.undoPreset').focus();storageNote();
        };
        row.append(item,remove);list.append(row);
      }
      if(removed){
        const undo=document.createElement('button');
        undo.className='undoPreset';undo.textContent='Undo removal';undo.title='Restore '+removed.name;
        undo.onclick=()=>{
          write([removed,...saved]);removed=null;sync();rows();storageNote();
          list.querySelector('button:enabled')?.focus();
        };
        list.prepend(undo);
      }else if(!saved.length){
        const empty=document.createElement('div');
        empty.textContent='Choose a voice and delivery, then click Save to name your preset.';
        list.append(empty);
      }
      position(menu);
    }
    function openList(){
      close();read();sync();removed=null;storageNote();
      picker.setAttribute('aria-expanded','true');menu.hidden=false;
      rows();
      const focus=list.querySelector('[aria-pressed=true]:enabled')||list.querySelector('[aria-pressed]:enabled')||load;
      focus.focus({preventScroll:true});
      list.scrollTop=focus===load?0:focus.parentElement.offsetTop-4;
    }
    picker.onclick=()=>menu.hidden?openList():close(picker);
    save.onclick=()=>{
      if(!form.hidden){close(save);return}
      close();read();sync();name.value='';storageNote();
      $('#presetSummary').textContent=summary(settings());
      form.hidden=false;save.setAttribute('aria-expanded','true');
      name.oninput();position(form);name.focus({preventScroll:true});
    };
    name.oninput=()=>{
      const value=name.value.trim();
      store.disabled=!validName(name.value);
      store.textContent=saved.some(p=>sameName(p,value))?'Replace preset':'Save preset';
    };
    $('#cancelPreset').onclick=()=>close(save);
    form.onsubmit=e=>{
      e.preventDefault();
      if(!store.disabled)put(preset(name.value,settings()));
    };
    exportFile.onclick=()=>{
      const value=settings();
      const p=preset(selected?.name||value.voiceName?.slice(0,48)||label(value.voice),value);
      const json=JSON.stringify({format,version:1,...p},null,2);
      download(new Blob([json],{type:'application/json'}),p.name.replace(/[\\/:*?"<>|]/g,'-')+'.voice.json');
      close(picker);
    };
    load.onclick=()=>file.click();
    file.onchange=async()=>{
      const source=file.files[0];file.value='';
      if(!source)return;
      try{
        if(source.size>4096)throw Error();
        const data=JSON.parse(await source.text());
        if(data.format!==format||data.version!==1)throw Error();
        const p=preset(data.name,data);
        if(!panel.isConnected||!dialog.open||menu.hidden)return;
        // Loading someone else's preset must never overwrite a local one.
        for(let i=2;;i++){
          const existing=saved.find(old=>sameName(old,p.name));
          if(!existing)break;
          if(sameVoice(existing,p)){use(existing);return}
          const suffix=' ('+i+')';
          p.name=data.name.trim().slice(0,48-suffix.length)+suffix;
        }
        put(p);
      }catch{
        if(!panel.isConnected||!dialog.open)return;
        close(picker);note('Choose a .voice.json file saved by MoonCut.',true);
      }
    };
    function outside(e){if(!field.contains(e.target))close()}
    panel.addEventListener('pointerdown',outside);
    panel.addEventListener('focusin',outside);
    window.addEventListener('resize',()=>{
      if(!menu.hidden)position(menu);
      if(!form.hidden)position(form);
    },{signal});
    window.addEventListener('storage',e=>{
      if(e.key!==key&&e.key!==null)return;
      read();sync();removed=null;
      if(!menu.hidden)rows();
      if(!form.hidden)name.oninput();
    },{signal});
    field.onkeydown=e=>{
      if(e.key==='Escape'&&(!menu.hidden||!form.hidden)){
        e.stopPropagation();e.preventDefault();close(menu.hidden?save:picker);
      }else if(e.target===picker&&e.key==='ArrowDown'){
        e.preventDefault();openList();
      }else if(!menu.hidden&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
        e.preventDefault();
        const options=[...menu.querySelectorAll('button[aria-pressed]:enabled,.presetFiles button:enabled')];
        const i=options.indexOf(e.target);
        options[clamp(({Home:0,End:options.length-1,ArrowDown:i+1,ArrowUp:i-1})[e.key],0,options.length-1)].focus();
      }else if(e.key==='Enter'&&(!menu.hidden||!form.hidden))e.stopPropagation();
    };
    return {update};
  }
  return {attach};
})();
