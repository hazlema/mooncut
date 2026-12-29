// Layer positions and keys remain in their original project coordinates.
// A mount converts that rest space into the parent's local space.
function setupRig({get,check,clamp,object,only,basePose,segmentAt,segments,ranges,sample,timelineFrame,moveClip,anchor,sourceTime}){
  const visual=l=>l&&l.type!=='audio'&&l.type!=='background';
  // Keep dormant position tracks in the project so releasing a pin is lossless.
  function controls(l){
    const props=ranges(l);
    if(!l.pin)return props;
    const {x,y,rotation,...rest}=props;
    return {rotation,...rest};
  }
  const children=(s,l)=>s.layers.filter(x=>x.parent===l.id);
  function ancestors(s,l){
    const chain=[];
    while(l?.parent){
      const p=get(s,l.parent);
      check(visual(p)&&!chain.includes(p),'Choose a visual parent outside this branch.');
      chain.push(p);l=p;
    }
    return chain;
  }
  const root=(s,l)=>ancestors(s,l).at(-1)||l;
  const branch=(s,l)=>[l,...s.layers.filter(x=>x!==l&&ancestors(s,x).includes(l))];
  const locked=(s,l)=>l&&[l,...ancestors(s,l)].find(x=>x.locked);
  function tree(s,folded,draw=false){
    const out=[],list=draw?s.layers:[...s.layers].reverse();
    function visit(l,parent){
      const start=out.length;
      if(!draw||l.type!=='folder')out.push(l);
      if(!folded?.has(l.id))for(const c of list)if(c.parent===l.id)visit(c,l);
      // Joint links control motion. A far limb can still paint behind its parent.
      if(draw&&l.svg&&l.svg.asset!==parent?.svg?.asset){
        const parts=new Set(out.slice(start).filter(p=>p.svg?.asset===l.svg.asset));
        const order=list.filter(p=>parts.has(p));
        let j=0;
        for(let i=start;i<out.length;i++)if(parts.has(out[i]))out[i]=order[j++];
      }
    }
    for(const l of list)if(!l.parent)visit(l);
    return out;
  }
  // A new drawing keeps its own track even when it rides on another
  // drawing's joint. Folders inside the same SVG are part of its rig.
  const svgRoot=(s,l)=>ancestors(s,l).findLast(p=>p.svg?.asset===l.svg.asset)||l;
  function sceneTrack(s,l){
    if(!l?.parent)return l;
    if(l.svg)return svgRoot(s,l);
    if(['folder','art','image','text'].includes(l.type))return l;
    return sceneTrack(s,get(s,l.parent));
  }
  function tracks(s,allParts,collapsed){
    const rows=[],owners=new Map();
    for(const layer of tree(s)){
      const parent=owners.get(layer.parent);
      if(!allParts&&sceneTrack(s,layer)!==layer){
        owners.set(layer.id,parent);
        continue;
      }
      if(parent)parent.expandable=true;
      const row={layer,depth:parent?parent.depth+1:0,expandable:false,
        hidden:!!parent&&(parent.hidden||collapsed.has(parent.layer.id))};
      owners.set(layer.id,row);
      if(!row.hidden)rows.push(row);
    }
    return rows.sort((a,b)=>Number(a.layer.type==='audio')-Number(b.layer.type==='audio'));
  }
  // A similarity transform is [x, y, degrees, uniform scale].
  const identity=[0,0,0,1];
  function vector([,,r,k],x,y){
    const t=r*Math.PI/180,c=Math.cos(t)*k,d=Math.sin(t)*k;
    return [x*c-y*d,x*d+y*c];
  }
  function point(m,x,y){
    const [u,v]=vector(m,x,y);
    return [m[0]+u,m[1]+v];
  }
  const compose=(a,b)=>[...point(a,b[0],b[1]),a[2]+b[2],a[3]*b[3]];
  function inverse([x,y,r,k]){
    check(k>1e-7,'Set a nonzero scale before attaching or dragging a part.');
    const m=[0,0,-r,1/k];
    return [...vector(m,-x,-y),-r,1/k];
  }
  const matrix=p=>[p.x,p.y,p.rotation,p.scale];
  function local(p){
    const [x,y]=p.pivot||[0,0],m=matrix(p);
    const [dx,dy]=vector(m,x,y);
    m[0]+=x-dx;m[1]+=y-dy;
    return m;
  }
  const events={pass:'Passes an object',enter:'Enters the frame',exit:'Exits the frame',contact:'Comes within range',reach:'Reaches a coordinate',finish:'Finishes moving'};
  const cache=new WeakMap();
  // Events sample the underlying motion, before reactions. Thus an actor
  // can react to its own movement without recursively changing the trigger.
  function trigger(s,rx){
    let memo=cache.get(s);
    if(!memo){memo=new Map();cache.set(s,memo)}
    const {event,source,target,axis='x',value=0}=rx;
    const key=JSON.stringify([event,source,target,axis,value]);
    if(memo.has(key))return memo.get(key);
    const src=get(s,source),dest=get(s,target);
    let result=null,prior=null;
    if(event==='finish'){
      const times=branch(s,src).flatMap(l=>Object.values(l.keys).flat()
        .map(([t])=>timelineFrame(s,l,t)).filter(t=>t!=null&&visible(s,l,t)));
      const last=segments(s,src).at(-1)?.to;
      result=times.length?Math.max(...times):last!=null&&visible(s,src,last)?last:null;
    }else for(let f=0;f<s.length;f++){
      if(!visible(s,src,f)||dest&&!visible(s,dest,f)){prior=null;continue}
      const a=pose(s,src,f,false),b=dest&&pose(s,dest,f,false);
      const inside=a.x>=0&&a.x<1280&&a.y>=0&&a.y<720;
      if(event==='enter'||event==='exit'){
        if(event==='enter'?inside&&!prior:!inside&&prior){result=f;break}
        prior=inside;
      }else if(event==='contact'){
        if(Math.hypot(a.x-b.x,a.y-b.y)<=value){result=f;break}
      }else{
        const d=a[axis]-(event==='pass'?b[axis]:value);
        if((prior!=null&&prior!==0&&d*prior<=0)||(event==='reach'&&d===0)){result=f;break}
        prior=d;
      }
    }
    memo.set(key,result);return result;
  }
  const start=(s,rx)=>{
    const t=trigger(s,rx);return t==null?null:t+rx.delay;
  };
  const end=rx=>Math.max(...Object.values(rx.keys).map(k=>k.at(-1)[0]));
  function animated(s,l,f,react){
    const p=basePose(s,l,f),rx=l.reaction;
    if(rx&&react){
      const t=start(s,rx);
      if(t!=null)for(const [key,track] of Object.entries(rx.keys)){
        if(f-t<track[0][0]||f-t>track.at(-1)[0])continue;
        const bounds=ranges(l)[key];
        p[key]=clamp(p[key]+sample(track,f-t),...bounds);
      }
    }
    if(l.limits)p.rotation=clamp(p.rotation,...l.limits);
    // Keys, reactions and limits describe turns away from the SVG's start.
    if(l.startAngle)p.rotation+=l.startAngle;
    if(l.placementAngle)p.rotation+=l.placementAngle;
    return p;
  }
  function mountAt(l,p,parent){
    const m=l.mount||identity;
    if(!l.pin)return m;
    // In parent space, place the child's hinge exactly on its pin. The
    // hinge is invariant under the child's own rotation and scale. Existing
    // position tracks stay intact, even while the pin takes precedence.
    const rotation=l.pin.keepAngle?parent.drawingRotation-parent.rotation:m[2];
    const [x,y]=vector([0,0,rotation,m[3]],p.x+p.pivot[0],p.y+p.pivot[1]);
    return [l.pin.at[0]-x,l.pin.at[1]-y,rotation,m[3]];
  }
  function pose(s,l,f,react=true){
    const p=animated(s,l,f,react);
    const parent=l.parent&&pose(s,get(s,l.parent),f,react);
    if(l.parent||l.mount||l.pivot){
      const base=parent?matrix(parent):identity;
      const world=compose(compose(base,mountAt(l,p,parent)),local(p));
      [p.x,p.y,p.rotation,p.scale]=world;
      if(parent)p.opacity*=parent.opacity;
    }
    if(l.svg)p.drawingRotation=parent?.svg?.asset===l.svg.asset?parent.drawingRotation:p.rotation;
    return p;
  }
  function inherited(s,l,f){
    const parent=l.parent&&pose(s,get(s,l.parent),f);
    return compose(parent?matrix(parent):identity,mountAt(l,l.pin&&animated(s,l,f,true),parent));
  }
  function attach(s,l,id,f){
    check(visual(l)&&Number.isInteger(f)&&f>=0&&f<s.length,'Choose a visual layer and frame.');
    if((l.parent??null)===id)return;
    const before=inherited(s,l,f);
    if(id!==null){
      const p=get(s,id);
      check(visual(p)&&p!==l&&!ancestors(s,p).includes(l),'A part cannot be parented to itself or its children.');
      check(!locked(s,p),'Unlock the parent first.');
      l.mount=compose(inverse(matrix(pose(s,p,f))),before);
      l.parent=id;
    }else{
      delete l.parent;l.mount=before;
    }
    delete l.pin;
  }
  function visible(s,l,f){
    return !l.hidden&&!!segmentAt(s,l,f)&&
      ancestors(s,l).every(p=>!p.hidden&&(p.type==='folder'&&!p.trim||!!segmentAt(s,p,f)));
  }
  function validate(s,l){
    if(l.placementAngle!==undefined)check(visual(l)&&Number.isFinite(l.placementAngle)&&Math.abs(l.placementAngle)<=360,
      'Choose a drawing tilt between −360° and 360°.');
    if(l.startAngle!==undefined)check(l.svg&&Number.isFinite(l.startAngle)&&Math.abs(l.startAngle)<=7200,
      'Check the starting angle on '+l.name+'.');
    if(l.parent!=null){check(visual(l)&&typeof l.parent==='string'&&l.parent,'Only visual layers can be attached.');ancestors(s,l)}
    if(l.mount!=null)check(visual(l)&&Array.isArray(l.mount)&&l.mount.length===4&&l.mount.every(Number.isFinite)&&l.mount[3]>0,'Invalid joint transform.');
    for(const name of ['role','joint','baseType','facing','actions'])if(l[name]!=null)
      check(visual(l)&&typeof l[name]==='string'&&l[name].length<=120,'Check the rig label on '+l.name+'.');
    for(const name of ['pivot','limits'])if(l[name]!=null){
      const v=l[name];
      check(visual(l)&&Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=50000)&&
        (name==='pivot'||v[0]<=v[1]),'Check the pivot or joint limits on '+l.name+'.');
    }
    if(l.pin!=null){
      check(object(l.pin)&&l.pivot&&l.svg&&get(s,l.parent)?.svg?.asset===l.svg.asset&&
        typeof l.pin.keepAngle==='boolean'&&Array.isArray(l.pin.at)&&l.pin.at.length===2&&
        l.pin.at.every(v=>Number.isFinite(v)&&Math.abs(v)<=50000),'Invalid SVG pin on '+l.name+'.');
      only(l.pin,['at','keepAngle']);
    }
    if(l.type==='folder')check(!l.segments&&!l.follow,'Folders use the timing of their contents.');
    if(l.trim!==undefined)check(l.type==='folder'&&Array.isArray(l.trim)&&l.trim.length===2&&
      l.trim.every(Number.isInteger)&&l.trim[0]>=0&&l.trim[0]<=l.trim[1]&&l.trim[1]<s.length,'Check the folder trim on '+l.name+'.');
    if(l.crop!=null)check(l.type==='image'&&Array.isArray(l.crop)&&l.crop.length===4&&l.crop.every(n=>Number.isFinite(n)&&n>=0)&&l.crop[2]>0&&l.crop[3]>0,'Invalid image bounds.');
    const rx=l.reaction;
    if(rx==null)return;
    only(rx,['source','target','event','axis','value','delay','keys']);
    const needsTarget=['pass','contact'].includes(rx.event);
    check(visual(l)&&Object.hasOwn(events,rx.event)&&visual(get(s,rx.source))&&
      (needsTarget?visual(get(s,rx.target))&&rx.target!==rx.source:rx.target==null),'Choose a valid event and its participants.');
    check(['x','y'].includes(rx.axis??'x')&&Number.isInteger(rx.delay)&&Math.abs(rx.delay)<=1800&&
      (!['reach','contact'].includes(rx.event)||Number.isFinite(rx.value)&&Math.abs(rx.value)<=20000&&
        (rx.event!=='contact'||rx.value>=0)),'Check the event position and delay.');
    const props=ranges(l);
    check(object(rx.keys)&&Object.keys(rx.keys).length,'Choose a property to animate for this reaction.');
    only(rx.keys,Object.keys(props));
    for(const track of Object.values(rx.keys)){
      check(Array.isArray(track)&&track.length&&track.length<=240,'Use 1–240 reaction keys.');
      let last=-1;
      for(const pair of track){
        check(Array.isArray(pair)&&pair.length===2&&Number.isInteger(pair[0])&&pair[0]>last&&pair[0]<=1800&&
          Number.isFinite(pair[1])&&Math.abs(pair[1])<=20000,'Check the relative keyframes on '+l.name+'.');
        last=pair[0];
      }
    }
  }
  // A folder trim is a visibility window. Retain even the child clips and
  // keys entirely outside it so reopening an edge recovers the whole pose.
  function span(s,l,untrimmed=false){
    if(l.trim&&!untrimmed)return [{from:l.trim[0],to:l.trim[1],source:l.trim[0]}];
    return extent(s,branch(s,l),l);
  }
  function extent(s,parts,ignore){
    const ticks=[];
    for(const part of parts){
      if(part.type==='folder'){
        if(part!==ignore&&part.trim)ticks.push(...part.trim);
      }else for(const p of segments(s,part))ticks.push(p.from,p.to);
      for(const [,points] of Object.entries(part.keys))for(const [f] of points){
        const t=part.type==='folder'?f:timelineFrame(s,part,f);if(t!=null)ticks.push(t);
      }
    }
    if(!ticks.length)return [];
    const from=Math.min(...ticks);
    return [{from,to:Math.max(...ticks),source:from}];
  }
  // An imported rig often has dozens of still drawings filling the whole
  // scene. The folder already controls their visibility. There is no local
  // animation to shift, and sliding these would pin the folder in place.
  function movingParts(s,l){
    const parts=branch(s,l);
    if(!l.trim||parts.some(p=>p.type==='folder'&&(p.fade||p.motion!=='still')))return parts;
    return parts.filter(p=>p.type==='folder'||p.type==='art'||p.segments||p.follow||
      p.from||p.to!==s.length-1||p.fade||p.motion!=='still'||Object.keys(p.keys).length);
  }
  function slideBounds(s,l,parts=movingParts(s,l)){
    const p=extent(s,parts)[0];
    return [l.trim[0]-p.from,l.trim[0]+s.length-1-p.to];
  }
  function slide(s,l,op){
    const p=span(s,l)[0];
    check(p&&op.action==='move'&&Number.isInteger(op.to)&&op.to>=0&&op.to+p.to-p.from<s.length,
      'Move the folder within the timeline. Cut individual clips inside it.');
    const delta=op.to-p.from;
    if(!delta)return;
    const parts=movingParts(s,l),ids=new Set(parts.map(x=>x.id));
    if(l.trim){
      const [min,max]=slideBounds(s,l,parts);
      check(op.to>=min&&op.to<=max,'Keep the folder’s contents inside the scene.');
    }
    for(const part of parts){
      if(part.trim)part.trim=part.trim.map(t=>t+delta);
      if(part.follow&&ids.has(part.follow.id))continue;
      if(part.segments){
        if(part.follow){
          part.segments=segments(s,part);
          part.segmentAnchor=anchor(s,part);
        }
        for(const piece of part.segments){piece.from+=delta;piece.to+=delta}
      }else if(part.type!=='folder'){
        const f=segments(s,part)[0].from;
        moveClip(s,part,{action:'move',frame:f,to:f+delta});
      }else for(const points of Object.values(part.keys))for(const p of points)p[0]+=delta;
    }
  }
  const degrees=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI;
  function turnDelta([x,y],from,to){
    const angle=p=>Math.atan2(p[1]-y,p[0]-x);
    return degrees(angle(to)-angle(from));
  }
  function rotationKey(s,l,f,delta){
    const t=sourceTime(s,l,f),track=new Map(l.keys.rotation||[]);
    check(t!=null,'Move the playhead onto the joint’s clip first.');
    const start=track.size?sample(l.keys.rotation,t):l.rotation;
    if(!track.size&&t>l.from)track.set(l.from,l.rotation);
    const limits=l.limits||[-7200,7200];
    track.set(t,clamp(clamp(start,...limits)+delta,...limits));
    return {id:l.id,keys:{rotation:[...track].sort((a,b)=>a[0]-b[0])}};
  }
  function turn(s,l,f,from,to){
    const center=point(matrix(pose(s,l,f)),...l.pivot);
    return rotationKey(s,l,f,turnDelta(center,from,to));
  }
  // Solve two hinged links in world space. Preserve the existing bend,
  // then key only the two local rotation tracks at the playhead.
  function aim(s,l,f,dx,dy){
    const joints=ancestors(s,l).filter(p=>p.pivot||p.joint);
    const tip=joints.length>=2;
    if(!tip&&(l.pivot||l.joint))joints.unshift(l);
    check(joints.length>=2,'Set a pivot on two connected joints first.');
    const [outer,inner]=joints;
    const hinge=p=>point(matrix(pose(s,p,f)),...(p.pivot||[0,0]));
    const [ax,ay]=hinge(inner),[bx,by]=hinge(outer);
    const p=pose(s,l,f),[cx,cy]=tip?hinge(l):[p.x,p.y];
    const a=Math.hypot(bx-ax,by-ay),b=Math.hypot(cx-bx,cy-by);
    check(a>.01&&b>.01,'Place the hinges at different locations.');
    const x=cx+dx-ax,y=cy+dy-ay;
    const old=Math.atan2(by-ay,bx-ax),bend=Math.atan2(cy-by,cx-bx)-old;
    const elbow=(Math.sin(bend)<0?-1:1)*Math.acos(clamp((x*x+y*y-a*a-b*b)/(2*a*b),-1,1));
    const shoulder=Math.atan2(y,x)-Math.atan2(b*Math.sin(elbow),a+b*Math.cos(elbow));
    const independent=outer.pin?.keepAngle&&get(s,inner.parent)?.svg?.asset===outer.svg.asset;
    return [rotationKey(s,inner,f,degrees(shoulder-old)),
      rotationKey(s,outer,f,degrees(elbow-bend+(independent?shoulder-old:0)))];
  }
  // Export just the actor, leaving references to this specific shot behind.
  function extract(s,l){
    const actor=root(s,l),ids=new Set(branch(s,actor).map(p=>p.id));
    check(visual(actor),'Choose a visual layer.');
    const layers=structuredClone(s.layers.filter(p=>ids.has(p.id)));
    for(const part of layers){
      const rx=part.reaction;
      if(rx&&(!ids.has(rx.source)||(rx.target&&!ids.has(rx.target))))delete part.reaction;
      if(part.follow&&!ids.has(part.follow.id)){
        const pieces=segments(s,part);
        if(part.segments){part.segments=pieces;delete part.segmentAnchor}
        else Object.assign(part,{from:pieces[0].from,to:pieces[0].to});
        part.follow=null;
      }
    }
    return {name:actor.name,length:s.length,layers};
  }
  return {aim,turn,turnDelta,extract,visual,controls,children,ancestors,root,branch,locked,tree,svgRoot,sceneTrack,tracks,vector,point,inverse,matrix,local,events,trigger,start,end,
    pose,inherited,attach,visible,validate,span,slideBounds,slide,clear:s=>cache.delete(s)};
}
if(typeof module!=='undefined')module.exports=setupRig;
