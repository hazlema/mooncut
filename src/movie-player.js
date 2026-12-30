// Preview and WebM share one clock and drawing surface. The active editor,
// including its playhead, selection and undo history, stays where it was.
function exportVideo(){
  presentMovie(Scenes.project(),true);
}

$('#playAll').onclick=()=>{
  if(dialog.open||recording||drag)return;
  Workspace.history(false);
  presentMovie(Scenes.project());
};

async function presentMovie(film,exporting=false,stage=null){
  if(recording||drag)return;
  pause();menu.hidden=true;
  const reel=stage?.reel||Movie.sequence(film,assets),grid=dialog.open&&!exporting?$('.scenesLayout'):null;
  const previous=stage?.panel||grid;
  const panel=document.createElement('div');
  panel.className='movieLayout';
  panel.innerHTML='<div class="movieTop">'+
    (grid?'<button id="backScenes">'+icon('back')+'Scenes</button>':'')+
    '<h2 id="movieTitle">'+(stage?'Exporting 2.5D scene':exporting?'Exporting movie':esc(film.name))+'</h2>'+
    '<span id="movieCounter"></span>'+(exporting?'':'<button id="closeMovie" title="Close preview" data-i="close"></button>')+
    '</div><canvas id="movieCanvas" width="1280" height="720" aria-label="Movie preview"></canvas>'+
    '<div class="movieControls">'+(exporting?
      '<progress max="'+reel.length+'" value="0"></progress>':
      '<button id="moviePlay"></button><input type="range" id="movieScrub" aria-label="Scrub movie" min="0" max="'+(reel.length-1)+'" value="0">')+
    '<span id="movieTime"></span>'+(exporting?'<button id="cancelMovie" class="outline">Cancel</button>':
      '<button id="movieMute"></button>')+'</div>'+
    (exporting?'<p>Preparing movie…</p>':'');
  renderIcons(panel);
  if(previous){previous.hidden=true;dialog.append(panel)}
  else dialog.replaceChildren(panel);
  dialog.setAttribute('aria-labelledby','movieTitle');
  const screen=$('#movieCanvas'),counter=$('#movieCounter'),stamp=$('#movieTime');
  if(stage){
    screen.width=stage.width;screen.height=stage.height;
    panel.classList.add('stageExport');
  }
  const scrub=$('#movieScrub'),toggle=$('#moviePlay'),progress=panel.querySelector('progress');
  const total=movieTime(reel.length),chunks=[];
  const hasAudio=reel.music?.volume>0||reel.clips.some(c=>c.transition?.volume>0||
    c.scene.layers.some(l=>Scene.audible(c.scene,l)));
  const hasShader=reel.clips.some(c=>c.scene.layers.some(l=>Scene.isShader(l)&&!l.hidden));
  const hasTransition=reel.clips.some(c=>c.fadeIn);
  const controller=new AbortController();
  let at=0,start,rafId,running=false,closed=false,quiet=muted;
  let stream,recorder,silence,complete=false,offline=false;
  function paint(f,target=screen){
    at=f;
    if(target!==screen&&f===0)panel.querySelector('p').textContent='Graphics reset. Rendering again from the start.';
    if(stage){
      stage.paint(target,f);
      counter.textContent=(f+1)+' / '+reel.length;
    }else{
      const clip=MovieFrames.paint(target,reel,f,exporting);
      counter.textContent='Scene '+(clip.index+1)+' of '+reel.clips.length;
    }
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
    scheduleMovieSound(reel,at,context.currentTime,context,exporting?mix:context.destination);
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
      if(f!==at)paint(MovieFrames.advance(reel,at,Math.max(0,f)));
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
    dialog.removeEventListener('close',dialogClosed);
    if(exporting){
      controller.abort();
      if(recorder&&recorder.state!=='inactive')recorder.stop();
      else stream?.getVideoTracks().forEach(track=>track.stop());
      silence?.stop();recording=null;
    }
    panel.remove();
    if(previous&&dialog.open){
      previous.hidden=false;dialog.setAttribute('aria-labelledby',stage?'stageTitle':'scenesTitle');
      $(stage?'#stageVideo':'#previewMovie').focus();
    }else{
      dialog.removeAttribute('aria-labelledby');
      if(dialog.open)dialog.close();
    }
  }
  function cancel(e){e.preventDefault();finish()}
  function dialogClosed(){
    // A previous view's close event can arrive after F6 has already
    // reopened this same dialog for the movie.
    if(!dialog.open)finish();
  }
  function visibility(){
    if(!document.hidden||offline)return;
    if(exporting){finish();toast('Export cancelled when the tab was hidden.')}
    else stop();
  }
  document.addEventListener('visibilitychange',visibility);
  dialog.addEventListener('cancel',cancel);
  dialog.addEventListener('close',dialogClosed);
  if(!previous)dialog.showModal();
  if(exporting){
    recording=panel;
    $('#cancelMovie').onclick=()=>finish();
  }else{
    $('#closeMovie').onclick=()=>{finish();if(dialog.open)dialog.close()};
    if(grid)$('#backScenes').onclick=()=>finish();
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
      // Some webviews can encode VP8 frames but cannot record a WebM stream.
      const canRecord=!!(window.MediaRecorder&&screen.captureStream&&MediaRecorder.isTypeSupported?.('video/webm'));
      offline=!!(stage||hasShader||hasAudio||hasTransition||!canRecord)&&await FrameExport.supported(hasAudio,screen);
      if(closed)return;
      if(offline){
        panel.querySelector('p').textContent='Rendering every frame at full resolution.'+
          (hasShader?' Complex backgrounds may take a little longer.':hasAudio?' Mixing the soundtrack.':'');
        const blob=await FrameExport.encode(screen,reel,hasAudio,paint,controller.signal);
        if(closed)return;
        finish(true);
        download(blob,film.name+'.webm');
        return;
      }
      if(!canRecord)
        throw Error('This browser cannot record WebM. Try Chrome or Firefox.');
      panel.querySelector('p').textContent=hasShader||stage?'Recording in real time. Keep this tab visible. Complex scenes may skip frames.':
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
