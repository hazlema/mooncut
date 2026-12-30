// A rigging session owns a single drawing, including its preview and history.
// Saving the SVG never commits a scene edit. Test turns are temporary
// until explicitly adopted as the starting angle.
function svgEditor(drawing,instance,file,backToAssets){
  const base=scene,{actorId,images,nodes}=drawing,original=drawing.draft;
  let draft=original,active=instance?.svg.part||Art.hit(draft,0,images,640,360)?.id||images.keys().next().value;
  const past=[],future=[],thumbs=new Map();
  let mode='move',gesture,contact,view=draft,zoom=1.25,cx=640,cy=360,savedAsset;
  const part=()=>Scene.get(draft,active);
  const tools={move:['move','Move'],joint:['pin','Place joint'],pin:['thumbtack','Pin'],parent:['link','Pick parent']};
  const hints={
    move:'Drag a piece to move it with its children. Drag empty space to pan.',
    joint:'Click or drag on the drawing to place the selected part’s hinge.',
    parent:'Click the piece that should carry the selected part.'
  };
  const button=(id,glyph,label)=>'<button id="'+id+'" title="'+label+'" aria-label="'+label+'">'+icon(glyph,16)+'</button>';
  const field=(key,label,hint,limit=120)=>'<label>'+label+'<input id="rig-'+key+'" maxlength="'+limit+'" placeholder="'+hint+'"></label>';
  const poseField=(id,label,name)=>'<label>'+label+'<input id="'+id+'" aria-label="'+name+'" type="number" step="any" required></label>';
  const body='<div class="svgLayout">'+
    '<div class="svgTree"><div><strong>Parts</strong></div><div id="svgParts"></div></div>'+
    '<div class="svgWork"><div class="svgToolbar"><div class="svgTools">'+
    Object.entries(tools).map(([k,[glyph,label]])=>'<button data-tool="'+k+'">'+icon(glyph,16)+label+'</button>').join('')+
    '</div><div class="group">'+button('svgLight','contrast','Switch canvas background')+
    button('svgUndo','undo','Undo rig edit (Ctrl Z)')+button('svgRedo','redo','Redo rig edit (Ctrl Shift Z)')+'</div></div>'+
    '<div class="svgMat"><canvas id="rigCanvas" width="1280" height="720" tabindex="0" aria-label="SVG drawing. Use arrow keys to nudge the part or joint."></canvas>'+
    '<div class="svgZoom">'+button('svgZoomOut','minus','Zoom out of drawing')+button('svgFit','fit','Fit drawing')+button('svgZoomIn','plus','Zoom in on drawing')+'</div></div>'+
    '<p id="svgHint" aria-live="polite"></p><div class="svgTarget" hidden>'+
    '<label>Attach<select id="svgPinTarget"></select></label><button id="cancelPin">Cancel pin</button></div>'+
    '<div class="svgTurn"><label>Test turn<input type="range" min="-180" max="180" value="0" id="testAngle">'+
    '<output id="testValue">0°</output></label>'+button('svgReset','replay','Reset test turn')+
    '<button class="outline" id="svgUseTurn" title="Make this turn the starting angle in the SVG">Set as start</button></div></div>'+
    '<div class="svgInspector"><label class="compactPart">Part<select id="rigPart"></select></label>'+
    field('name','Name','Part name',80)+'<label>Parent<select id="rigParent"></select></label>'+
    '<div class="svgPinLink" hidden><button class="outline" id="pinToParent"></button>'+
    '<label title="Follow the pin while keeping the same angle relative to the whole drawing."><input id="keepAngle" type="checkbox">Keep angle</label></div>'+
    '<div class="svgPose"><div><strong>Starting pose</strong><button id="svgFind" title="Center the view on this part">'+icon('fit',15)+'Find part</button></div>'+
    '<div class="poseValues" title="Offsets from the SVG artwork in the parent’s coordinates, and starting rotation in degrees">'+
    poseField('svgOffsetX','X offset','Starting X offset')+poseField('svgOffsetY','Y offset','Starting Y offset')+
    poseField('svgStartAngle','Angle °','Starting angle')+'</div>'+
    '<div class="group"><button id="svgResetPosition" class="outline" title="Return this piece to its original SVG position within its parent">Reset position</button>'+
    '<button id="svgResetAngle" title="Clear the starting turn on this piece">Reset angle</button></div></div>'+
    '<div class="svgHinge"><label title="Coordinates in the SVG viewBox">Pivot<span class="jointLimits">'+
    '<input type="number" step="any" id="svgPivotX" aria-label="Pivot X" placeholder="X">'+
    '<input type="number" step="any" id="svgPivotY" aria-label="Pivot Y" placeholder="Y"></span></label>'+
    '<div class="group"><button class="outline" id="centerPivot">Center pivot</button><button id="clearPivot">Clear pivot</button></div></div>'+
    field('joint','Joint','Wrist')+'<label>Limits °<span class="jointLimits">'+
    '<input type="number" step="any" id="lowTurn" aria-label="Minimum rotation" placeholder="Min">'+
    '<input type="number" step="any" id="highTurn" aria-label="Maximum rotation" placeholder="Max"></span></label>'+
    '<div class="svgTags">'+field('role','Role','Right hand')+field('actions','Actions','Wave, point')+
    field('baseType','Base type','Humanoid')+field('facing','Facing','Left')+'</div>'+
    '</div></div><p class="danger" role="alert" id="issue"></p>';
  const saveButton=['Save rig',()=>run(()=>{
    ready();
    const filename=SvgRig.save(SvgRig.write(drawing,draft));
    status.textContent='Downloaded '+filename+'. Drop it into any scene to use this rig.';
    status.classList.add('saved');
  })];
  const applyButton=[instance?'Apply to scene':'Add to scene',()=>run(async()=>{
    ready();
    if(scene!==base||recording||drag)throw Error('The scene changed. Save the rig as an SVG and open it in the updated scene.');
    if(!instance){
      if(!await SvgRig.use(drawing,draft))return;
    }else if(!same(draft,original)){
      const source='file'+(++serial);
      const next=SvgParts.update(scene,instance.svg.asset,original,draft,source);
      const xml=SvgRig.write(drawing,draft);
      files.set(source,xml);commit(next);selectLayer(next.layers.find(l=>l.svg?.asset===source&&l.svg.part===active).id);
    }
    backToAssets=null;dialog.close();
  })];
  const actions=[['Cancel',()=>dialog.close()],...(instance?[saveButton,applyButton]:[applyButton,saveButton])];
  popup('SVG rig',body,actions);
  const title=$('dialog h2'),name=document.createElement('span');
  name.textContent=file?.name||Scene.get(original,actorId).name+'.svg';
  title.insertAdjacentHTML('afterbegin',icon('rig',21));title.append(name);
  const status=document.createElement('span'),foot=$('dialog .foot');
  status.setAttribute('role','status');foot.prepend(status);
  const save=foot.querySelectorAll('button')[instance?1:2];
  save.id='saveSvgRig';save.insertAdjacentHTML('afterbegin',icon('export',16));
  const library=document.createElement('button');
  library.id='saveAssetRig';library.className='outline';library.title='Save to '+AssetBrowser.destination(backToAssets);
  library.setAttribute('aria-label','Save to Assets');
  library.innerHTML=icon('assets',16)+'<b>Save to Assets</b>';
  if(backToAssets){
    save.className='outline';library.className='accent';foot.append(library);
  }else foot.insertBefore(library,foot.querySelectorAll('button')[1]);
  library.onclick=async()=>{
    try{
      ready();issue.textContent='';library.disabled=true;
      const snapshot=draft;
      const result=await AssetBrowser.saveRig(SvgRig.write(drawing,draft),Scene.get(draft,actorId).name,backToAssets);
      if(!library.isConnected||!dialog.open||draft!==snapshot)return;
      status.textContent=result.note;
      status.classList.add('saved');
      if(backToAssets){
        savedAsset={id:result.id,note:status.textContent};
        dialog.close();
      }
    }catch(error){issue.textContent=error.message}
    finally{library.disabled=false}
  };
  if(file){
    const flat=action($('.svgTree>div:first-child'),'Add as image',()=>{
      backToAssets=null;dialog.close();importFiles([file],false,true);
    },'');
    flat.title='Add the original SVG as a single image';
  }
  const canvas=$('#rigCanvas'),ctx=canvas.getContext('2d'),angle=$('#testAngle'),issue=$('#issue');
  const coords=[$('#svgPivotX'),$('#svgPivotY')];
  const offsets=[$('#svgOffsetX'),$('#svgOffsetY')],startAngle=$('#svgStartAngle');
  function ready(){
    if(contact)throw Error('Choose the piece to attach or cancel the pin before saving.');
    flush();
  }
  function displayNumber(el,n){
    const value=n==null?'':String(+n.toFixed(6));
    if(el.value!==value)el.value=value;
    if(el.defaultValue!==value)el.defaultValue=value;
  }
  function showPlacement(s=draft,editingPivot=false){
    const l=Scene.get(s,active),xy=l.pivot&&drawing.space.toSvg(SvgParts.hinge(s,l));
    // Leave the second empty field alone when focus passes from X to Y.
    if(editingPivot)for(const el of coords)el.defaultValue=el.value;
    else coords.forEach((el,i)=>displayNumber(el,xy?.[i]));
    const offset=drawing.space.toSvg(SvgParts.offset(s,l,nodes),true);
    offsets.forEach((el,i)=>displayNumber(el,offset[i]));
    displayNumber(startAngle,l.startAngle||0);
  }
  function markPivot(row,l){
    const pin=row.querySelector('span+svg');
    if(l.pivot&&!pin)row.insertAdjacentHTML('beforeend',icon(l.pin?'thumbtack':'pin',14));
    row.classList.toggle('pinned',!!l.pin);
    if(l.pin)row.title=l.name+' · Pinned to '+Scene.get(draft,l.parent).name+(l.pin.keepAngle?' · Keeps angle':'');
    if(!l.pivot)pin?.remove();
  }
  async function run(fn){
    try{issue.textContent='';await fn()}catch(error){issue.textContent=error.message}
  }
  function resetStatus(){
    status.classList.remove('saved');
    status.textContent=backToAssets?'Save a reusable copy to '+AssetBrowser.destination(true)+'.':
      instance?'Save the SVG for reuse or apply changes to this copy.':'Save the rig as an SVG to reuse it in any scene.';
  }
  function setMode(value){
    const canPin=Rig.ancestors(draft,part()).length+1<draft.layers.length;
    mode=value==='pin'&&!canPin?'move':value;contact=null;
    for(const el of dialog.querySelectorAll('button[data-tool]')){
      el.setAttribute('aria-pressed',el.dataset.tool===mode);
      el.disabled=el.dataset.tool==='parent'&&active===actorId||el.dataset.tool==='pin'&&!canPin;
    }
    canvas.dataset.tool=mode;updateTool();
  }
  function updateTool(){
    const l=part(),hint=$('#svgHint');
    hint.textContent=mode==='pin'?(contact?'Choose a piece to attach to '+l.name+'. Its pivot will snap to the pin.':
      'Click a point on '+l.name+', then choose the piece it should carry.'):
      mode==='move'&&l.pin?'Drag to test a turn. Alt-drag to move the piece and its pin.':hints[mode];
    $('.svgTarget').hidden=!contact;$('.svgTurn').hidden=!!contact;
    angle.disabled=mode==='pin';
    $('#rigParent').disabled=!l.parent||!!contact;
    for(const field of dialog.querySelectorAll('.svgInspector input,.svgInspector button'))field.disabled=!!contact;
    $('#clearPivot').disabled=!!contact||!l.pivot||!!l.pin;
    const excluded=new Set([active,...Rig.ancestors(draft,l).map(p=>p.id)]);
    if(contact){
      const select=$('#svgPinTarget');
      select.replaceChildren(new Option('Choose a piece…',''));
      for(const p of Rig.tree(draft))if(!excluded.has(p.id))select.add(new Option(p.name,p.id));
    }
    for(const row of $('#svgParts').children)row.disabled=!!contact&&excluded.has(row.dataset.svgPart);
    historyButtons();
  }
  function pinControls(){
    const l=part(),link=$('#pinToParent'),keep=$('#keepAngle');
    link.parentElement.hidden=!l.pivot||!l.parent;
    link.innerHTML=icon('thumbtack',15)+(l.pin?'Unpin':'Pin to parent');
    link.title=l.pin?'Release this part from its parent and keep the pivot':'Hold this pivot in place on its current parent';
    keep.parentElement.hidden=!l.pin;keep.checked=!!l.pin?.keepAngle;
    $('#clearPivot').title=l.pin?'Unpin this part to remove its pivot':'';
  }
  function list(){
    const layers=Rig.tree(draft),partList=$('#svgParts'),oldTop=partList.scrollTop;
    partList.replaceChildren();
    const option=l=>'<option value="'+l.id+'">'+('&nbsp;'.repeat(Rig.ancestors(draft,l).length*2))+esc(l.name)+'</option>';
    $('#rigPart').innerHTML=layers.map(option).join('');$('#rigPart').value=active;
    const branch=new Set(Rig.branch(draft,part()));
    const parents=layers.filter(l=>!branch.has(l)),select=$('#rigParent');
    select.innerHTML=parents.length?parents.map(option).join(''):'<option>Whole drawing</option>';
    select.disabled=!parents.length;
    if(part().parent)select.value=part().parent;
    for(const l of layers){
      const row=document.createElement('button'),text=document.createElement('span');
      row.dataset.svgPart=l.id;row.title=l.name;row.setAttribute('aria-pressed',l.id===active);
      row.style.setProperty('--indent',Math.min(7,Rig.ancestors(draft,l).length));
      text.textContent=l.name;
      if(l.type==='folder')row.innerHTML=icon('folder',18);
      else{
        if(!thumbs.has(l.id)){
          const thumb=document.createElement('canvas');thumb.width=thumb.height=68;
          Art.thumbnail(thumb,draft,l,images);thumbs.set(l.id,thumb);
        }
        row.append(thumbs.get(l.id));
      }
      row.append(text);
      markPivot(row,l);
      row.onclick=()=>run(()=>{choose(l.id);canvas.focus({preventScroll:true})});partList.append(row);
    }
    partList.scrollTop=oldTop;
    const row=partList.querySelector('[aria-pressed=true]');
    if(row.offsetTop<oldTop||row.offsetTop+row.offsetHeight>oldTop+partList.clientHeight)
      partList.scrollTop=row.offsetTop-partList.clientHeight/2;
  }
  function load(){
    const l=part();
    for(const k of ['name',...Object.keys(SvgParts.labels)])$('#rig-'+k).value=l[k]||'';
    $('#lowTurn').value=l.limits?.[0]??'';$('#highTurn').value=l.limits?.[1]??'';
    showPlacement();angle.value=0;
    if(active===actorId&&mode==='parent')mode='move';
    list();setMode(mode);pinControls();preview();
  }
  function historyButtons(){
    $('#svgUndo').disabled=!past.length&&!contact;$('#svgRedo').disabled=!future.length||!!contact;
  }
  function change(next,fieldsOnly=false){
    if(same(draft,next))return;
    past.push({draft,active});if(past.length>60)past.shift();
    future.length=0;draft=next;resetStatus();
    if(!fieldsOnly){load();return}
    // A blur can precede a click on a different row or the other limit.
    // Preserve those controls and the user's text selection until it lands.
    const row=$('#svgParts [aria-pressed=true]');
    row.title=row.querySelector('span').textContent=part().name;
    markPivot(row,part());
    $('#rigPart option[value="'+active+'"]').textContent=part().name;
    pinControls();updateTool();preview();
  }
  function history(from,to){
    if(contact){setMode('move');preview();return}
    if(!from.length)return;
    to.push({draft,active});({draft,active}=from.pop());resetStatus();load();
  }
  function flush(){
    const name=$('#rig-name').value.trim(),low=$('#lowTurn'),high=$('#highTurn');
    if(!name)throw Error('Give this part a name.');
    if([...offsets,startAngle].some(el=>!el.validity.valid))throw Error('Enter numbers for the starting offsets and angle.');
    if(coords.some(el=>!el.validity.valid))throw Error('Use numbers for the pivot coordinates.');
    if(part().pin&&coords.some(el=>!el.value)){
      showPlacement();
      throw Error('Enter both coordinates or unpin this part to remove its pivot.');
    }
    if(!low.validity.valid||!high.validity.valid)throw Error('Enter two rotation limits in degrees.');
    const limits=low.value||high.value?[low.value===''?-7200:+low.value,high.value===''?7200:+high.value]:null;
    if(limits&&limits[0]>limits[1])throw Error('The minimum rotation must be at or below the maximum.');
    // Only convert the edited values. Untouched coordinates retain their
    // precision through further adjustments and repeated saves.
    const changed=el=>el.value!==el.defaultValue,edit={};
    if(offsets.some(changed)){
      const xy=drawing.space.toSvg(SvgParts.offset(draft,part(),nodes),true);
      offsets.forEach((el,i)=>{if(changed(el))xy[i]=+el.value});
      edit.offset=drawing.space.fromSvg(xy,true);
    }
    if(changed(startAngle))edit.angle=+startAngle.value;
    if(coords.some(changed)){
      const xy=drawing.space.toSvg(SvgParts.hinge(draft,part()));
      coords.forEach((el,i)=>{if(changed(el)&&el.value)xy[i]=+el.value});
      edit.pivot=coords.every(el=>!el.value)?null:drawing.space.fromSvg(xy);
    }
    if(part().pin&&part().pin.keepAngle!==$('#keepAngle').checked)edit.keepAngle=$('#keepAngle').checked;
    const adjusted=Object.keys(edit).length>0;
    const next=adjusted?SvgParts.place(draft,active,{nodes,...edit}):structuredClone(draft),l=Scene.get(next,active);
    l.name=name;
    for(const k of Object.keys(SvgParts.labels)){
      const value=$('#rig-'+k).value.trim();
      if(value)l[k]=value;else delete l[k];
    }
    if(limits)l.limits=limits;else delete l.limits;
    if(edit.angle!=null||edit.offset||edit.pivot!==undefined)angle.value=0;
    change(SvgParts.rest(next),true);
    if(adjusted)showPlacement(draft,edit.pivot!==undefined);
  }
  function choose(id){
    try{flush()}catch(error){$('#rigPart').value=active;throw error}
    if(contact){
      $('#rigPart').value=active;
      const target=Scene.get(draft,id);
      if(!target)throw Error('Click another piece or choose it from the Attach list.');
      // A click near a hinge uses its exact position, even at low zoom.
      const hinge=target.pivot&&SvgParts.hinge(draft,target);
      const nearby=hinge&&Math.hypot(hinge[0]-contact[0],hinge[1]-contact[1])*zoom*canvas.clientWidth/1280<8;
      const next=SvgParts.pin(draft,active,id,nearby?hinge:contact);
      setMode('move');
      if(same(next,draft))preview();else change(next);
      status.classList.remove('saved');
      status.textContent=target.name+' pinned to '+part().name+'. Use Test turn to check the connection.';
      return;
    }
    active=id;load();
  }
  function parentTo(id){
    try{flush()}catch(error){$('#rigParent').value=part().parent;throw error}
    if(!id||Rig.branch(draft,part()).some(p=>p.id===id))throw Error('Choose a parent outside the selected part and its children.');
    change(SvgParts.reparent(draft,active,id));setMode('move');
  }
  const minZoom=.05;
  function zoomAt(factor,x=cx,y=cy){
    const next=clamp(zoom*factor,minZoom,8);
    cx=x+(cx-x)*zoom/next;cy=y+(cy-y)*zoom/next;zoom=next;
    preview();
  }
  function bounds(s,selected,basis){
    const pieces=selected?selected.crop?[selected]:Rig.branch(s,selected):s.layers;
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const p of pieces)if(p.crop){
      const m=Rig.matrix(Scene.pose(s,p,0)),[,,w,h]=p.crop;
      for(const dx of [-w/2,w/2])for(const dy of [-h/2,h/2]){
        const corner=Rig.point(m,dx,dy),[x,y]=basis?Rig.point(basis,...corner):corner;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
    }
    if(left!==Infinity)return {left,right,top,bottom};
  }
  function fit(selected=false){
    const box=bounds(view,selected?Scene.get(view,active):null);
    if(!box)return;
    const {left,right,top,bottom}=box;
    cx=(left+right)/2;cy=(top+bottom)/2;
    zoom=clamp(Math.min(1100/(right-left),600/(bottom-top)),minZoom,selected?4:8);preview();
  }
  function preview(temp=draft){
    const l=Scene.get(temp,active);
    const turn=clamp(+angle.value,...(l.limits||[-180,180]));
    if(turn){
      temp={...temp,layers:temp.layers.map(p=>p===l?{...p,rotation:turn}:p)};
    }
    view=temp;
    $('#testValue').textContent=turn+'°';$('#svgReset').disabled=!+angle.value;
    $('#svgUseTurn').disabled=mode==='pin'||!+angle.value;
    $('#svgZoomIn').disabled=zoom>=8;$('#svgZoomOut').disabled=zoom<=minZoom;
    ctx.save();ctx.setTransform(zoom,0,0,zoom,640-cx*zoom,360-cy*zoom);
    Art.draw(canvas,temp,0,images,true);
    const pose=p=>Scene.pose(temp,Scene.get(temp,p.id),0);
    const joint=p=>Rig.point(Rig.matrix(pose(p)),...(p.pivot||[0,0]));
    const line=(a,b,color,width)=>{
      ctx.strokeStyle=color;ctx.lineWidth=width/zoom;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
    };
    const dot=([x,y],r,color)=>{
      ctx.beginPath();ctx.arc(x,y,r/zoom,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      ctx.lineWidth=3/zoom;ctx.strokeStyle='#20192f';ctx.stroke();
    };
    // Outline the selected object once, even for a folder of many paths.
    const origin=Rig.matrix(pose(l)),box=bounds(temp,Scene.get(temp,active),Rig.inverse(origin));
    if(box){
      const {left,right,top,bottom}=box;
      ctx.save();ctx.translate(origin[0],origin[1]);ctx.rotate(origin[2]*Math.PI/180);
      for(const [color,width] of [['#211932a6',5],['#cebaff',2]]){
        ctx.strokeStyle=color;ctx.lineWidth=width/zoom;ctx.strokeRect(left-4,top-4,right-left+8,bottom-top+8);
      }
      ctx.restore();
    }
    const [x,y]=joint(l);
    const link=to=>{
      ctx.setLineDash([10/zoom,8/zoom]);line([x,y],to,'#211832bb',7);line([x,y],to,'#86f5d9',3);ctx.setLineDash([]);
    };
    const parent=Scene.get(temp,l.parent);
    if(parent?.pivot)link(joint(parent));
    for(const p of temp.layers)if(p.pin&&p.parent===active)link(joint(p));
    if(contact)link(contact);
    for(const p of temp.layers)if(p.pivot&&p.id!==active){
      dot(joint(p),p.pin?11:8,p.pin?'#86f5d9':'#ffdc8e');
    }
    for(const [color,width] of [['#241931',8],[l.pin?'#86f5d9':l.pivot?'#ffdb82':'#eee7ff',4]]){
      ctx.strokeStyle=color;ctx.lineWidth=width/zoom;ctx.beginPath();ctx.arc(x,y,16/zoom,0,Math.PI*2);ctx.stroke();
      line([x-25/zoom,y],[x+25/zoom,y],color,width);line([x,y-25/zoom],[x,y+25/zoom],color,width);
    }
    if(contact){
      dot(contact,17,'#86f5d9');dot(contact,6,'#20192f');
    }
    ctx.restore();
  }
  function position(e){
    const r=canvas.getBoundingClientRect();
    return [cx+((e.clientX-r.x)*1280/r.width-640)/zoom,cy+((e.clientY-r.y)*720/r.height-360)/zoom];
  }
  function dragTo(e){
    if(!gesture||e.pointerId!==gesture.pointer)return;
    const [x,y]=position(e),l=part();
    if(gesture.pan){
      cx+=gesture.x-x;cy+=gesture.y-y;preview();return;
    }else if(gesture.turn){
      const delta=Rig.turnDelta(SvgParts.hinge(draft,l),[gesture.x,gesture.y],[x,y]);
      angle.value=Math.round(clamp(gesture.angle+delta,...(l.limits||[-180,180])));
      preview();return;
    }else if(gesture.joint){
      const pivot=gesture.grab?[gesture.grab[0]+Math.round(x-gesture.x),gesture.grab[1]+Math.round(y-gesture.y)]:[x,y];
      gesture.next=SvgParts.place(draft,active,{pivot,snap:!gesture.grab});
    }else gesture.next=SvgParts.move(draft,active,Math.round(x-gesture.x),Math.round(y-gesture.y));
    showPlacement(gesture.next);preview(gesture.next);
  }
  canvas.onpointerdown=e=>run(()=>{
    if(gesture||e.button>1)return;
    flush();
    const [x,y]=position(e),l=part();
    const center=SvgParts.hinge(draft,l);
    const pivot=l.pivot&&Math.hypot(x-center[0],y-center[1])<20/zoom;
    if(mode==='pin'&&e.button===0){
      if(!contact){contact=[x,y];updateTool();preview()}
      else{
        const excluded=new Set([l,...Rig.ancestors(draft,l)]);
        choose(Art.hit(draft,0,images,x,y,p=>!excluded.has(p))?.id);
      }
      return;
    }
    const movePin=mode==='move'&&l.pin&&e.altKey&&pivot;
    const hit=movePin?l:Art.hit(view,0,images,x,y);
    if(e.button===1||mode==='move'&&!pivot&&!hit){
      gesture={pointer:e.pointerId,x,y,pan:true};canvas.setPointerCapture(e.pointerId);return;
    }
    if(mode==='parent'){parentTo(hit?.id);return}
    const joint=mode==='joint'||pivot&&!movePin;
    if(!joint){
      if(!hit)return;
      if(hit.id!==active&&(l.type!=='folder'||!l.parent||!Rig.branch(draft,l).some(p=>p.id===hit.id)))choose(hit.id);
      if(part().pin&&!e.altKey){
        gesture={pointer:e.pointerId,x,y,turn:true,angle:clamp(+angle.value,...(part().limits||[-180,180]))};
        canvas.setPointerCapture(e.pointerId);return;
      }
    }
    angle.value=0;
    gesture={pointer:e.pointerId,x,y,joint,grab:mode==='move'&&pivot&&center};
    canvas.setPointerCapture(e.pointerId);dragTo(e);
  });
  canvas.onpointermove=e=>{if(gesture)run(()=>dragTo(e))};
  function cancelDrag(){
    if(gesture.turn)angle.value=gesture.angle;
    gesture=null;showPlacement();preview();
  }
  canvas.onpointercancel=()=>{if(gesture)cancelDrag()};
  canvas.onlostpointercapture=()=>run(()=>{
    const next=gesture?.next;gesture=null;
    if(next)change(next);
  });
  for(const el of dialog.querySelectorAll('button[data-tool]'))el.onclick=()=>run(()=>{flush();angle.value=0;setMode(el.dataset.tool);preview()});
  for(const input of dialog.querySelectorAll('.svgInspector input'))input.onchange=()=>run(flush);
  $('#rigPart').onchange=e=>run(()=>choose(e.target.value));
  $('#svgPinTarget').onchange=e=>run(()=>choose(e.target.value));
  $('#cancelPin').onclick=()=>run(()=>{setMode('move');preview()});
  $('#pinToParent').onclick=()=>run(()=>{
    ready();
    const l=part(),at=SvgParts.hinge(draft,l);
    const next=l.pin?SvgParts.unpin(draft,active):SvgParts.pin(draft,l.parent,active,at);
    setMode('move');change(next);
  });
  $('#rigParent').onchange=e=>run(()=>parentTo(e.target.value));
  $('#centerPivot').onclick=()=>run(()=>{
    flush();const {x,y}=Scene.pose(draft,part(),0);
    change(SvgParts.place(draft,active,{pivot:[x,y]}));
  });
  $('#clearPivot').onclick=()=>run(()=>{flush();change(SvgParts.place(draft,active,{pivot:null}))});
  $('#svgLight').onclick=()=>$('.svgMat').classList.toggle('light');
  $('#svgFit').onclick=()=>fit();
  $('#svgFind').onclick=()=>fit(true);
  $('#svgZoomIn').onclick=()=>zoomAt(1.25);
  $('#svgZoomOut').onclick=()=>zoomAt(.8);
  canvas.onwheel=e=>{
    e.preventDefault();
    if(!gesture)zoomAt(e.deltaY<0?1.12:1/1.12,...position(e));
  };
  $('#svgUndo').onclick=()=>run(()=>history(past,future));
  $('#svgRedo').onclick=()=>run(()=>history(future,past));
  angle.oninput=()=>preview();
  $('#svgReset').onclick=()=>{angle.value=0;preview()};
  function setStart(edit,reframe=false){
    const next=SvgParts.place(draft,active,{nodes,...edit});
    angle.value=0;setMode('move');
    if(same(next,draft))preview();else change(next);
    if(reframe)fit();
  }
  $('#svgResetPosition').onclick=()=>run(()=>{
    for(const el of offsets)el.value=el.defaultValue;
    ready();setStart({offset:[0,0]},true);
  });
  $('#svgResetAngle').onclick=()=>run(()=>{
    startAngle.value=startAngle.defaultValue;
    ready();setStart({angle:0},true);
  });
  $('#svgUseTurn').onclick=()=>run(()=>{
    ready();
    const l=part(),limits=l.limits||[-180,180];
    const turn=clamp(+angle.value,...limits)-clamp(0,...limits);
    setStart({angle:(l.startAngle||0)+turn});
  });
  function keydown(e){
    const key=e.key.toLowerCase();
    if(e.key==='Escape'&&gesture){e.preventDefault();cancelDrag();return}
    if(e.key==='Escape'&&mode==='pin'){e.preventDefault();$('#cancelPin').click();return}
    if(e.ctrlKey||e.metaKey){
      if(key==='s'){e.preventDefault();save.click()}
      if(key==='z'&&!e.target.matches('input')){e.preventDefault();$(e.shiftKey?'#svgRedo':'#svgUndo').click()}
    }
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(e.target===canvas&&delta){
      e.preventDefault();const [x,y]=delta.map(v=>v*(e.shiftKey?10:1));
      run(()=>{
        if(mode==='joint'){
          const [u,v]=SvgParts.hinge(draft,part());
          change(SvgParts.place(draft,active,{pivot:[u+x,v+y]}));
        }
        else if(mode==='move'&&active!==actorId)change(SvgParts.move(draft,active,x,y));
      });
    }
  }
  dialog.addEventListener('keydown',keydown);
  dialog.addEventListener('close',()=>{
    dialog.removeEventListener('keydown',keydown);
    if(!dialog.open&&dialog.contains(canvas)){
      dialog.replaceChildren();
      if(backToAssets)backToAssets(savedAsset);
    }
  },{once:true});
  resetStatus();load();
  if(draft.layers.some(l=>l.startAngle||nodes.get(l.id).x!==l.x||nodes.get(l.id).y!==l.y))fit();
}
