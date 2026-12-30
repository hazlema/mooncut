// A soundtrack belongs to the movie. These views project the same window
// onto the scene grid, a single timeline and the mix editor.
const Soundtrack=(()=>{
  const {stamp,position}=AudioPanel;
  const time=f=>stamp(f/fps);
  function strip(m,first,frames){
    if(!m)return '';
    const start=Math.max(first,m.from),end=Math.min(first+frames,m.end),span=end-start;
    if(span<=0)return '';
    const bars=Math.max(1,Math.round(260*span/frames));
    const wave=AudioPanel.waveform(m.buffer,bars,(peak,a,b)=>{
      const f=start+a*span,x=Movie.musicPosition(m,f),width=(b-a)*span;
      const last=m.audioIn+m.period;
      let value=peak(x,Math.min(x+width,last));
      if(m.loop&&x+width>last)value=Math.max(value,peak(m.audioIn,Math.min(last,m.audioIn+x+width-last)));
      return value*Movie.musicLevel(m,f+width/2);
    });
    return '<span class="scoreClip" style="left:'+100*(start-first)/frames+'%;width:'+100*span/frames+'%">'+wave+'</span>';
  }
  function boundaries(reel,labels=false){
    return reel.clips.map((c,i)=>{
      const width=(reel.clips[i+1]?.from??reel.length)-c.from;
      const position='style="left:'+100*c.from/reel.length+'%;width:'+100*width/reel.length+'%"';
      if(!labels)return '<span '+position+'></span>';
      const jump='Jump to Scene '+(i+1)+' · '+time(c.from);
      return '<button '+position+' title="'+jump+'" aria-label="'+jump+'"><span><b>Scene </b>'+(i+1)+'</span></button>';
    }).join('');
  }
  function renderRow(el,clip,frames,reel,done){
    const song=Scenes.soundtrack;
    el.hidden=!song;
    if(!song){el.replaceChildren();return}
    const quiet=song.muted,label=quiet?'Unmute soundtrack':'Mute soundtrack';
    const edit='Edit movie soundtrack · '+esc(song.name);
    const wave=strip(clip?.music,clip?.from??0,frames);
    el.innerHTML='<div class="scoreLabel"><button class="scoreEdit" title="'+edit+'">'+icon('music',16)+
      '<span>'+(reel?'':'<small>Soundtrack</small>')+esc(song.name)+'</span></button><button class="mini scoreMute" title="'+label+
      '" aria-label="'+label+'" aria-pressed="'+quiet+'">'+icon(quiet?'mute':'volume',15)+'</button></div>'+
      '<button class="scoreStrip" aria-label="'+edit+'" title="'+edit+'">'+
      (wave||'<small>'+(reel?'Outside the movie':'Outside this scene')+'</small>')+
      (reel?'<span class="scoreMarks">'+boundaries(reel)+'</span>':'')+'</button>';
    el.classList.toggle('quiet',quiet);
    el.querySelector('.scoreMute').onclick=()=>{
      if(recording||drag)return;
      commitSoundtrack({...song,muted:!quiet});done?.();
      el.querySelector('.scoreMute').focus({preventScroll:true});
    };
    el.querySelector('.scoreEdit').onclick=el.querySelector('.scoreStrip').onclick=()=>open({done});
  }
  // Layer drags rebuild the timeline frequently. Only redraw the song
  // when the visible passage or its mix changes.
  let last;
  function row(){
    const song=Scenes.soundtrack,clip=Scenes.timing();
    if(last?.song===song&&(!song||last.from===clip.from&&last.length===scene.length&&last.end===clip.music?.end))return;
    renderRow($('#soundtrackRow'),clip,scene.length);
    last=song&&{song,from:clip.from,length:scene.length,end:clip.music?.end};
  }
  function overview(reel,done){
    $('#soundtrack').classList.toggle('active',!!Scenes.soundtrack);
    renderRow($('#sceneSoundtrack'),reel,reel.length,reel,done);
  }

  // The original scene remains editable when using one of its passages.
  // Monitor the draft with that layer muted, and publish both changes
  // together only after Apply. Cancelling returns to the audio inspector.
  function adoptClip(adopt,film,reel){
    const {project,id,piece}=adopt,l=Scene.get(project,id);
    const part=Scene.segments(project,l)[piece],buffer=soundBuffer(l);
    const {offset,total}=Scene.audioRange(l,part,buffer);
    if(offset>=total)throw Error('Choose a passage inside the recording first.');
    // Keep the chosen passage, but start on the movie clock like a fresh import.
    const song=Movie.soundtrack({asset:l.asset,name:l.name,
      audioIn:offset,volume:Scene.audioVolume(l,part)});
    const edits=[{id,set:{hidden:true}}],bg=project.layers[0];
    if(Scene.isShader(bg)&&bg.audioSource===id&&!bg.locked)
      edits.push({id:bg.id,set:{audioSource:'@music'}});
    const next=Scene.apply(project,edits);
    reel.clips[film.active].scene=next;
    return {song,next};
  }

  function open({adopt,done}={}){
    if(recording||drag||$('#soundtrackDialog'))return;
    pause();menu.hidden=true;
    const film=Scenes.project(),base=scene,reel=Movie.sequence(film),frames=reel.length;
    const move=adopt&&adoptClip(adopt,film,reel);
    let song=move?.song||(film.soundtrack&&{...film.soundtrack});
    let buffer=song&&assets.get(song.asset),pending,loading=false;
    const host=document.createElement('dialog');
    host.id='soundtrackDialog';host.setAttribute('aria-labelledby','scoreTitle');
    host.append($('#soundtrackTemplate').content.cloneNode(true));
    document.body.append(host);renderIcons(host);
    const get=id=>host.querySelector('#score'+id);
    const wave=get('Wave'),head=get('Head'),play=get('Play'),seek=get('Seek'),cursor=get('Cursor');
    const scenes=get('Scenes'),end=get('End');
    const start=get('In'),duration=get('Duration'),from=get('From'),loop=get('Loop'),volume=get('Volume');
    const fadeIn=get('FadeIn'),fadeOut=get('FadeOut'),apply=get('Apply'),problem=get('Status');
    const file=get('File'),browse=get('Browse'),library=get('Library');
    const here=move?0:reel.clips[film.active].from+frame;
    const original=film.soundtrack;
    let at=here,raf,running=false,liveGain,current;
    get('Total').textContent=movieTime(frames);
    scenes.innerHTML=boundaries(reel,true);
    for(const c of reel.clips)scenes.children[c.index].onclick=()=>{stop();paint(c.from)};
    get('Marks').innerHTML=boundaries(reel);
    seek.max=frames-1;
    function transport(){
      play.innerHTML=icon(running?'pause':'play',15)+(running?'Pause':'Play mix');
      play.setAttribute('aria-label',running?'Pause mix':'Play mix');
    }
    function paint(f){
      at=clamp(Math.floor(f),0,frames-1);
      const clip=reel.at(at),music=reel.music;
      cursor.style.left=100*at/frames+'%';
      seek.value=at;seek.setAttribute('aria-valuetext',time(at));
      get('Time').textContent=time(at)+' / '+time(frames);
      if(current!==clip){
        if(current)scenes.children[current.index].removeAttribute('aria-current');
        current=clip;
        scenes.children[current.index].setAttribute('aria-current','true');
        get('Location').textContent='Scene '+(clip.index+1);
      }
      end.disabled=song.loop||at<=song.from||at-song.from>Scene.audioFrames(buffer)-song.audioIn;
      head.hidden=!music||at<music.from||at>=music.end;
      if(!head.hidden)head.style.left=100*Movie.musicPosition(music,at)/(buffer.duration*fps)+'%';
    }
    function stop(){
      cancelAnimationFrame(raf);
      running=false;stopSound();liveGain=null;transport();
    }
    function listen(){
      stop();audioInit();context.resume();
      if(at>=frames-1)paint(0);
      const start=context.currentTime;
      const origin=at;
      liveGain=context.createGain();liveGain.connect(context.destination);
      liveGain.gain.value=song.muted?0:song.volume;
      const music=reel.music&&{...reel.music,volume:1};
      scheduleMovieSound({...reel,music},origin,start,context,context.destination,liveGain);
      running=true;transport();
      function tick(){
        const f=Math.floor((context.currentTime-start)*fps)+origin;
        if(f!==at)paint(f);
        if(f>=frames||!host.open)stop();else raf=requestAnimationFrame(tick);
      }
      tick();
    }
    play.onclick=()=>running?stop():listen();
    seek.oninput=()=>{stop();paint(+seek.value)};
    // The range still handles keyboard seeking. A tap anywhere seeks, while
    // dragging the clip changes its placement without slipping the recording.
    const movie=get('Movie');
    let grip;
    function scrub(e){
      if(e.pointerId!==grip?.id)return;
      const {left,width,x,from,clip}=grip;
      if(!clip){paint((e.clientX-left)*frames/width);return}
      if(!grip.moved&&Math.abs(e.clientX-x)<4)return;
      grip.moved=true;
      const next=clamp(from+Math.round((e.clientX-x)*frames/width),0,frames-1);
      if(next!==song.from){song.from=next;display()}
    }
    function release(cancel){
      const g=grip;grip=null;
      movie.classList.remove('moving');
      if(movie.hasPointerCapture(g.id))movie.releasePointerCapture(g.id);
      if(cancel){at=g.at;song.from=g.from;display()}
      else if(g.clip&&!g.moved)paint((g.x-g.left)*frames/g.width);
      if(g.resume&&(cancel||g.moved))listen();
    }
    movie.onpointerdown=e=>{
      if(grip||e.button!==0||!e.target.closest('#scoreStrip,#scoreCursor'))return;
      e.preventDefault();
      const {left,width}=movie.getBoundingClientRect(),clip=!!e.target.closest('.scoreClip');
      grip={id:e.pointerId,x:e.clientX,left,width,clip,at,from:song.from,resume:running};
      stop();seek.focus({preventScroll:true});
      movie.setPointerCapture(e.pointerId);
      movie.classList.toggle('moving',clip);
      scrub(e);
    };
    movie.onpointermove=scrub;
    movie.onpointerup=e=>{if(e.pointerId===grip?.id){scrub(e);release(false)}};
    movie.onpointercancel=movie.onlostpointercapture=e=>{if(e.pointerId===grip?.id)release(true)};
    function selection(){
      const total=Scene.audioFrames(buffer);
      const length=Math.min(total-song.audioIn,song.length??Math.max(1,frames-song.from));
      return {offset:song.audioIn,total,length,limit:Math.max(0,total-length)};
    }
    function mix(){
      reel.music=Movie.musicRange(song,frames,buffer);
      get('Strip').innerHTML=strip(reel.music,0,frames);
      get('Percent').value=volume.value+'%';
      volume.setAttribute('aria-valuetext',get('Percent').value);
      paint(at);
    }
    function display(typing){
      const range=selection(),{offset,total,length,limit}=range;
      get('Range').textContent=AudioPanel.highlight(wave,buffer,range,offset);
      wave.setAttribute('aria-disabled',!limit);
      wave.classList.toggle('canTrim',total>1);
      if(typing!==start)start.value=time(offset);
      if(typing!==duration)duration.value=(length/fps).toFixed(2);
      duration.max=((total-offset)/fps).toFixed(2);
      if(typing!==from)from.value=time(song.from);
      for(const [field,n] of [[fadeIn,song.fadeIn],[fadeOut,song.fadeOut]])
        if(typing!==field)field.value=String(Number((n/fps).toFixed(2)));
      for(const field of [start,from])if(typing!==field)field.setCustomValidity('');
      loop.checked=song.loop;
      get('Fit').setAttribute('aria-pressed',song.length===null);
      volume.value=Math.round(song.volume*100);
      mix();
      const notes=[];
      if(move)notes.push('Applying mutes the original layer in Scene '+(film.active+1)+'. Its cuts and levels stay editable.');
      if(original&&(move||pending))notes.push('This replaces “'+original.name+'” across the movie.');
      if(song.muted)notes.push('Soundtrack muted. Move the volume slider to unmute.');
      if(!reel.music)notes.push('The start is past the end of the movie. Set an earlier start to hear it.');
      else if(reel.music.end<frames-.001)
        notes.push('Music ends at '+time(reel.music.end)+'. Turn on Loop to end to repeat it.');
      if(reel.music&&reel.music.fadeIn+reel.music.fadeOut+.001<song.fadeIn+song.fadeOut)
        notes.push('Both fades will fit within the music.');
      get('Note').textContent=notes.join(' ');
    }
    function change(typing){
      const resume=running;
      if(resume)stop();
      display(typing);
      if(resume)listen();
    }
    function timeField(field,limit,assign){
      field.onfocus=()=>field.select();
      field.oninput=()=>{
        const n=position(field.value),max=limit();
        if(!Number.isSafeInteger(n)||n<0||n>=max){
          field.setCustomValidity('Enter a time from 0:00 to '+time(max-1)+'.');return;
        }
        field.setCustomValidity('');
        assign(n);change(field);
      };
      field.onchange=()=>{if(field.checkValidity())display()};
    }
    timeField(start,()=>Scene.audioFrames(buffer),n=>{song.audioIn=n});
    timeField(from,()=>frames,n=>{song.from=n});
    duration.oninput=()=>{
      if(duration.checkValidity()){song.length=Math.round(+duration.value*fps);change(duration)}
    };
    duration.onchange=()=>{if(duration.checkValidity())display()};
    for(const [field,key] of [[fadeIn,'fadeIn'],[fadeOut,'fadeOut']]){
      field.oninput=()=>{
        if(field.checkValidity()){song[key]=Math.round(+field.value*fps);change(field)}
      };
      field.onchange=()=>{if(field.checkValidity())display()};
    }
    loop.onchange=()=>{song.loop=loop.checked;change()};
    volume.oninput=()=>{
      const muted=song.muted;
      song.muted=false;song.volume=+volume.value/100;
      if(liveGain)liveGain.gain.setTargetAtTime(song.volume,context.currentTime,.005);
      if(muted)display();else mix();
    };
    get('Place').onclick=()=>{song.from=at;change()};
    end.onclick=()=>{
      song.length=at-song.from;
      at=song.from;change();
    };
    get('Fit').onclick=()=>{song.length=null;change()};
    AudioPanel.scrub(wave,()=>{
      if(!song||loading)return;
      const initial={...song},range=selection(),resume=running;
      stop();
      function preview(offset,length){
        song.audioIn=offset;
        song.length=length===range.length&&initial.length===null?null:length;
        display();
      }
      return {buffer,range,room:range.total,offset:range.offset,level:song.muted?0:song.volume,
        preview,finish(value,length){
          if(value===null){song=initial;display()}
          else preview(value,length);
          if(resume)listen();
        }};
    });
    function draw(){
      if(buffer&&host.open&&wave.clientWidth)AudioPanel.drawPeaks(wave,buffer);
    }
    const resize=new ResizeObserver(draw);
    resize.observe(wave);
    function show(){
      get('Drop').hidden=!!song;
      get('Body').hidden=!song;
      get('Remove').hidden=!original||!!move;
      apply.disabled=!song;
      get('Name').textContent=song?.name||'Choose music';
      get('Name').title=song?.name||'';
      if(!song)return;
      get('Length').textContent=time(buffer.duration*fps);
      display();draw();
    }

    // Keep pending media private until Apply. The asset list and a file
    // drop share the same loader, including reuse of an embedded recording.
    async function choose(name,read,item){
      if(move||loading)return;
      stop();loading=true;
      get('Body').inert=true;
      host.setAttribute('aria-busy','true');
      browse.disabled=apply.disabled=library.disabled=true;
      problem.textContent='Opening '+name+'…';
      try{
        const data=await read();
        if(!host.open)return;
        const shared=[...files].find(([id,source])=>source===data&&assets.get(id)?.getChannelData);
        const decoded=shared?assets.get(shared[0]):await decode('audio',data);
        if(!host.open)return;
        const asset=shared?.[0]||'file'+(++serial);
        song=Movie.soundtrack({name,asset,volume:song?.volume??1});
        buffer=decoded;pending={data,item};
        problem.textContent='';
        show();
      }catch(error){problem.textContent='Couldn’t open this recording. Choose another audio file.'}
      finally{
        loading=false;
        get('Body').inert=false;
        host.removeAttribute('aria-busy');
        apply.disabled=!song;browse.disabled=false;library.disabled=library.length<2;
        library.value='';
      }
    }
    function chooseFile(f){
      if(!f)return;
      const name=f.name.replace(/\.[a-z0-9]+$/i,'').trim().slice(0,80)||'Soundtrack';
      choose(name,()=>fileData(AssetMedia.typedFile(f)));
    }
    browse.onclick=get('Drop').onclick=()=>file.click();
    file.onchange=()=>{chooseFile(file.files[0]);file.value=''};
    host.ondragover=e=>{e.preventDefault();e.stopPropagation();if(!move)host.classList.add('dropping')};
    host.ondragleave=e=>{if(!host.contains(e.relatedTarget))host.classList.remove('dropping')};
    host.ondrop=e=>{e.preventDefault();e.stopPropagation();host.classList.remove('dropping');chooseFile(e.dataTransfer.files[0])};
    async function list(){
      library.disabled=true;
      try{
        await AssetBrowser.ready();
        const {items}=await AssetStore.send({action:'list',workspace:AssetBrowser.location().workspace});
        if(!host.open)return;
        const audio=items.filter(item=>item.kind==='audio').sort((a,b)=>b.lastUsed-a.lastUsed);
        for(const item of audio)library.add(new Option(item.name+(item.episode?' · '+item.episode:''),item.id));
        library.disabled=loading||!audio.length;
        if(!audio.length)library.options[0].textContent='No audio in Assets';
        library.onchange=()=>{
          const item=audio.find(a=>String(a.id)===library.value);
          if(!item)return;
          const {workspace,episode,id}=item,where={workspace,episode,id};
          choose(item.name,()=>AssetStore.send({action:'read',...where}),where);
        };
      }catch{library.options[0].textContent='Assets unavailable'}
    }

    function save(remove){
      if(loading)return;
      if(!remove)for(const input of get('Body').querySelectorAll('input'))if(!input.reportValidity())return;
      try{
        if(film!==Scenes.project()||scene!==base||film.soundtrack!==original)throw Error('The movie changed. Reopen Soundtrack.');
        const track=remove?undefined:Movie.soundtrack(song);
        if(pending&&track){files.set(track.asset,pending.data);assets.set(track.asset,buffer)}
        stop();commitSoundtrack(track,move?.next);
        if(pending&&track){
          if(pending.item)AssetStore.send({action:'use',...pending.item}).catch(()=>toast('Couldn’t update Recently used.'));
          else AssetBrowser.remember(scene,[track]);
        }
        host.close();done?.();
      }catch(error){problem.textContent=error.message}
    }
    apply.onclick=()=>save(false);
    get('Remove').onclick=()=>save(true);
    get('Cancel').onclick=get('Close').onclick=()=>{stop();host.close()};
    host.oncancel=stop;
    host.onkeydown=e=>{
      e.stopPropagation();
      if(grip){
        e.preventDefault();
        if(e.key==='Escape')release(true);
        return;
      }
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')e.preventDefault();
      if(e.key===' '&&(e.target===seek||!e.target.closest('input,button,select'))&&song&&!loading){
        e.preventDefault();if(!e.repeat)play.click();
      }
    };
    const visibility=()=>{if(document.hidden)stop()};
    document.addEventListener('visibilitychange',visibility);
    host.onclose=()=>{
      resize.disconnect();document.removeEventListener('visibilitychange',visibility);
      host.remove();
    };
    if(move){browse.hidden=library.hidden=true}
    host.showModal();
    if(!move)list();
    transport();show();
    (song?wave:browse).focus({preventScroll:true});
  }
  return {open,row,overview};
})();
