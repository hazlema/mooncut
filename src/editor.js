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
function dropdown(target,items,{heading,at,focus=false}={}) {
  if(!at&&!menu.hidden&&menu.anchor===target){menu.hidden=true;return}
  menu.anchor=at?null:target;
  menu.replaceChildren();
  if(heading){
    const title=document.createElement('div');
    title.className='menuHeading';title.textContent=heading;title.title=heading;menu.append(title);
  }
  for(const item of items) {
    if(typeof item==='string'){
      const section=document.createElement('div');
      section.className='menuSection';section.textContent=item;menu.append(section);
      continue;
    }
    const [label,fn,glyph,shortcut]=item;
    const b=document.createElement('button');b.textContent=label;
    if(shortcut){
      b.dataset.shortcut='Ctrl+'+shortcut;
      b.setAttribute('aria-keyshortcuts','Control+'+shortcut+' Meta+'+shortcut);
    }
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
  if(heading||focus)menu.querySelector('button:enabled')?.focus({preventScroll:true});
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
      const k=channel.value,points=structuredClone(target.keys[k]||[]);
      if(!points.length&&keyFrame>l.from)points.push([l.from,target[k]]);
      Scene.putKey(points,keyFrame,+value.value);saveKeys(points);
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
$('#help').onclick=()=>popup('Commands & shortcuts',$('#helpTemplate').innerHTML,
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
const audioFile=file=>/^audio|\.(wav|mp3|m4a|ogg|aac|flac)$/i.test(file.type+' '+file.name);
// Ask once for a mixed drop, before registering any of its media.
async function filePlacement(list,at,flat){
  if(list.some(audioFile))return Workspace.choosePlacement(at,list.length===1?'this audio clip':'audio and actors in this import');
  if(!flat)for(const file of list){
    if(!SvgRig.isSvg(file))continue;
    try{
      if(SvgRig.hasMouth(SvgRig.parse(await file.text())))return Workspace.choosePlacement(at,'actors in this import');
    }catch{} // The importer reports invalid drawings alongside the other files.
  }
  return at;
}
async function readFiles(list,slideshow,flat) {
  if(!list.length||recording)return;
  if(!slideshow&&!flat&&list.length===1&&SvgRig.isSvg(list[0]))return SvgRig.open(list[0]);
  pause();const base=scene;
  const at=frame&&!slideshow?await filePlacement(list,frame,flat):frame;
  if(at===null)return;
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
      const type=audioFile(file)?'audio':'image';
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
  ['Blank video',()=>fresh(Scene.blank()),'plus'],
  ['Photo slideshow…',()=>$('#photos').click(),'imagePlus'],
  ['Open project…',()=>$('#load').click(),'folder'],
  'Examples',
  ['Pip and the Spotlight',()=>openExample('Pip-and-the-Spotlight'),'spotlight'],
  ['Pip starter scene',()=>openExample('Pip-starter'),'pencil'],
  ['Northern Lights',()=>openExample('Northern-Lights'),'landscape'],
  ['Three Scenes',()=>openExample('Three-Scenes'),'scenes'],
  ['Postcard',()=>openExample('Postcard'),'image'],
  ['Shooting Star',()=>openExample('Shooting-Star'),'spark'],
  ['Fireside break · 15 s demo',openFireside,'flame'],
  ['Bear & Moon demo',()=>fresh(Template.demo(),90),'moon'],
  ['Wave goodbye · rig demo',openFlyby,'rig'],
  ['Talking Bear · voice demo',openTalkDemo,'talk']
],{focus:true});
$('#add').onclick=$('#attach').onclick=e=>dropdown(e.currentTarget,[
  ['Import images, sound or backgrounds…',()=>$('#file').click(),'import'],
  ['Actors…',()=>AssetBrowser.actors(),'talk'],['Backgrounds…',()=>AssetBrowser.backgrounds(),'landscape'],
  ['Import SVG rig…',()=>$('#svgRig').click()],['Import SVG as image…',()=>$('#svgImage').click()],
  ['Import saved rig…',()=>$('#savedRig').click()],['Add text',()=>addLayer('text')],
  ...Scene.shapes.map(type=>['Add '+type,()=>addLayer(type)])]);
for(const el of [$('#file'),$('#photos'),$('#svgImage')])el.onchange=()=>{importFiles([...el.files],el.id==='photos',el.id==='svgImage');el.value=''};
for(const el of [$('#svgRig'),$('#editSvg')])el.onchange=()=>{SvgRig.open(el.files[0],el.id==='editSvg'?'edit':'auto');el.value=''};
document.addEventListener('dragover',e=>{
  e.preventDefault();
  if($('dialog[open]')||MotionDesigner.active)return;
  $('#drop').textContent=e.dataTransfer.items[0]?.type==='image/svg+xml'?'Drop an SVG to rig it or add a saved rig':'Drop images, SVGs, audio or .glsl backgrounds here';
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')});
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('dragging');if(!$('dialog[open]')&&!MotionDesigner.active)importFiles([...e.dataTransfer.files])});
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
function exportProject(rigOnly=false) {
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
async function openExample(name){
  const project=exampleProjects[name],media={};
  for(const [id,index] of Object.entries(project.media))media[id]=exampleMedia[index];
  const file=new File([JSON.stringify({...project,media})],name+'.mooncut');
  if(!await openProject(file))return;
  // Show the saved pose but play the example from its first frame.
  cover=true;
  if(name==='Pip-starter')Workspace.report('Pip is ready. What should the spotlight do?');
  if(name==='Three-Scenes')Workspace.report('Press F6 to play all three scenes.');
  return true;
}
function openFireside(){return openExample('Fireside-break')}
async function openTalkDemo(){
  if(!await openExample('Talking-Bear'))return;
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
  if(doc.version===1){
    const next=Template.demo(doc.scene);
    doc.media={};
    for(const m of doc.scene.media){
      const {data,id,type,name,to,...rest}=m;doc.media[id]=data;
      next.layers.push(Scene.layer(id,type,name,next.length,{...rest,asset:id,scale:m.size,to:to-1,hidden:doc.scene.hidden.includes(id)}));
    }
    doc.version=2;doc.scene=next;
  }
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
    const prepared=await prepareMovie(doc),{movie}=prepared;
    if(scene!==base||recording||drag)throw Error('Scene changed during import. Try again.');
    publishMedia(prepared);
    if(append){
      const actor=insertRig(movie.scenes[0].scene);
      AssetBrowser.remember(scene,[actor]);return;
    }
    Scenes.load(movie);
    if(doc.library)await AssetBrowser.restore(doc.library);
    return true;
  }catch(e){toast(append&&e.message?e.message:'Couldn’t open this MoonCut project.')}
}
function showAbout(){
  popup('MoonCut','<div class="about"></div>',[['Done',()=>dialog.close()]]);
  dialog.querySelector('h2').innerHTML=$('header .brand').innerHTML;
  const scene=new DOMParser().parseFromString(aboutCow,'image/svg+xml').documentElement;
  mountAbout(dialog,document.importNode(scene,true),mooncutVersion,{desktop:window.mooncutDesktop});
}
$('header .brand').onclick=showAbout;
$('#project').onclick=e=>dropdown(e.currentTarget,[
  ['Rename project',()=>inputPopup('Rename project','Name',Scenes.name,Scenes.rename)],
  ['Scene length',()=>$('#duration').click()],['Workspace projects…',WorkspacePicker.browse],
  ['Save to workspace',WorkspacePicker.save,null,'S'],['Save as…',WorkspacePicker.saveAs],
  ['Open project…',()=>$('#load').click()],
  ['2.5D stage preview',openStagePreview,'prop'],
  ['Commands & shortcuts',()=>$('#help').click()],
  ['About MoonCut',showAbout],
  [Updates.label(),Updates.open]
],{heading:Scenes.name});
$('#export').onclick=e=>dropdown(e.currentTarget,[
  ['Video · WebM'+(Scenes.count>1?' · All '+Scenes.count+' scenes':''),exportVideo],
  ['Current frame · PNG',()=>{
    pause();
    const issue=Art.draw(canvas,scene,frame,assets);
    if(issue){toast('Couldn’t export this frame. '+issue.message);return}
    canvas.toBlob(blob=>download(blob,Scenes.name+'-'+frame+'.png'));
  }],
  ['Project Export',()=>exportProject()],['Selected rig',()=>exportProject(true)]
],{focus:e.detail===0});
function projectShortcut(e){
  if(e.altKey||e.shiftKey)return;
  const key=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey)return key==='s'?'save':key==='p'?'export':undefined;
  if(key==='f5')return 'playScene';
  if(key==='f6')return 'playAll';
}
function runProjectShortcut(action,grid){
  Mentions.close();menu.hidden=true;
  if(action==='save')return WorkspacePicker.save(grid);
  const button=$('#'+action);
  if(button.disabled)return;
  if(grid){
    if(action==='playAll')return $('#previewMovie').click();
    dialog.close();
  }
  if(action==='export'&&$('#app').classList.contains('big'))Workspace.expand();
  button.click();
}
// Reserve these browser keys even while a modal or drag blocks the action.
// Scenes and the SVG editor handle their own keys inside the dialog.
document.addEventListener('keydown',e=>{
  const action=projectShortcut(e);
  if(!action)return;
  e.preventDefault();
  // Focus can linger inside a closed dialog until the next paint.
  if($('dialog[open]')||e.target.closest?.('#commandPanel:not([hidden])'))return;
  e.stopPropagation();
  if(e.repeat||e.isComposing||drag||recording)return;
  runProjectShortcut(action);
},true);
document.addEventListener('keydown',e=>{
  if(MotionDesigner.active&&!dialog.open){
    if(e.key==='Escape'){if(!drag)MotionDesigner.exit();return}
    if(!e.target.matches('input,select')&&['Delete','Backspace'].includes(e.key)){
      e.preventDefault();if(!drag&&!e.repeat)MotionDesigner.remove();return;
    }
    if(['s','g','b','a'].includes(e.key.toLowerCase())||e.altKey)return;
  }
  if(e.key==='Escape'){
    menu.hidden=true;
    if(!dialog.open){
      if($('#app').classList.contains('big'))Workspace.expand();
      else if($('#app').classList.contains('chat-open'))Workspace.history(false);
      else if(e.target===promptBox)promptBox.blur();
    }
  }
  if(drag||e.key===' '&&e.target.closest('header button,.label button,#menu button,#trackModes button,#region,#segmentTools button,#songEdit,#soundtrackRow button,#welcome button,#chat button,#quickCommands'))return;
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
refresh();intro();WorkspacePicker.resume();Updates.start();
