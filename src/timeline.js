let undoStack=[],redoStack=[],folded=new Set(),picked=new Set();
const Rig=Scene.rig;
let focusLayer=null, drag=null;
// Per-scene presentation only. Neither mode inherits a collapsed rig from
// the other, or changes the fold list stored in an older project on open.
let allParts=false,trackView=newTrackView();
function newTrackView(){
  return {scene:new Set(),parts:new Set(),detail:null};
}
const trackFolds=()=>allParts?trackView.parts:trackView.scene;
const frameDuration=count=>(count/fps).toFixed(2)+'s';
// A region belongs to the active scene, outside the movie and its undo history.
// Store positions relative to the last frame so a retime (or undo) follows the keys.
const Region=(()=>{
  const button=$('#region'),timeline=$('#timeline'),range=$('#regionRange'),hint=$('#regionHint');
  const unit=document.createElement('span');
  let start=null,end=null;
  function bounds(length){
    const a=Math.round(start*(length-1)),b=end===null?frame:Math.round(end*(length-1));
    return {from:Math.min(a,b),to:Math.max(a,b),frameCount:Math.abs(a-b)+1};
  }
  function render(){
    if(start===null)return;
    const {from,to,frameCount}=bounds(duration);
    const frames=from===to?String(from):from+'–'+to;
    const seconds=frameDuration(frameCount);
    unit.textContent=frameCount===1?' frame':' frames';
    range.replaceChildren(frames+' · '+frameCount,unit,' · '+seconds);
    timeline.style.setProperty('--region-start',100*from/duration+'%');
    timeline.style.setProperty('--region-width',100*frameCount/duration+'%');
    if(end!==null)hint.querySelector('span').textContent='AI region · '+(from===to?'Frame ':'Frames ')+frames+' · '+seconds;
  }
  function clear(){
    start=end=null;
    delete timeline.dataset.region;
    range.textContent='';
    hint.hidden=true;
    hint.querySelector('span').textContent='';
    button.querySelector('span').textContent='Start Region';
    button.title='Mark the first frame for the scene agent';
    updateLengthHint();
  }
  button.onclick=()=>{
    if(end!==null){clear();return}
    pause();
    if(start===null){
      start=frame/(duration-1);
      timeline.dataset.region='draft';
      button.querySelector('span').textContent='End Region';
      button.title='Scrub to the other end, then click to finish the region';
    }else{
      end=frame/(duration-1);
      timeline.dataset.region='selected';
      hint.hidden=false;
      button.querySelector('span').textContent='Clear Region';
      button.title='Remove the region from future directions';
      updateLengthHint();
    }
    render();
  };
  return {clear,render,preview(){if(end===null&&start!==null)render()},
    selected(length){return end===null?undefined:bounds(length)}};
})();
function remember(old,music,history={undoStack,redoStack},batch) {
  history.undoStack.push({scene:old,music,batch});
  if(history.undoStack.length>60)history.undoStack.shift();
  history.redoStack.length=0;
}
function commit(next,at=frame) {
  cover=false;pause();
  Scene.validate(next);
  if(!same(scene,next)){remember(scene);scene=next}
  refresh(at);
}
// Keep adopting a scene clip and muting its original in one undo step.
// A later soundtrack edit in another scene must survive older local undos.
function setSoundtrack(track){
  const film=Scenes.project();
  if(track)film.soundtrack=track;else delete film.soundtrack;
}
function commitSoundtrack(track,next=scene){
  Scene.validate(next);
  const before=Scenes.soundtrack;
  if(same(track,before)&&same(next,scene))return;
  pause();
  remember(scene,{restore:before,expected:track});
  setSoundtrack(track);
  scene=next;refresh();
}
function historyStep(from,to) {
  if(!from.length)return;
  pause();
  if(from.at(-1).batch)return Scenes.stepBatch(from.at(-1).batch,from===redoStack);
  const undo=from.pop(),music=undo.music;
  if(music&&Scenes.soundtrack===music.expected){
    to.push({scene,music:{restore:music.expected,expected:music.restore}});
    setSoundtrack(music.restore);
  }else if(undo.scene!==scene)to.push({scene});
  scene=undo.scene;
  refresh();
}
$('#undo').onclick=()=>historyStep(undoStack,redoStack);
$('#redo').onclick=()=>historyStep(redoStack,undoStack);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const colors=['#a9afff','#f3d382','#eab38a','#ff94b6','#78c9f8','#c4a3ff'];
let layerTints=new Map();
function tintFor(s,l){
  if(l.type==='audio')return '#6ed5be';
  if(!layerTints.has(l.id))layerTints.set(l.id,colors[s.layers.indexOf(l)%colors.length]);
  return layerTints.get(l.id);
}
function trackList(){
  if(Workspace.timelineVisible)return Rig.tracks(scene,allParts,trackFolds()).map(row=>row.layer);
  return Rig.tree(scene,folded).sort((a,b)=>Number(a.type==='audio')-Number(b.type==='audio'));
}
function switchTracks(parts){
  if(drag||recording||!Workspace.timelineVisible||parts===allParts)return;
  menu.hidden=true;
  allParts=parts;
  $('#sceneTracks').setAttribute('aria-pressed',!parts);
  $('#partTracks').setAttribute('aria-pressed',parts);
  syncTrackSelection();
  rows();updateSegmentTools();suggestions();CanvasTransform.update();
  revealSelection();
}
$('#sceneTracks').onclick=()=>switchTracks(false);
$('#partTracks').onclick=()=>switchTracks(true);
$('#trackModes').onkeydown=e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  const button=$(e.key==='ArrowLeft'||e.key==='Home'?'#sceneTracks':'#partTracks');
  button.click();button.focus({preventScroll:true});
};
function selectLayer(id){
  picked.clear();
  trackView.detail=null;
  focusLayer=id;
  if(Workspace.timelineVisible&&syncTrackSelection()){rows();revealSelection()}
  for(const r of document.querySelectorAll('#rows .row'))r.classList.toggle('selected',r.dataset.id===focusLayer);
  updateSegmentTools();suggestions();CanvasTransform.update();
  if(Workspace.timelineVisible&&Scene.get(scene,id)?.type==='audio')revealSelection();
}
function syncTrackSelection(){
  let l=Scene.get(scene,focusLayer);
  if(!l){trackView.detail=null;return false}
  // A click on a hand selects its actor in Scene. Keep the exact hit for
  // All parts and Canvas until the artist chooses something else.
  if(allParts||!Workspace.timelineVisible){
    const detail=Scene.get(scene,trackView.detail);
    if(detail&&Rig.sceneTrack(scene,detail)===l)l=detail;
    trackView.detail=null;
  }else{
    const owner=Rig.sceneTrack(scene,l);
    if(l!==owner){trackView.detail=l.id;l=owner}
    // Don't carry a hidden multi-selection into a group or layer action.
    for(const id of picked){
      const part=Scene.get(scene,id);
      if(Rig.sceneTrack(scene,part)!==part){picked.clear();break}
    }
  }
  focusLayer=l.id;
  if(!Workspace.timelineVisible)return false;
  let changed=false;
  for(const parent of Rig.ancestors(scene,l))if(trackFolds().delete(parent.id))changed=true;
  return changed;
}
function revealSelection(){
  const row=$('#rows .selected');
  if(!row)return;
  const scroll=$('#scroll'),bounds=row.getBoundingClientRect();
  const top=$('#ruler').getBoundingClientRect().bottom;
  const bottom=scroll.getBoundingClientRect().top+scroll.clientHeight;
  if(bounds.top<top)scroll.scrollTop+=bounds.top-top;
  else if(bounds.bottom>bottom)scroll.scrollTop+=bounds.bottom-bottom;
}
function updateSegmentTools(){
  const l=Scene.get(scene,focusLayer);
  const part=l&&(Workspace.timelineVisible||l.type==='audio')&&Scene.segmentAt(scene,l,frame);
  AudioPanel.source(l,part);
  if(!Workspace.timelineVisible)return;
  const editable=l&&!Rig.locked(scene,l)&&l.type!=='background';
  const current=part&&$('[data-clip="'+l.id+'"][data-from="'+part.from+'"]');
  const old=$('#rows .clip.current');
  if(old!==current){old?.classList.remove('current');current?.classList.add('current')}
  const folder=l?.type==='folder';
  $('#cutSegment').disabled=folder||!editable||!part||frame===part.from;
  $('#deleteSegment').disabled=folder||!editable||!part;
  $('#deleteSegment').hidden=l?.segments?.length===0;
  $('#restoreSegment').hidden=!$('#deleteSegment').hidden;
  $('#restoreSegment').disabled=!editable;
  const label=part?part.from+'–'+part.to:'';
  if($('#segmentRange').textContent!==label)$('#segmentRange').textContent=label;
}
function removalLabel(l){
  return l.type==='folder'?'Ungroup':Scene.isShader(l)?'Remove background':'Delete layer';
}
function removeLayer(id,withChildren=false){
  const l=Scene.get(scene,id);
  if(!l||Rig.locked(scene,l)||recording||drag)return;
  // Removing a parent normally releases its children. Delete a group from
  // the leaves up, in one transaction, so locks and Undo cover every part.
  const edits=[];
  function remove(part){
    if(withChildren)for(const child of Rig.children(scene,part))remove(child);
    edits.push({id:part.id,remove:true,at:frame});
  }
  remove(l);
  perform(edits,frame,edits.some(op=>op.id===focusLayer));
}
function editSelection(action,delta=0){
  const l=Scene.get(scene,focusLayer);
  if(!l||l.type==='background'||Rig.locked(scene,l)||recording||drag)return;
  const part=Scene.segmentAt(scene,l,frame);
  if(!part&&action!=='restore')return;
  const segment={action,frame};
  if(action==='move')segment.to=part.from+delta;
  if(perform([{id:l.id,segment}],frame+delta)&&delta)revealPlayhead();
}
$('#cutSegment').onclick=()=>editSelection('cut');
$('#deleteSegment').onclick=()=>editSelection('delete');
$('#restoreSegment').onclick=()=>editSelection('restore');
function perform(edits,at=frame,select=true) {
  try {
    const next=Scene.apply(scene,edits);commit(next,at);
    if(select)selectLayer(Scene.get(scene,edits.at(-1)?.id)?.id??null);
    return true;
  }catch(error){toast(error.message);return false}
}
function toggleLayerLock(id){
  if(drag||recording)return;
  const focused=document.activeElement.dataset.lock===id;
  commit(Scene.toggleLock(scene,id));
  $('#toast').textContent='';
  if(focused)$('[data-lock="'+id+'"]').focus({preventScroll:true});
}
function layerLabel({layer:l,depth,expandable},title,movable){
  const {id,hidden}=l,locked=!!Rig.locked(scene,l),inherited=Rig.ancestors(scene,l).some(p=>p.locked);
  let thumb;
  if(l.type==='folder'){
    const actor=Scene.speech.actor(scene,l)===l;
    thumb=expandable&&!allParts&&!actor?'':'<i class="folderIcon">'+icon(actor?'talk':'folder',16)+'</i>';
  }else if(l.type==='audio')thumb='<i class="thumb audio">'+icon(l.speech?'talk':'music',15)+'</i>';
  else thumb='<canvas width="60" height="60" class="thumb" data-thumb="'+id+'"></canvas>';
  const closed=trackFolds().has(id);
  const branch=!allParts&&depth?'<i class="trackBranch" aria-hidden="true"></i>':'';
  const fold=expandable?'<button class="mini fold" data-fold="'+id+'" aria-expanded="'+!closed+'" title="'+(closed?'Expand ':'Collapse ')+title+'">'+icon('down',14)+'</button>':'';
  const lockTitle=inherited?'Locked by parent':(locked?'Unlock ':'Lock ')+title;
  const fixed=l.type==='background'&&!Scene.isShader(l);
  const moveTitle=locked?'Unlock for layer options':fixed?'Fixed position':
    'Layer options for '+title+(movable?' · Drag or use ↑ ↓ to reorder':'');
  return '<div class="label" style="--depth:'+Math.min(depth,5)+'">'+
    '<button class="mini grip'+(movable?'':' menuOnly')+'" data-grip="'+id+'" title="'+moveTitle+'" aria-label="Layer options for '+title+'" aria-haspopup="true"'+(fixed||locked?' disabled':'')+'>'+icon('grip',16)+'</button>'+branch+fold+
    '<button data-edit="'+id+'" title="'+(locked?'Locked · ':'Edit ')+title+'">'+thumb+'<span>'+title+'</span></button>'+
    '<button class="mini" data-lock="'+id+'" '+(inherited?'disabled ':'')+'title="'+lockTitle+'" aria-label="'+lockTitle+'" aria-pressed="'+!!locked+'">'+icon(locked?'lock':'unlock',16)+'</button>'+
    '<button class="mini" data-toggle="'+id+'" title="'+(hidden?'Show ':'Hide ')+title+'"'+(locked?' disabled':'')+'>'+icon(hidden?'closed':'eye',16)+'</button></div>';
}
function clipLabel(l,keys){
  if(l.type==='text')return l.text;
  if(l.type==='folder'){
    if(!allParts)return l.name;
    const count=Rig.branch(scene,l).length-1;
    return count+(count===1?' part':' parts');
  }
  const caption=keys.map(([k])=>k).join(' · ')||(l.motion!=='still'&&l.motion)||(l.type==='art'?(l.tags?.at(-1)||l.name):l.type);
  return caption[0].toUpperCase()+caption.slice(1);
}
function clipEdges(l,part,buffer){
  return ['from','to'].map(edge=>{
    const [min,max]=Scene.trimBounds(scene,l,part,edge,buffer);
    const name='Trim '+(edge==='from'?'start':'end');
    return '<div class="clipEdge" data-edge="'+edge+'" role="slider" tabindex="0"'+
      ' aria-label="'+name+' of '+esc(l.name)+'" aria-valuemin="'+min+'" aria-valuemax="'+max+'"'+
      ' aria-valuenow="'+part[edge]+'" aria-valuetext="Frame '+part[edge]+'"'+
      ' title="'+name+' · Drag or use ← → · Shift for one second"></div>';
  }).join('');
}
function rows(preview=false) {
  if(!Workspace.timelineVisible)return;
  Soundtrack.row();
  const list=Rig.tracks(scene,allParts,trackFolds()),body=$('#rows'),scroll=$('#scroll');
  body.classList.toggle('sceneTracks',!allParts);
  const thumbs=preview?new Map([...body.querySelectorAll('[data-thumb]')].map(el=>[el.dataset.thumb,el])):null;
  const sounds=list.filter(r=>r.layer.type==='audio').length;
  const visuals=list.filter(r=>Rig.visual(r.layer)).length;
  const protectedParents=new Set(scene.layers.filter(l=>l.locked).flatMap(l=>Rig.ancestors(scene,l)));
  // At the top, show new front layers. Further down, keep the first visible
  // layer at the same offset when rows above it are added or undone.
  const top=scroll.scrollTop;
  let shift=0;
  if(top>0 && body.firstElementChild && body.childElementCount!==list.length){
    const height=body.firstElementChild.getBoundingClientRect().height;
    const index=Math.floor(top/height),firstId=body.children[index]?.dataset.id;
    const next=list.findIndex(r=>r.layer.id===firstId);
    if(next>=0)shift=Math.round(next*height)-Math.round(index*height);
  }
  body.innerHTML=list.map(row=>{
    const l=row.layer;
    const {id,type}=l, title=esc(l.name);
    const keys=Object.entries(l.keys).filter(([k])=>!MotionDesigner.active||id!==focusLayer||MotionDesigner.channels.includes(k)),clip=esc(clipLabel(l,keys));
    const markers=[...new Set(keys.flatMap(([,points])=>points.map(p=>p[0])))].sort((a,b)=>a-b);
    const keyframes=markers.map(t=>{
      const at=Scene.timelineFrame(scene,l,t);
      if(at==null)return '';
      const channels=keys.filter(([,p])=>p.some(([f])=>f===t)).map(([k])=>k).join(', ');
      return '<button class="key" data-key="'+at+'" title="'+channels+' · frame '+at+'" aria-label="'+channels+' at '+at+'" style="left:'+100*at/duration+'%"'+(l.locked?' aria-disabled="true"':'')+'></button>';
    }).join('');
    const anchor=l.follow?'<i title="Follows '+esc(Scene.get(scene,l.follow.id).name)+'">'+icon('link',14)+'</i>':'';
    const pin=l.pin?'<i title="Pinned to '+esc(Scene.get(scene,l.parent).name)+' · Alt-drag in the picture to turn">'+icon('thumbtack',14)+'</i>':'';
    const canMove=!Rig.locked(scene,l)&&!protectedParents.has(l)&&type!=='background';
    const buffer=type==='audio'?soundBuffer(l):null;
    const canTrim=canMove&&(type!=='audio'||buffer);
    const clips=Scene.segments(scene,l).map(part=>{
      const {from,to}=part,length=to-from+1;
      let content='<span>'+anchor+pin+clip+'</span>',hint=title+' · '+from+'–'+to;
      if(type==='audio'){
        const offset=buffer?Scene.audioRange(l,part,buffer).offset:0;
        const volume=Scene.audioVolume(l,part);
        content=anchor+AudioPanel.wave(buffer,offset,length,108,volume);
        hint+=' · Volume '+Math.round(volume*100)+'%';
        if(!l.locked)hint+=' · Click to choose audio · Drag to move';
      }
      for(const key of Scene.fadeKeys)if(part[key]){
        const {frames,elapsed}=part[key];
        hint+=' · Fade '+(key==='fadeOut'?'out':'in')+' '+frames+' frames';
        content+='<i class="clipFade '+key+'" style="width:'+Math.min(100,100*(frames-elapsed)/length)+'%"></i>';
      }
      const classes=(type==='folder'?' folderClip':'')+(type==='audio'?' wave':'')+(l.segments?' piece':'')+
        (canMove?' movable':'')+(canTrim?' resizable':'');
      return '<div class="clip'+classes+'" data-clip="'+id+'" data-from="'+from+'" style="left:'+100*from/duration+'%;width:'+100*length/duration+'%;" title="'+hint+'">'+
        '<div class="clipBody">'+content+'</div>'+(canTrim?clipEdges(l,part,buffer):'')+'</div>';
    }).join('');
    const movable=type==='audio'?sounds>1:type!=='background'&&(visuals>1||!!l.parent);
    const rx=l.reaction;
    let cue='';
    if(rx){
      const at=Rig.start(scene,rx),end=at==null?null:at+Rig.end(rx);
      const pending=at==null||at>=duration||end<0;
      const label=Rig.events[rx.event]+' · '+(pending?'Waiting for event':'frame '+at);
      const left=pending?0:Math.max(0,at),width=pending?0:Math.min(duration,end+1)-left;
      const ticks=pending?'':[...new Set(Object.values(rx.keys).flat().map(([t])=>t+at))]
        .filter(t=>t>=0&&t<duration).map(t=>'<i style="left:'+100*(t-left)/width+'%"></i>').join('');
      cue='<button class="reactionBar'+(pending?' pending':'')+'" data-reaction="'+id+'" title="'+label+'" aria-label="Edit reaction on '+title+'" style="left:'+100*left/duration+'%;width:'+100*width/duration+'%">'+(pending?'Waiting':ticks)+'</button>';
    }
    return '<div class="row '+(type==='folder'?'folder ':'')+(l.hidden||Rig.ancestors(scene,l).some(p=>p.hidden)?'hidden ':'')+(Rig.locked(scene,l)?'locked ':'')+(id===focusLayer||picked.has(id)?'selected':'')+'" data-id="'+id+'" style="--tint:'+tintFor(scene,l)+'">'+
      layerLabel(row,title,movable)+
      '<div class="track">'+clips+keyframes+cue+'</div></div>';
  }).join('');
  if(MotionDesigner.active){
    for(const row of body.children){
      if(!row.classList.contains('selected'))row.inert=true;
      else for(const node of row.querySelectorAll('.label,.clip,.reactionBar'))node.inert=true;
    }
  }
  if(shift)scroll.scrollTop=top+shift;
  for(const thumb of body.querySelectorAll('[data-thumb]')){
    const old=thumbs?.get(thumb.dataset.thumb);
    if(old)thumb.replaceWith(old);
    else Art.thumbnail(thumb,scene,Scene.get(scene,thumb.dataset.thumb),assets);
  }
}
function ruler() {
  if(!Workspace.timelineVisible)return;
  const zoom=+$('#zoom').value;
  $('#tracks').style.width='calc(var(--label) + (100% - var(--label)) * '+zoom+')';
  const wanted=duration*52/Math.max(200,$('#ruler').clientWidth);
  const step=[1,2,5,10,15,30,60,90,150,300,600].find(n=>n>=wanted)||600;
  let html='';
  for(let i=0;i<duration;i+=step)html+='<span style="left:'+100*i/duration+'%">'+i+'</span>';
  for(let i=0;i<duration;i+=Math.max(1,step/5))html+='<i style="left:'+100*i/duration+'%;height:'+(i%step?4:8)+'px"></i>';
  $('#ruler').innerHTML=html;
}
function refresh(f=frame) {
  // Menus can contain layer positions from before an undo or scene edit.
  menu.hidden=true;
  duration=scene.length;
  Region.render();
  if(!Scene.get(scene,focusLayer))focusLayer=null;
  for(const id of picked)if(!Scene.get(scene,id))picked.delete(id);
  syncTrackSelection();
  Scenes.header();
  $('#undo').disabled=!undoStack.length;$('#redo').disabled=!redoStack.length;
  Workspace.refresh();
  rows();ruler();draw(f);suggestions();
}
function setZoom(value) {
  $('#zoom').value=value;ruler();
  const scroller=$('#scroll');
  scroller.scrollLeft=($('#ruler').clientWidth*frame/duration)-scroller.clientWidth*.4;
}
$('#zoom').oninput=()=>setZoom(+$('#zoom').value);
$('#zoomIn').onclick=()=>setZoom(+$('#zoom').value+.25);
$('#zoomOut').onclick=()=>setZoom(+$('#zoom').value-.25);
$('#fit').onclick=()=>setZoom(1);
window.addEventListener('resize',ruler);
function keyEdit(id,old,f,base){
  const l=Scene.get(base,id),keys=structuredClone(l.keys);
  if(l.segments){
    const part=Scene.segmentAt(base,l,old);
    if(!part||f<part.from||f>part.to)throw Error('Keep the keyframe inside its segment.');
    old=Scene.sourceFrame(base,l,old);f=Scene.sourceFrame(base,l,f);
  }
  if(MotionDesigner.active&&MotionDesigner.channels.length===2&&old!==f){
    // A position marker may originally belong to just one axis. Keep the
    // point in place when retiming it across the other axis's animation.
    for(const k of MotionDesigner.channels)if(keys[k]&&!keys[k].some(p=>p[0]===old)){
      Scene.putKey(keys[k],old,Scene.sample(keys[k],old),true);
    }
  }
  for(const [k,points] of Object.entries(keys)){
    if(MotionDesigner.active&&!MotionDesigner.channels.includes(k))continue;
    for(const p of points)if(p[0]===old)p[0]=f;
  }
  return Scene.apply(base,[{id,keys}]);
}
function atFrame(e) {
  const r=$('#ruler').getBoundingClientRect();
  return clamp(Math.round((e.clientX-r.left)*duration/r.width),0,duration-1);
}
// Timeline positions count from the front. Use the neighbouring layer's ID
// so interleaved audio entries never offset a visual drop.
function moveRange(id){
  const item=Scene.get(scene,id),audio=item.type==='audio';
  if(item.type==='background')return {id,ids:[id],from:0};
  const ids=trackList().filter(l=>l.type!=='background'&&(l.type==='audio')===audio&&(l.parent??null)===(item.parent??null)).map(l=>l.id);
  return {id,ids,from:ids.indexOf(id)};
}
function changeOrder({id,ids,from},to,select){
  if(to===from||!ids[to])return;
  menu.hidden=true;
  const order=to<from?{above:ids[to]}:{below:ids[to]};
  return perform([{id,order}],frame,select);
}
function moveLayer(range,to){
  if(!changeOrder(range,to,true))return;
  const {id}=range;
  const grip=$('[data-grip="'+id+'"]'),scroll=$('#scroll');
  const row=grip.closest('.row').getBoundingClientRect(),top=$('#ruler').getBoundingClientRect().bottom;
  const bottom=scroll.getBoundingClientRect().top+scroll.clientHeight;
  if(row.top<top)scroll.scrollTop+=row.top-top;
  else if(row.bottom>bottom)scroll.scrollTop+=row.bottom-bottom;
  grip.focus({preventScroll:true});
}
// Canvas commands arrange the whole drawing, even when the clicked layer
// is a joint. Keep that part selected so it can still be edited afterward.
function arrangeMenu(target,at){
  const selected=Scene.get(scene,focusLayer);
  if(drag||recording||!Rig.visual(selected)||picked.size>1)return;
  pause();
  const root=Rig.root(scene,selected),locked=Rig.branch(scene,root).find(l=>l.locked);
  if(locked){toast('Unlock “'+locked.name+'” in the timeline to arrange this drawing.');return}
  const range=moveRange(root.id),{from,ids}=range;
  const move=to=>!ids[to]||to===from?null:()=>{
    if(changeOrder(range,to,false)&&Workspace.timelineVisible)revealSelection();
  };
  dropdown(target,[
    ...(at?Talk.actions(selected):[]),
    ['Raise layer',move(from-1),'raise'],['Lower layer',move(from+1),'lower'],
    ['Bring to front',move(0),'front'],['Send to back',move(ids.length-1),'backLayer'],
    ['Fill canvas',CanvasTransform.bounds?CanvasTransform.fill:null,'full']
  ],{heading:root.name,at});
}
function orderMenu(grip){
  const range=moveRange(grip.dataset.grip),{from,ids}=range;
  const items=[['Move up',from-1],['Move down',from+1],['Move to top',0],['Move to bottom',ids.length-1]]
    .filter(([,i])=>ids[i]&&i!==from).map(([name,i])=>[name,()=>moveLayer(range,i)]);
  const l=Scene.get(scene,range.id);
  if(Rig.visual(l)){
    items.push(['Group layers…',()=>groupDialog(l.id)],['Rig & pivots…',()=>rigDialog(l.id)],['Link reaction…',()=>reactionDialog(l.id)]);
    if(l.parent)items.push(['Move out one level',()=>placeInside(l.id,Scene.get(scene,l.parent).parent??null)]);
  }
  items.push([removalLabel(l),()=>removeLayer(l.id),l.type==='folder'?null:'trash']);
  if(l.type==='folder')items.push(['Delete group',()=>removeLayer(l.id,true),'trash']);
  dropdown(grip,items);
}
function showDrop(){
  const d=drag,scroll=$('#scroll'),bounds=scroll.getBoundingClientRect();
  if(!d?.grip||d.base!==scene)return;
  const top=$('#ruler').getBoundingClientRect().bottom,bottom=bounds.top+scroll.clientHeight;
  const speed=d.y<top+15?-6:d.y>bottom-15?6:0;
  const before=scroll.scrollTop;
  if(speed)scroll.scrollTop+=speed;
  if(scroll.scrollTop!==before)d.raf=requestAnimationFrame(showDrop);
  d.inside?.classList.remove('drop-inside');d.inside=null;
  d.out?.row.classList.remove('drop-before','drop-after');d.out=null;
  const hover=document.elementFromPoint(d.x,d.y)?.closest('#rows .row');
  const item=Scene.get(scene,d.id),target=Scene.get(scene,hover?.dataset.id);
  if(Rig.visual(target)&&Rig.visual(item)&&!Rig.branch(scene,item).includes(target)){
    const r=hover.getBoundingClientRect(),y=d.y-r.top-r.height/2;
    if(target.type==='folder'&&Math.abs(y)<r.height*.28){
      d.rows[d.to].classList.remove('drop-before','drop-after');d.to=d.from;
      d.inside=hover;hover.classList.add('drop-inside');return;
    }
    if(item.parent&&(item.parent??null)!==(target.parent??null)){
      d.rows[d.to].classList.remove('drop-before','drop-after');d.to=d.from;
      d.out={row:hover,parent:target.parent??null,order:y<0?{above:target.id}:{below:target.id}};
      hover.classList.add(y<0?'drop-before':'drop-after');return;
    }
  }
  let to=0;
  for(let i=1;i<d.rows.length;i++)if(d.y>=d.rows[i].getBoundingClientRect().top)to=i;
  if(d.to===to)return;
  d.rows[d.to].classList.remove('drop-before','drop-after');
  d.to=to;
  if(to!==d.from)d.rows[to].classList.add(to<d.from?'drop-before':'drop-after');
}
function endOrder(drop){
  const d=drag;
  cancelAnimationFrame(d.raf);
  d.rows[d.from].classList.remove('moving');
  d.rows[d.to].classList.remove('drop-before','drop-after');
  $('#tracks').classList.remove('reordering');
  drag=null;
  d.inside?.classList.remove('drop-inside');
  d.out?.row.classList.remove('drop-before','drop-after');
  if(drop&&scene===d.base){
    if(d.out)perform([{id:d.id,parent:d.out.parent,at:frame,order:d.out.order}]);
    else if(d.inside)placeInside(d.id,d.inside.dataset.id);
    else moveLayer(d,d.to);
  }
}
function showTrim(d){
  const clip=$('#rows .clip.current');
  if(!clip)return;
  const hint=$('#trimHint'),box=clip.getBoundingClientRect();
  const from=d.edge==='from'?d.to:d.part.from,to=d.edge==='to'?d.to:d.part.to;
  const length=to-from+1;
  hint.textContent=from+'–'+to+'  ·  '+length+'f  ·  '+frameDuration(length);
  hint.style.setProperty('--tint',tintFor(scene,Scene.get(scene,d.id)));
  hint.hidden=false;
  const x=d.edge==='from'?box.left:box.right,half=hint.offsetWidth/2;
  hint.style.left=clamp(x,$('#frames').getBoundingClientRect().right+half,$('#scroll').getBoundingClientRect().right-half-4)+'px';
  hint.style.top=(box.top-6)+'px';
}
function clearSlide(d){
  cancelAnimationFrame(d.raf);
  $('#tracks').classList.remove('sliding');
  delete $('#tracks').dataset.trimming;
  $('#trimHint').hidden=true;
}
// Preview each slide or trim from the initial scene. Reversing direction never
// accumulates rounding errors and releasing the mouse makes one undo step.
function slideSegment(){
  const d=drag;
  if(!d?.part)return;
  const scroll=$('#scroll'),left=$('#frames').getBoundingClientRect().right;
  const right=scroll.getBoundingClientRect().left+scroll.clientWidth;
  const before=scroll.scrollLeft;
  if(d.x<left+12&&d.to>d.bounds[0])scroll.scrollLeft-=10;
  if(d.x>right-12&&d.to<d.bounds[1])scroll.scrollLeft+=10;
  if(before!==scroll.scrollLeft)d.raf=requestAnimationFrame(slideSegment);
  const dx=d.x-d.start+scroll.scrollLeft-d.scroll;
  const delta=Math.round(dx*duration/$('#ruler').getBoundingClientRect().width);
  const to=clamp(d.part[d.edge??'from']+delta,...d.bounds);
  if(to===d.to){
    if(d.edge&&before!==scroll.scrollLeft)showTrim(d);
    return;
  }
  try{
    scene=d.edge?Scene.trim(d.base,d.id,d.at,d.edge,to,d.buffer):
      Scene.apply(d.base,[{id:d.id,segment:{action:'move',frame:d.at,to}}]);
    d.to=to;
    rows(true);draw(d.edge?to:d.at+to-d.part.from);
    if(d.edge)showTrim(d);
  }catch(error){toast(error.message)}
}
function cancelSlide(){
  const d=drag;
  clearSlide(d);drag=null;
  scene=d.base;$('#scroll').scrollLeft=d.scroll;refresh(d.edge?d.before:d.at);
}
let audioClick;
$('#tracks').onpointerdown=e=>{
  audioClick=null;
  if(e.button!==0||drag)return;
  const grip=e.target.closest('[data-grip]');
  if(grip){
    if(grip.disabled)return;
    pause();
    if(grip.classList.contains('menuOnly'))return;
    const range=moveRange(grip.dataset.grip);
    const rows=range.ids.map(id=>$('[data-id="'+id+'"]'));
    drag={...range,grip,rows,base:scene,start:e.clientY,to:range.from,pointer:e.pointerId};
    grip.suppressClick=false;
    grip.setPointerCapture(e.pointerId);
    return;
  }
  // Touch browsers can snap a tap on a tiny waveform to a nearby slider.
  // Resolve the exact hit before selecting a layer can change the layout.
  const target=e.pointerType==='touch'&&e.target.closest('.track')?
    document.elementFromPoint(e.clientX,e.clientY)??e.target:e.target;
  if(target.closest('[data-reaction]')||!target.closest('.track,#ruler'))return;
  cover=false;e.preventDefault();pause();
  document.activeElement?.blur();
  const key=target.closest('[data-key]')?.dataset.key;
  const id=target.closest('[data-id]')?.dataset.id;
  if(MotionDesigner.active&&id&&id!==focusLayer)return;
  if(id&&!MotionDesigner.active)selectLayer(id);
  drag={id,key:Rig.locked(scene,Scene.get(scene,id))?undefined:key,base:scene};$('#tracks').setPointerCapture(e.pointerId);
  const clip=!MotionDesigner.active&&target.closest('.movable');
  if(clip){
    const l=Scene.get(scene,id),part=Scene.segmentAt(scene,l,+clip.dataset.from);
    const edge=target.closest('[data-edge]')?.dataset.edge;
    const at=edge?part[edge]:clamp(atFrame(e),part.from,part.to);
    const buffer=edge&&l.type==='audio'?soundBuffer(l):null;
    const bounds=edge?Scene.trimBounds(scene,l,part,edge,buffer):Scene.moveBounds(scene,l,at);
    Object.assign(drag,{part,at,edge,buffer,bounds,to:edge?at:part.from,before:frame,
      start:e.clientX,scroll:$('#scroll').scrollLeft,pointer:e.pointerId});
    draw(at);
    if(edge){$('#tracks').dataset.trimming=edge;showTrim(drag)}
    return;
  }
  draw(key==null?atFrame(e):+key);
};
$('#tracks').onpointermove=e=>{
  if(!drag||drag.pos)return;
  if(drag.part){
    if(e.pointerId!==drag.pointer||(!drag.sliding&&Math.abs(e.clientX-drag.start)<(drag.edge?1:4)))return;
    if(!drag.edge&&drag.bounds[0]===drag.bounds[1]){
      if(!drag.sliding)toast(Scene.get(scene,drag.id).type==='folder'?'Make space on the child tracks before moving this folder.':'No room to move. Drag an end to shorten the clip first.');
      drag.sliding=true;return;
    }
    drag.sliding=true;drag.x=e.clientX;
    if(!drag.edge)$('#tracks').classList.add('sliding');
    cancelAnimationFrame(drag.raf);slideSegment();return;
  }
  if(drag.grip){
    if(e.pointerId!==drag.pointer)return;
    if(!drag.grip.suppressClick&&Math.abs(e.clientY-drag.start)<4)return;
    menu.hidden=true;
    drag.grip.suppressClick=true;
    drag.y=e.clientY;drag.x=e.clientX;
    drag.rows[drag.from].classList.add('moving');
    $('#tracks').classList.add('reordering');
    cancelAnimationFrame(drag.raf);showDrop();
    return;
  }
  const f=atFrame(e);
  if(drag.key!=null) {
    try {scene=keyEdit(drag.id,+drag.key,f,drag.base);rows(true)}
    catch(error){toast(error.message);return}
  }
  draw(f);
};
function endDrag() {
  if(!drag)return;
  if(drag.grip){endOrder(false);return}
  if(drag.part)clearSlide(drag);
  const {base,pos}=drag;drag=null;
  if(pos)canvas.style.cursor='';
  if(!same(scene,base)){remember(base);refresh()}
  else{scene=base;if(pos)CanvasTransform.update()}
}
$('#tracks').onpointerup=e=>{
  if(!drag||e.pointerId!==drag.pointer)return;
  if(drag.grip){endOrder(true);return}
  if(drag.part&&!drag.edge&&!drag.sliding&&scene===drag.base&&Scene.get(scene,drag.id).type==='audio'){
    // Pointer capture moves the click target to the tracks. Wait for the
    // actual click so a tap can't also hit a button in the new dialog.
    audioClick=drag.id;endDrag();
  }
};
$('#tracks').onpointercancel=()=>{if(drag?.part)cancelSlide()};
document.addEventListener('keydown',e=>{
  if(drag?.grip&&e.key==='Escape'){drag.grip.suppressClick=true;endOrder(false)}
  if(drag?.part&&e.key==='Escape'){e.stopImmediatePropagation();cancelSlide()}
  if(drag?.pos&&e.key==='Escape'){e.stopImmediatePropagation();cancelCanvasDrag()}
});
$('#tracks').onlostpointercapture=endDrag;
$('#tracks').onkeydown=e=>{
  const edge=e.target.dataset.edge;
  if(edge&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
    const step=e.shiftKey?fps:1;
    const delta={ArrowLeft:-step,ArrowDown:-step,ArrowRight:step,ArrowUp:step,
      Home:-Infinity,End:Infinity,PageUp:fps,PageDown:-fps}[e.key];
    if(delta===undefined)return;
    e.stopPropagation();e.preventDefault();
    if(drag)return;
    const clip=e.target.closest('[data-clip]'),id=clip.dataset.clip,l=Scene.get(scene,id);
    const part=Scene.segmentAt(scene,l,+clip.dataset.from),buffer=l.type==='audio'?soundBuffer(l):null;
    const value=clamp(part[edge]+delta,...Scene.trimBounds(scene,l,part,edge,buffer));
    if(value===part[edge])return;
    try{
      const next=Scene.trim(scene,id,part.from,edge,value,buffer);
      selectLayer(id);commit(next,value);revealPlayhead();
      const from=edge==='from'?value:part.from;
      $('[data-clip="'+id+'"][data-from="'+from+'"] [data-edge="'+edge+'"]')?.focus({preventScroll:true});
    }catch(error){toast(error.message)}
    return;
  }
  const grip=e.target.dataset.grip;
  if(grip&&['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
    e.stopPropagation();e.preventDefault();
    if(drag)return;
    const range=moveRange(grip);
    moveLayer(range,{ArrowUp:range.from-1,ArrowDown:range.from+1,Home:0,End:range.ids.length-1}[e.key]);
    return;
  }
  const key=e.target.dataset.key;
  if(key==null||e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.stopPropagation();e.preventDefault();
  const f=+key+(e.key==='ArrowRight'?1:-1),id=e.target.closest('[data-id]').dataset.id;
  if(Rig.locked(scene,Scene.get(scene,id)))return;
  try{
    commit(keyEdit(id,+key,f,scene),f);
    document.querySelector('[data-id="'+id+'"] [data-key="'+f+'"]')?.focus();
  }catch(error){toast(error.message)}
};
$('#tracks').onclick=e=>{
  if(MotionDesigner.active)return;
  if(audioClick&&e.detail){
    const id=audioClick;audioClick=null;inspector(id);return;
  }
  const button=e.target.closest('button');
  if(button?.dataset.grip&&(!e.detail||!button.suppressClick)){
    orderMenu(button);
    if(!e.detail&&!menu.hidden)menu.firstElementChild.focus();
  }
  if(button?.dataset.lock)toggleLayerLock(button.dataset.lock);
  if(button?.dataset.fold){
    const id=button.dataset.fold,closed=trackFolds();
    if(closed.has(id)){closed.delete(id);folded.delete(id)}
    else{
      closed.add(id);folded.add(id);
      const active=Scene.get(scene,focusLayer);
      if(active&&Rig.ancestors(scene,active).some(l=>l.id===id))selectLayer(id);
    }
    rows();updateSegmentTools();
  }
  if(button?.dataset.reaction)reactionDialog(button.dataset.reaction);
  if(button?.dataset.edit){
    const id=button.dataset.edit;
    if(e.ctrlKey||e.metaKey||e.shiftKey){
      trackView.detail=null;
      if(!picked.size&&focusLayer)picked.add(focusLayer);
      if(picked.has(id))picked.delete(id);else picked.add(id);
      focusLayer=[...picked].at(-1)??null;
      rows();updateSegmentTools();suggestions();CanvasTransform.update();
    }else inspector(id);
  }
  if(button?.dataset.toggle){
    const id=button.dataset.toggle;
    perform([{id,set:{hidden:!Scene.get(scene,id).hidden}}]);
  }
};
$('#tracks').ondblclick=e=>{
  if(MotionDesigner.active)return;
  if(e.target.closest('[data-edge]'))return;
  const id=e.target.closest('[data-clip]')?.dataset.clip;
  if(id)inspector(id);
};
function point(e) {
  const r=canvas.getBoundingClientRect(),{x,y,z}=Art.view(canvas);
  return [((e.clientX-r.x)*1280/r.width-x)/z,((e.clientY-r.y)*720/r.height-y)/z];
}
$('#surface').oncontextmenu=e=>{
  const handle=e.target.closest('#resizeBox button');
  if(!handle&&e.target!==canvas)return;
  e.preventDefault();menu.hidden=true;
  if(drag||recording||dialog.open)return;
  pause();
  const l=handle?Scene.get(scene,focusLayer):Art.hit(scene,frame,assets,...point(e));
  if(!l)return;
  selectLayer(l.id);
  arrangeMenu(handle||canvas,e);
};
canvas.onpointerdown=e=>{
  if(drag||e.button!==0)return;
  pause();const pos=point(e),l=Art.hit(scene,frame,assets,...pos);
  selectLayer(l?.id??null);
  if(!l)return;
  const locked=Rig.locked(scene,l)||(e.altKey?Rig.branch(scene,l):Scene.members(scene,l)).find(part=>part.locked);
  if(locked){toast('“'+locked.name+'” is locked. Unlock it in the timeline to move it.');return}
  drag={base:scene,l,pos,pointer:e.pointerId,single:e.altKey,aim:e.shiftKey,bounds:CanvasTransform.bounds};
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!drag?.pos||drag.pointer!==e.pointerId)return;
  const [x,y]=point(e),{l,pos,base}=drag;
  try{
    if(drag.rotate){scene=CanvasTransform.rotate(drag,x,y,e.shiftKey);draw();return}
    let dx=Math.round(x-pos[0]),dy=Math.round(y-pos[1]);
    // Always use the starting bounds, including the portion outside the
    // video. A caught edge releases as soon as the pointer moves past it.
    drag.snap=!drag.single&&!drag.aim&&!e.ctrlKey&&!e.metaKey&&!!(dx||dy);
    const range=drag.snap?8*1280/canvas.clientWidth/Art.view(canvas).z:0;
    if(drag.resize)scene=CanvasTransform.resize(base,l.id,drag.resize,x-pos[0],y-pos[1],range);
    else if(drag.aim)scene=Scene.apply(base,Rig.aim(base,l,frame,dx,dy));
    else if(drag.single&&l.pin)scene=Scene.apply(base,[Rig.turn(base,l,frame,pos,[x,y])]);
    else{
      if(range&&drag.bounds)[dx,dy]=CanvasGeometry.move(drag.bounds,dx,dy,range);
      scene=Scene.translate(base,l.id,dx,dy,drag.single,frame);
    }
    draw();
  }catch(error){toast(error.message)}
};
function cancelCanvasDrag(){
  const {base,pointer}=drag;
  scene=base;drag=null;canvas.style.cursor='';
  if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
  refresh();
}
canvas.onpointercancel=e=>{if(drag?.pos&&e.pointerId===drag.pointer)cancelCanvasDrag()};
canvas.onlostpointercapture=e=>{if(drag?.pos&&e.pointerId===drag.pointer)endDrag()};
canvas.ondblclick=e=>{const l=Art.hit(scene,frame,assets,...point(e));if(l)inspector(l.id)};
