// The timeline and the song picker use the same peaks, including stereo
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
  function wave(buffer,offset,length,bars=108){
    if(!buffer)return '';
    const data=peaks(buffer),scale=buffer.sampleRate/(fps*block);
    let d='';
    for(let j=0;j<bars;j++){
      const start=Math.floor((offset+j*length/bars)*scale);
      const end=Math.min(data.length,Math.max(start+1,Math.floor((offset+(j+1)*length/bars)*scale)));
      let value=0;
      for(let i=start;i<end;i++)value=Math.max(value,data[i]);
      const h=Math.max(.24,Math.min(1,value*1.28)*11.5);
      d+='M'+(j*3+1.5)+' '+(12-h).toFixed(2)+'v'+(h*2).toFixed(2);
    }
    return '<svg aria-hidden="true" viewBox="0 0 '+bars*3+' 24" preserveAspectRatio="none"><path d="'+d+'" stroke="currentColor" stroke-width="1.8"/></svg>';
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
    const start=()=>Math.min(total,offset/fps),end=()=>Math.min(total,(offset+range.length)/fps);
    let panel,field,waveform,play,loop,volume,cursor,voice,raf,grip;
    function wrap(html){
      return '<div class="audioPanel">'+
        '<div class="audioHeading">'+icon('music',17)+'<strong id="audioLength"></strong><span id="audioPlacement"></span></div>'+
        '<div id="audioWave" role="slider" aria-label="Start in recording" aria-describedby="audioHint" tabindex="0" aria-valuemin="0">'+
          '<div id="audioScale" aria-hidden="true"></div><div class="audioPeaks" aria-hidden="true">'+
          '<div id="audioWindow"></div><i id="audioCursor" hidden></i></div></div>'+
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
      const art=wave(buffer,0,total*fps,Math.max(80,Math.round(width/3)));
      const well=panel.querySelector('.audioPeaks');
      well.querySelectorAll('svg').forEach(s=>s.remove());
      well.insertAdjacentHTML('afterbegin',art+art);
      const step=[.1,.2,.5,1,2,5,10,15,30,60,120,300,600,1200,3600].find(t=>t*width/total>=60)||Math.ceil(total/4);
      const tick=(time,left)=>'<span style="left:'+left+'%">'+stamp(time,step<1||Math.round(time*100)%100!==0)+'</span>';
      let labels=tick(0,0);
      for(let i=1;i*step<total-55*total/width;i++)labels+=tick(i*step,i*step/total*100);
      $('#audioScale').innerHTML=labels+tick(total,100);
    }
    function paint(typing=false){
      waveform.style.setProperty('--at',100*start()/total+'%');
      waveform.style.setProperty('--until',100*end()/total+'%');
      waveform.setAttribute('aria-valuemax',Math.max(offset,range.limit));
      waveform.setAttribute('aria-valuenow',offset);
      waveform.setAttribute('aria-valuetext',stamp(start())+' to '+stamp(end()));
      if(!typing)field.value=stamp(start());
      if(field.validity.customError)$('#issue').textContent='';
      field.setCustomValidity('');
      $('#audioEnd').textContent=stamp(end());
      const silent=start()>=end(),tail=offset>range.limit&&offset+range.length>range.total;
      play.disabled=loop.disabled=silent;
      $('#audioReset').hidden=!tail;
      $('#audioHint span').textContent=tail?(silent?'This segment starts after the recording ends.':'The recording ends partway through this segment.'):
        range.limit?'Drag the highlight or click the waveform to choose the start. Use ← → for one frame.':
        range.length>range.total?'The whole recording plays here. The rest of the clip is silent.':'This clip uses the whole recording.';
    }
    function showRange(){
      const seconds=range.length/fps;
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
    function listen(scrub=false){
      stop();
      const length=end()-start();
      if(length<=0||scrub&&(muted||layer.hidden))return;
      audioInit();context.resume();
      const node=context.createBufferSource(),gain=context.createGain(),now=context.currentTime;
      const level=clamp(Number(volume.value),0,1);
      node.buffer=buffer;node.connect(gain);gain.connect(context.destination);
      gain.gain.value=level;
      voice={node,gain,scrub};
      node.onended=()=>{if(voice?.node===node)stop()};
      if(scrub){
        const span=Math.min(.08,length),fade=Math.min(.008,span/3);
        gain.gain.setValueAtTime(0,now);
        gain.gain.linearRampToValueAtTime(level,now+fade);
        gain.gain.setValueAtTime(level,now+span-fade);
        gain.gain.linearRampToValueAtTime(0,now+span);
        node.start(now,start(),span);
        return;
      }
      node.loop=loop.getAttribute('aria-pressed')==='true';
      if(node.loop){
        node.loopStart=start();node.loopEnd=end();node.start(now,start());
      }else node.start(now,start(),length);
      showPlay(true);cursor.hidden=false;
      function tick(){
        if(!dialog.open||!panel.isConnected)return stop();
        const elapsed=context.currentTime-now;
        cursor.style.left=100*(start()+(node.loop?elapsed%length:Math.min(length,elapsed)))/total+'%';
        raf=requestAnimationFrame(tick);
      }
      tick();
    }
    const listening=()=>voice&&!voice.scrub;
    function choose(value,typing=false){
      const next=clamp(Math.round(value),0,range.limit),changed=next!==offset;
      preferred=offset=next;paint(typing);
      if(changed&&listening())listen();
      return changed;
    }
    function bind(settings){
      panel=$('.audioPanel');field=$('#audioStart');waveform=$('#audioWave');
      play=$('#audioPlay');loop=$('#audioLoop');cursor=$('#audioCursor');
      volume=panel.querySelector('[name=volume]');
      showPlay(false);showRange();
      const observer=new ResizeObserver(drawTrack);
      observer.observe(waveform);
      dialog.addEventListener('close',()=>{observer.disconnect();stop()},{once:true});
      play.onclick=()=>listening()?stop():listen();
      $('#audioReset').onclick=()=>choose(0);
      loop.onclick=()=>{
        loop.setAttribute('aria-pressed',loop.getAttribute('aria-pressed')!=='true');
        if(listening())listen();
      };
      volume.oninput=()=>{if(listening())voice.gain.gain.value=clamp(+volume.value,0,1)};
      panel.querySelector('details').oninput=()=>{
        const set=settings();
        if(!set)return;
        try{
          const next=Scene.apply(base,[{id:layer.id,set}]),l=Scene.get(next,layer.id);
          part=Scene.segments(next,l)[piece];
          range=Scene.audioRange(l,part,buffer);
          offset=Math.min(preferred,range.limit);
          stop();showRange();$('#issue').textContent='';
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
      waveform.onkeydown=e=>{
        if(!range.limit)return;
        const step=e.shiftKey?fps:1;
        const n={ArrowLeft:offset-step,ArrowDown:offset-step,ArrowRight:offset+step,ArrowUp:offset+step,
          PageUp:offset+fps,PageDown:offset-fps,Home:0,End:range.limit}[e.key];
        if(n!==undefined){e.preventDefault();choose(n)}
      };
      const hit=e=>{
        const rect=waveform.getBoundingClientRect();
        return (e.clientX-rect.left)*total*fps/rect.width;
      };
      // A fast swipe must not turn into a scroll fling that consumes the
      // next tap on Apply. Leave touches outside the waveform alone.
      waveform.addEventListener('touchmove',e=>{
        if(grip&&e.cancelable)e.preventDefault();
      },{passive:false});
      waveform.onpointerdown=e=>{
        if(e.button!==0||!range.limit||grip)return;
        e.preventDefault();waveform.focus({preventScroll:true});
        const x=hit(e);
        grip={pointer:e.pointerId,origin:offset,preferred,resume:listening(),grab:x>=offset&&x<offset+range.length?x-offset:0,last:-Infinity};
        waveform.setPointerCapture(e.pointerId);
        stop();choose(x-grip.grab);
      };
      waveform.onpointermove=e=>{
        if(!grip||grip.pointer!==e.pointerId)return;
        if(choose(hit(e)-grip.grab)&&e.timeStamp-grip.last>85){grip.last=e.timeStamp;listen(true)}
      };
      function release(e,cancel=false){
        if(!grip||grip.pointer!==e.pointerId)return;
        const {origin,preferred:previous,resume,grab}=grip;grip=null;
        stop();
        if(cancel){preferred=previous;offset=origin;paint()}
        else choose(hit(e)-grab);
        if(resume)listen();
      }
      waveform.onpointerup=e=>release(e);
      waveform.onlostpointercapture=waveform.onpointercancel=e=>release(e,true);
      (range.limit?waveform:play.disabled?$('#audioReset'):play).focus({preventScroll:true});
    }
    function apply(next){
      if(scene!==base)throw Error('The scene changed. Reopen the sound to choose a section.');
      if(!field.reportValidity())throw Error('Check the start time in the recording.');
      const l=Scene.get(next,layer.id),p=Scene.segments(next,l)[piece];
      return Scene.withAudioIn(next,layer.id,p.from,offset,buffer);
    }
    return {wrap,bind,apply};
  }
  return {create,wave};
})();
