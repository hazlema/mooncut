function popup(title,body,actions=[]) {
  pause();menu.hidden=true;
  dialog.innerHTML='<div class="top"><h2>'+esc(title)+'</h2><button title="Close">'+icon('close')+'</button></div>'+body+'<div class="foot"></div>';
  dialog.querySelector('.top button').onclick=()=>dialog.close();
  actions.forEach(([label,fn,kind],i)=>{
    const b=document.createElement('button');b.textContent=label;
    b.className=kind||(i===actions.length-1?'accent':'outline');b.onclick=fn;
    dialog.querySelector('.foot').append(b);
  });
  dialog.showModal();
}
function dropdown(target,items,{heading,at}={}) {
  if(!at&&!menu.hidden&&menu.anchor===target){menu.hidden=true;return}
  menu.anchor=at?null:target;
  menu.replaceChildren();
  if(heading){
    const title=document.createElement('div');
    title.className='menuHeading';title.textContent=heading;title.title=heading;menu.append(title);
  }
  for(const [label,fn,glyph] of items) {
    const b=document.createElement('button');b.textContent=label;
    if(glyph)b.insertAdjacentHTML('afterbegin',icon(glyph,16));
    if(glyph==='trash')b.className='danger';
    if(fn)b.onclick=()=>{menu.hidden=true;fn()};
    else b.disabled=true;
    menu.append(b);
  }
  menu.hidden=false;menu.scrollTop=0;
  const r=at?{left:at.clientX,top:at.clientY,bottom:at.clientY}:target.getBoundingClientRect();
  menu.style.left=Math.max(6,Math.min(r.left,innerWidth-menu.offsetWidth-10))+'px';
  menu.style.top=Math.max(6,r.bottom+menu.offsetHeight+12>innerHeight?r.top-menu.offsetHeight-6:r.bottom+6)+'px';
  if(heading)menu.querySelector('button:enabled')?.focus({preventScroll:true});
}
function menuArrows(e){
  const buttons=[...e.currentTarget.querySelectorAll('button:enabled')],i=buttons.indexOf(e.target);
  if(i<0||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:i+(e.key==='ArrowDown'?1:-1);
  buttons[(next+buttons.length)%buttons.length].focus();
}
menu.onkeydown=e=>{
  if(e.key==='Escape'){
    e.preventDefault();e.stopPropagation();menu.hidden=true;
    (menu.anchor||$('#arrange'))?.focus({preventScroll:true});return;
  }
  menuArrows(e);
};
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!menu.anchor?.contains(e.target))menu.hidden=true});
function inputPopup(title,label,value,fn,range,hint='') {
  const input=range?'type="number" min="'+range[0]+'" max="'+range[1]+'" step="'+(range[2]||1)+'"':'type="text" maxlength="80"';
  const note=hint?'<p>'+esc(hint)+'</p>':'';
  popup(title,'<label>'+label+'<input '+input+' value="'+esc(value)+'" required></label>'+note,[['Cancel',()=>dialog.close()],['Apply',()=>{
    const el=$('dialog input');if(!el.reportValidity()||!el.value.trim())return;
    dialog.close();fn(el.value.trim());
  }]]);
  $('dialog input').select();$('dialog input').onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();$('dialog .accent').click()}
  };
}
$('#time').onclick=$('#frames').onclick=()=>inputPopup('Go to frame','Frame (0–'+(duration-1)+')',frame,v=>seek(+v),[0,duration-1]);
$('#duration').onclick=()=>{
  const end=Scene.dialogueEnd(scene),seconds=frames=>Number((frames/fps).toFixed(2));
  const hint=end?'Dialogue keeps its timing and ends at '+seconds(end)+' s. To go shorter, move or trim the last line first.':'';
  inputPopup('Retime scene','Length in seconds',seconds(duration),v=>{
    try{
      const {project,at}=Commands.prepare(scene,frame,Math.round(Number(v)*fps),focusLayer);
      commit(project,at);revealPlayhead();
    }
    catch(error){toast(error.message)}
  },[1,60,'any'],hint);
  // Match the frame rounding in the editor and in text directions.
  const input=$('dialog input');
  input.oninput=()=>input.setCustomValidity(Math.round(input.valueAsNumber*fps)<end?
    'Keep at least '+seconds(end)+' seconds for the dialogue.':'');
};
function inspector(id) {
  const l=Scene.get(scene,id);if(!l)return;
  selectLayer(id);
  if(Rig.locked(scene,l)){toast('“'+l.name+'” is locked. Unlock it in the timeline to edit.');return}
  const fields=Scene.fields(l),props=Rig.controls(l);
  const shader=Scene.isShader(l);
  const audio=l.type==='audio'&&AudioPanel.create(scene,l,frame);
  const label=(title,content)=>'<label>'+esc(title)+content+'</label>';
  const field=(name,type='text',extra='',value=l[name])=>'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'>';
  const num=(k,title,lo,hi,step='any',value=l[k])=>label(title,field(k,'number','required min="'+lo+'" max="'+hi+'" step="'+step+'"',value));
  let html=label('Layer name',field('name','text','required maxlength="80"'));
  if(l.speech)html+='<button class="outline" id="editLine">'+icon('talk',16)+'Edit line</button>';
  if(Rig.visual(l))html+='<div class="group rigActions"><button class="outline" id="editRig">'+icon('rig',16)+'Rig & pivots</button><button class="outline" id="editReaction">'+icon('link',16)+(l.reaction?'Edit reaction':'Link reaction')+'</button></div>';
  if(l.svg)html+='<div class="group svgRestore"><span>Saved SVG</span>'+
    (l.pin?'':'<button data-restore="position" class="outline">Reset position</button>')+
    '<button data-restore="angle" class="outline">Reset angle</button></div>';
  if(l.pin)html+='<p>Pinned to <strong>'+esc(Scene.get(scene,l.parent).name)+'</strong>. Alt-drag this part to key a turn. Unpin in Rig & pivots to move it freely.</p>';
  if(fields.includes('group')&&l.type!=='folder'&&!l.parent)html+=label('Drag group',field('group','text','maxlength="60" placeholder="Optional group name"',l.group||''))+
    '<p>Layers with the same group name move together. Hold Alt while dragging to move just this part.</p>';
  if(l.type==='text')html+='<textarea name="text" class="caption" maxlength="500" aria-label="Text">'+esc(l.text)+'</textarea>';
  if(shader)html+=ShaderPanel.controls(l);
  else if(fields.includes('color'))html+='<label>Color<span class="swatch">'+field('color','color','',l.color||'#ffffff')+
    '<button class="outline" id="original">Original</button></span></label>';
  const motions=Scene.motion.filter(m=>!l.pin||['still','spin','zoom',l.motion].includes(m));
  if(fields.includes('motion'))html+=label('Motion','<select name="motion">'+motions.map(m=>'<option '+(m===l.motion?'selected':'')+'>'+m+'</option>').join('')+'</select>');
  const animated=Object.keys(l.keys);
  const names={x:'Horizontal position',y:'Vertical position',rotation:'Rotation (°)',scale:'Scale',opacity:'Opacity',speed:'Speed',fontSize:'Font size'};
  const row=k=>num(k,names[k]||k[0].toUpperCase()+k.slice(1),...props[k]);
  const keyable=Object.keys(props).filter(k=>l.type!=='audio');
  if(audio)html+=audio.levelControl();
  else if(!shader)html+=Object.keys(props).filter(k=>['volume','fontSize','scale','opacity'].includes(k)).map(row).join('');
  if(l.type!=='background'){
    html+='<details><summary>Timing & placement</summary>';
    if(l.type==='folder')html+='<p>Drag the folder bar to move its contents together. Drag the ends to set when the group appears and disappears.</p>';
    else if(l.segments)html+='<p>Drag either end of a segment to trim it, or drag the middle to move it.</p>';
    else if(l.follow)html+=num('offset','Offset from '+Scene.get(scene,l.follow.id).name,1-duration,duration-1,1,l.follow.offset);
    else html+=num('from','First frame',0,duration-1,1)+num('to','Last frame',0,duration-1,1);
    if(fields.includes('fade'))html+=num('fade','Fade frames',0,duration,1);
    if(l.placementAngle!=null||(l.limits&&!l.parent)){
      html+=num('placementAngle','Drawing tilt (°)',-360,360,'any',l.placementAngle||0);
      if(l.limits)names.rotation='Joint rotation (°)';
    }
    html+=keyable.filter(k=>!['fontSize','scale','opacity'].includes(k)).map(row).join('')+'</details>';
  }
  if(keyable.length){
    html+='<details><summary>Animation · Frame <span id="keyFrameNumber">'+frame+'</span></summary>'+
      '<p>Add a value at this frame to animate a property. Other keyframes stay in place.</p>'+
      label('Property','<select id="channel">'+keyable.map(k=>'<option value="'+k+'">'+esc(names[k]||k)+(animated.includes(k)?' ◆':'')+'</option>').join('')+'</select>')+
      label('Value','<input type="number" step="any" id="keyValue">')+
      '<div class="group"><button id="recordKey" class="outline">Set keyframe</button><button id="dropKeys">Clear track</button></div></details>';
  }
  html+='<p id="issue" class="danger"></p>';
  const fail=e=>{if($('#issue'))$('#issue').textContent=e.message};
  const saveOp=(op,at=frame)=>{
    try{
      let next=Scene.apply(scene,[op]);
      if(audio&&!op.remove&&!op.segment){next=audio.apply(next);at=audio.playhead()}
      if(shader&&!op.remove)ShaderArt.playbackWidth=$('#shaderDraft').checked?640:1280;
      commit(next,at);dialog.close();
    }catch(e){fail(e)}
  };
  const actions=[];
  if(shader||l.type==='folder'||(!Workspace.advanced&&l.type!=='background'&&!l.segments&&!l.speech))
    actions.push([removalLabel(l),()=>saveOp({id,remove:true,at:frame}),'danger']);
  else if(l.segments?.length===0)
    actions.push(['Restore clip',()=>saveOp({id,segment:{action:'restore'}}),'outline']);
  else if(l.type!=='background'&&Scene.segmentAt(scene,l,frame))
    actions.push(['Delete segment',()=>saveOp({id,segment:{action:'delete',frame}}),'danger']);
  let color=l.color;
  function settings(report=true,scope=dialog){
    const set={};
    for(const el of scope.querySelectorAll('[name]')){
      if(!(report?el.reportValidity():el.checkValidity()))return;
      if(audio&&el.name==='volume')continue; // The sound picker knows which piece is being edited.
      const k=el.name,v=k==='color'&&!shader?color:['number','range'].includes(el.type)?Number(el.value):
        k==='audioSource'?el.value||null:el.value;
      if(k==='group'){if(v.trim()!==(l.group||''))set.group=v.trim()||null}
      else if(k==='offset')set.follow={...l.follow,offset:v};
      else if(v!==l[k])set[k]=v;
    }
    return set;
  }
  actions.push(['Cancel',()=>dialog.close()],['Apply',()=>{
    const set=settings();if(!set)return;
    saveOp({id,set});
  }]);
  popup('Edit '+l.name,shader?ShaderPanel.wrap(html):audio?audio.wrap(html):html,actions);
  if(audio)audio.bind(()=>settings(false,$('.audioSettings details')));
  if(audio&&$('#makeSoundtrack'))$('#makeSoundtrack').onclick=()=>{
    try{
      const set=settings();if(!set)return;
      audio.stop();
      const project=audio.apply(Scene.apply(scene,[{id,set}]));
      Soundtrack.open({adopt:{project,id,piece:audio.piece},done:()=>{
        selectLayer(null);dialog.close();
        toast('Music added to Scenes → Soundtrack. The original layer is muted.');
      }});
    }catch(error){fail(error)}
  };
  if(l.speech)$('#editLine').onclick=()=>{
    dialog.addEventListener('close',()=>Talk.open(Scene.get(scene,l.speech.actor),l),{once:true});
    dialog.close();
  };
  if($('#editRig')){
    $('#editRig').onclick=()=>{dialog.close();rigDialog(id)};
    $('#editReaction').onclick=()=>{dialog.close();reactionDialog(id)};
  }
  for(const button of dialog.querySelectorAll('[data-restore]')){
    button.title='Restore the saved SVG placement. If only keyframes changed, reset this frame.';
    button.onclick=async()=>{
      const base=scene,at=frame;
      button.disabled=true;
      try{
        const {draft}=await SvgRig.read(files.get(l.svg.asset),l.name);
        if(!dialog.open||!button.isConnected||scene!==base)return;
        const channels=button.dataset.restore==='position'?['x','y']:['rotation'];
        commit(SvgParts.resetScenePart(base,l,draft,channels,at));dialog.close();
      }catch(error){if(button.isConnected)fail(error)}
      finally{button.disabled=false}
    };
  }
  if($('#original')){
    const input=$('dialog [name=color]');
    input.oninput=()=>{color=input.value;$('#original').classList.remove('active')};
    $('#original').onclick=()=>{color=null;input.value='#ffffff';$('#original').classList.add('active')};
  }
  if($('#channel')){
    const channel=$('#channel'),value=$('#keyValue');
    let keyFrame=Scene.sourceFrame(scene,l,frame),target=l,at=Scene.basePose(scene,l,frame);
    $('#recordKey').disabled=keyFrame==null;
    if(keyFrame==null)$('#recordKey').title='Move the playhead onto a segment first.';
    channel.onchange=()=>{
      const k=channel.value;[value.min,value.max]=props[k];
      value.value=Math.round(at[k]*1000)/1000;$('#dropKeys').disabled=!l.keys[k];
    };
    if(shader){
      ShaderPanel.bind(l,()=>settings(false),(preview,local)=>{
        keyFrame=local;
        target=Scene.get(preview,id);
        at=Scene.basePose(preview,target,local);
        $('#keyFrameNumber').textContent=local;
        channel.onchange();
      });
    }else channel.onchange();
    function saveKeys(points){
      const op={id,keys:{[channel.value]:points}};
      if(shader){
        op.set=settings();
        if(!op.set)return;
      }
      saveOp(op,shader?keyFrame:frame);
    }
    $('#recordKey').onclick=()=>{
      if(!value.reportValidity()||value.value==='')return;
      const k=channel.value,points=new Map(target.keys[k]||[]);
      if(!points.size&&keyFrame>l.from)points.set(l.from,target[k]);
      points.set(keyFrame,+value.value);saveKeys([...points].sort((a,b)=>a[0]-b[0]));
    };
    $('#dropKeys').onclick=()=>saveKeys(null);
  }
}
function addLayer(type) {
  const id=Scene.uid(scene),title=type==='text';
  const create=text=>{
    if(perform([{id,add:type,set:title?{name:'Title',text,y:580,fade:8}:{}}],title?Math.max(8,Math.min(frame,duration-9)):frame)) {
      bubble('agent','Added '+Scene.get(scene,id).name+'. Drag it into place or click its layer to edit it.');
    }
  };
  if(title)inputPopup('Add a title','Text','Your title',create);else create();
}
$('#help').onclick=()=>popup('Direct a video',
  '<p><strong>Canvas</strong> opens ready for your artwork. Drop files, choose Import, or use + for text and shapes. Enter a direction like “Create a 15 second video. Make the lamp extend, pause, then switch on.” Choose the director beside the prompt for AI options.</p>'+
  '<p>Click the <strong>workspace name</strong> at the top left to open or create a folder. Save and switch keeps the current movie in the folder you’re leaving. To save without leaving, choose <strong>… → Save to workspace</strong>. Click the <strong>scene number</strong> to browse the movie.</p>'+
  '<p><strong>Scenes</strong> shows your movie in order. Choose New scene to add a blank shot. Click a thumbnail to edit that scene, then choose Done. Drag the six dots to reorder scenes or focus a thumbnail and press Alt + ← or →.</p>'+
  '<p>Open <strong>…</strong> under a thumbnail. <strong>Save scene</strong> downloads that shot as an editable .mooncut file. <strong>Duplicate scene</strong> puts a copy after the original. <strong>Delete scene</strong> asks for confirmation.</p>'+
  '<p>Choose <strong>No transition</strong> under a scene to try a burst of static, a dissolve or a wipe into the next shot. Adjust the length, preview the change and click <strong>Apply</strong>.</p>'+
  '<p>Space plays the current scene. Use <strong>Scenes → Play movie</strong> to preview all the scenes with sound. Ctrl S downloads an editable copy of the project. <strong>Export → Video</strong> records the whole movie in grid order.</p>'+
  '<p><strong>Assets (A)</strong> opens your library. Filter by type or choose <strong>Recently used</strong> to find the last assets you added to a scene. Click thumbnails to add layers, then choose Done. Drop files inside Assets to save them for later. Choose an episode for its own files, or Shared for art you use across episodes.</p>'+
  '<p>Open <strong>Assets → Backgrounds</strong>, paste a Shadertoy Image pass or Unit 404 shader and choose <strong>Save &amp; use</strong>. Choose <strong>Generate</strong> to create one from a description. Select the background in the timeline to adjust speed, opacity and which sound it reacts to.</p>'+
  '<p>Drop .glsl or .frag files directly on the canvas. With the local server, put files in the <strong>Backgrounds</strong> folder beside Mooncut.html and click the refresh arrow in Backgrounds to share them across workspaces.</p>'+
  '<p><strong>New asset → Generate asset</strong> draws an SVG from your description. Choose, drop or paste up to four reference images. Try “Use image 1 for the shape and image 2 for the colors.” Mention the pieces you want to move. Generation can take a few minutes. Preview the drawing, then choose Save to Assets or Rig drawing to place joints first.</p>'+
  '<p>Use <strong>New asset → Save selection</strong> to reuse a layer or group. Choose <strong>Save to Assets</strong> in the rig editor to keep the whole SVG with its pins and starting pose.</p>'+
  '<p><strong>Move and resize</strong> in either view. Drag the artwork to move it. Click it and drag a corner to resize the whole drawing, keeping its proportions and the opposite corner fixed. Press Escape during a drag to cancel or Ctrl Z afterward to undo.</p>'+
  '<p>Drag the <strong>round arrow</strong> to rotate the whole drawing around its pivot. Hold Shift to snap to 15° steps, or focus the handle and use the arrow keys for 1° adjustments. Alt-drag a pinned part to turn just that joint.</p>'+
  '<p>Drag near a canvas edge to snap into place. A mint line marks the aligned edge. Hold Ctrl or Command while dragging to turn snapping off.</p>'+
  '<p>Right-click a drawing or select <strong>Arrange</strong> to raise or lower it. For a background, choose <strong>Fill canvas</strong> to cover the frame without stretching, then <strong>Send to back</strong> to put it behind the other drawings.</p>'+
  '<p>Choose a character in <strong>Assets → Actors</strong>, including the Unit 404 cast. Select the actor and choose <strong>Talk</strong>. Type a line, choose a voice and set the camera zoom. Preview, then add it at the playhead. Click the waveform to change volume or edit the line. For a plain rig, choose <strong>Rig → Set up actor</strong> and mark its mouth.</p>'+
  '<p>Click an object and use Edit, or type <strong>@</strong> to find a layer by name. Use the arrow keys and Enter to insert it. The conversation button shows prior directions, replies and replay controls.</p>'+
  '<p>Open <strong>Commands</strong> above the prompt to fade a clip in or out, smooth every scene with an AI director or save your own steps. Use <strong>%segment%</strong> for the selected clip or <strong>%layer%</strong> for the whole layer. Check the preview and choose This scene or All scenes before running.</p>'+
  '<p>Find <strong>Rig</strong> beside the + under the prompt in either view. Drop a plain SVG to rig it. Select a piece, choose Pin, click the joint, then select the attached piece. Use Test turn and Set as start. Find part and Reset position recover lost pieces. Save rig stores the pins in the SVG.</p>'+
  '<p>Drop a saved SVG to add it to a scene. Alt-drag a pinned part to turn it at this frame. Shift-drag a limb to pose two joints. Use Rig → Group layers (Ctrl G) to group drawings.</p>'+
  '<p><strong>Timeline (T)</strong> opens or closes the timeline and full conversation. <strong>Scene</strong> shows whole drawings, groups and audio. Click a part on the canvas and choose <strong>All parts</strong> to find its track. Click a layer name for properties and keyframes. Drag the six dots to reorder, or click a padlock to protect a layer.</p>'+
  '<p>To direct one moment, click <strong>Start Region</strong> on its first frame. Scrub to see the frame count and duration in seconds, then click <strong>End Region</strong>. Each AI direction includes those frames until you click <strong>Clear Region</strong> or change scenes.</p>'+
  '<p>Import music at the playhead. In <strong>Full song</strong>, drag the mint highlight to slide the music under the scene. Drag its top or bottom handle to trim the start or end. Click <strong>Full song</strong> for exact timing, volume and a looping preview.</p>'+
  '<p>For music across scenes, choose <strong>Scenes → Soundtrack</strong> or <strong>Use as soundtrack</strong> in a music clip. Pick a passage, click a scene label to cue it with <strong>Start here</strong>, then adjust the volume and fades with <strong>Play mix</strong>.</p>'+
  '<p>To lower music under speech, cut the music on either side of the line. Click the middle piece, lower <strong>Segment volume</strong> and choose <strong>Apply</strong>. Check <strong>Apply to all segments</strong> only to change the whole row.</p>'+
  '<p>Scrub on the ruler. Drag either end of a bar to trim it or drag the middle to move it. Drag a diamond to retime a keyframe. Escape cancels a trim or move. Tab to a trim handle and use the arrows for one frame, or Shift + arrows for one second.</p>'+
  '<p>S cuts at the playhead. Delete removes just that segment and leaves a gap. Use the six-dot menu, side panel or Shift + Delete to remove the whole layer. Alt + arrows nudges a segment. Green strips open reactions.</p>'+
  '<p>Open a folder’s six-dot menu and choose <strong>Ungroup</strong> to keep its layers or <strong>Delete group</strong> to remove the folder and everything inside it.</p>'+
  '<p>Space plays or pauses. Arrows step one frame. F expands the preview. Esc leaves the prompt or preview. Ctrl Z undoes an edit.</p>',
  [['Got it',()=>dialog.close()]]);
