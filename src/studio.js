// Folders and rigs share the same parent links. Dialogs edit a draft and
// commit once, including when several joints were adjusted before Apply.
function placeInside(id,parent){
  if(parent)folded.delete(parent);
  perform([{id,parent,at:frame}]);
}
function optionsFor(layers,id){
  return layers.map(l=>'<option value="'+l.id+'"'+(id===l.id?' selected':'')+'>'+
    esc(l.name)+(l.role&&l.role!==l.name?' · '+esc(l.role):'')+'</option>').join('');
}
const visuals=()=>Rig.tree(scene).filter(Rig.visual);
function groupDialog(id=focusLayer){
  const available=visuals();
  if(!available.length){toast('Add an image, text or shape to group first.');return}
  const ids=picked.size?picked:new Set([id]);
  const list=available.map(l=>'<label style="padding-left:'+Math.min(5,Rig.ancestors(scene,l).length)*13+'px"><input type="checkbox" value="'+l.id+'"'+
    (ids.has(l.id)?' checked':'')+(Rig.locked(scene,l)?' disabled':'')+'>'+esc(l.name)+'</label>').join('');
  popup('Group layers','<label>Folder name<input type="text" id="folderName" maxlength="80" value="Group"></label>'+
    '<p>Choose the layers to move together. A parent includes its children.</p><div id="folderList">'+list+'</div><p class="danger" id="issue"></p>',[
    ['Cancel',()=>dialog.close()],['Group',()=>{
      try{
        const chosen=[...dialog.querySelectorAll('input:checked:not(:disabled)')].map(x=>Scene.get(scene,x.value));
        const parts=chosen.filter(l=>!Rig.ancestors(scene,l).some(p=>chosen.includes(p)));
        if(!parts.length)throw Error('Choose at least one unlocked layer.');
        const folder=Scene.uid(scene,'folder'),parent=parts[0].parent??null;
        const center=k=>parts.reduce((n,l)=>n+Scene.pose(scene,l,frame)[k],0)/parts.length;
        const op={id:folder,add:'folder',set:{name:$('#folderName').value.trim(),x:center('x'),y:center('y')}};
        if(parent&&parts.every(l=>l.parent===parent))Object.assign(op,{parent,at:frame});
        op.order={above:parts[0].id};
        const next=Scene.apply(scene,[op,...parts.map(l=>({id:l.id,parent:folder,at:frame}))]);
        folded.delete(folder);commit(next);selectLayer(folder);dialog.close();
      }catch(error){$('#issue').textContent=error.message}
    }]
  ]);
  $('#folderName').select();
}
function rigDialog(id=focusLayer){
  const selected=Scene.get(scene,id);
  if(selected?.svg)return SvgRig.edit(selected);
  const layers=visuals().filter(l=>!l.svg&&!Rig.locked(scene,l));
  if(!layers.length&&scene.layers.some(l=>l.svg))return SvgRig.edit(scene.layers.find(l=>l.svg&&!l.parent)||scene.layers.find(l=>l.svg));
  if(!layers.length){toast('Add or unlock a visual layer first.');return}
  let draft=scene,active=layers.find(l=>l.id===id)?.id||layers[0].id;
  const input=(key,label,hint)=>'<label>'+label+'<input id="rig-'+key+'" maxlength="120" placeholder="'+hint+'"></label>';
  const body='<div class="rigLayout"><div class="rigView"><canvas id="rigCanvas" width="1280" height="720"></canvas>'+
    '<p>Click the drawing to place the hinge. Drag the slider to test the joint.</p>'+
    '<label>Test turn<input type="range" min="-180" max="180" value="0" id="testAngle"><output id="testValue">0°</output></label>'+
    '<div class="pivotReadout"><span id="pivotLabel"></span><button id="centerPivot" class="outline">Center pivot</button></div></div>'+
    '<div class="rigFields"><label>Part<select id="rigPart">'+optionsFor(layers,active)+'</select></label>'+
    '<label>Parent<select id="rigParent"></select></label>'+
    input('role','Role','Right hand')+input('joint','Joint','Wrist')+
    '<label>Limits °<span class="jointLimits"><input type="number" id="lowTurn" placeholder="Min"><input type="number" id="highTurn" placeholder="Max"></span></label>'+
    input('actions','Actions','Wave, point')+input('baseType','Base type','Humanoid')+input('facing','Facing','Left')+
    '</div></div><p class="danger" id="issue"></p>';
  popup('Rig & pivots',body,[['Cancel',()=>dialog.close()],['Apply rig',()=>{
    try{draft=updated();commit(draft);selectLayer(active);dialog.close()}catch(e){$('#issue').textContent=e.message}
  }]]);
  const canvas=$('#rigCanvas'),ctx=canvas.getContext('2d');
  const fields=['role','joint','baseType','actions','facing'];
  let pivot;
  function load(){
    const part=Scene.get(draft,active),branch=Rig.branch(draft,part);
    $('#rigParent').innerHTML='<option value="">None</option>'+optionsFor(Rig.tree(draft).filter(l=>
      Rig.visual(l)&&!branch.includes(l)&&!Rig.locked(draft,l)),part.parent);
    for(const k of fields)$('#rig-'+k).value=part[k]||'';
    $('#lowTurn').value=part.limits?.[0]??'';$('#highTurn').value=part.limits?.[1]??'';
    $('#testAngle').value=0;pivot=part.pivot||[0,0];preview();
  }
  function updated(){
    const l=Scene.get(draft,active),set={},op={id:active,set};
    const parent=$('#rigParent').value||null;
    if((l.parent??null)!==parent)Object.assign(op,{parent,at:frame});
    for(const k of fields){
      const value=$('#rig-'+k).value.trim();
      if((l[k]||'')!==value)set[k]=value||null;
    }
    const low=$('#lowTurn').value,high=$('#highTurn').value;
    const limits=low||high?[low===''?-7200:+low,high===''?7200:+high]:null;
    if(!same(limits,l.limits??null))set.limits=limits;
    if(!same(l.pivot||[0,0],pivot)){
      const p=Scene.basePose(draft,l,frame),a=Rig.local(p),b=Rig.local({...p,pivot});
      set.pivot=pivot;set.x=l.x+a[0]-b[0];set.y=l.y+a[1]-b[1];
    }
    return !Object.keys(set).length&&op.parent===undefined?draft:Scene.apply(draft,[op]);
  }
  function preview(){
    try{
      const temp=structuredClone(updated()),l=Scene.get(temp,active),angle=+$('#testAngle').value;
      if(angle){
        l.rotation=Scene.basePose(temp,l,frame).rotation+angle;
        delete l.keys.rotation;delete l.reaction;l.motion='still';
      }
      $('#testValue').textContent=angle+'°';
      $('#pivotLabel').textContent='Pivot   '+pivot.map(Math.round).join(' , ');
      Art.draw(canvas,temp,frame,assets);
      const joint=layer=>Rig.point(Rig.matrix(Scene.pose(temp,layer,frame)),...(layer.pivot||[0,0]));
      const [x,y]=joint(l);
      ctx.save();
      if(l.parent){
        const [u,v]=joint(Scene.get(temp,l.parent));
        ctx.strokeStyle='#6ef4dc';ctx.lineWidth=4;ctx.setLineDash([11,10]);
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle='#6ef4dc';ctx.beginPath();ctx.arc(u,v,8,0,Math.PI*2);ctx.fill();
      }
      for(const [color,width] of [['#241931',9],['#ffdb82',5]]){
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,17,0,Math.PI*2);
        ctx.moveTo(x-28,y);ctx.lineTo(x+28,y);ctx.moveTo(x,y-28);ctx.lineTo(x,y+28);ctx.stroke();
      }
      ctx.restore();$('#issue').textContent='';
    }catch(e){$('#issue').textContent=e.message}
  }
  $('#rigPart').onchange=e=>{
    try{draft=updated();active=e.target.value;load()}
    catch(error){e.target.value=active;$('#issue').textContent=error.message}
  };
  $('#centerPivot').onclick=()=>{pivot=[0,0];preview()};
  for(const el of dialog.querySelectorAll('input,#rigParent'))el.oninput=preview;
  canvas.onpointerdown=e=>{
    try{
      const r=canvas.getBoundingClientRect(),l=Scene.get(draft,active);
      const inv=Rig.inverse(Rig.matrix(Scene.pose(draft,l,frame)));
      pivot=Rig.point(inv,(e.clientX-r.x)*1280/r.width,(e.clientY-r.y)*720/r.height).map(Math.round);
      $('#testAngle').value=0;preview();
    }catch(error){$('#issue').textContent=error.message}
  };
  load();
}
function reactionDialog(id=focusLayer){
  const all=visuals(),parts=all.filter(l=>!Rig.locked(scene,l));
  const l=parts.find(l=>l.id===id)||parts[0];
  if(!l||all.length<2){toast('Add or unlock layers to create a reaction.');return}
  if(id&&Rig.locked(scene,Scene.get(scene,id))){toast('Unlock this layer to edit its reaction.');return}
  const rx=l.reaction,source=rx?.source||all.find(x=>x!==l&&Object.keys(x.keys).length)?.id||all.find(x=>x!==l).id;
  const other=rx?.target||[Rig.root(scene,l),l,...all].find(x=>x.id!==source).id;
  const pair=(label,html)=>'<label>'+label+html+'</label>';
  const list=(name,options,value)=>'<select id="'+name+'">'+Object.entries(options).map(([k,v])=>
    '<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
  const tracks=structuredClone(rx?.keys||{rotation:[[0,0],[6,-20],[12,18],[18,-20],[24,0]]});
  const props=Object.keys({...Rig.controls(l),...tracks});
  let channel=Object.keys(tracks)[0];
  const body='<div class="reactionLayout"><div>'+
    pair('Reacting part','<select id="rxPart">'+optionsFor(parts,l.id)+'</select>')+
    pair('When','<select id="rxSource">'+optionsFor(all,source)+'</select>')+
    pair('Event',list('rxEvent',Rig.events,rx?.event||'pass'))+
    pair('Reference','<select id="rxTarget">'+optionsFor(all,other)+'</select>')+
    pair('Axis',list('rxAxis',{x:'Horizontal',y:'Vertical'},rx?.axis||'x'))+
    pair('Pixels','<input type="number" id="rxValue" value="'+(rx?.value??100)+'">')+
    pair('Delay in frames','<input type="number" id="rxDelay" value="'+(rx?.delay??4)+'">')+
    '<div id="rxStatus"></div></div><div>'+
    pair('Property',list('rxChannel',Object.fromEntries(props.map(k=>[k,k+(tracks[k]?' ◆':'')])),channel))+
    '<p>Offsets from the event and the original pose. Return to zero to end the gesture.</p>'+
    '<div class="rxRow"><span>Frame</span><span>Change</span></div><div id="rxKeys"></div>'+
    '<div class="group"><button class="outline" id="addBeat">+ Key</button><button id="clearBeat">Clear track</button></div>'+
    '</div></div><p class="danger" id="issue"></p>';
  const actions=rx?[['Unlink',()=>{if(perform([{id:l.id,reaction:null}]))dialog.close()},'danger']]:[];
  popup('Link reaction',body,[...actions,['Cancel',()=>dialog.close()],['Apply reaction',()=>{
    try{const next=plan();commit(next);selectLayer(l.id);dialog.close()}
    catch(e){$('#issue').textContent=e.message}
  }]]);
  function plan(){
    const event=$('#rxEvent').value;
    const reaction={event,source:$('#rxSource').value,delay:+$('#rxDelay').value,keys:tracks};
    if(['pass','contact'].includes(event))reaction.target=$('#rxTarget').value;
    if(['pass','reach'].includes(event))reaction.axis=$('#rxAxis').value;
    if(['contact','reach'].includes(event))reaction.value=+$('#rxValue').value;
    return Scene.apply(scene,[{id:l.id,reaction}]);
  }
  function info(){
    const event=$('#rxEvent').value;
    for(const [k,values] of [['rxTarget',['pass','contact']],['rxAxis',['pass','reach']],['rxValue',['contact','reach']]])
      $('#'+k).parentElement.hidden=!values.includes(event);
    try{
      const next=plan(),reaction=Scene.get(next,l.id).reaction;
      const t=Rig.trigger(next,reaction);
      $('#rxStatus').textContent=t===null?'Waiting for event':'Event at '+t+'  ·  Starts at '+(t+reaction.delay);
      $('#issue').textContent='';
    }catch(e){$('#issue').textContent=e.message;$('#rxStatus').textContent=''}
  }
  function table(){
    const box=$('#rxKeys');box.replaceChildren();
    for(const [i,point] of (tracks[channel]||[]).entries()){
      const row=document.createElement('div');row.className='rxRow';
      row.innerHTML='<input type="number" min="0" aria-label="Frame offset"><input type="number" step="any" aria-label="Value offset"><button title="Delete key">'+icon('close',14)+'</button>';
      row.querySelectorAll('input').forEach((el,j)=>{el.value=point[j];el.oninput=()=>{point[j]=+el.value;info()}});
      row.querySelector('button').onclick=()=>{tracks[channel].splice(i,1);if(!tracks[channel].length)delete tracks[channel];table()};
      box.append(row);
    }
    info();
  }
  $('#rxChannel').onchange=e=>{channel=e.target.value;table()};
  $('#rxPart').onchange=e=>{dialog.close();reactionDialog(e.target.value)};
  $('#addBeat').onclick=()=>{const points=tracks[channel]??=[];points.push([points.length?points.at(-1)[0]+6:0,0]);table()};
  $('#clearBeat').onclick=()=>{delete tracks[channel];table()};
  for(const el of dialog.querySelectorAll('.reactionLayout>div:first-child input,.reactionLayout>div:first-child select'))el.oninput=info;
  table();
}
$('#studio').onclick=e=>{
  const items=[['Edit SVG file…',()=>$('#editSvg').click()],['Group layers…',()=>groupDialog()],['Rig & pivots…',()=>rigDialog()],['Link reaction…',()=>reactionDialog()]];
  items.push(...Talk.actions(Scene.get(scene,focusLayer)));
  if(Scene.get(scene,focusLayer)?.type==='folder')items.push(['Ungroup',()=>removeLayer(focusLayer)]);
  dropdown(e.currentTarget,items);
};
