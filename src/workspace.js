// These are views of the same project. None of the welcome screen, import
// labels or conversation is painted into the video or stored in its layers.
const Workspace=(()=>{
  const app=$('#app'),staging=new WeakMap();
  const examplePrompt='Create a 15 second video using the rigged assets I uploaded. Make the fireplace flicker gently while the chair rocks back and forth and Grandma holds up a “Be right back” sign.';
  const advanced=()=>app.classList.contains('advanced');
  const expanded=()=>app.classList.contains('big');
  const empty=s=>s.layers.length===1&&same(s.layers[0],Scene.blank(s.length).layers[0]);
  let progress='',reads=0,result,scrollTop=0,scrollLeft=0,lastSelection,lastFrame;

  function history(open){
    const visible=open&&!advanced()&&!expanded();
    app.classList.toggle('chat-open',visible);
    $('#historyToggle').setAttribute('aria-expanded',visible);
    $('#historyToggle').title=visible?'Close conversation':'Show conversation';
    $('#historyToggle').setAttribute('aria-label',$('#historyToggle').title);
    if(visible)scrollChat();
  }
  $('#status').onclick=$('#historyToggle').onclick=()=>history(!app.classList.contains('chat-open'));
  $('#closeHistory').onclick=()=>{history(false);$('#historyToggle').focus()};
  $('#messages').addEventListener('click',e=>{if(e.target.closest('button'))history(false)});
  document.addEventListener('pointerdown',e=>{
    if(app.classList.contains('chat-open')&&!e.target.closest('aside,dialog,#menu'))history(false);
  });
  function fit(){
    if(advanced()||expanded())return;
    // Keep the direction and the scrubber aligned with the actual 16:9 frame.
    app.style.setProperty('--content',Math.max(620,$('#surface').clientWidth)+'px');
  }
  window.addEventListener('resize',fit);
  function switchView(full){
    if(drag||recording||dialog.open||(!full&&expanded()))return;
    if(MotionDesigner.active)MotionDesigner.exit();
    if(advanced()&&!expanded()){
      scrollTop=$('#scroll').scrollTop;scrollLeft=$('#scroll').scrollLeft;
      lastSelection=focusLayer;lastFrame=frame;
    }
    menu.hidden=true;history(false);
    app.classList.toggle(full?'big':'advanced');
    const on=advanced();
    $('#timeline').hidden=!on||expanded();
    // One full-width source strip in both views, outside the zoomed tracks.
    if(!full)(on?$('#timeline'):$('main')).append($('#songSource'));
    $('#advanced').setAttribute('aria-pressed',on);
    $('#advanced').setAttribute('aria-expanded',on);
    $('#advanced').title=on?'Hide timeline and return to Canvas (T)':'Show timeline (T)';
    $('#full').title=expanded()?'Exit expanded preview (F)':'Expand preview (F)';
    $('#full').setAttribute('aria-label',$('#full').title);
    if(!expanded()){
      if(frame||playing)app.classList.remove('arranging');
      const unfolded=syncTrackSelection();
      if(on){
        rows();ruler();
        $('#scroll').scrollTop=scrollTop;$('#scroll').scrollLeft=scrollLeft;
        if(unfolded||lastSelection!==focusLayer)revealSelection();
        scrollChat();
      }
      suggestions();promptBox.oninput();
    }
    draw();
    if(lastFrame!==frame)revealPlayhead();
  }
  function viewState(){
    const el=$('#scroll');
    return {result,scrollTop:advanced()?el.scrollTop:scrollTop,scrollLeft:advanced()?el.scrollLeft:scrollLeft,
      zoom:$('#zoom').value,arranging:app.classList.contains('arranging')};
  }
  function resetView(view){
    history(false);result=view?.result;lastFrame=lastSelection=undefined;
    scrollTop=view?.scrollTop||0;scrollLeft=view?.scrollLeft||0;
    $('#scroll').scrollTop=scrollTop;$('#scroll').scrollLeft=scrollLeft;
    if(view&&!view.arranging)app.classList.remove('arranging');
  }
  $('#advanced').onclick=()=>switchView(false);

  // Placement and the director need the footprint even at the start of
  // a fade. The canvas handles only enclose what's visible at this frame.
  function bounds(s,actor,at,{parts=Rig.branch(s,actor),skipTransparent=false,axis=0}={}){
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const l of parts){
      if(!Rig.visual(l)||l.type==='folder'||!Rig.visible(s,l,at))continue;
      const pose=Scene.pose(s,l,at);
      if(!pose.scale||(skipTransparent&&!pose.opacity))continue;
      const box=Art.bounds(pose,Scene.sourceFrame(s,l,at),assets);
      if(!box||!box[2]||!box[3])continue;
      const [x0,y0,w,h]=box,m=Rig.matrix(pose);
      if(axis){
        [m[0],m[1]]=Rig.vector([0,0,-axis,1],m[0],m[1]);
        m[2]-=axis;
      }
      const [x,y]=Rig.point(m,x0+w/2,y0+h/2);
      const [ax,ay]=Rig.vector(m,w/2,0),[bx,by]=Rig.vector(m,0,h/2);
      // Ellipses have no corners. Project their radii onto each axis.
      const ellipse=pose.type==='circle';
      const dx=ellipse?Math.hypot(ax,bx):Math.abs(ax)+Math.abs(bx);
      const dy=ellipse?Math.hypot(ay,by):Math.abs(ay)+Math.abs(by);
      left=Math.min(left,x-dx);right=Math.max(right,x+dx);top=Math.min(top,y-dy);bottom=Math.max(bottom,y+dy);
    }
    if(right>left&&bottom>top)return {left,top,width:right-left,height:bottom-top};
  }
  function stage(project,ids,portraits){
    // Never move a previous project's roots in place. Undo must also restore
    // the exact layout that preceded a second drop.
    const next=structuredClone(project),labels=[];
    const cols=ids.length<4?ids.length:Math.ceil(Math.sqrt(ids.length*1.65));
    const rows=Math.ceil(ids.length/cols),w=1180/cols,h=596/rows;
    ids.forEach((id,index)=>{
      const actor=Scene.get(next,id),box=bounds(next,actor,Scene.start(next,actor));
      if(!box)return;
      const row=Math.floor(index/cols),n=Math.min(cols,ids.length-row*cols);
      const x=640+(index%cols-(n-1)/2)*w,y=356+(row-(rows-1)/2)*h;
      const gap=Math.min(h*.18,84),[px,py]=actor.pivot||[0,0];
      // Newsreader portraits are cut off at the torso. Keep the cut edge
      // just below the frame, including when staging a row of speakers.
      const ratio=portraits?Math.min(3/actor.scale,w*.94/box.width,655/box.height):
        Math.min(3/actor.scale,w*.86/box.width,(h-gap)*.86/box.height);
      actor.x=x-px-(box.left+box.width/2-actor.x-px)*ratio;
      actor.y=portraits?722-py-(box.top+box.height-actor.y-py)*ratio:
        y-gap/2-py-(box.top+box.height/2-actor.y-py)*ratio;
      actor.scale*=ratio;
      if(ids.length>1)labels.push({id,x,y:y+h/2-gap*.45,width:w});
    });
    return {next,labels};
  }
  // A separate modal keeps the asset picker or rig editor intact on Cancel.
  const placementKey='mooncut.skipPlayheadWarning';
  let skipPlacement=false;
  try{skipPlacement=localStorage.getItem(placementKey)==='true'}catch{}
  // Return an insertion frame without seeking. Only null means Cancel.
  function choosePlacement(at,subject){
    if(!at||skipPlacement)return at;
    const warning=$('#placementTemplate').content.firstElementChild.cloneNode(true);
    warning.querySelector('p span').textContent=subject;
    warning.querySelector('strong').textContent=AudioPanel.stamp(at/fps)+' (frame '+at+')';
    warning.onkeydown=e=>e.stopPropagation();
    document.body.append(warning);renderIcons(warning);
    return new Promise(resolve=>{
      warning.onclose=()=>{
        const start=warning.returnValue==='start'?0:warning.returnValue==='continue'?at:null;
        if(start!==null&&warning.querySelector('input').checked){
          skipPlacement=true;
          try{localStorage.setItem(placementKey,'true')}catch{}
        }
        warning.remove();resolve(start);
      };
      warning.showModal();
    });
  }
  function imported(project,added,fromLibrary=false){
    const previous=staging.get(scene);
    const visuals=added.filter(Rig.visual);
    const eligible=previous||scene.layers.every(l=>l.type==='background');
    const ids=[...(previous?.ids||[]),...visuals.map(l=>l.id)];
    const multi=ids.length>1;
    const portraits=ids.length<=3&&ids.every(id=>{
      const actor=Scene.get(project,id);
      return actor?.svg&&actor.baseType==='Portrait';
    });
    // Stage new batches together. Once a composition has been edited, leave
    // all of its existing actors exactly where the artist put them.
    const {next,labels}=(multi||portraits)&&visuals.length?stage(project,ids,portraits):{next:project,labels:previous?.labels||[]};
    if(eligible&&ids.length)staging.set(next,{ids,labels});
    if(multi||fromLibrary)for(const id of ids)if(Scene.get(next,id).type==='folder')folded.add(id);
    commit(next);
    const last=added.at(-1);
    selectLayer(multi&&!fromLibrary&&last.type!=='audio'?null:last.id);
    if(!fromLibrary)AssetBrowser.remember(next,added);
    history(false);
    if(!advanced()&&!expanded()&&!dialog.open)promptBox.focus({preventScroll:true});
  }
  function refresh(){
    app.classList.toggle('empty',empty(scene)&&!Scenes.soundtrack);
    const box=$('#fileNames'),staged=staging.get(scene);
    app.classList.toggle('arranging',!!staged?.labels.length&&!Scenes.soundtrack&&!scene.layers.some(l=>l.type==='audio'));
    box.replaceChildren();
    if(staged&&staged.labels.length<=12)for(const {id,x,y,width} of staged.labels){
      const l=Scene.get(scene,id),b=document.createElement('button');
      b.style.left=x/12.8+'%';b.style.top=y/7.2+'%';b.style.maxWidth=width/12.8+'%';
      b.innerHTML=icon(Scene.speech.actor(scene,l)?'talk':l.svg?'rig':'image',15)+'<span>'+esc(l.name)+'</span>';
      b.title='Select '+l.name;b.onclick=()=>selectLayer(id);box.append(b);
    }
  }
  function context(){
    const staged=staging.get(scene),status=$('#status');
    const selected=Scene.get(scene,focusLayer),latest=result?.scene===scene?result.text:'';
    const names=staged?.ids.map(id=>Scene.get(scene,id))||[];
    const rigs=names.filter(l=>l.svg).length;
    const files=names.length===rigs?'rig':'file';
    const ready=names.length?names.length+' '+files+(names.length===1?'':'s')+' ready':'';
    const text=progress||(!selected&&(latest||ready||(!empty(scene)&&'Scene agent')));
    status.hidden=!text;
    if(text)status.innerHTML=icon(progress||latest||!ready?'spark':rigs?'rig':'image',15)+'<span>'+esc(text)+'</span>';
    $('#examplePrompt').hidden=!!(progress||selected||promptBox.value.trim())||!hasExample();
    $('#cancelPlan').hidden=!progress||!$('#cancelPlan').onclick;
    promptBox.placeholder=advanced()?'Describe an edit…':empty(scene)?'Describe your video…':
      staged?'Describe what should happen in your video…':'What would you like to change?';
    $('#send span').textContent=empty(scene)||staged?'Animate':'Update';
    fit();
  }
  function hasExample(){
    const ids=staging.get(scene)?.ids;
    return ids?.length===3&&exampleDrawings.every(([file])=>ids.some(id=>{
      const l=Scene.get(scene,id);return l.svg&&file===l.name+'.svg';
    }));
  }
  function navigation(){
    $('#openWorkspaces').disabled=$('#openProjects').disabled=$('#currentScene').disabled=$('#openScenes').disabled=$('#playAll').disabled=!!(progress||reads);
    $('#playScene').disabled=$('#export').disabled=!!reads;
  }
  function planning(text='',cancel=null){
    progress=text;navigation();$('#cancelPlan').onclick=cancel;context();
  }
  // Never open a grid or start a movie export from a half-loaded project.
  async function reading(load){
    reads++;navigation();
    try{return await load()}
    finally{
      reads--;navigation();
    }
  }
  function report(text){
    result={scene,text};context();
  }
  for(const [,xml] of exampleDrawings){
    const img=new Image();img.alt='';img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
    $('#examples span').append(img);
  }
  $('#importFiles').onclick=()=>$('#file').click();
  $('#examples').onclick=async()=>{
    $('#examples').disabled=true;
    try{await importFiles(exampleDrawings.map(([name,xml])=>new File([xml],name,{type:'image/svg+xml'})))}
    finally{$('#examples').disabled=false}
  };
  $('#examplePrompt').onclick=()=>{
    promptBox.value=examplePrompt;
    promptBox.oninput();promptBox.focus();
  };
  return {get advanced(){return advanced()},get timelineVisible(){return advanced()&&!expanded()},resetView,viewState,
    get staged(){return staging.has(scene)},expand:()=>switchView(true),history,refresh,context,planning,reading,report,choosePlacement,imported,bounds,hasExample};
})();