const fileData=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);
});
let serial=0;
async function decode(type,data) {
  if(typeof data!=='string'||!/^data:(image|audio|application\/octet-stream)[^,]*;base64,/i.test(data))throw Error('Invalid media');
  if(type==='audio'){
    audioInit();const raw=atob(data.split(',')[1]);const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    return context.decodeAudioData(bytes.buffer);
  }
  const img=new Image();img.src=data;await img.decode();
  if(!img.width||!img.height)throw Error('Invalid image');
  return img;
}
function fresh(s,f=0){
  Scenes.load(Movie.create(s,f));cover=true;
}
// Keep the entire recording in media. Only its initial window on the
// timeline is bounded by the playhead and the end of this scene.
function addMedia(project,id,type,name,assetId,asset,at){
  const from=type==='audio'?at:0;
  const frames=type==='audio'?Scene.audioFrames(asset):project.length;
  const to=Math.min(project.length,from+frames)-1;
  const layer=Scene.layer(id,type,name,project.length,{from,to,asset:assetId});
  project.layers.push(layer);
  return layer;
}
function importFiles(list,slideshow=false,flat=false){
  return Workspace.reading(()=>readFiles(list,slideshow,flat));
}
async function readFiles(list,slideshow,flat) {
  if(!list.length||recording)return;
  if(!slideshow&&!flat&&list.length===1&&SvgRig.isSvg(list[0]))return SvgRig.open(list[0]);
  pause();const base=scene,at=frame;
  let next={...base,layers:base.layers.slice()};
  const added=[],failed=[];
  const names=new Set((slideshow?['background']:scene.layers.map(m=>m.name.toLowerCase())));
  for(const file of list) {
    try {
      if(!slideshow&&AssetMedia.isShader(file)){
        const {name,source}=await AssetMedia.fromFile(file);
        const fill=AssetMedia.setBackground(next,name,source);
        next=fill.project;added.push(fill.actor);names.add(name.toLowerCase());
        continue;
      }
      if(!slideshow&&!flat&&SvgRig.isSvg(file)){
        // In a mixed drop, keep plain images flat but never flatten saved rigs.
        const xml=await file.text();
        if(/\bdata-(mooncut-rig|joint|pivot)\s*=/.test(xml)||SvgRig.hasMouth(SvgRig.parse(xml))){
          const drawing=await SvgRig.read(xml,file.name);
          const {project,actor}=SvgRig.insert(next,drawing,drawing.draft,at);
          next=project;added.push(actor);names.add(actor.name.toLowerCase());continue;
        }
      }
      const type=/^audio|\.(wav|mp3|m4a|ogg|aac|flac)$/i.test(file.type+' '+file.name)?'audio':'image';
      if(type==='audio'&&slideshow)throw Error();
      const data=await fileData(file),asset=await decode(type,data);
      const assetId='file'+(++serial);
      const stem=file.name.replace(/\.[a-z0-9]+$/i,'').slice(0,50)||'Layer';
      let name=stem,n=1;while(names.has(name.toLowerCase()))name=stem+' '+(++n);
      let id='item'+serial;while(Scene.get(scene,id)||added.some(l=>l.id===id))id='item'+(++serial);
      if(slideshow){
        const [width,height]=Art.imageSize(asset);
        added.push({id,name,asset:assetId,width,height});
      } else {
        if(scene!==base||drag||recording){toast('Scene changed during import. Try again.');return}
        added.push(addMedia(next,id,type,name,assetId,asset,at));
      }
      names.add(name.toLowerCase());
      files.set(assetId,data);assets.set(assetId,asset);
    }catch(error){failed.push(file.name+(AssetMedia.isShader(file)?' — '+error.message:''))}
  }
  if(scene!==base||recording||drag){toast('Scene changed during import. Try again.');return}
  try{
    if(added.length&&slideshow){
      fresh(Scene.storyboard(added),30);
      AssetBrowser.remember(scene,scene.layers.filter(l=>l.type==='image'));
    }
    else if(added.length){
      const fills=added.filter(Scene.isShader);
      const active=added.filter(l=>!Scene.isShader(l)||l===fills.at(-1));
      Workspace.imported(next,active);
      if(fills.length>1)AssetBrowser.remember(next,fills.slice(0,-1));
      bubble('agent','Added '+active.map(l=>l.name).join(', ')+'. '+(fills.length?
        'Press Play to see the background move. Select it in the timeline to adjust speed, opacity and sound.':
        active.at(-1).type==='audio'?'Drag the highlight in Full song to pick the music. Drag its handles to trim either end.':
        'Select a layer to edit it or refer to it by name.'));
    }
  }catch(e){toast(e.message);return}
  if(failed.length)toast('Couldn’t read '+failed.join(', '));
}
$('#newProject').onclick=e=>dropdown(e.currentTarget,[
  ['Blank video',()=>fresh(Scene.blank())],['Photo slideshow…',()=>$('#photos').click()],
  ['Open project…',()=>$('#load').click()],['Fireside break · 15 s demo',openFireside],
  ['Bear & Moon demo',()=>fresh(Template.demo(),90)],['Wave goodbye · rig demo',openFlyby],
  ['Talking Bear · voice demo',openTalkDemo,'talk']
]);
$('#import').onclick=e=>dropdown(e.currentTarget,[
  ['Images, sound or backgrounds…',()=>$('#file').click()],['SVG rig…',()=>$('#svgRig').click()],['SVG as image…',()=>$('#svgImage').click()],['Saved rig…',()=>$('#savedRig').click()]
]);
$('#add').onclick=$('#attach').onclick=e=>dropdown(e.currentTarget,[
  ['Import images or sound…',()=>$('#file').click()],['Actors…',()=>AssetBrowser.actors(),'talk'],['Backgrounds…',()=>AssetBrowser.backgrounds(),'landscape'],
  ['Import SVG rig…',()=>$('#svgRig').click()],['Add text',()=>addLayer('text')],
  ...Scene.shapes.map(type=>['Add '+type,()=>addLayer(type)])]);
