// The picker, movie player and encoder all composite the same movie frame.
const MovieFrames=(()=>{
  let incoming,snow,pixels;
  function surface(width,height){
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    return canvas;
  }
  function staticFrame(screen,f){
    snow??=surface(640,360);
    const noise=snow.getContext('2d');
    pixels??=noise.createImageData(snow.width,snow.height);
    // Seed each frame independently so seeking and exporting reproduce the
    // same TV snow, scan lines and rolling band of interference.
    const data=pixels.data;
    let seed=(f+1)*7919,i=0;
    for(let y=0;y<snow.height;y++){
      const band=(y+f*17)%180;
      const level=(y%2?0:-26)+(band<7?57:band<11?-60:0);
      for(let x=0;x<snow.width;x++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const value=(seed>>>23)-114+level;
        data[i++]=value;data[i++]=value;data[i++]=value;data[i++]=255;
      }
    }
    noise.putImageData(pixels,0,0);
    screen.getContext('2d').drawImage(snow,0,0,screen.width,screen.height);
  }
  function paint(screen,reel,f,exporting=false){
    const clip=reel.at(f),local=f-clip.from;
    function draw(canvas,shot){
      const issue=Art.draw(canvas,shot.scene,f-shot.from,assets,false,exporting?1280:ShaderArt.playbackWidth,{clip:shot,preview:!exporting});
      if(issue&&exporting)throw Error('Scene '+(shot.index+1)+': '+issue.message);
    }
    if(local>=clip.fadeIn){draw(screen,clip);return clip}
    const {type,direction}=clip.transition;
    if(type==='static'){staticFrame(screen,f);return clip}
    const {width,height}=screen,ctx=screen.getContext('2d');
    incoming??=surface(width,height);
    draw(screen,reel.clips[clip.index-1]);
    draw(incoming,clip);
    // The frames either side of the overlap already show 0% and 100%.
    const progress=(local+1)/(clip.fadeIn+1);
    if(type==='dissolve'){
      ctx.globalAlpha=progress;
      ctx.drawImage(incoming,0,0);
      ctx.globalAlpha=1;
    }else{
      const vertical=direction==='up'||direction==='down';
      const w=vertical?width:Math.round(width*progress),h=vertical?Math.round(height*progress):height;
      const x=direction==='left'?width-w:0,y=direction==='up'?height-h:0;
      ctx.drawImage(incoming,x,y,w,h,x,y,w,h);
    }
    return clip;
  }
  // A late animation tick can skip an entire one-frame burst of static.
  // Show it for one refresh without shifting the movie or its audio clock.
  function advance(reel,at,f){
    const {from,fadeIn}=reel.at(f);
    return fadeIn&&at<from&&f>=from+fadeIn?from+Math.floor(fadeIn/2):f;
  }
  return {paint,advance};
})();

function transitionTime(type,length){
  return type==='static'?Math.round(length*1000/fps):+(length/fps).toFixed(3);
}
function transitionLabel(effect){
  if(!effect)return Movie.effects.none.name;
  const {length,type}=effect;
  return Movie.effects[type].name+' · '+transitionTime(type,length)+(type==='static'?' ms':' s');
}

