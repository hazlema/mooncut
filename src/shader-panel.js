// The regular inspector still owns validation, undo and keyframes. The
// background panel previews a private copy of the scene at a local playhead.
const ShaderPanel=(()=>{
  function controls(l){
    const toy=ShaderSpec.inspect(files.get(l.asset)).toy;
    const range=(key,label,max,step)=>'<label class="shaderRange">'+label+
      '<input type="range" name="'+key+'" min="0" max="'+max+'" step="'+step+'" value="'+l[key]+'">'+
      '<output id="shader'+key+'"></output></label>';
    const options=[['*',Scenes.soundtrack?'All audio':'Scene audio'],['','Nothing']];
    if(Scenes.soundtrack||l.audioSource==='@music')options.push(['@music','Movie soundtrack']);
    options.push(...scene.layers.filter(a=>a.type==='audio').map(a=>[a.id,a.name]));
    return range('speed','Speed',4,.01)+range('opacity','Opacity',1,.01)+
      '<label>React to<select name="audioSource">'+options.map(([id,name])=>'<option value="'+esc(id)+'"'+
        (id===(l.audioSource??'')?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'+
      '<label>'+(toy?'Base color':'Palette')+'<span class="swatch"><input type="color" name="color" aria-label="Base color" value="'+(l.color||'#1a1a2b')+'">'+
      (toy?'':'<input type="color" name="accent" aria-label="Accent color" value="'+l.accent+'">')+'</span></label>'+
      '<p>'+(toy?'Sound changes the animation speed.':'Some backgrounds use their own colors.')+' Lower opacity to reveal the base color.</p>';
  }
  function wrap(properties){
    return '<div class="shaderEditor"><div class="shaderMonitor">'+
      '<canvas width="1280" height="720" id="shaderMonitor" aria-label="Background in this scene"></canvas>'+
      '<div class="group"><button class="accent" id="shaderPlay" title="Play preview">'+icon('play',16)+'</button>'+
      '<input type="range" min="0" max="'+(duration-1)+'" value="'+frame+'" id="shaderScrub" aria-label="Preview frame">'+
      '<output id="shaderTime"></output></div>'+
      '<label><input type="checkbox" id="shaderDraft" '+(ShaderArt.playbackWidth===640?'checked':'')+'>Use a lighter preview during playback</label>'+
      '</div><div class="shaderProperties">'+properties+'</div></div>';
  }
  function bind(l,settings,onFrame){
    const screen=$('#shaderMonitor'),scrub=$('#shaderScrub'),button=$('#shaderPlay'),quality=$('#shaderDraft');
    const base=scene;
    let preview=base,at=frame,running=false,start,raf;
    function paint(f){
      at=f;scrub.value=at;$('#shaderTime').textContent=movieTime(f);
      const issue=Art.draw(screen,preview,f,assets,false,running&&quality.checked?640:1280,{clip:Scenes.timing(preview)});
      $('#issue').textContent=issue?.message||'';
      onFrame(preview,at);
    }
    function update(){
      const set=settings();if(!set)return;
      $('#shaderspeed').textContent=Number($('dialog [name=speed]').value).toFixed(2)+'×';
      $('#shaderopacity').textContent=Math.round(100*$('dialog [name=opacity]').value)+'%';
      try{preview=Scene.apply(base,[{id:l.id,set}]);paint(at)}
      catch(error){$('#issue').textContent=error.message}
    }
    function stop(){
      running=false;cancelAnimationFrame(raf);stopSound();
      button.innerHTML=icon('play',16);button.title='Play preview';
    }
    function resume(){
      start=context.currentTime-at/fps;
      stopSound();
      if(!muted)scheduleSceneSound(preview,at,context.currentTime);
    }
    function tick(){
      if(!running||!screen.isConnected||!dialog.open)return;
      const f=Math.floor((context.currentTime-start)*fps);
      if(f>=duration){paint(0);resume()}
      else if(f>=0&&f!==at)paint(f);
      raf=requestAnimationFrame(tick);
    }
    button.onclick=()=>{
      if(running){stop();paint(at);return}
      audioInit();context.resume();running=true;resume();
      button.innerHTML=icon('pause',16);button.title='Pause preview';tick();
    };
    $('.shaderProperties').oninput=e=>{if(e.target.name)update()};
    $('#keyValue').onfocus=$('#channel').onfocus=()=>{if(running){stop();paint(at)}};
    scrub.oninput=()=>{stop();paint(+scrub.value)};
    quality.onchange=()=>paint(at);
    dialog.addEventListener('close',stop,{once:true});
    update();
  }
  return {controls,wrap,bind};
})();
