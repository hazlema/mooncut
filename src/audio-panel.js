// The timeline and the full recording use the same peaks, including stereo
// material panned entirely to the right. Scan a decoded recording only once.
const AudioPanel=(()=>{
  const cache=new WeakMap(),block=128;
  function peaks(buffer){
    if(cache.has(buffer))return cache.get(buffer);
    const values=new Float32Array(Math.ceil(buffer.length/block));
    for(let c=0;c<buffer.numberOfChannels;c++){
      const data=buffer.getChannelData(c);
      for(let i=0;i<values.length;i++){
        let peak=values[i];
        const end=Math.min(data.length,(i+1)*block);
        for(let j=i*block;j<end;j++)peak=Math.max(peak,Math.abs(data[j]));
        values[i]=peak;
      }
    }
    cache.set(buffer,values);
    return values;
  }
  function waveform(buffer,bars,measure){
    if(!buffer)return '';
    const data=peaks(buffer),scale=buffer.sampleRate/(fps*block);
    function peak(a,b){
      const start=Math.floor(a*scale);
      const end=Math.min(data.length,Math.max(start+1,Math.floor(b*scale)));
      let value=0;
      for(let i=start;i<end;i++)value=Math.max(value,data[i]);
      return Math.min(1,value*1.28);
    }
    let d='';
    for(let j=0;j<bars;j++){
      const h=Math.max(.24,measure(peak,j/bars,(j+1)/bars)*11.5);
      d+='M'+(j*3+1.5)+' '+(12-h).toFixed(2)+'v'+(h*2).toFixed(2);
    }
    return '<svg aria-hidden="true" viewBox="0 0 '+bars*3+' 24" preserveAspectRatio="none"><path d="'+d+'" stroke="currentColor" stroke-width="1.8"/></svg>';
  }
  function wave(buffer,offset,length,bars=108,volume=1){
    return waveform(buffer,bars,(peak,a,b)=>peak(offset+a*length,offset+b*length)*volume);
  }
  function stamp(seconds,decimal=true){
    const ticks=Math.round(seconds*100);
    return Math.floor(ticks/6000)+':'+String(Math.floor(ticks/100)%60).padStart(2,'0')+
      (decimal?'.'+String(ticks%100).padStart(2,'0'):'');
  }
  // Accept a timecode or plain seconds. Quantize once on the movie clock.
  function position(value){
    const match=value.trim().match(/^(?:(\d+):)?(\d+(?:[.,]\d*)?|[.,]\d+)$/);
    if(!match)return;
    const sec=Number(match[2].replace(',','.'));
    if(match[1]&&sec>=60)return;
    return Math.round(((Number(match[1])||0)*60+sec)*fps);
  }
  function drawPeaks(el,buffer){
    const art=wave(buffer,0,buffer.duration*fps,Math.max(80,Math.round(el.clientWidth/3)));
    el.querySelectorAll('svg').forEach(s=>s.remove());
    el.insertAdjacentHTML('afterbegin',art+art);
  }
  function highlight(el,buffer,range,offset){
    const total=buffer.duration,a=Math.min(total,offset/fps),b=Math.min(total,(offset+range.length)/fps);
    el.style.setProperty('--at',100*a/total+'%');
    el.style.setProperty('--until',100*b/total+'%');
    el.setAttribute('aria-valuemax',Math.max(offset,range.limit));
    el.setAttribute('aria-valuenow',offset);
    el.setAttribute('aria-valuetext',stamp(a)+' to '+stamp(b));
    return stamp(a)+' – '+stamp(b);
  }
  // Play a short, tapered sample as the source slides. Never send scrub
  // sounds to the movie mix or play over a muted preview.
  function sample({buffer,level},offset,length){
    const span=Math.min(.08,length/fps,buffer.duration-offset/fps);
    if(!level||muted||span<=0)return;
    audioInit();context.resume();
    const gain=context.createGain(),now=context.currentTime,fade=Math.min(.008,span/3);
    // Keep this tiny audition independent of the transport. Committing a
    // quick tap pauses the scene before the sample's fade has finished.
    const node=context.createBufferSource();
    node.buffer=buffer;node.connect(gain);gain.connect(context.destination);
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(level,now+fade);
    gain.gain.setValueAtTime(level,now+span-fade);
    gain.gain.linearRampToValueAtTime(0,now+span);
    node.start(now,offset/fps,span);
  }
  // A click places the start. Grabbing inside the highlight keeps the
  // point under your finger fixed. Only finish() can commit an edit.
  function scrub(el,begin){
    let grip;
    const well=el.querySelector('.audioPeaks')||el;
    well.insertAdjacentHTML('beforeend',
      '<i data-trim="in" title="Drag to trim the start" aria-hidden="true"></i>'+
      '<i data-trim="out" title="Drag to trim the end" aria-hidden="true"></i>');
    const hit=e=>{
      const rect=el.getBoundingClientRect();
      return (e.clientX-rect.left)*grip.buffer.duration*fps/rect.width;
    };
    function move(e){
      const {edge,range,room,buffer}=grip;
      const delta=Math.round(hit(e)-grip.grab);
      let start=grip.offset,length=range.length;
      if(!edge)start=clamp(delta,0,range.limit);
      else if(delta){
        // Preserve the opposite edge. The final partial frame is usable
        // when selecting the entire recording from zero.
        const whole=Math.floor(buffer.duration*fps+1e-7);
        if(edge==='in'){
          const end=Math.min(whole,start+length);
          start=clamp(start+delta,Math.max(0,end-room),end-1);
          length=end-start;
        }else length=clamp(length+delta,1,Math.min(room,start?whole-start:range.total));
      }
      if(grip.value===start&&grip.length===length)return;
      grip.value=start;grip.length=length;grip.preview(start,length);
      if(e.timeStamp-grip.last>85){
        grip.last=e.timeStamp;
        sample(grip,edge==='out'?start+Math.max(0,length-3):start,length);
      }
    }
    function release(cancel){
      const g=grip;grip=null;
      if(el.hasPointerCapture(g.pointer))el.releasePointerCapture(g.pointer);
      g.finish(cancel?null:g.value,g.length);
    }
    el.addEventListener('touchmove',e=>{
      if(grip&&e.cancelable)e.preventDefault();
    },{passive:false});
    el.onpointerdown=e=>{
      // Touch hit expansion can pick a neighbouring trim handle even
      // when the finger is centered on a very narrow selection.
      const target=e.pointerType==='touch'?document.elementFromPoint(e.clientX,e.clientY):e.target;
      const edge=target?.dataset.trim;
      if(e.button!==0||grip||(!edge&&el.getAttribute('aria-disabled')==='true'))return;
      grip=begin();if(!grip)return;
      e.preventDefault();el.focus({preventScroll:true});
      const x=hit(e),{offset,range}=grip;
      const inside=target?.classList.contains('audioWindow')||x>=offset&&x<offset+range.length;
      Object.assign(grip,{pointer:e.pointerId,value:offset,length:range.length,last:-Infinity,edge,
        grab:edge?x:inside?x-offset:0});
      el.setPointerCapture(e.pointerId);move(e);
    };
    el.onpointermove=e=>{if(e.pointerId===grip?.pointer)move(e)};
    el.onpointerup=e=>{if(e.pointerId===grip?.pointer){move(e);release(false)}};
    el.onpointercancel=el.onlostpointercapture=e=>{if(e.pointerId===grip?.pointer)release(true)};
    el.onkeydown=e=>{
      if(grip){
        e.stopPropagation();
        if(e.key==='Escape'){e.preventDefault();release(true)}
        return;
      }
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const step=e.shiftKey?fps:1;
      const delta={ArrowLeft:-step,ArrowDown:-step,ArrowRight:step,ArrowUp:step,
        PageUp:fps,PageDown:-fps,Home:-Infinity,End:Infinity}[e.key];
      if(delta===undefined)return;
      e.stopPropagation();e.preventDefault();
      if(el.getAttribute('aria-disabled')==='true')return;
      const g=begin();
      if(g)g.finish(clamp(g.offset+delta,0,g.range.limit),g.range.length);
    };
  }

  const bar=$('#songSource'),track=$('#songWave'),cursor=$('#songCursor'),edit=$('#songEdit');
  // Keep editing this piece if a trim removes the frame under the cursor.
  const afterTrim=(p,length)=>frame>=p.from&&frame<=p.to?Math.min(frame,p.from+length-1):frame;
  let current;
  function moveCursor(offset,length){
    const {buffer,part}=current;
    cursor.hidden=frame<=part.from||frame>=part.from+length||(offset+frame-part.from)/fps>=buffer.duration;
    if(!cursor.hidden)cursor.style.left=100*(offset+frame-part.from)/(fps*buffer.duration)+'%';
  }
  function paintSource(offset,length){
    $('#songRange').textContent=highlight(track,current.buffer,{...current.range,length},offset);
    moveCursor(offset,length);
  }
  function source(layer,part){
    // Keep the song within reach while posing artwork in Canvas. Removing
    // its row on pointerdown would rescale the picture underneath the drag.
    if(!Workspace.advanced&&current&&Rig.visual(layer)){
      const song=Scene.get(scene,current.layer.id);
      if(song?.asset===current.layer.asset){
        layer=song;
        part=Scene.segmentAt(scene,song,frame);
      }
    }
    const buffer=layer?.type==='audio'&&!layer.speech&&layer.asset!=='chime'&&picked.size<2&&soundBuffer(layer);
    if(!buffer||layer.segments?.length===0){
      if(current){bar.hidden=true;current=null}
      return;
    }
    // A lone clip stays editable even if the playhead is elsewhere. In
    // a gap between cuts, never guess which of two pieces to change.
    if(!part&&(layer.segments?.length??1)===1)part=Scene.segments(scene,layer)[0];
    if(current?.layer!==layer||current.part?.from!==part?.from||current.part?.to!==part?.to){
      const redraw=current?.buffer!==buffer;
      const range=part&&Scene.audioRange(layer,part,buffer);
      const room=part&&Scene.audioRoom(scene,layer,part);
      current={layer,part,range,buffer,room};
      bar.hidden=false;
      edit.title=layer.name+' · Edit start, duration and volume';
      bar.setAttribute('aria-label','Full recording of '+layer.name);
      if(redraw){
        $('#songTotal').textContent=stamp(buffer.duration,Math.round(buffer.duration*100)%100!==0);
        drawPeaks(track,buffer);
      }
      edit.disabled=!!Rig.locked(scene,layer)||!part;
      track.classList.toggle('canTrim',!edit.disabled&&room>1&&range.offset+1<=buffer.duration*fps);
      track.setAttribute('aria-disabled',edit.disabled||!range?.limit);
      $('#songWindow').hidden=!part;
      if(part)paintSource(range.offset,range.length);
      else{
        cursor.hidden=true;
        $('#songRange').textContent='Select a segment';
        track.style.setProperty('--at','0%');track.style.setProperty('--until','0%');
        track.setAttribute('aria-valuemax',0);track.setAttribute('aria-valuenow',0);
        track.setAttribute('aria-valuetext','Select a segment');
      }
    }else if(part)moveCursor(current.range.offset,current.range.length);
  }
  new ResizeObserver(()=>{if(current&&track.clientWidth)drawPeaks(track,current.buffer)}).observe(track);
  edit.onclick=()=>inspector(current.layer.id);
  scrub(track,()=>{
    if(!current||edit.disabled||drag||recording||dialog.open)return;
    pause();
    const target=current,{layer,part,range,buffer,room}=target,base=scene;
    const clip=$('[data-clip="'+layer.id+'"][data-from="'+part.from+'"]');
    const volume=Scene.audioVolume(layer,part);
    function preview(offset,length){
      if(current!==target)return;
      paintSource(offset,length);
      if(clip)clip.style.width=100*length/duration+'%';
      const art=clip?.querySelector('.clipBody > svg');
      if(art)art.outerHTML=wave(buffer,offset,length,108,volume);
    }
    return {buffer,range,room,offset:range.offset,level:layer.hidden?0:volume,preview,finish(offset,length){
      if(current!==target||scene!==base)return;
      if(offset===null||offset===range.offset&&length===range.length){preview(range.offset,range.length);return}
      try{commit(Scene.withAudioIn(base,layer.id,part.from,offset,buffer,length),afterTrim(part,length))}
      catch(error){preview(range.offset,range.length);toast(error.message)}
    }};
  });

  function create(base,layer,at){
    const buffer=soundBuffer(layer),parts=Scene.segments(base,layer);
    if(!buffer||!parts.length)return;
    const index=parts.findIndex(p=>p.to>=at);
    const piece=index<0?parts.length-1:index;
    let part=parts[piece],range=Scene.audioRange(layer,part,buffer),offset=range.offset;
    // Keep the artist's choice while typing a new clip length. Intermediate
    // frame numbers can temporarily constrain the selection more tightly.
    let preferred=offset;
    const total=buffer.duration;
    const room=()=>Scene.audioRoom(base,layer,part);
    const start=()=>Math.min(total,offset/fps),end=()=>Math.min(total,(offset+range.length)/fps);
    let panel,field,waveform,play,loop,volume,cursor,voice,raf;
    function levelControl(){
      const label=layer.segments?'Segment volume':'Volume',level=Scene.audioVolume(layer,part);
      const fit=!room()?'':
        '<div class="audioFit"><label>Duration (s)<input id="audioDuration" type="number" min="0.03" step="any" required></label><span></span></div>';
      return fit+'<div class="audioLevel"><label for="audioVolume">'+label+'</label>'+
        '<input type="range" id="audioFader" aria-label="'+label+' slider" min="0" max="1" step="0.01" value="'+level+'">'+
        '<input id="audioVolume" name="volume" type="number" min="0" max="1" step="any" required value="'+level+'" title="0 is silent, 1 is full volume">'+
        (parts.length>1?'<label class="audioAll"><input type="checkbox" id="audioAll">Apply to all segments</label>':'')+'</div>'+
        (!layer.speech&&layer.asset!=='chime'?'<button class="outline" id="makeSoundtrack">'+icon('music',16)+'Use as soundtrack…</button>':'');
    }
    function wrap(html){
      return '<div class="audioPanel">'+
        '<div class="audioHeading">'+icon('music',17)+'<strong id="audioLength"></strong><span id="audioPlacement"></span></div>'+
        '<div id="audioWave" role="slider" aria-label="Start in recording" aria-describedby="audioHint" tabindex="0" aria-valuemin="0">'+
          '<div id="audioScale" aria-hidden="true"></div><div class="audioPeaks" aria-hidden="true">'+
          '<div id="audioWindow" class="audioWindow"></div><i id="audioCursor" class="audioCursor" hidden></i></div></div>'+
        '<div class="audioTools"><button id="audioPlay" class="outline"></button>'+
          '<button id="audioLoop" aria-label="Loop selection" title="Loop selection" aria-pressed="false">'+icon('loop',17)+'</button>'+
          '<label>Start<input id="audioStart" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" title="Enter minutes and seconds or seconds"></label>'+
          '<span>End <output id="audioEnd"></output></span></div>'+
        '<p id="audioHint"><span></span> <button id="audioReset" hidden>Use from start</button></p>'+
        '<div class="audioSettings">'+html+'</div></div>';
    }
    function drawTrack(){
      if(!dialog.open||!panel.isConnected)return;
      const width=waveform.clientWidth;
      drawPeaks(panel.querySelector('.audioPeaks'),buffer);
      const step=[.1,.2,.5,1,2,5,10,15,30,60,120,300,600,1200,3600].find(t=>t*width/total>=60)||Math.ceil(total/4);
      const tick=(time,left)=>'<span style="left:'+left+'%">'+stamp(time,step<1||Math.round(time*100)%100!==0)+'</span>';
      let labels=tick(0,0);
      for(let i=1;i*step<total-55*total/width;i++)labels+=tick(i*step,i*step/total*100);
      $('#audioScale').innerHTML=labels+tick(total,100);
    }
    function paint(typing=false){
      highlight(waveform,buffer,range,offset);
      if(!typing)field.value=stamp(start());
      if(field.validity.customError)$('#issue').textContent='';
      field.setCustomValidity('');
      $('#audioEnd').textContent=stamp(end());
      const silent=start()>=end(),tail=offset>range.limit&&offset+range.length>range.total;
      const trim=room()>1&&offset+1<=total*fps;
      waveform.classList.toggle('canTrim',trim);
      play.disabled=loop.disabled=silent;
      $('#audioReset').hidden=!tail;
      $('#audioHint span').textContent=tail?(silent?'This segment starts after the recording ends.':'The recording ends partway through this segment.'):
        range.limit&&trim?'Drag the highlight to slide the music. Drag either handle to trim. Use ← → for one frame.':
        range.limit?'Drag the highlight or click the waveform to choose the start. Use ← → for one frame.':
        range.length>range.total?'The whole recording plays here. The rest of the clip is silent.':
        'This clip uses the whole recording.'+(trim?' Drag a handle to shorten it.':'');
    }
    function showRange(){
      const seconds=range.length/fps;
      const length=$('#audioDuration');
      if(length){
        if(document.activeElement!==length)length.value=seconds.toFixed(2);
        length.max=(Math.max(range.length,Math.min(room(),range.total))/fps).toFixed(2);
        $('.audioFit span').textContent='Up to '+length.max+' s '+(layer.segments?'for this segment':'in this scene');
      }
      $('#audioLength').textContent=(parts.length>1?'Segment '+(piece+1)+' of '+parts.length+' · ':'')+seconds.toFixed(2)+' s clip';
      $('#audioPlacement').textContent='In scene '+stamp(part.from/fps)+' – '+stamp((part.to+1)/fps);
      waveform.setAttribute('aria-disabled',!range.limit);
      field.disabled=!range.limit;
      paint();
    }
    function showPlay(on){
      play.innerHTML=icon(on?'stop':'play',16)+(on?'Stop':'Preview');
      play.title=on?'Stop preview (Space)':'Play selection (Space)';
      play.setAttribute('aria-label',on?'Stop preview':'Play selection');
    }
    function stop(){
      cancelAnimationFrame(raf);cursor.hidden=true;
      if(voice){voice.node.onended=null;voice.node.stop();voice=null}
      showPlay(false);
    }
    function listen(){
      stop();
      const length=end()-start();
      if(length<=0)return;
      audioInit();context.resume();
      const node=context.createBufferSource(),gain=context.createGain(),now=context.currentTime;
      const level=clamp(Number(volume.value),0,1);
      node.buffer=buffer;gain.connect(context.destination);
      gain.gain.value=level;
      voice={node,gain};
      node.onended=()=>{if(voice?.node===node)stop()};
      node.loop=loop.getAttribute('aria-pressed')==='true';
      // Keep the clip envelope independent of the live volume slider.
      // Schedule the next pass ahead of the playhead for gapless loops.
      let ramp,pass=0;
      if(part.fadeIn||part.fadeOut){
        const envelope=context.createGain();
        node.connect(envelope);envelope.connect(gain);
        ramp=elapsed=>{
          while(pass<=(node.loop?Math.floor(elapsed/length)+1:0)){
            const when=now+pass++*length;
            scheduleClipGain(envelope.gain,part,1,when,part.from,part.from+length*fps);
          }
        };
        ramp(0);
      }else node.connect(gain);
      if(node.loop){
        node.loopStart=start();node.loopEnd=end();node.start(now,start());
      }else node.start(now,start(),length);
      showPlay(true);cursor.hidden=false;
      function tick(){
        if(!dialog.open||!panel.isConnected)return stop();
        const elapsed=context.currentTime-now;
        ramp?.(elapsed);
        cursor.style.left=100*(start()+(node.loop?elapsed%length:Math.min(length,elapsed)))/total+'%';
        raf=requestAnimationFrame(tick);
      }
      tick();
    }
    function choose(value,typing=false){
      const next=clamp(Math.round(value),0,range.limit),changed=next!==offset;
      preferred=offset=next;paint(typing);
      if(changed&&voice)listen();
      return changed;
    }
    function refit(l,p){
      part=p;range=Scene.audioRange(l,part,buffer);
      offset=Math.min(preferred,range.limit);
      stop();showRange();$('#issue').textContent='';
    }
    function bind(settings){
      panel=$('.audioPanel');field=$('#audioStart');waveform=$('#audioWave');
      play=$('#audioPlay');loop=$('#audioLoop');cursor=$('#audioCursor');
      volume=panel.querySelector('[name=volume]');
      showPlay(false);showRange();
      const observer=new ResizeObserver(drawTrack);
      observer.observe(waveform);
      dialog.addEventListener('close',()=>{observer.disconnect();stop()},{once:true});
      play.onclick=()=>voice?stop():listen();
      $('#audioReset').onclick=()=>choose(0);
      loop.onclick=()=>{
        loop.setAttribute('aria-pressed',loop.getAttribute('aria-pressed')!=='true');
        if(voice)listen();
      };
      const fader=$('#audioFader');
      volume.oninput=()=>{
        const value=clamp(+volume.value,0,1);
        fader.value=value;fader.title=Math.round(value*100)+'%';
        fader.setAttribute('aria-valuetext',fader.title);
        if(voice)voice.gain.gain.value=value;
      };
      fader.oninput=()=>{volume.value=fader.value;volume.oninput()};
      volume.oninput();
      const duration=$('#audioDuration'),last=panel.querySelector('[name=to]');
      if(duration)duration.oninput=()=>{
        if(!duration.validity.valid)return;
        const to=part.from+Math.round(+duration.value*fps)-1;
        if(last)last.value=to;
        refit(layer,{...part,to});
      };
      panel.querySelector('details').oninput=()=>{
        const set=settings();
        if(!set)return;
        try{
          const next=Scene.apply(base,[{id:layer.id,set}]),l=Scene.get(next,layer.id);
          refit(l,Scene.segments(next,l)[piece]);
        }catch(error){$('#issue').textContent=error.message}
      };
      field.onfocus=()=>field.select();
      field.oninput=()=>{
        const n=position(field.value);
        if(n===undefined){field.setCustomValidity('Enter a time like 0:12.50 or 12.5 seconds.');return}
        choose(n,true);
      };
      field.onchange=()=>{if(field.validity.valid)paint()};
      field.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();if(field.reportValidity()){paint();waveform.focus()}}
      };
      panel.onkeydown=e=>{
        if(e.key===' '&&!e.target.closest('input,button,summary')){
          e.preventDefault();if(!e.repeat)play.click();
        }
      };
      scrub(waveform,()=>{
        const origin=offset,previous=preferred,resume=!!voice,original=range;
        stop();
        function preview(value,length){
          if(length===range.length){choose(value);return}
          const to=part.from+length-1;
          if(last)last.value=to;
          preferred=value;
          refit(layer,{...part,to});
        }
        return {buffer,range,room:room(),offset,level:layer.hidden?0:clamp(+volume.value,0,1),preview,finish(value,length){
          if(value===null){preview(origin,original.length);preferred=previous;offset=origin;paint()}
          else preview(value,length);
          if(resume)listen();
        }};
      });
      (range.limit?waveform:play.disabled?$('#audioReset'):play).focus({preventScroll:true});
    }
    function apply(next){
      if(scene!==base)throw Error('The scene changed. Reopen the sound to choose a section.');
      if(!field.reportValidity())throw Error('Check the start time in the recording.');
      if($('#audioDuration')&&!$('#audioDuration').reportValidity())throw Error('Check the clip duration.');
      const id=layer.id,l=Scene.get(next,id),p=Scene.segments(next,l)[piece];
      const level=+volume.value,all=$('#audioAll')?.checked;
      if(all||level!==Scene.audioVolume(l,p)){
        const op=l.segments&&!all?{id,segment:{action:'volume',frame:p.from,volume:level}}:{id,set:{volume:level}};
        next=Scene.apply(next,[op]);
      }
      if(offset===Scene.audioRange(l,p,buffer).offset&&range.length===p.to-p.from+1)return next;
      return Scene.withAudioIn(next,id,p.from,offset,buffer,range.length);
    }
    return {wrap,levelControl,bind,apply,stop,piece,playhead:()=>part.from===parts[piece].from?afterTrim(parts[piece],range.length):frame};
  }
  return {create,wave,waveform,source,stamp,position,drawPeaks,highlight,scrub};
})();