for(const el of [$('#file'),$('#photos'),$('#svgImage')])el.onchange=()=>{importFiles([...el.files],el.id==='photos',el.id==='svgImage');el.value=''};
for(const el of [$('#svgRig'),$('#editSvg')])el.onchange=()=>{SvgRig.open(el.files[0],el.id==='editSvg'?'edit':'auto');el.value=''};
document.addEventListener('dragover',e=>{
  e.preventDefault();
  if(dialog.open)return;
  $('#drop').textContent=e.dataTransfer.items[0]?.type==='image/svg+xml'?'Drop an SVG to rig it or add a saved rig':'Drop images, SVGs, audio or .glsl backgrounds here';
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')});
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('dragging');if(!dialog.open)importFiles([...e.dataTransfer.files])});
function rigData(project) {
  return {version:2,scene:project,media:Movie.media([project],files),frame,folded:[...folded].filter(id=>Scene.get(project,id)),rig:true};
}
function downloadProject(data,name){
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),name+'.mooncut');
}
function saveScene(film,index){
  const shot=film.scenes[index];
  const name=film.scenes.length===1?film.name:shot.scene.name;
  const data=Movie.encode({name,scenes:[shot]},files);
  downloadProject(data,film.name+' - Scene '+(index+1));
}
function save(rigOnly=false) {
  const rig=rigOnly,selected=Scene.get(scene,focusLayer);
  if(rig&&!Rig.visual(selected)){toast('Select a character or part first.');return}
  if(rig&&selected.svg){
    try{SvgRig.save(SvgRig.source(scene,selected))}catch(error){toast(error.message)}
    return;
  }
  const data=rig?rigData(Rig.extract(scene,selected)):Movie.encode(Scenes.project(),files,AssetBrowser.location());
  const name=rig?data.scene.name+'.rig':Scenes.name;
  downloadProject(data,name);
}
function insertRig(project,name){
  const copy=Scene.resize(project,duration),ids=new Map(),merged={...scene,layers:scene.layers.slice()};
  for(const layer of copy.layers){
    const id=Scene.uid(merged,'rig');
    ids.set(layer.id,id);layer.id=id;merged.layers.push(layer);
  }
  for(const l of copy.layers){
    if(l.parent)l.parent=ids.get(l.parent);
    if(l.follow)l.follow.id=ids.get(l.follow.id);
    if(l.reaction){
      l.reaction.source=ids.get(l.reaction.source);
      if(l.reaction.target)l.reaction.target=ids.get(l.reaction.target);
    }
  }
  const actor=copy.layers.find(l=>!l.parent);
  if(!actor||copy.layers.some(l=>!Rig.visual(l)))throw Error('Choose a saved visual rig.');
  if(name)actor.name=AssetCatalog.unique(scene.layers.map(l=>l.name),name);
  Scene.validate(merged);
  if(name&&actor.type==='folder')folded.add(actor.id);else folded.delete(actor.id);
  commit(merged);selectLayer(actor.id);$('#scroll').scrollTop=0;
  return actor;
}
function openFireside(){
  return openProject(new File([JSON.stringify(firesideExample)],'Fireside-break.mooncut'));
}
async function openTalkDemo(){
  const previous=scene;
  await openProject(new File([JSON.stringify(talkingBearExample)],'Talking-Bear.mooncut'));
  if(scene===previous)return;
  const l=scene.layers.find(l=>l.speech);
  if(!l)return;
  seek(l.from);cover=true;selectLayer(l.speech.actor);
  toast('Press Play to hear Bear. Choose Talk to change the line.');
}
$('#load').onchange=$('#savedRig').onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(file)openProject(file,e.target.id==='savedRig');
};
// Allocate fresh IDs per import, but keep shared media shared across copies
// of a scene. Library thumbnails use private maps.
async function loadMedia(layers,media,fileMap=files,images=assets,allocate=()=>fileMap===files?'file'+(++serial):'preview'+(fileMap.size+1)){
  const ids=new Map();
  async function load(type,id){
    const ref=type+':'+id;
    if(ids.has(ref))return ids.get(ref);
    const data=media?.[id],key=allocate();
    if(type==='svg'){
      if(!SvgRig.parse(data).hasAttribute('data-mooncut-rig'))throw Error('Missing SVG rig.');
    }else images.set(key,type==='shader'?ShaderSpec.check(data):await decode(type,data));
    fileMap.set(key,data);ids.set(ref,key);
    return key;
  }
  for(const l of layers){
    if(l.svg)l.svg.asset=await load('svg',l.svg.asset);
    if(Scene.isShader(l))l.asset=await load('shader',l.asset);
    else if(['image','audio'].includes(l.type)&&l.asset!=='chime')l.asset=await load(l.type,l.asset);
  }
}
function openProject(file,append=false){
  return Workspace.reading(()=>readProject(file,append));
}
// Prepare the entire movie before replacing any live scene or media. Both
// file imports and workspace switches can fail on a later scene's artwork.
async function prepareMovie(doc){
  const movie=Movie.read(doc),incoming=new Map(),decoded=new Map();
  const layers=movie.scenes.flatMap(entry=>entry.scene.layers);
  if(movie.soundtrack)layers.push(movie.soundtrack);
  await loadMedia(layers,doc.media,incoming,decoded,()=>'file'+(++serial));
  if(movie.soundtrack&&movie.soundtrack.audioIn>=Scene.audioFrames(decoded.get(movie.soundtrack.asset)))
    throw Error('The soundtrack starts beyond the end of its recording.');
  return {movie,incoming,decoded};
}
function publishMedia({incoming,decoded}){
  for(const [id,data] of incoming)files.set(id,data);
  for(const [id,data] of decoded)assets.set(id,data);
}
async function readProject(file,append){
  const base=scene;
  pause();
  try{
    if(append&&SvgRig.isSvg(file))return SvgRig.open(file);
    const text=await file.text();
    if(append&&text.trimStart().startsWith('<'))return SvgRig.open(file);
    const doc=JSON.parse(text);
    if(append&&(doc.version!==2||doc.rig!==true))throw Error('Choose a rigged SVG or a .rig.mooncut file.');
    if(doc.version===1){
      const next=Template.demo(doc.scene);
      doc.media={};
      for(const m of doc.scene.media){
        const {data,id,type,name,to,...rest}=m;doc.media[id]=data;
        next.layers.push(Scene.layer(id,type,name,next.length,{...rest,asset:id,scale:m.size,to:to-1,hidden:doc.scene.hidden.includes(id)}));
      }
      doc.version=2;doc.scene=next;
    }
    const prepared=await prepareMovie(doc),{movie}=prepared;
    if(scene!==base||recording||drag)throw Error('Scene changed during import. Try again.');
    publishMedia(prepared);
    if(append){
      const actor=insertRig(movie.scenes[0].scene);
      AssetBrowser.remember(scene,[actor]);return;
    }
    Scenes.load(movie);
    if(doc.library)await AssetBrowser.restore(doc.library);
  }catch(e){toast(append&&e.message?e.message:'Couldn’t open this Mooncut project.')}
}
$('#project').onclick=e=>dropdown(e.currentTarget,[
  ['Rename project',()=>inputPopup('Rename project','Name',Scenes.name,Scenes.rename)],
  ['Scene length',()=>$('#duration').click()],['Save to workspace',WorkspacePicker.save],
  ['Download project',()=>save()],['Open project…',()=>$('#load').click()],
  ['Commands & shortcuts',()=>$('#help').click()]
],{heading:Scenes.name});
$('#export').onclick=e=>dropdown(e.currentTarget,[
  ['Video · WebM'+(Scenes.count>1?' · All '+Scenes.count+' scenes':''),exportVideo],
  ['Current frame · PNG',()=>{
    pause();
    const issue=Art.draw(canvas,scene,frame,assets);
    if(issue){toast('Couldn’t export this frame. '+issue.message);return}
    canvas.toBlob(blob=>download(blob,Scenes.name+'-'+frame+'.png'));
  }],
  ['Editable project',()=>save()],['Selected rig',()=>save(true)]
]);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    menu.hidden=true;
    if(!dialog.open){
      if($('#app').classList.contains('big'))Workspace.expand();
      else if($('#app').classList.contains('chat-open'))Workspace.history(false);
      else if(e.target===promptBox)promptBox.blur();
    }
  }
  if(drag||e.key===' '&&e.target.closest('header button,.label button,#menu button,#trackModes button,#region,#segmentTools button,#songEdit,#soundtrackRow button,#welcome button,#chat button,#quickCommands'))return;
  if(!dialog.open&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
    e.preventDefault();save();return;
  }
  if(dialog.open||e.target.matches('input:not([type=range]),textarea,select'))return;
  const key=e.key.toLowerCase();
  if(key==='a'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.repeat&&!$('#app').classList.contains('big')){
    e.preventDefault();$('#openAssets').click();return;
  }
  if(key==='t'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.repeat){e.preventDefault();$('#advanced').click();return}
  if(e.target.matches('input[type=range]')&&key!==' '&&key!=='f')return;
  if(e.metaKey||e.ctrlKey) {
    if(key==='g'){e.preventDefault();groupDialog()}
    if(key==='b'&&Workspace.timelineVisible){e.preventDefault();$('#cutSegment').click()}
    if(key==='z'){e.preventDefault();$(e.shiftKey?'#redo':'#undo').click()}
    return;
  }
  if(Workspace.timelineVisible&&e.altKey&&['arrowleft','arrowright'].includes(key)){
    e.preventDefault();editSelection('move',key==='arrowleft'?-1:1);return;
  }
  if(Workspace.timelineVisible&&(key==='s'||key==='delete'||key==='backspace')){
    e.preventDefault();
    if(!e.repeat)$(key==='s'?'#cutSegment':e.shiftKey?'#deleteLayer':'#deleteSegment')?.click();
    return;
  }
  const btn={' ':'play',arrowleft:'prev',arrowright:'next',home:'first',end:'last',f:'full'}[key];
  if(btn){e.preventDefault();$('#'+btn).click()}
});
refresh();intro();WorkspacePicker.resume();
