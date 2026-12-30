// A second view of the current scene. The preview owns its clock, grouping
// and camera. Never bake projected coordinates back into poses or keyframes.
async function openStagePreview(){
  if(recording||drag||dialog.open)return;
  if(busy){toast('Wait for the edit to finish before opening the stage.');return}
  pause();
  let s=scene,images=assets,at=frame;
  const sample=!s.layers.some(l=>Scene.rig.visual(l)||Scene.isShader(l));
  if(sample){
    const project=exampleProjects['Pip-and-the-Spotlight'];
    const media=Object.fromEntries(Object.entries(project.media).map(([id,i])=>[id,exampleMedia[i]]));
    let loaded;
    try{loaded=await prepareMovie({...structuredClone(project),media})}
    catch{toast('Couldn’t open the stage example.');return}
    if(scene!==s||dialog.open||playing||busy||recording)return;
    s=loaded.movie.scenes[0].scene;images=loaded.decoded;at=0;
  }
  const panel=$('#stageTemplate').content.firstElementChild.cloneNode(true);
  const get=id=>panel.querySelector('#stage'+id);
  const output=get('Output');
  const source=get('Source'),small=source.getContext('2d',{willReadFrequently:true});
  const buffer=document.createElement('canvas');
  buffer.width=1280;buffer.height=720;
  const yaw=get('Yaw'),pitch=get('Pitch'),fold=get('Fold'),grid=get('Grid');
  const object=get('Object'),role=get('Role'),foot=get('Foot'),walk=get('Walk');
  const play=get('Play'),scrub=get('Scrub');
  const {camera,depth,iso}=StageProjection;
  const layers=Scene.rig.tree(s,null,true).filter(l=>l.type!=='audio');
  const roots=new Map();
  for(const layer of layers){
    const root=Scene.rig.root(s,layer);
    const key=root.group||root;
    if(!roots.has(key))roots.set(key,{root,layers:[]});
    roots.get(key).layers.push(layer);
  }
  const groups=[...roots.values()];
  const choices=groups.filter(g=>g.root.type!=='background');
  function raster(list,f,performance,exporting=false){
    const issue=Art.draw(buffer,s,f,images,true,exporting?1280:ShaderArt.playbackWidth,
      {layers:list,view:LipArt.full,performance,preview:!exporting});
    if(issue&&exporting)throw issue;
  }
  // Sample alpha once at a reference pose. Re-measuring every frame would
  // pin a jumping actor to the floor and make a waving arm move its feet.
  function measure(group){
    const {root,layers}=group;
    const start=clamp(Scene.start(s,root),0,s.length-1);
    const end=clamp(Scene.finish(s,root),start,s.length-1);
    for(const f of new Set([start,Math.floor((start+end)/2),at])){
      raster(layers,f);
      const {width:w,height:h}=source;
      small.clearRect(0,0,w,h);small.drawImage(buffer,0,0,w,h);
      const {data}=small.getImageData(0,0,w,h);
      let x0=w,x1=-1,y0=h,y1=-1;
      for(let i=3;i<data.length;i+=4)if(data[i]>24){
        const n=i>>2,x=n%w,y=Math.floor(n/w);
        x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=y;
      }
      if(y1<0)continue;
      const pose=Scene.pose(s,root,f);
      return {x:(x0+x1+1)*640/w,foot:Math.round((y1+1)*720/h),pose,
        role:x1-x0>w*.95&&y1-y0>h*.95?'set':'upright'};
    }
    const pose=Scene.pose(s,root,start);
    return {x:pose.x,foot:clamp(Math.round(pose.y),0,720),pose,role:'upright'};
  }
  for(const group of groups){
    // Loose paths often form a single illustration (mountains, snow caps,
    // etc.). Fold them together until the artist picks a separate cutout.
    const {root}=group;
    group.initial=root.type==='background'?{role:'set'}:measure(group);
    if(root.type==='path'&&!root.group&&group.layers.length===1)group.initial.role='set';
  }
  for(const g of choices)object.add(new Option(g.root.group||g.root.name,g.root.id));
  get('Objects').hidden=!choices.length;
  const selected=()=>choices[object.selectedIndex];
  function select(){
    const g=selected();
    if(!g)return;
    role.value=g.role;foot.value=g.foot;walk.checked=g.walk;
    get('Footing').hidden=g.role!=='upright';
  }
  function reset(){
    for(const g of groups)Object.assign(g,g.initial,{walk:false});
    yaw.value=45;pitch.value=iso;fold.value=fold.defaultValue;grid.checked=true;
    object.selectedIndex=choices.findIndex(g=>g.role==='upright'&&g.root.type==='folder');
    if(object.selectedIndex<0)object.selectedIndex=Math.max(0,choices.findIndex(g=>g.role==='upright'));
    select();drawStage();
  }
  function stageBase(ctx,cam,line,f,performance,exporting){
    const {point,k}=cam;
    const a=point(0,0),b=point(1280,0),c=point(1280,depth),d=point(0,depth);
    function face(points,color){
      ctx.beginPath();
      for(const [x,y] of points)ctx.lineTo(x,y);
      ctx.closePath();ctx.fillStyle=color;ctx.fill();
    }
    const low=([x,y])=>[x,y+26*k];
    face([d,c,low(c),low(d)],'#4c455f');
    const side=+yaw.value>0?[b,c]:[a,d];
    face([...side,low(side[1]),low(side[0])],'#302b42');
    const scenery=new Set(groups.filter(g=>g.role==='set').flatMap(g=>g.layers));
    raster(layers.filter(l=>scenery.has(l)),f,performance,exporting);
    ctx.save();
    ctx.setTransform(...cam.wall);
    ctx.fillStyle='#262639';ctx.fillRect(0,0,1280,line);
    ctx.drawImage(buffer,0,0,1280,line,0,0,1280,line);
    ctx.setTransform(...cam.floor);
    ctx.fillStyle='#403950';ctx.fillRect(0,0,1280,depth);
    ctx.drawImage(buffer,0,line,1280,720-line,0,0,1280,depth);
    ctx.fillStyle='#c8b4ff26';ctx.fillRect(0,0,1280,depth);
    ctx.strokeStyle='#e3d8ff75';ctx.lineWidth=2/k;ctx.strokeRect(0,0,1280,depth);
    if(!exporting&&grid.checked){
      ctx.beginPath();
      for(let x=80;x<1280;x+=80){ctx.moveTo(x,0);ctx.lineTo(x,depth)}
      for(let y=80;y<depth;y+=80){ctx.moveTo(0,y);ctx.lineTo(1280,y)}
      ctx.strokeStyle='#f0e6ff40';ctx.lineWidth=1.3/k;ctx.stroke();
    }
    ctx.restore();
  }
  let marker;
  // The same projection renders the preview, stills and both WebM paths.
  // Exporting to a separate surface keeps the preview playhead untouched.
  function paint(target,f){
    const exporting=target!==output,ctx=target.getContext('2d');
    const {width,height}=target;
    const line=+fold.value,cam=camera(width,height,+yaw.value,+pitch.value,line);
    const performance=LipArt.performance(s,f,images);
    const background=ctx.createRadialGradient(width*.48,height*.4,0,width*.48,height*.4,width*.55);
    background.addColorStop(0,'#2b2942');background.addColorStop(1,'#13131b');
    ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
    stageBase(ctx,cam,line,f,performance,exporting);
    const actors=[];
    for(const g of groups)if(g.role==='upright'){
      const p=Scene.pose(s,g.root,f);
      const x=g.x+p.x-g.pose.x,y=g.foot+(g.walk?p.y-g.pose.y:0);
      actors.push({g,x,y,...cam.place(x,y)});
    }
    // Sort on the camera axis. Stable ties preserve the editor's paint order.
    for(const {g,x,y,left,top} of actors.sort((a,b)=>a.order-b.order)){
      raster(g.layers,f,performance,exporting);
      ctx.save();
      ctx.translate(left,top);ctx.scale(cam.k,cam.k);
      ctx.drawImage(buffer,-x,-y);
      ctx.restore();
    }
    if(exporting)return;
    raster(layers,f,performance);
    small.fillStyle='#141420';small.fillRect(0,0,480,270);
    small.drawImage(buffer,0,0,480,270);
    const edge=line*270/720;
    small.fillStyle='#76e6d124';small.fillRect(0,edge,480,270-edge);
    small.fillStyle='#76e6d1';small.fillRect(0,edge-2,480,4);
    marker=actors.find(a=>a.g===selected());
    if(marker){
      small.beginPath();small.arc(marker.x*480/1280,marker.y*270/720,8,0,Math.PI*2);
      small.fillStyle='#ffd17a';small.fill();small.strokeStyle='#271e18';small.lineWidth=2;small.stroke();
    }
    for(const el of [yaw,pitch,fold,foot]){
      el.labels[0].querySelector('output').textContent=el===yaw||el===pitch?Math.round(+el.value)+'°':el.value+' px';
    }
    scrub.value=f;get('Time').textContent=timecode(f);
  }
  const drawStage=()=>paint(output,at);
  function dragView(target,update){
    let origin;
    target.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      target.setPointerCapture(e.pointerId);
      origin={x:e.clientX,y:e.clientY,yaw:+yaw.value,pitch:+pitch.value};
      update(e,origin);drawStage();
    };
    target.onpointermove=e=>{
      if(!target.hasPointerCapture(e.pointerId))return;
      update(e,origin);drawStage();
    };
  }
  dragView(output,(e,o)=>{
    yaw.value=o.yaw+(e.clientX-o.x)*150/output.clientWidth;
    pitch.value=o.pitch-(e.clientY-o.y)*90/output.clientHeight;
  });
  dragView(source,(e,o)=>{
    const r=source.getBoundingClientRect(),y=720*(e.clientY-r.top)/r.height;
    if(e.type==='pointerdown'){
      o.adjust=marker&&Math.hypot(e.clientX-r.left-marker.x*r.width/1280,e.clientY-r.top-marker.y*r.height/720)<12;
      if(o.adjust)o.offset=marker.y-marker.g.foot;
    }
    if(o.adjust){foot.value=y-o.offset;selected().foot=+foot.value}
    else fold.value=y;
  });
  for(const button of panel.querySelectorAll('[data-yaw]'))button.onclick=()=>{
    yaw.value=button.dataset.yaw;pitch.value=iso;drawStage();
  };
  for(const el of [yaw,pitch,fold,grid])el.oninput=drawStage;
  object.onchange=()=>{select();drawStage()};
  role.onchange=()=>{selected().role=role.value;select();drawStage()};
  foot.oninput=()=>{selected().foot=+foot.value;drawStage()};
  walk.onchange=()=>{selected().walk=walk.checked;drawStage()};
  get('Reset').onclick=reset;
  get('Close').onclick=()=>dialog.close();
  const name=(sample?'Pip and the Spotlight':Scenes.name)+'-stage';
  get('Png').onclick=()=>{
    stop();
    const still=output.cloneNode(false),frameNumber=at;
    try{
      paint(still,frameNumber);
      still.toBlob(blob=>{
        if(blob)download(blob,name+'-'+frameNumber+'.png');
        else toast('Couldn’t save the stage frame.');
      });
    }catch(error){toast('Couldn’t export the stage frame. '+error.message)}
  };
  get('Video').onclick=()=>{
    stop();
    const film=Movie.create(s),reel=Movie.sequence(film,images);
    film.name=name;
    // Rebase the original music window instead of starting the song again.
    // A negative start preserves the loop phase and both fade envelopes.
    const clip=sample?null:Scenes.timing(s);
    if(clip?.music&&clip.music.end>clip.from&&clip.music.from<clip.from+s.length){
      const music=clip.music;
      reel.music=reel.clips[0].music={...music,from:music.from-clip.from,end:music.end-clip.from};
    }
    presentMovie(film,true,{panel,reel,paint,width:output.width,height:output.height});
  };
  let running=false,request,start;
  function controls(){
    play.innerHTML=icon(running?'pause':'play');
    play.setAttribute('aria-label',running?'Pause preview':'Play preview');
  }
  function stop(){
    running=false;cancelAnimationFrame(request);stopSound();controls();
  }
  function tick(){
    if(!running||!dialog.open||!panel.isConnected)return;
    const next=Math.floor((context.currentTime-start)*fps);
    if(next>=s.length)stop();
    const f=clamp(next,0,s.length-1);
    if(at!==f){at=f;drawStage()}
    if(running)request=requestAnimationFrame(tick);
  }
  play.onclick=()=>{
    if(running)return stop();
    if(at===s.length-1)at=0;
    audioInit();context.resume();
    start=context.currentTime-at/fps;
    if(!sample&&!muted)scheduleSceneSound(s,at,context.currentTime);
    running=true;controls();drawStage();request=requestAnimationFrame(tick);
  };
  scrub.max=s.length-1;
  scrub.oninput=()=>{stop();at=+scrub.value;drawStage()};
  panel.onkeydown=e=>{
    if(e.key===' '&&!e.target.closest('button,select,input[type=checkbox]')){
      e.preventDefault();if(!e.repeat)play.click();
    }
  };
  if(sample)get('Scene').textContent='2D example · Pip and the Spotlight';
  renderIcons(panel);dialog.replaceChildren(panel);
  dialog.setAttribute('aria-labelledby','stageTitle');
  dialog.addEventListener('close',()=>{
    stop();panel.remove();
    if(dialog.getAttribute('aria-labelledby')==='stageTitle')dialog.removeAttribute('aria-labelledby');
  },{once:true});
  dialog.showModal();controls();reset();
}
