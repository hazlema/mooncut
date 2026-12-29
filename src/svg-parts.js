// A drawing has its own rest coordinates and part IDs. It never inherits
// the playhead, layer IDs, timing, or transforms of the shot that opened it.
const SvgParts=(()=>{
  const S=typeof module!=='undefined'?require('./scene.js'):Scene;
  const labels={role:'role',joint:'joint',actions:'actions',baseType:'base-type',facing:'facing'};
  const properties=['name','startAngle','pivot','pin','limits',...Object.keys(labels)];
  const {matrix,point,vector,inverse}=S.rig;
  const world=(s,l)=>matrix(S.pose(s,l,0));
  const hinge=(s,l)=>point(world(s,l),...(l.pivot||[0,0]));
  function rest(draft){
    for(const part of draft.layers){
      if(!part.parent)continue;
      const parent=S.get(draft,part.parent);
      if(!parent)throw Error('The SVG rig refers to a missing parent.');
      part.mount=[-parent.x,-parent.y,0,1];
      // The drawing stores one contact in viewBox coordinates. Capture the
      // matching point on each part before applying any animation.
      if(part.pin){
        if(!part.pivot)throw Error('Place a joint before pinning '+part.name+'.');
        part.pin.at=[part.x+part.pivot[0]-parent.x,part.y+part.pivot[1]-parent.y];
      }
    }
    return S.validate(draft);
  }
  function shift(next,l,dx,dy){
    if(Math.abs(dx)<1e-9&&Math.abs(dy)<1e-9)return;
    for(const part of S.rig.branch(next,l)){
      part.x+=dx;part.y+=dy;
    }
  }
  // SVG offsets are stored in the unturned drawing. Exclude inherited
  // translation so resetting a bulb also works after moving its shade.
  function offset(s,l,nodes){
    const parent=S.get(s,l.parent);
    const delta=(part,key)=>part?part[key]-nodes.get(part.id)[key]:0;
    return ['x','y'].map(k=>delta(l,k)-delta(parent,k));
  }
  function move(draft,id,dx,dy){
    const next=structuredClone(draft),l=S.get(next,id),parent=S.get(next,l.parent);
    if(parent)[dx,dy]=vector(inverse(world(next,parent)),dx,dy);
    shift(next,l,dx,dy);
    return rest(next);
  }
  function setAngle(l,angle){
    if(!Number.isFinite(angle)||Math.abs(angle)>7200)throw Error('Use a starting angle between −7200° and 7200°.');
    if(angle)l.startAngle=angle;else delete l.startAngle;
  }
  // Resolve both sides of a contact in their own coordinate systems.
  // Changing a hinge or parent should not rotate or slide the visible piece.
  function align(s,l,parent,at){
    const [x,y]=parent?point(inverse(world(s,parent)),...at):at;
    const [u,v]=l.pivot||[0,0];
    shift(s,l,x+(parent?.x||0)-u-l.x,y+(parent?.y||0)-v-l.y);
  }
  function place(draft,id,{nodes,offset:target,angle,pivot,snap=false,keepAngle}){
    const next=structuredClone(draft),l=S.get(next,id),parent=S.get(next,l.parent);
    if(target){
      const [x,y]=offset(next,l,nodes);
      shift(next,l,target[0]-x,target[1]-y);
    }
    if(keepAngle!==undefined&&l.pin&&l.pin.keepAngle!==keepAngle){
      const p=S.pose(next,parent,0);
      setAngle(l,(l.startAngle||0)+(keepAngle?1:-1)*(p.rotation-p.drawingRotation));
      l.pin.keepAngle=keepAngle;
    }
    if(angle!==undefined)setAngle(l,angle);
    if(pivot!==undefined){
      const m=world(next,l);
      if(pivot){
        l.pivot=point(inverse(m),...pivot);
        if(snap){
          l.pivot=l.pivot.map(Math.round);
          pivot=point(m,...l.pivot);
        }
      }else delete l.pivot;
      align(next,l,parent,pivot||m.slice(0,2));
    }
    return rest(next);
  }
  function reparent(draft,id,parentId,at,release=false){
    const next=structuredClone(draft),parent=S.get(next,parentId),l=S.get(next,id);
    if(!parent||!l?.parent||!l.svg||parent.svg?.asset!==l.svg.asset)
      throw Error('Choose another part of this drawing to pin.');
    if(l===parent||S.rig.ancestors(next,parent).includes(l))
      throw Error('A part cannot be pinned to itself or one of its children.');
    const before=S.pose(next,S.get(next,l.parent),0),after=S.pose(next,parent,0);
    const oldRotation=l.pin?.keepAngle?before.drawingRotation:before.rotation;
    const contact=at||hinge(next,l);
    if(at&&!l.pivot)l.pivot=point(inverse(world(next,l)),...at);
    align(next,l,parent,contact);
    if(release)delete l.pin;
    else if(at&&!l.pin)l.pin={keepAngle:false};
    const newRotation=l.pin?.keepAngle?after.drawingRotation:after.rotation;
    setAngle(l,(l.startAngle||0)+(oldRotation-newRotation));
    l.parent=parent.id;
    return rest(next);
  }
  function pin(draft,parentId,id,at){
    if(!Array.isArray(at)||at.length!==2||!at.every(Number.isFinite))throw Error('Choose a valid pin position.');
    return reparent(draft,id,parentId,at);
  }
  function unpin(draft,id){
    const l=S.get(draft,id);
    if(!l?.pin)throw Error('Choose a pinned part.');
    return reparent(draft,id,S.rig.root(draft,l).id,null,true);
  }
  // Undo a manual scene displacement by moving the whole path back. If
  // only animation changed the pose, restore just the playhead's value.
  function resetScenePart(scene,l,draft,channels,frame){
    const initial=S.get(draft,l.svg.part),op={id:l.id,set:{},keys:{}};
    if(!initial)throw Error('This part is missing from the source SVG.');
    if(l.placementAngle&&channels.includes('rotation'))return S.apply(scene,[{id:l.id,set:{placementAngle:0}}]);
    const moved=channels.some(k=>Math.abs(l[k]-initial[k])>1e-8);
    for(const k of channels){
      if(moved||!l.keys[k])op.set[k]=initial[k];
      else{
        const t=S.sourceFrame(scene,l,frame);
        if(t==null)throw Error('Move the playhead onto this part’s clip first.');
        const track=new Map(l.keys[k]);
        track.set(t,initial[k]);
        op.keys[k]=[...track].sort((a,b)=>a[0]-b[0]);
      }
    }
    return S.apply(scene,[op]);
  }
  function insert(scene,draft,source,images,at){
    if(scene.layers.length+draft.layers.length>100)
      throw Error('This SVG needs '+draft.layers.length+' layers. The scene has room for '+(100-scene.layers.length)+'.');
    const next={...scene,layers:scene.layers.slice()},ids=new Map();
    const parts=structuredClone(draft.layers);
    for(const l of parts){
      const key=l.id;
      l.id=S.uid(next,'part');ids.set(key,l.id);
      l.svg={asset:source,part:key};
      if(l.type==='image')l.asset=images.get(key);
      l.to=scene.length-1;
      next.layers.push(l);
    }
    for(const l of parts)if(l.parent)l.parent=ids.get(l.parent);
    const actor=parts.find(l=>!l.parent),base=actor.name;
    // Only an editor drop supplies a playhead. Keep the children intact so
    // either handle can reopen the whole actor, including its mouth poses.
    if(at!=null&&S.speech.actor(next,actor)){
      const to=Math.min(scene.length,at+S.fps)-1;
      if(at>0||to<scene.length-1)actor.trim=[at,to];
    }
    let n=1;
    while(scene.layers.some(l=>l.name.toLowerCase()===actor.name.toLowerCase()))
      actor.name=base.slice(0,76)+' '+(++n);
    return {project:S.validate(next),actor};
  }
  // Apply only authored changes to one copy. Rest position changes carry
  // keyed paths along. A new source reference keeps undo and other copies intact.
  function update(scene,source,before,after,replacement){
    const next=structuredClone(scene);
    const parts=next.layers.filter(l=>l.svg?.asset===source);
    const byKey=new Map(parts.map(l=>[l.svg.part,l]));
    if(parts.length!==before.layers.length||before.layers.some(l=>!byKey.has(l.id)))
      throw Error('Parts were removed from this copy. Save the SVG and add it again to restore them.');
    const bound=l=>l.svg?.asset===source;
    if(scene.layers.some(l=>(bound(l)&&S.rig.locked(scene,l))||(l.locked&&S.rig.ancestors(scene,l).some(bound))))
      throw Error('Unlock this actor and its parts before applying the rig.');
    for(const l of parts){
      const a=S.get(before,l.svg.part),b=S.get(after,l.svg.part);
      l.svg.asset=replacement;
      for(const k of properties)if(JSON.stringify(a[k])!==JSON.stringify(b[k])){
        if(b[k]==null)delete l[k];else l[k]=structuredClone(b[k]);
      }
      for(const k of ['x','y']){
        const delta=b[k]-a[k];
        l[k]+=delta;
        if(l.keys[k])for(const point of l.keys[k])point[1]+=delta;
      }
      const repinned=b.pin&&JSON.stringify(a.pin)!==JSON.stringify(b.pin);
      if(a.parent!==b.parent||repinned&&l.parent!==byKey.get(b.parent).id){
        l.parent=byKey.get(b.parent).id;
        l.mount=b.mount.slice();
      }else if(b.parent&&l.mount&&l.parent===byKey.get(b.parent).id){
        const shift=S.rig.vector(l.mount,b.mount[0]-a.mount[0],b.mount[1]-a.mount[1]);
        for(const i of [0,1])l.mount[i]+=shift[i];
      }
    }
    return S.validate(next);
  }
  return {labels,rest,offset,hinge,place,move,reparent,pin,unpin,resetScenePart,insert,update};
})();
if(typeof module!=='undefined')module.exports=SvgParts;
