// Preview and WebM share one clock and drawing surface. The active editor,
// including its playhead, selection and undo history, stays where it was.
function exportVideo(){
  presentMovie(Scenes.project(),true);
}

async function presentMovie(film,exporting=false){
  if(recording||drag)return;
  pause();menu.hidden=true;
  const reel=Movie.sequence(film),grid=exporting?null:$('.scenesLayout');
  const panel=document.createElement('div');
  panel.className='movieLayout';
  panel.innerHTML='<div class="movieTop">'+
    (exporting?'<h2 id="movieTitle">Exporting movie</h2>':
      '<button id="backScenes">'+icon('back')+'Scenes</button><h2 id="movieTitle">'+esc(film.name)+'</h2>')+
    '<span id="movieCounter"></span>'+(exporting?'':'<button id="closeMovie" title="Close preview" data-i="close"></button>')+
    '</div><canvas id="movieCanvas" width="1280" height="720" aria-label="Movie preview"></canvas>'+
    '<div class="movieControls">'+(exporting?
      '<progress max="'+reel.length+'" value="0"></progress>':
      '<button id="moviePlay"></button><input type="range" id="movieScrub" aria-label="Scrub movie" min="0" max="'+(reel.length-1)+'" value="0">')+
    '<span id="movieTime"></span>'+(exporting?'<button id="cancelMovie" class="outline">Cancel</button>':
      '<button id="movieMute"></button>')+'</div>'+
    (exporting?'<p>Preparing movie…</p>':'');
  renderIcons(panel);
  if(grid){grid.hidden=true;dialog.append(panel)}
  else dialog.replaceChildren(panel);
  dialog.setAttribute('aria-labelledby','movieTitle');
  const screen=$('#movieCanvas'),counter=$('#movieCounter'),stamp=$('#movieTime');
  const scrub=$('#movieScrub'),toggle=$('#moviePlay'),progress=panel.querySelector('progress');
  const total=movieTime(reel.length),chunks=[];
  const hasAudio=reel.clips.some(c=>c.scene.layers.some(l=>l.type==='audio'&&!l.hidden&&l.volume>0));
  const hasShader=reel.clips.some(c=>c.scene.layers.some(l=>Scene.isShader(l)&&!l.hidden));
  const controller=new AbortController();
  let at=0,start,rafId,running=false,closed=false,quiet=muted;
  let stream,recorder,silence,complete=false,offline=false;
  function paint(f){
    at=f;
    const clip=reel.at(f);
    const issue=Art.draw(screen,clip.scene,f-clip.from,assets,false,exporting?1280:ShaderArt.playbackWidth);
    if(issue&&exporting)throw Error('Scene '+(clip.index+1)+': '+issue.message);
    counter.textContent='Scene '+(clip.index+1)+' of '+reel.clips.length;
    stamp.textContent=(f===reel.length-1?total:movieTime(f-f%fps))+' / '+total;
    if(progress)progress.value=f+1;
    if(scrub){
      scrub.value=f;
      scrub.setAttribute('aria-valuetext',timecode(f));
    }
  }
  function sound(){
    stopSound();
    if(!running||!hasAudio||quiet&&!exporting)return;
    const t=context.currentTime;
    for(const clip of reel.clips)if(clip.from+clip.scene.length>at)
      scheduleSound(clip.scene,at-clip.from,t,context,exporting?mix:context.destination);
  }
  function controls(){
    if(exporting)return;
    toggle.innerHTML=icon(running?'pause':'play');
    toggle.title=running?'Pause movie':'Play movie';toggle.setAttribute('aria-label',toggle.title);
    const volume=$('#movieMute');
    volume.innerHTML=icon(quiet?'mute':'volume');
    volume.title=quiet?'Unmute movie':'Mute movie';volume.setAttribute('aria-label',volume.title);
  }
  function stop(){
    running=false;cancelAnimationFrame(rafId);stopSound();controls();
  }
  function tick(){
    if(!running)return;
    try{
      const f=Math.floor((context.currentTime-start)*fps);
      if(f>=reel.length){
        if(at!==reel.length-1)paint(reel.length-1);
        if(exporting)finish(true);else stop();
        return;
      }
      if(f!==at)paint(Math.max(0,f));
      rafId=requestAnimationFrame(tick);
    }catch(error){finish();toast(error.message)}
  }
  function resume(){
    if(closed)return;
    if(at===reel.length-1)paint(0);
    start=context.currentTime-at/fps;
    running=true;sound();controls();
    rafId=requestAnimationFrame(tick);
  }
  function finish(success=false){
    if(closed)return;
    closed=true;complete=success;stop();
    document.removeEventListener('visibilitychange',visibility);
    dialog.removeEventListener('cancel',cancel);
    dialog.removeEventListener('close',close);
    if(exporting){
      controller.abort();
      if(recorder&&recorder.state!=='inactive')recorder.stop();
      else stream?.getVideoTracks().forEach(track=>track.stop());
      silence?.stop();recording=null;
    }
    panel.remove();
    if(grid&&dialog.open){
      grid.hidden=false;dialog.setAttribute('aria-labelledby','scenesTitle');
      $('#previewMovie').focus();
    }else{
      dialog.removeAttribute('aria-labelledby');
      if(dialog.open)dialog.close();
    }
  }
  function cancel(e){e.preventDefault();finish()}
  function close(){finish()}
  function visibility(){
    if(!document.hidden||offline)return;
    if(exporting){finish();toast('Export cancelled when the tab was hidden.')}
    else stop();
  }
  document.addEventListener('visibilitychange',visibility);
  dialog.addEventListener('cancel',cancel);
  dialog.addEventListener('close',close);
  if(exporting){
    recording=panel;
    $('#cancelMovie').onclick=close;
    dialog.showModal();
  }else{
    $('#closeMovie').onclick=()=>{finish();dialog.close()};
    $('#backScenes').onclick=close;
    toggle.onclick=()=>running?stop():resume();
    $('#movieMute').onclick=()=>{quiet=!quiet;sound();controls()};
    scrub.oninput=()=>{stop();paint(+scrub.value)};
    panel.onkeydown=e=>{
      if(e.key===' '&&e.target===scrub){e.preventDefault();toggle.click()}
    };
    controls();toggle.focus();
  }
  try{
    if(exporting){
      // Keep music cuts on the same clock as the picture. A real-time
      // recorder may start its audio stream several frames after frame 0.
      offline=(hasShader||hasAudio)&&await FrameExport.supported(hasAudio);
      if(closed)return;
      if(offline){
        panel.querySelector('p').textContent='Rendering every frame at full resolution.'+
          (hasShader?' Complex backgrounds may take a little longer.':' Mixing the soundtrack.');
        const blob=await FrameExport.encode(screen,reel,hasAudio,paint,controller.signal);
        if(closed)return;
        finish(true);
        download(blob,film.name+'.webm');
        return;
      }
      if(!window.MediaRecorder||!screen.captureStream||!MediaRecorder.isTypeSupported('video/webm'))
        throw Error('This browser cannot record WebM. Try Chrome or Firefox.');
      panel.querySelector('p').textContent=hasShader?'Recording in real time. Keep this tab visible. Slow backgrounds may skip frames.':
        'Keep this tab visible while the movie plays.';
    }
    paint(0);
    audioInit();await context.resume();
    if(closed)return;
    if(exporting){
      stream=screen.captureStream(fps);
      if(hasAudio){
        stream.addTrack(mix.stream.getAudioTracks()[0]);
        // Keep the audio stream live across cuts and before a late first cue.
        silence=context.createBufferSource();
        silence.buffer=context.createBuffer(1,128,context.sampleRate);
        silence.loop=true;silence.connect(mix);silence.start();
      }
      recorder=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:5500000});
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onstop=()=>{
        stream.getVideoTracks().forEach(track=>track.stop());
        if(!complete)return;
        const blob=new Blob(chunks,{type:'video/webm'});
        if(blob.size<256)toast('No frames were captured. Try exporting again in a visible tab.');
        else download(blob,film.name+'.webm');
      };
      recorder.onerror=()=>{finish();toast('Recording failed in this browser.')};
      recorder.start();
    }
    resume();
  }catch(error){
    if(closed)return;
    finish();toast(exporting?'Couldn’t export the movie. '+error.message:'Could not play the movie.');
  }
}
