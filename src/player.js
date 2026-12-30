const $ = selector=>document.querySelector(selector);
const canvas=$('#preview'), dialog=$('#dialog'), menu=$('#menu');
const {fps,clamp}=Scene;
let scene=Scene.blank(),frame=0,cover=false,playing=false,looping=true,muted=false;
let duration=scene.length;
let context, mix, sparkleBuffer, staticBuffer, recording=null, startTime=0, raf;
const sources=new Set(), assets=new Map(), files=new Map();
const esc=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function toast(message) {
  const notice=$('dialog[open] .scenesLayout:not([hidden]) #sceneNotice,dialog[open] .stagePreview:not([hidden]) #stageNotice')||$('#toast');
  clearTimeout(notice.timer);notice.textContent=message;
  notice.timer=setTimeout(()=>notice.textContent='',3200);
}
function download(blob,name) {
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
function audioInit() {
  if(context) return;
  context=new AudioContext();
  mix=context.createMediaStreamDestination();
  const hz=context.sampleRate;
  sparkleBuffer=context.createBuffer(1,Math.round(hz*1.54),hz);
  const arr=sparkleBuffer.getChannelData(0);
  // A short pop and scattered glass tinkles, all part of one sound effect.
  for(let i=0;i<arr.length;i++) {
    const t=i/hz;
    arr[i]=.45*Math.sin(6.283*(240*t+120*(1-Math.exp(-t*18))))*Math.exp(-t*14);
  }
  for(let j=0;j<23;j++) {
    const offset=Math.floor(hz*.00082*((j*137)%823));
    const freq=1290+(j*1709)%2700;
    for(let i=offset;i<arr.length;i++){
      const t=(i-offset)/hz;
      arr[i]+=.095*Math.sin(t*freq*6.283)*Math.exp(-t*(9+j%6))*Math.min(1,t*340);
    }
  }
}
function stopSound(){for(const node of sources)node.stop();sources.clear()}
function soundSource(engine,buffer,output){
  const node=engine.createBufferSource();
  node.buffer=buffer;node.connect(output);
  if(engine===context){sources.add(node);node.onended=()=>sources.delete(node)}
  return node;
}
function soundBuffer(l,media=assets){
  if(l.asset!=='chime')return media.get(l.asset);
  if(!sparkleBuffer)audioInit();
  return sparkleBuffer;
}
function syncSound() {
  stopSound();
  if(!context||!playing||muted)return;
  scheduleSceneSound(scene,frame,context.currentTime);
}
function scheduleSceneSound(s,local,t){
  scheduleSound(s,local,t);
  const clip=Scenes.timing(s);
  if(clip?.music)scheduleMusic(clip.music,clip.from+local,clip.from+s.length,t,context);
}
// Mix the soundtrack once over [at, until), outside both scene gain nodes.
// Seeking or starting an offline block halfway through a fade must restore
// its level as well as its position in the recording.
function scheduleMusic(music,at,until,t,engine,output=engine.destination){
  if(!music?.volume)return;
  const start=Math.max(at,music.from),end=Math.min(until,music.end);
  if(end<=start)return;
  const gain=engine.createGain(),node=soundSource(engine,music.buffer,gain);
  const when=f=>t+(f-at)/fps,level=gain.gain;
  gain.connect(output);
  level.setValueAtTime(Movie.musicLevel(music,start),when(start));
  const up=music.from+music.fadeIn,down=music.end-music.fadeOut;
  if(start<up){
    const finish=Math.min(up,end);
    level.linearRampToValueAtTime(finish===up?music.volume:Movie.musicLevel(music,finish),when(finish));
  }
  if(end>down){
    if(start<down&&down>up)level.setValueAtTime(music.volume,when(down));
    level.linearRampToValueAtTime(Movie.musicLevel(music,end),when(end));
  }
  if(music.loop){
    node.loop=true;
    node.loopStart=music.audioIn/fps;
    node.loopEnd=(music.audioIn+music.period)/fps;
  }
  node.start(when(start),Movie.musicPosition(music,start)/fps,(end-start)/fps);
}
function scheduleMovieSound(reel,at,t,engine,output=engine.destination,musicOutput=output){
  for(const clip of reel.clips)if(clip.from+clip.scene.length>at)
    scheduleClipSound(clip,at-clip.from,t,engine,output);
  scheduleMusic(reel.music,at,reel.length,t,engine,musicOutput);
}
// Roll off the rumble and the highest frequencies for a TV speaker sound.
function staticNoise(engine){
  const rate=48000,buffer=engine.createBuffer(1,2*rate,rate);
  const samples=buffer.getChannelData(0);
  let seed=7919,bass=0,hiss=0;
  for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/0x80000000-1;
    bass+=.04*(noise-bass);
    hiss+=.55*(noise-bass-hiss);
    samples[i]=hiss*.54; // 50% keeps the original .27 gain.
  }
  return buffer;
}
// The movie frame selects the same passage of the noise loop when
// previewing, seeking or exporting.
function scheduleStatic(clip,local,t,engine,output=engine.destination){
  staticBuffer??=staticNoise(engine);
  const skip=Math.max(0,local),when=t+Math.max(0,-local)/fps;
  const length=(clip.fadeIn-skip)/fps,edge=.003;
  const envelope=engine.createGain(),level=engine.createGain(),node=soundSource(engine,staticBuffer,envelope);
  node.loop=true;
  // Soften both edges inside the burst, even for a single frame.
  envelope.gain.setValueAtTime(0,when);
  envelope.gain.linearRampToValueAtTime(1,when+edge);
  envelope.gain.setValueAtTime(1,when+length-edge);
  envelope.gain.linearRampToValueAtTime(0,when+length);
  // The picker can change the level without disturbing the edge fades.
  level.gain.value=clip.transition.volume;
  envelope.connect(level);level.connect(output);
  node.start(when,((clip.from+skip)/fps)%staticBuffer.duration,length);
  return level.gain;
}
// Give the whole scene one volume envelope. Starting playback partway
// through a transition must pick up both sides at their current levels.
function scheduleClipSound(clip,local,t,engine,output=engine.destination){
  const {scene,fadeIn,fadeOut}=clip;
  if(!fadeIn&&!fadeOut)return scheduleSound(scene,local,t,engine,output);
  const gain=engine.createGain(),level=gain.gain;
  const at=f=>t+(f-local)/fps,start=Math.max(0,local);
  if(start<fadeIn){
    // Mix the hiss once, outside either scene's crossfade.
    if(clip.transition.volume>0)scheduleStatic(clip,local,t,engine,output);
    level.setValueAtTime(start/fadeIn,at(start));
    level.linearRampToValueAtTime(1,at(fadeIn));
  }
  if(fadeOut){
    const fade=Math.max(start,scene.length-fadeOut);
    level.setValueAtTime((scene.length-fade)/fadeOut,at(fade));
    level.linearRampToValueAtTime(0,at(scene.length));
  }
  gain.connect(output);
  scheduleSound(scene,local,t,engine,gain);
}
// Playback, export and Full song use the same piecewise-linear envelope.
// Include the current level when a seek or a cut starts inside either ramp.
function scheduleClipGain(gain,part,volume,when,start,end,before=volume,after=volume){
  const {fadeIn:up,fadeOut:down}=part;
  if(!up&&!down&&before>=volume&&after>=volume){gain.value=volume;return}
  const at=f=>when+(f-start)/fps,level=f=>volume*Scene.audioFadeLevel(part,f);
  // The louder side of a cut meets its quieter neighbor over 4 ms.
  const edge=Math.min(.004*fps,(end-start)/2);
  const lead=before<level(start),tail=after<level(end);
  const first=lead?start+edge:start,last=tail?end-edge:end;
  gain.setValueAtTime(lead?before:level(start),when);
  if(lead)gain.linearRampToValueAtTime(level(first),at(first));

  let rise=up?part.from+up.frames-up.elapsed:-Infinity;
  let fall=down?part.to+1-down.frames+down.elapsed:Infinity;
  // On a short piece the two ramps can meet below full volume.
  if(rise>fall)rise=fall=(rise*down.frames+fall*up.frames)/(up.frames+down.frames);
  const peak=Math.min(last,rise);
  if(peak>first)gain.linearRampToValueAtTime(level(peak),at(peak));
  if(fall<last){
    if(fall>first&&fall>peak)gain.setValueAtTime(level(fall),at(fall));
    gain.linearRampToValueAtTime(level(last),at(last));
  }
  if(tail){
    if(last>peak&&last<=fall)gain.setValueAtTime(level(last),at(last));
    gain.linearRampToValueAtTime(after,at(end));
  }
}
// A negative local frame schedules a later scene on the same audio clock.
function scheduleSound(s,local,t,engine=context,output=engine.destination) {
  function schedule(l,buffer,parts,i) {
    const part=parts[i],from=part.from,to=part.to+1,volume=Scene.audioVolume(l,part);
    if(!volume||local>=to)return;
    const sourceOffset=Scene.audioRange(l,part,buffer).offset;
    const offset=(sourceOffset+Math.max(0,local-from))/fps;
    if(offset>=buffer.duration)return;
    const when=t+Math.max(0,(from-local)/fps),length=(to-Math.max(local,from))/fps;
    const gain=engine.createGain(),node=soundSource(engine,buffer,gain);
    gain.connect(output);
    const prev=parts[i-1],next=parts[i+1];
    const before=from>local&&prev?.to===from-1?Scene.audioVolume(l,prev)*Scene.audioFadeLevel(prev,from):volume;
    const after=next?.from===to?Scene.audioVolume(l,next)*Scene.audioFadeLevel(next,to):volume;
    scheduleClipGain(gain.gain,part,volume,when,Math.max(from,local),to,before,after);
    node.start(when,offset,length);
  }
  for(const l of s.layers)if(l.type==='audio'&&!l.hidden){
    const buffer=soundBuffer(l);
    if(!buffer)continue;
    const parts=Scene.segments(s,l);
    for(let i=0;i<parts.length;i++)schedule(l,buffer,parts,i);
  }
}
function timecode(f) {
  return [Math.floor(f/(fps*60)),Math.floor(f/fps)%60,f%fps].map(n=>String(n).padStart(2,'0')).join(':');
}
function draw(f=frame) {
  frame=clamp(Math.round(f),0,duration-1);
  Art.draw(canvas,scene,frame,assets,false,playing?ShaderArt.playbackWidth:1280,{preview:playing,view:drag?.pos?Art.view(canvas):null});
  CanvasTransform.update();
  const stamp=Workspace.advanced?timecode:f=>Math.floor(f/(fps*60))+':'+String(Math.floor(f/fps)%60).padStart(2,'0');
  $('#time').textContent=stamp(frame);
  $('#duration').textContent=stamp(duration);
  const scrub=$('#scrub');
  scrub.max=duration-1;scrub.value=frame;scrub.setAttribute('aria-valuetext',timecode(frame));
  scrub.style.setProperty('--progress',100*frame/(duration-1)+'%');
  $('#frames').textContent='Frame '+frame;
  const position=100*frame/duration+'%';
  $('#cursor').style.left=position;
  $('#ruler').style.setProperty('--playhead',position);
  Region.preview();
  updateSegmentTools();
  if(playing)revealPlayhead();
}
function revealPlayhead() {
  if(!Workspace.timelineVisible)return;
  const el=$('#scroll');
  if(el.scrollWidth<=el.clientWidth)return;
  const left=$('#frames').getBoundingClientRect().right,right=el.getBoundingClientRect().left+el.clientWidth;
  const x=$('#cursor').getBoundingClientRect().x+1;
  if(x<left || x>right-6)el.scrollLeft+=x-left-(playing?12:(right-left)/2);
}
function scenePlayControls(){
  const action=playing?'Pause':'Play',glyph=icon(playing?'pause':'play');
  const transport=$('#play'),header=$('#playScene');
  transport.innerHTML=glyph;
  transport.title=action+' (Space)';transport.setAttribute('aria-label',action);
  header.innerHTML=glyph+'<span>'+action+'</span>';
  header.title=action+' current scene (F5 or Space)';header.setAttribute('aria-label',action+' current scene');
}
function pause() {
  const wasPlaying=playing;
  playing=false;stopSound();cancelAnimationFrame(raf);
  if(wasPlaying){
    if(Scene.isShader(scene.layers[0]))Art.draw(canvas,scene,frame,assets);
    CanvasTransform.update();
    scenePlayControls();
  }
}
function seek(f){cover=false;pause();draw(f);revealPlayhead()}
function tick(t) {
  if(!playing) return;
  const f=Math.max(0,Math.floor((t-startTime)*fps/1000));
  if(f>=duration) {
    if(!looping){seek(duration-1);return}
    startTime=t;draw(0);syncSound();
  }else if(f!==frame)draw(f);
  raf=requestAnimationFrame(tick);
}
function play(f) {
  if(cover && f==null)f=0;
  $('#app').classList.remove('arranging');
  cover=false;
  pause();audioInit();context.resume();
  playing=true;draw(f??(frame===duration-1?0:frame));
  startTime=performance.now()-frame*1000/fps;
  scenePlayControls();
  syncSound();raf=requestAnimationFrame(tick);
}
scenePlayControls();
$('#playScene').onclick=$('#play').onclick=()=>playing?pause():play();
$('#first').onclick=()=>seek(0);$('#last').onclick=()=>seek(duration-1);
$('#prev').onclick=()=>seek(frame-1);$('#next').onclick=()=>seek(frame+1);
$('#loop').onclick=()=>{looping=!looping;$('#loop').classList.toggle('active',looping);$('#loop').setAttribute('aria-pressed',looping)};
$('#mute').onclick=()=>{muted=!muted;$('#mute').innerHTML=icon(muted?'mute':'volume');$('#mute').title=muted?'Unmute preview':'Mute preview';syncSound()};
$('#scrub').oninput=e=>seek(+e.target.value);
$('#full').onclick=()=>Workspace.expand();