// Preview just this gap and its effect sound. Work on a draft so cancelling
// never changes the scenes, their playheads or the saved effects.
function editTransition(film,gap,done){
  const grid=$('.scenesLayout'),original=Movie.sequence(film);
  const limit=Movie.transitionLimit(original,gap),current=original.clips[gap+1].transition;
  const draft={...film,transitions:film.transitions.slice()};
  const lengths=Object.fromEntries(Object.entries(Movie.effects).map(([key,e])=>[key,Math.min(e.length,limit)]));
  let type=current?.type||'none';
  if(current)lengths[type]=current.length;
  grid.hidden=true;
  dialog.append($('#transitionTemplate').content.cloneNode(true));
  dialog.setAttribute('aria-labelledby','transitionTitle transitionPair');
  const panel=$('.transitionLayout'),screen=$('#transitionCanvas'),scrub=$('#transitionScrub');
  const toggle=$('#playTransition'),types=$('#transitionTypes'),duration=$('#transitionDuration');
  const direction=$('#wipeDirection select'),apply=$('#applyTransition');
  const volume=$('#staticVolume'),readout=$('#staticVolumeValue');
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  renderIcons(panel);
  $('#transitionPair').textContent='Scene '+(gap+1)+' → Scene '+(gap+2);
  direction.value=current?.direction||'right';
  volume.value=Math.round(100*(current?.volume??Movie.effects.static.volume));
  types.innerHTML=Object.entries(Movie.effects).map(([key,e])=>
    '<button data-effect="'+key+'">'+icon(key,23)+e.name+'</button>').join('');
  let reel,incoming,first,last,raf,liveLevel;
  function paint(f){
    MovieFrames.paint(screen,reel,f);
    scrub.value=f;
    scrub.setAttribute('aria-valuetext',timecode(f));
  }
  function stop(){
    cancelAnimationFrame(raf);raf=null;liveLevel=null;stopSound();
    toggle.innerHTML=icon('play',16);
    toggle.title=type==='static'&&muted?'Preview transition (muted)':'Preview transition';
    toggle.setAttribute('aria-label',toggle.title);
  }
  function play(){
    stop();
    paint(first);
    // Keep the picker adjustable even if the slider starts at zero.
    const monitor=!muted&&(type==='static'||reel.music?.volume>0);
    if(monitor){audioInit();context.resume()}
    const now=monitor?()=>context.currentTime:()=>performance.now()/1000;
    const start=now();
    if(monitor){
      if(type==='static')liveLevel=scheduleStatic(incoming,first-incoming.from,start,context);
      scheduleMusic(reel.music,first,last+1,start,context);
    }
    toggle.innerHTML=icon('pause',16);
    toggle.title='Pause transition';toggle.setAttribute('aria-label',toggle.title);
    function tick(){
      const f=Math.min(last,first+Math.max(0,Math.floor((now()-start)*fps)));
      const at=+scrub.value;
      if(f!==at)paint(MovieFrames.advance(reel,at,f));
      if(+scrub.value===last)stop();
      else raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
  }
  function setVolume(){
    const level=+volume.value/100;
    readout.value=volume.value+'%';
    volume.setAttribute('aria-valuetext',readout.value);
    incoming.transition.volume=level;
    if(liveLevel)liveLevel.value=level;
  }
  function update(autoplay=false,typing=false){
    stop();
    const length=lengths[type],cut=type==='none';
    draft.transitions[gap]=cut?null:type==='wipe'?{type,length,direction:direction.value}:{type,length};
    reel=Movie.sequence(draft,assets);
    const outgoing=reel.clips[gap];
    incoming=reel.clips[gap+1];
    first=Math.max(outgoing.from+outgoing.fadeIn,incoming.from-fps/2);
    last=Math.min(incoming.from+incoming.scene.length-incoming.fadeOut,incoming.from+length+fps/2)-1;
    scrub.min=first;scrub.max=last;
    const percent=f=>100*(f-first)/(last-first)+'%';
    scrub.style.setProperty('--begin',percent(incoming.from));
    scrub.style.setProperty('--finish',percent(incoming.from+length));
    for(const button of types.children)button.setAttribute('aria-pressed',button.dataset.effect===type);
    $('#transitionLength').hidden=cut;
    $('#cutNote').hidden=!cut;
    $('#staticVolumeRow').hidden=type!=='static';
    if(type==='static')setVolume();
    $('#wipeDirection').hidden=type!=='wipe';
    if(!typing){
      duration.value=transitionTime(type,length);
      duration.setAttribute('aria-label',type==='static'?'Length in milliseconds':'Length in seconds');
      $('#transitionUnit').textContent=type==='static'?'ms':'s';
    }
    $('#transitionCount').textContent=length+(length===1?' frame':' frames')+(length===limit?' (max)':'');
    $('#shorterTransition').disabled=length<=1;
    $('#longerTransition').disabled=length>=limit;
    $('#transitionTotal').textContent='Movie · '+movieTime(reel.length);
    apply.disabled=false;
    if(autoplay&&!reducedMotion.matches)play();
    else paint(incoming.from+Math.floor(length/2));
  }
  types.onclick=e=>{
    const button=e.target.closest('button');
    if(button){type=button.dataset.effect;update(true)}
  };
  duration.oninput=()=>{
    if(!(+duration.value>0)){stop();apply.disabled=true;return}
    lengths[type]=clamp(Math.round(+duration.value*fps/(type==='static'?1000:1)),1,limit);
    update(false,true);
  };
  duration.onchange=()=>update();
  $('#shorterTransition').onclick=()=>{lengths[type]--;update()};
  $('#longerTransition').onclick=()=>{lengths[type]++;update()};
  direction.onchange=()=>update(true);
  volume.oninput=setVolume;
  volume.onchange=()=>{
    // A brief burst may already be over by the time the slider is released.
    if(!muted&&!reducedMotion.matches&&incoming.transition.volume>0&&
       (!liveLevel||+scrub.value>=incoming.from+incoming.fadeIn))play();
  };
  toggle.onclick=()=>raf==null?play():stop();
  scrub.oninput=()=>{stop();paint(+scrub.value)};
  function visibility(){if(document.hidden)stop()}
  function cleanup(){
    stop();
    document.removeEventListener('visibilitychange',visibility);
    dialog.removeEventListener('cancel',cancel);
    dialog.removeEventListener('close',cleanup);
    panel.remove();
  }
  function finish(save){
    cleanup();
    if(save)film.transitions[gap]=incoming.transition;
    grid.hidden=false;dialog.setAttribute('aria-labelledby','scenesTitle');
    done(save);
  }
  function cancel(e){e.preventDefault();finish(false)}
  $('#closeTransition').onclick=$('#cancelTransition').onclick=cancel;
  apply.onclick=()=>finish(true);
  panel.onkeydown=e=>{
    if(e.key==='Enter'&&e.target===duration){e.preventDefault();apply.click()}
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s')e.preventDefault();
  };
  document.addEventListener('visibilitychange',visibility);
  dialog.addEventListener('cancel',cancel);
  dialog.addEventListener('close',cleanup);
  update();
  types.querySelector('[aria-pressed=true]').focus();
}
