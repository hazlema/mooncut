const Motion=setupMotion(Scene);
const MotionDesigner=(()=>{
  const overlay=$('#motionOverlay'),ctx=overlay.getContext('2d'),panel=$('#motionPanel'),toggle=$('#motionToggle');
  const mint='#79f1d5',gold='#ffd28f',ink='#121225';
  let id=null,property='position',points=[],nodes=[],handles=[],unit=1;
  const nearby=$('#motionNearby'),all=$('#motionAll'),fade=$('#motionFade');
  const constrain=$('#motionConstrain'),recover=$('#motionRecover');
  let edge=null;
  let path,fullPath=false;
  const layer=()=>Scene.get(scene,id);
  const allowed=l=>Rig.visual(l)&&!Rig.locked(scene,l)&&!Rig.branch(scene,l).some(p=>p.locked);
  const channels=()=>Motion.channels(property);
  function keyFrames(l){
    const visible=new Set(points.map(p=>p.f));
    return Motion.times(l,property).map(t=>Scene.timelineFrame(scene,l,t)).filter(f=>visible.has(f));
  }
  const props=$('#motionProperties'),ghost=document.createElement('canvas');
  ghost.width=1280;ghost.height=720;
  const labels={position:'Position',rotation:'Rotation',scale:'Scale',opacity:'Opacity'};
  const hints={
    position:'Drag the object to set a key. Click a point to jump to it or double-click the path to insert a key.',
    rotation:'Drag around the gold pivot to turn. Hold Shift to snap to 15° steps.',
    scale:'Drag the square handle towards or away from the pivot to resize.',
    opacity:'Drag the drawing up to brighten it or down to fade it. The graph shows opacity over time.'
  };
  function properties(l){
    return [...(l.pin?[]:['position']),'rotation','scale','opacity',
      ...Object.keys({...l.keys,...l.reaction?.keys}).filter(k=>!['x','y','rotation','scale','opacity'].includes(k))];
  }
  function options(l){
    props.innerHTML=properties(l).map(k=>'<button data-property="'+esc(k)+'"><span>'+
      (k==='rotation'&&l.pin?'Joint angle':labels[k]||esc(k))+'</span><canvas width="260" height="56"></canvas><output></output></button>').join('');
  }
  props.onclick=e=>{
    const b=e.target.closest('button');
    if(b&&!drag)change(b.dataset.property);
  };
  $('#motionReaction').onclick=()=>{
    reactionDialog(id);
    const part=$('#rxPart');
    if(part)part.disabled=true;
  };
  $('#motionConvert').onclick=()=>{
    const k=Motion.presets[layer().motion];
    apply(l=>Motion.convert(scene,l));
    if(layer().motion==='still')change(['x','y'].includes(k)?'position':k);
  };
  // Cache the selected branch's world poses between scrubs. The scene object
  // changes on every edit, undo and redo, including during drag previews.
  let sampled,actor,tool;
  function sample(l){
    if(scene===sampled&&actor===l)return;
    sampled=scene;actor=l;points=[];
    const parents=Rig.ancestors(scene,l);
    for(const part of Scene.segments(scene,l)){
      let last;
      for(let f=part.from;f<=part.to;f++){
        if(l.hidden||parents.some(p=>p.hidden||((p.type!=='folder'||p.trim)&&!Scene.segmentAt(scene,p,f)))){
          last=null;continue;
        }
        const pose=Scene.pose(scene,l,f),[x,y]=Motion.pivot(pose);
        const p={x,y,f,pose,last};
        points.push(p);last=p;
      }
    }
    if(properties(l).join()!==[...props.children].map(b=>b.dataset.property).join())options(l);
  }
  function graphs(l){
    const now=points.find(p=>p.f===frame);
    const x=f=>3+254*f/(duration-1);
    for(const button of props.children){
      const k=button.dataset.property,c=button.querySelector('canvas').getContext('2d');
      const selected=property===k;
      button.setAttribute('aria-pressed',selected);
      const val=now?.pose[k];
      button.querySelector('output').textContent=!now?'–':k==='position'?Math.round(now.x)+', '+Math.round(now.y):
        k==='rotation'?+val.toFixed(1)+'°':k==='scale'||k==='opacity'?+(val*100).toFixed(1)+'%':+val.toFixed(2);
      c.clearRect(0,0,260,56);
      for(const name of Motion.channels(k)){
        const v=p=>k==='position'?p[name]:p.pose[name];
        const values=points.map(v);
        const min=k==='opacity'?0:Math.min(...values),max=k==='opacity'?1:Math.max(...values);
        const y=p=>min===max?28:49-42*(v(p)-min)/(max-min);
        c.beginPath();
        for(const p of points){
          if(!p.last)c.moveTo(x(p.f),y(p));else c.lineTo(x(p.f),y(p));
        }
        c.lineWidth=3;c.strokeStyle=name==='y'?'#c4a3ff':selected?mint:'#aca4c6';c.stroke();
      }
      c.fillStyle=gold;c.fillRect(x(frame)-1,1,2,54);
    }
    const rx=$('#motionReaction');
    rx.hidden=!l.reaction;
    if(l.reaction)rx.textContent='Edit reaction · '+Rig.events[l.reaction.event];
    $('#motionPreset').hidden=l.motion==='still';
    $('#motionPresetName').textContent=l.motion;
  }
  function ghosts(l,frames,view){
    if(!$('#motionGhosts').checked)return;
    const offset=+$('#motionOffset').value;
    const before=offset?frame-offset:frames.findLast(f=>f<frame);
    const after=offset?frame+offset:frames.find(f=>f>frame);
    const branch=Rig.branch(scene,l),layers=Rig.tree(scene,null,true).filter(p=>branch.includes(p));
    for(const f of [before,after]){
      if(f==null||f<0||f>=duration||!Rig.visible(scene,l,f))continue;
      Art.draw(ghost,scene,f,assets,true,1280,{layers,view});
      const g=ghost.getContext('2d');
      g.save();g.globalCompositeOperation='source-atop';g.globalAlpha=.48;
      g.fillStyle=f<frame?'#bf94ff':mint;g.fillRect(0,0,1280,720);g.restore();
      ctx.save();ctx.globalAlpha=.29;ctx.drawImage(ghost,0,0);ctx.restore();
    }
  }
  function gizmo(l,p){
    const {x,y,pose}=p;
    if(property==='rotation'){
      const r=54*unit,a=pose.rotation*Math.PI/180;
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.lineWidth=3*unit;ctx.strokeStyle=ink;ctx.stroke();
      ctx.lineWidth=1.5*unit;ctx.strokeStyle=mint;ctx.stroke();
      const previous=nodes.findLast(q=>q.f<frame);
      const angle=(previous?.pose.rotation??0)*Math.PI/180;
      ctx.beginPath();ctx.arc(x,y,r,angle,a,a<angle);ctx.strokeStyle=gold;ctx.lineWidth=3*unit;ctx.stroke();
      tool={x:x+r*Math.cos(a),y:y+r*Math.sin(a)};
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tool.x,tool.y);ctx.lineWidth=1.5*unit;ctx.stroke();
      dot(tool.x,tool.y,6,ink,gold);
    }else if(property==='scale'){
      const box=Workspace.bounds(scene,l,frame);
      if(!box)return;
      const {left,top,width,height}=box;
      ctx.strokeStyle=mint;ctx.lineWidth=1.5*unit;
      ctx.strokeRect(left,top,width,height);
      tool={x:left+width,y:top+height};
      ctx.fillStyle=ink;ctx.fillRect(tool.x-6*unit,tool.y-6*unit,12*unit,12*unit);
      ctx.strokeRect(tool.x-6*unit,tool.y-6*unit,12*unit,12*unit);
    }
    dot(x,y,5,gold);
  }
  function editScalar(d,x,y,snap){
    const {base,l,pos,origin}=d;
    const t=Motion.time(base,l,frame),start=Motion.value(l,property,t);
    let v;
    if(property==='rotation'){
      d.degrees+=Rig.turnDelta(origin,d.hand,[x,y]);d.hand=[x,y];
      v=start+d.degrees;
      if(snap)v=15*Math.round(v/15);
    }else if(property==='scale'){
      const radius=([a,b])=>Math.hypot(a-origin[0],b-origin[1]);
      v=radius(pos)>5*unit?start*radius([x,y])/radius(pos):start+(pos[1]-y)/(100*unit);
    }else v=start+(pos[1]-y)/unit/(property==='opacity'?160:1);
    const range=property==='rotation'&&l.limits||Scene.ranges(l)[property];
    return Motion.set(base,l,frame,{[property]:clamp(+v.toFixed(4),...range)});
  }
  function isolation(on){
    $('#app').classList.toggle('designing',on);
    panel.hidden=overlay.hidden=!on;
    toggle.setAttribute('aria-pressed',on);
    for(const el of document.querySelectorAll('#trackModes,#segmentTools,#add,#regionTools,#soundtrackRow,#duration'))el.inert=on;
  }
  function exit(redraw=true){
    if(!id||drag)return;
    id=null;sampled=actor=null;nodes=[];points=[];handles=[];isolation(false);
    if(redraw){rows();draw();toggle.focus({preventScroll:true})}
  }
  toggle.onclick=()=>{
    if(id){exit();return}
    const l=Scene.get(scene,focusLayer);
    if(!Workspace.timelineVisible||drag||recording||!allowed(l)||picked.size>1)return;
    if(busy){toast('Finish the current edit first.');return}
    pause();id=l.id;isolation(true);
    const k=Motion.presets[l.motion];
    const initial=l.pin?'rotation':k==='scale'||k==='rotation'?k:'position';
    change(initial);revealSelection();
  };
  $('#motionDone').onclick=()=>exit();
  function change(next){
    property=next;
    $('#motionBounds').hidden=property!=='position';
    $('#motionVisibility').hidden=property!=='position';
    $('#motionValues').innerHTML=channels().map(k=>'<label>'+esc(k.toUpperCase())+'<input type="number" step="any" data-value="'+k+'"></label>').join('');
    rows();draw();
  }
  function apply(edit){
    if(!id||drag)return;
    try{commit(edit(layer()))}catch(error){toast(error.message);draw()}
  }
  function add(){
    apply(l=>{
      const t=Motion.time(scene,l,frame);
      return Motion.set(scene,l,frame,Object.fromEntries(channels().map(k=>[k,Motion.value(l,k,t)])));
    });
  }
  function remove(){
    if(!$('#motionKey').disabled&&$('#motionKey').dataset.has==='true')apply(l=>Motion.remove(scene,l,frame,property));
  }
  $('#motionKey').onclick=()=>$('#motionKey').dataset.has==='true'?remove():add();
  function bringInside(s,l,inset){
    const origin=Motion.pivot(Scene.pose(s,l,frame));
    const [x,y]=Motion.inFrame(origin,Art.view(canvas),inset);
    if(x===origin[0]&&y===origin[1])return s;
    return Motion.move(s,l,frame,x-origin[0],y-origin[1]);
  }
  recover.onclick=()=>apply(l=>bringInside(scene,l,20*unit));
  $('#motionValues').onchange=e=>{
    const input=e.target,k=input.dataset.value;
    if(!input.value||!input.reportValidity()){draw();return}
    apply(l=>{
      const next=Motion.set(scene,l,frame,{[k]:+input.value});
      return property==='position'&&constrain.checked?bringInside(next,Scene.get(next,id),0):next;
    });
  };
  constrain.onchange=()=>constrain.blur();
  $('#motionValues').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
  for(const el of panel.querySelectorAll('#motionView input,#motionView select'))el.onchange=()=>{el.blur();update()};
  function visibility(full){
    fullPath=full;
    all.setAttribute('aria-pressed',full);
    fade.disabled=full;
    nearby.setAttribute('aria-valuetext',nearby.value+' each side');
    $('#motionCount').textContent=full?'Full path':nearby.value+' each side';
    update();
  }
  nearby.oninput=()=>visibility(false);
  all.onclick=()=>visibility(!fullPath);
  fade.onchange=$('#motionDots').onchange=()=>update();
  $('#motionShape').onclick=e=>{
    const mode=e.target.dataset.shape;
    if(mode)apply(l=>Motion.shape(scene,l,frame,mode));
  };
  $('#motionEase').onchange=e=>{apply(l=>Motion.timing(scene,l,frame,property,e.target.value));e.target.blur()};
  function fields(l){
    const active=Rig.visible(scene,l,frame),t=Scene.sourceFrame(scene,l,frame);
    const frames=keyFrames(l),has=frames.includes(frame);
    $('#motionName').textContent=l.name;
    const prev=frames.findLast(f=>f<frame),next=frames.find(f=>f>frame);
    const c=channels().map(k=>l.keys[k]?.find(p=>p[0]===t)?.[2]).find(Boolean);
    $('#motionShape').hidden=property!=='position';
    for(const b of panel.querySelectorAll('[data-shape]')){
      b.disabled=!has||frames.length<2;
      b.setAttribute('aria-pressed',c?.mode===b.dataset.shape);
    }
    $('#motionEase').disabled=!has||next==null;
    $('#motionEase').value=c?.ease||'';
    $('#motionFrame').textContent='Frame '+frame;
    $('#motionKey').dataset.has=has;
    $('#motionKey').textContent=has?'Remove key':'＋ Add key';
    $('#motionKey').disabled=!active;
    $('#motionPrev').disabled=prev==null;$('#motionPrev').onclick=()=>seek(prev);
    $('#motionNext').disabled=next==null;$('#motionNext').onclick=()=>seek(next);
    for(const input of $('#motionValues').querySelectorAll('input')){
      const k=input.dataset.value;
      input.disabled=!active;
      [input.min,input.max]=k==='rotation'&&l.limits||Scene.ranges(l)[k];
      if(input!==document.activeElement)input.value=active?+Motion.value(l,k,t).toFixed(3):'';
    }
    $('#motionHint').textContent=active?hints[property]||'Drag vertically on the drawing or type a value to set a key.':'Move the playhead onto a visible clip to edit.';
    return frames;
  }
  function dot(x,y,r,color,edge=ink,c=ctx){
    c.beginPath();c.arc(x,y,r*unit,0,2*Math.PI);
    c.fillStyle=color;c.fill();c.lineWidth=1.6*unit;c.strokeStyle=edge;c.stroke();
  }
  function drawPath(keys){
    const bands=new Map();
    function band(alpha){
      if(!bands.has(alpha))bands.set(alpha,{line:new Path2D(),dots:new Path2D(),keys:[]});
      return bands.get(alpha);
    }
    const dots=$('#motionDots').checked;
    for(const p of points){
      const alpha=path.opacity(p.f);
      if(alpha<1&&!fade.checked)continue;
      const b=band(alpha);
      if(keys.has(p.f))b.keys.push(p);
      if(dots){
        b.dots.moveTo(p.x+1.7*unit,p.y);b.dots.arc(p.x,p.y,1.7*unit,0,Math.PI*2);
      }
      if(!p.last)continue;
      const opacity=Math.min(alpha,path.opacity(p.last.f));
      if(opacity<1&&!fade.checked)continue;
      const line=band(opacity).line;
      line.moveTo(p.last.x,p.last.y);line.lineTo(p.x,p.y);
    }
    // Composite each dim band just once. Even dozens of overlapping passes
    // stay faint. The onion skin has already been copied out of this buffer.
    for(const [alpha,b] of [...bands].sort(([a],[b])=>a-b)){
      const c=alpha===1?ctx:ghost.getContext('2d');
      if(c!==ctx){
        c.save();c.resetTransform();c.clearRect(0,0,ghost.width,ghost.height);
        c.setTransform(ctx.getTransform());
      }
      c.lineCap='round';
      c.lineWidth=4*unit;c.strokeStyle='#101021ad';c.stroke(b.line);
      c.lineWidth=1.8*unit;c.strokeStyle=mint;c.stroke(b.line);
      if(dots){c.fillStyle='white';c.fill(b.dots)}
      for(const p of b.keys)dot(p.x,p.y,5.5,ink,mint,c);
      if(c!==ctx){
        c.restore();
        ctx.save();ctx.resetTransform();ctx.globalAlpha=alpha;ctx.drawImage(ghost,0,0);ctx.restore();
      }
    }
  }
  function currentPoint(p){
    const view=Art.view(canvas),pos=[p.x,p.y];
    const [x,y]=Motion.inFrame(pos,view);
    if(x===p.x&&y===p.y){dot(x,y,6,gold);return}
    // Leave existing entrances and exits exactly where they are. The arrow
    // is a grab point for the selected frame only, never a stored key.
    const [u,v]=Motion.inFrame(pos,view,15*unit);
    edge={x:u,y:v};
    recover.hidden=false;
    $('#motionHint').textContent='This point is outside the frame. Drag the gold arrow to place it, or choose Bring into frame.';
    dot(u,v,11,gold);
    ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(p.y-v,p.x-u));ctx.scale(unit,unit);
    ctx.beginPath();ctx.moveTo(-2.5,-5);ctx.lineTo(3,0);ctx.lineTo(-2.5,5);
    ctx.strokeStyle=ink;ctx.lineWidth=2.5;ctx.stroke();ctx.restore();
  }
  function trace(l,frames){
    const keys=new Set(frames);
    nodes=points.filter(p=>keys.has(p.f));
    const p=points.find(p=>p.f===frame);
    handles=[];tool=null;edge=null;recover.hidden=true;
    if(property!=='position'){
      if(p)gizmo(l,p);
      nodes=[];return;
    }
    path=Motion.pathWindow(frames,frame,fullPath?Infinity:+nearby.value);
    nodes=nodes.filter(p=>path.active(p.f));
    drawPath(keys);
    if(p&&keys.has(frame)){
      handles=Motion.handles(scene,l,frame).filter(h=>Math.hypot(h.x-p.x,h.y-p.y)>12*unit);
      for(const h of handles){
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(h.x,h.y);
        ctx.strokeStyle=gold;ctx.lineWidth=1.5*unit;ctx.stroke();
        dot(h.x,h.y,4.5,ink,gold);
      }
    }
    if(p)currentPoint(p);
  }
  function update(){
    const l=Scene.get(scene,focusLayer);
    if(!id&&playing)return;
    const ok=Workspace.timelineVisible&&picked.size<=1&&allowed(l);
    toggle.disabled=!ok;
    toggle.title=ok?'Motion Designer':'Select one unlocked drawing or part';
    if(!id)return;
    if(!ok||focusLayer!==id||!properties(l).includes(property)){exit(false);rows();return}
    overlay.hidden=false;
    panel.querySelector('.motionBody').inert=!!playing||!!recording;
    ctx.resetTransform();ctx.clearRect(0,0,1280,720);
    if(playing||recording)return;
    const v=Art.view(canvas);
    unit=1280/(canvas.clientWidth||1280)/v.z;
    sample(l);graphs(l);
    const frames=fields(l);
    ghosts(l,frames,v);
    ctx.translate(v.x,v.y);ctx.scale(v.z,v.z);
    trace(l,frames);
  }
  function near(list,x,y,r){
    let best,distance=r*unit;
    for(const p of list){
      const d=Math.hypot(x-p.x,y-p.y);
      if(d<distance||d===distance&&best&&Math.abs(p.f-frame)<Math.abs(best.f-frame)){best=p;distance=d}
    }
    return best;
  }
  function nearestFrame(x,y){
    if(property!=='position')return;
    let best,distance=9*unit;
    for(const p of points){
      const a=p.last;
      if(!a||!path.active(a.f)||!path.active(p.f))continue;
      const dx=p.x-a.x,dy=p.y-a.y;
      const t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
      const d=Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
      const candidate=t<.5?a:p;
      if(d<distance||d===distance&&best&&Math.abs(candidate.f-frame)<Math.abs(best.f-frame)){
        best=candidate;distance=d;
      }
    }
    return best?.f;
  }
  overlay.ondblclick=e=>{
    if(edge&&near([edge],...point(e),14))return;
    const f=nearestFrame(...point(e));
    if(f!=null){seek(f);if(!keyFrames(layer()).includes(f))add()}
  };
  overlay.onpointerdown=e=>{
    if(drag||e.button!==0||recording)return;
    pause();
    const pos=point(e),node=near(nodes,...pos,10),marker=edge&&near([edge],...pos,14);
    const handle=!marker&&near(handles,...pos,9);
    const l=layer();
    const grip=marker||handle||tool&&near([tool],...pos,12);
    const current=points.find(p=>p.f===frame);
    const onPivot=current&&Math.hypot(current.x-pos[0],current.y-pos[1])<=8*unit;
    if(!grip&&node&&!onPivot)seek(node.f);
    else if(!grip){
      const parts=Rig.branch(scene,l);
      if(!onPivot&&!Art.hit(scene,frame,assets,...pos,p=>parts.includes(p)))return;
    }
    if(!Rig.visible(scene,l,frame))return;
    const origin=Motion.pivot(Scene.pose(scene,l,frame));
    drag={motion:true,handle,marker,pos:point(e),hand:pos,origin,degrees:0,base:scene,l,pointer:e.pointerId};
    overlay.setPointerCapture(e.pointerId);
  };
  overlay.onpointermove=e=>{
    const [x,y]=point(e);
    if(!drag){
      const grab=edge&&near([edge],x,y,14)||tool&&near([tool],x,y,12)||near(handles,x,y,9)||near(nodes,x,y,10);
      overlay.style.cursor=grab?'grab':nearestFrame(x,y)!=null?'copy':'default';
      return;
    }
    if(!drag.motion||drag.pointer!==e.pointerId)return;
    const dx=x-drag.pos[0],dy=y-drag.pos[1];
    if(!drag.moved&&Math.hypot(dx,dy)<2*unit)return;
    drag.moved=true;
    try{
      if(property!=='position')scene=editScalar(drag,x,y,e.shiftKey);
      else if(drag.handle){
        const {base,l,handle}=drag;
        const [px,py]=Motion.pivot(Scene.pose(base,l,frame));
        const delta=Rig.vector(Rig.inverse(Rig.inherited(base,l,frame)),x-px,y-py);
        scene=Motion.shape(base,l,frame,handle.mode==='smooth'?'smooth':'corner',handle.side,delta);
      }else{
        const {base,l,origin:[px,py],marker}=drag;
        const target=[(marker?.x??px)+Math.round(dx),(marker?.y??py)+Math.round(dy)];
        const [u,v]=constrain.checked?Motion.inFrame(target,Art.view(canvas),9*unit):target;
        scene=Motion.move(base,l,frame,u-px,v-py);
      }
      draw();
    }catch(error){toast(error.message)}
  };
  // A navigation or import starts a different editing context.
  document.addEventListener('click',e=>{
    if(id&&e.target.closest('#openAssets,#newProject,#openScenes,#location,#export'))exit();
  },true);
  overlay.onpointercancel=()=>{if(drag?.motion)cancelCanvasDrag()};
  overlay.onlostpointercapture=()=>{if(drag?.motion)endDrag()};
  new ResizeObserver(()=>{if(id)update()}).observe(canvas);
  return {update,exit,remove,get active(){return !!id},get channels(){return channels()}};
})();
