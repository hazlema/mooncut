// The original SVG stays in an inert XML document. Only detached image
// decoders see drawing content. The editor never inserts imported markup.
const SvgRig=(()=>{
  const limit=3000000;
  const keep=new Set(['defs','style','title','desc','metadata','linearGradient','radialGradient','filter','symbol','clipPath','mask','pattern','marker']);
  const mime='image/svg+xml',serializer=new XMLSerializer();
  const isSvg=file=>file.type===mime||/\.svg$/i.test(file.name);
  function parse(xml){
    if(typeof xml!=='string'||new Blob([xml]).size>limit)throw Error('Use a layered SVG under 3 MB.');
    if(/<!DOCTYPE[^>]*\[|<!ENTITY|<\?xml-stylesheet/i.test(xml))throw Error('Use a self-contained SVG.');
    const doc=new DOMParser().parseFromString(xml,mime),root=doc.documentElement;
    if(root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror'))
      throw Error('Choose a valid SVG drawing.');
    const nodes=[...doc.querySelectorAll('*')];
    if(nodes.length>5000)throw Error('Simplify the drawing or import it as one image.');
    for(const el of nodes){
      if(/^(script|foreignObject|animate.*|set|discard|iframe|image|audio|video)$/i.test(el.localName))
        throw Error('Import a static vector drawing without scripts or embedded media.');
      for(const a of el.attributes){
        if(/^on/i.test(a.localName)||a.localName==='href'&&!a.value.trim().startsWith('#')||
          /url\(\s*['"]?\s*(?![#'"\s])/i.test(a.value))throw Error('Use only internal references in the SVG.');
      }
      if(el.localName==='style'&&/@import|url\(\s*["']?\s*(?![#'"\s])/i.test(el.textContent))
        throw Error('Use local SVG styles only.');
    }
    if(root.hasAttribute('data-mooncut-rig')&&root.getAttribute('data-mooncut-rig')!=='1')
      throw Error('This SVG uses an unsupported rig version.');
    return root;
  }
  // Convert between absolute root viewBox units and the drawing workspace.
  // The raster size is for decoding only. It never replaces the SVG's dimensions.
  function geometry(root){
    const vb=root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)||
      [0,0,parseFloat(root.getAttribute('width')),parseFloat(root.getAttribute('height'))];
    if(vb.length!==4||!vb.every(Number.isFinite)||vb[2]<=0||vb[3]<=0)throw Error('Give the SVG a viewBox or pixel dimensions.');
    const fit=Math.min(880/vb[2],490/vb[3]),w=Math.max(1,Math.round(vb[2]*fit)),h=Math.max(1,Math.round(vb[3]*fit));
    const aspect=root.getAttribute('preserveAspectRatio')||'xMidYMid meet';
    const scale=(aspect.includes('slice')?Math.max:Math.min)(w/vb[2],h/vb[3]);
    const factors=aspect.includes('none')?[w/vb[2],h/vb[3]]:[scale,scale];
    const align=[aspect.includes('xMin')?0:aspect.includes('xMax')?1:.5,aspect.includes('YMin')?0:aspect.includes('YMax')?1:.5];
    const origin=[w,h].map((size,i)=>[640,360][i]-size/2+(size-vb[i+2]*factors[i])*align[i]-vb[i]*factors[i]);
    return {vb,w,h,
      fromSvg:(pair,delta=false)=>pair.map((n,i)=>n*factors[i]+(delta?0:origin[i])),
      toSvg:(pair,delta=false)=>pair.map((n,i)=>(n-(delta?0:origin[i]))/factors[i])
    };
  }
  function pair(el,attr){
    if(!el.hasAttribute(attr))return;
    const values=el.getAttribute(attr).trim().split(/[\s,]+/).map(Number);
    if(values.length!==2||!values.every(Number.isFinite))throw Error('Check '+attr+' in the SVG. Use two numbers.');
    return values;
  }
  function label(el,fallback){
    return (el.getAttribute('data-mooncut-name')||el.getAttribute('inkscape:label')||el.getAttribute('aria-label')||
      [...el.children].find(x=>x.localName==='title')?.textContent||el.id||fallback).trim().slice(0,80)||fallback;
  }
  const mouth=el=>Scene.speech.shape(el.getAttribute('data-role'))||Scene.speech.shape(el.id)||
    Scene.speech.shape(label(el,''));
  const hasMouth=root=>!!root.querySelector('[data-mouth]')||[...root.querySelectorAll('*')].some(mouth);
  // Unit 404 marks the neck with an invisible circle. Its center is local to
  // the containing groups, while MoonCut pivots use root viewBox coordinates.
  function unitRig(root,named){
    const head=root.querySelector('g#head'),neck=root.querySelector('circle#neck'),body=root.querySelector('g#body');
    if(!head||!neck||!body||![...named].some(el=>head.contains(el)))return;
    let point=new DOMPoint(+neck.getAttribute('cx'),+neck.getAttribute('cy'));
    for(let el=neck;el!==root;el=el.parentElement){
      const list=el.transform?.baseVal;
      for(let i=(list?.numberOfItems||0)-1;i>=0;i--)point=point.matrixTransform(list.getItem(i).matrix);
    }
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return;
    if(!root.hasAttribute('data-base-type'))root.setAttribute('data-base-type','Portrait');
    if(!root.hasAttribute('data-facing'))root.setAttribute('data-facing','Front');
    if(!head.hasAttribute('data-pivot'))head.setAttribute('data-pivot',point.x+' '+point.y);
    head.setAttribute('data-joint','Neck');
    const roles={head:'Head',body:'Torso','eye-l':'Left eye','eye-r':'Right eye','brow-l':'Left brow','brow-r':'Right brow'};
    const followers=new Set();
    for(const el of root.querySelectorAll('#head,#body,#eye-l,#eye-r,#brow-l,#brow-r,[data-wobble],[id^="antenna"]')){
      named.add(el);
      if(Object.hasOwn(roles,el.id)){
        if(!el.hasAttribute('data-role'))el.setAttribute('data-role',roles[el.id]);
        if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label',roles[el.id]);
      }
      // Antennas and hair drawn behind the head are siblings in the SVG.
      // Parent just their motion, preserving the original paint order.
      if(el!==head&&el!==body&&el.parentElement===head.parentElement)followers.add(el);
    }
    return {head,followers};
  }
  // An avatar can have hundreds of unnamed paths. Keep the painted runs on
  // either side of each moving feature together, in their stacking order.
  function prepareAvatar(root){
    const named=new Set([...root.querySelectorAll('*')].filter(mouth)),containers=new Set();
    if(!named.size)return;
    const authored=root.querySelector('[data-joint],[data-mooncut-id]');
    const unit=authored?null:unitRig(root,named);
    for(const el of named){
      for(let p=el.parentElement;p&&p!==root;p=p.parentElement)containers.add(p);
    }
    for(const el of named)if(!containers.has(el))el.setAttribute('data-part','');
    for(const el of containers)el.removeAttribute('data-part');
    if(authored)return;
    for(const el of [root,...containers]){
      let run;
      for(const child of [...el.children]){
        if(keep.has(child.localName)||named.has(child)||containers.has(child)||child.matches('[data-part],[data-role]')){
          run=null;continue;
        }
        if(!run){
          run=root.ownerDocument.createElementNS(root.namespaceURI,'g');
          run.setAttribute('data-part','');el.insertBefore(run,child);
        }
        run.append(child);
      }
    }
    return unit;
  }
  function isolate(el,root,{vb,w,h},viseme){
    let part=el.cloneNode(true);
    // Hidden mouth drawings are valid swap poses. Expose only this detached
    // copy to the image decoder, keeping the source SVG's resting expression.
    if(viseme){
      part.removeAttribute('visibility');
      part.style.setProperty('visibility','visible','important');
      part.style.setProperty('display','inline','important');
      part.style.setProperty('opacity','1','important');
    }
    for(let node=el;node!==root;node=node.parentElement){
      const parent=node.parentElement,wrap=parent.cloneNode(false);
      for(const child of parent.children){
        if(child===node)wrap.append(part);
        else if(keep.has(child.localName))wrap.append(child.cloneNode(true));
      }
      part=wrap;
    }
    part.setAttribute('viewBox',vb.join(' '));part.setAttribute('width',w);part.setAttribute('height',h);
    return serializer.serializeToString(part);
  }
  function bounds(c,img,w,h){
    c.clearRect(0,0,w,h);c.drawImage(img,0,0,w,h);
    const data=c.getImageData(0,0,w,h).data;
    let left=w,right=-1,top=h,bottom=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[4*(y*w+x)+3]){
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y;
    }
    return right<0?null:[left,top,right-left+1,bottom-top+1];
  }
  async function read(xml,name){
    const root=parse(xml),space=geometry(root),{w,h}=space;
    const stage=document.createElement('canvas');stage.width=w;stage.height=h;
    const c=stage.getContext('2d',{willReadFrequently:true});
    const stem=name.replace(/(?:-rigged)?\.svg$/i,'').trim().slice(0,80)||'Actor';
    const draft={name:stem,length:150,layers:[]},nodes=new Map(),images=new Map(),raws=new Map();
    const saved=root.hasAttribute('data-mooncut-rig');
    const unit=saved?null:prepareAvatar(root);
    let count=0,bytes=0;
    function add(el,type,title,props){
      if(nodes.size>=100)throw Error('Use up to 100 parts and groups. Simplify the SVG or add it as one image.');
      const id=saved?el.getAttribute('data-mooncut-id'):'p'+(nodes.size+1);
      if(!/^p[1-9]\d{0,5}$/.test(id)||nodes.has(id))throw Error('The SVG rig has a missing or duplicate part ID.');
      const l=Scene.layer(id,type,title,draft.length,props);
      l.svg={asset:'draft',part:id};
      nodes.set(id,{el,x:l.x,y:l.y});
      draft.layers.push(l);
      return l;
    }
    async function visit(el){
      const group=el===root||!el.hasAttribute('data-part')&&['g','a','svg','switch'].includes(el.localName);
      if(group){
        const children=[];
        for(const child of el.children){
          if(keep.has(child.localName))continue;
          const part=await visit(child);if(part)children.push(part);
        }
        if(!children.length)return;
        const average=k=>children.reduce((n,p)=>n+p[k],0)/children.length;
        const title=el===root?root.getAttribute('data-mooncut-name')||stem:label(el,'Group '+(nodes.size+1));
        const folder=add(el,'folder',title,{x:el===root?640:average('x'),y:el===root?360:average('y')});
        for(const child of children)child.parent=folder.id;
        return folder;
      }
      if(!['g','path','circle','ellipse','rect','line','polyline','polygon','text','use'].includes(el.localName))return;
      const viseme=mouth(el);
      const svg=isolate(el,root,space,viseme);bytes+=svg.length;
      if(++count>150||bytes>12000000)throw Error('This drawing is too complex to separate. Simplify it or add it as one image.');
      const raw=await fileData(new Blob([svg],{type:mime})),img=await decode('image',raw),crop=bounds(c,img,w,h);
      if(!crop)return;
      const [x,y,cw,ch]=crop;
      const part=add(el,'image',label(el,'Part '+count),{crop,x:640-w/2+x+cw/2,y:360-h/2+y+ch/2});
      if(viseme)part.lips=viseme;
      if(el.hasAttribute('data-mouth')){
        const values=el.getAttribute('data-mouth').trim().split(/[\s,]+/).map(Number);
        if(values.length!==3||!values.every(Number.isFinite))throw Error('Use x, y and width for the mouth.');
        const [mx,my]=space.fromSvg(values.slice(0,2));
        part.lips=[mx-part.x,my-part.y,space.fromSvg([values[2],0],true)[0]];
        if(el.getAttribute('data-mouth-style')==='original')part.lipStyle='original';
      }
      part.asset=part.id;images.set(part.id,img);raws.set(part.id,raw);
      return part;
    }
    const actor=await visit(root);
    if(!actor)throw Error('No painted parts found. Try converting the drawing to paths.');
    if(unit?.followers.size){
      const head=draft.layers.find(l=>nodes.get(l.id).el===unit.head);
      if(head)for(const l of draft.layers)if(unit.followers.has(nodes.get(l.id).el))l.parent=head.id;
    }
    const voice=root.getAttribute('data-mooncut-voice');
    if(voice!==null)actor.voice=Scene.speech.isSound(voice)?
      {voice,voiceName:root.getAttribute('data-mooncut-voice-name'),direction:root.getAttribute('data-mooncut-direction')||''}:
      {voice,speed:+(root.getAttribute('data-mooncut-speed')??1),pitch:+(root.getAttribute('data-mooncut-pitch')??0)};
    // Resolve file-local links only after reading all parts, including forward references.
    for(const l of draft.layers){
      const {el}=nodes.get(l.id);
      if(saved){
        const parent=el.getAttribute('data-mooncut-parent');
        if(l===actor?parent!=null:!nodes.has(parent))throw Error('The SVG rig refers to a missing parent.');
        if(parent)l.parent=parent;
        const offset=pair(el,'data-mooncut-offset');
        if(offset){
          const [dx,dy]=space.fromSvg(offset,true);
          l.x+=dx;l.y+=dy;
        }
        const angle=el.getAttribute('data-mooncut-angle');
        if(angle!==null){
          if(!angle.trim()||!Number.isFinite(+angle))throw Error('Check the starting angle on '+l.name+'.');
          if(+angle)l.startAngle=+angle;
        }
      }
      for(const [key,attr] of Object.entries(SvgParts.labels)){
        const value=el.getAttribute('data-'+attr);
        if(value)l[key]=value.slice(0,120);
      }
      const limits=pair(el,'data-limits');
      if(limits)l.limits=limits;
      if(el.hasAttribute('data-pivot')){
        const edge=el.getAttribute('data-pivot').toLowerCase();
        if(!saved&&/^(bottom|top|left|right|center)$/.test(edge)){
          const w=(l.crop?.[2]||0)/2,h=(l.crop?.[3]||0)/2;
          l.pivot=[edge==='left'?-w:edge==='right'?w:0,edge==='top'?-h:edge==='bottom'?h:0];
        }else{
          const [x,y]=space.fromSvg(pair(el,'data-pivot'));
          l.pivot=[x-l.x,y-l.y];
        }
      }
      const pin=el.getAttribute('data-mooncut-pin');
      if(pin!==null){
        if(!saved||!l.parent||!l.pivot||!['follow','keep-angle'].includes(pin))
          throw Error('Check the pin on '+l.name+'. It needs a parent, a pivot and a valid pin mode.');
        l.pin={keepAngle:pin==='keep-angle'};
      }
    }
    SvgParts.rest(draft);
    return {draft,actorId:actor.id,nodes,root,space,images,raws,
      rigged:saved||draft.layers.some(l=>l.joint||l.pivot||l.lips)};
  }
  function writeActor(root,space,parts){
    const actor=parts.find(l=>!parts.some(p=>p.id===l.parent));
    if(actor?.voice){
      const {voice,speed,pitch,voiceName,direction}=actor.voice;
      root.setAttribute('data-mooncut-voice',voice);
      for(const [key,value] of Object.entries({'voice-name':voiceName,direction,speed,pitch})){
        if(value!=null)root.setAttribute('data-mooncut-'+key,value);
        else root.removeAttribute('data-mooncut-'+key);
      }
    }
    for(const l of parts)if(Array.isArray(l.lips)){
      const [u,v,w,h]=l.crop,[dx,dy,width]=l.lips;
      const center=space.toSvg([640-space.w/2+u+w/2+dx,360-space.h/2+v+h/2+dy]);
      const values=[...center,space.toSvg([width,0],true)[0]];
      const el=root.querySelector('[data-mooncut-id="'+l.svg.part+'"]');
      el.setAttribute('data-mouth',values.map(n=>+n.toFixed(5)).join(' '));
      if(l.lipStyle)el.setAttribute('data-mouth-style',l.lipStyle);
      else el.removeAttribute('data-mouth-style');
    }
  }
  // Voice casting belongs to this instance. Reusing it creates a fresh rig
  // without rewriting the shared original or including its scene's lines.
  function source(project,l){
    const xml=files.get(l.svg.asset);
    const parts=project.layers.filter(p=>p.svg?.asset===l.svg.asset);
    if(!parts.some(p=>p.voice||Array.isArray(p.lips)))return xml;
    const root=parse(xml);
    for(const el of root.querySelectorAll('[data-mouth]')){
      if(parts.some(p=>p.svg.part===el.getAttribute('data-mooncut-id')&&Array.isArray(p.lips)))continue;
      el.removeAttribute('data-mouth');el.removeAttribute('data-mouth-style');
    }
    writeActor(root,geometry(root),parts);
    return serializer.serializeToString(root);
  }
  function write(drawing,draft){
    const {root,nodes,space}=drawing;
    const numbers=pair=>pair.map(n=>Number(n.toPrecision(14))).join(' ');
    root.setAttribute('data-mooncut-rig','1');
    for(const l of draft.layers){
      const {el,x,y}=nodes.get(l.id);
      const attr=(key,value)=>value==null?el.removeAttribute('data-'+key):el.setAttribute('data-'+key,value);
      attr('mooncut-id',l.id);attr('mooncut-parent',l.parent);attr('mooncut-name',l.name);
      attr('mooncut-pin',l.pin?(l.pin.keepAngle?'keep-angle':'follow'):null);
      attr('mooncut-angle',l.startAngle||null);
      attr('mooncut-offset',Math.hypot(l.x-x,l.y-y)<1e-9?null:numbers(space.toSvg([l.x-x,l.y-y],true)));
      attr('pivot',l.pivot?numbers(space.toSvg([l.x+l.pivot[0],l.y+l.pivot[1]])):null);
      attr('limits',l.limits?numbers(l.limits):null);
      for(const [key,name] of Object.entries(SvgParts.labels))attr(name,l[key]);
    }
    writeActor(root,space,draft.layers);
    const xml=serializer.serializeToString(root);
    if(new Blob([xml]).size>limit)throw Error('The rigged SVG is over 3 MB. Simplify the artwork before saving.');
    return xml;
  }
  function save(xml){
    const root=parse(xml),name=root.getAttribute('data-mooncut-name')||'Actor';
    const filename=name.replace(/[\\/:*?"<>|]/g,'-').replace(/-rigged$/i,'')+'-rigged.svg';
    download(new Blob([xml],{type:mime}),filename);
    return filename;
  }
  function insert(base,drawing,draft,at){
    const source='file'+(++serial),ids=new Map(),xml=write(drawing,draft);
    for(const key of drawing.images.keys())ids.set(key,'file'+(++serial));
    const result=SvgParts.insert(base,draft,source,ids,at);
    files.set(source,xml);
    for(const [key,id] of ids){files.set(id,drawing.raws.get(key));assets.set(id,drawing.images.get(key))}
    return result;
  }
  async function use(drawing,draft,at=frame){
    const base=scene,root=Scene.get(draft,drawing.actorId);
    if(Scene.speech.actor(draft,root))at=await Workspace.choosePlacement(at,'“'+root.name+'”');
    if(at===null)return false;
    if(scene!==base||recording||drag)throw Error('The scene changed during import. Try again.');
    const {project,actor}=insert(base,drawing,draft,at);
    folded.delete(actor.id);Workspace.imported(project,[actor]);$('#scroll').scrollTop=0;
    const tip=draft.layers.some(l=>l.pin)?'Alt-drag a pinned piece to turn it at the playhead.':'Alt-drag to move a single part.';
    const msg=bubble('agent','Added '+actor.name+' with '+drawing.images.size+' editable pieces. Drag to move the whole drawing. '+tip);
    action(msg,'Edit SVG rig',()=>{
      const current=Scene.get(scene,actor.id);
      if(current?.svg?.asset!==actor.svg.asset){toast('Select the drawing in the timeline to edit its rig.');return}
      edit(current);
    });
    scrollChat();
    return true;
  }
  async function edit(l){
    const base=scene;
    pause();
    try{
      const drawing=await read(source(base,l),l.name);
      if(!drawing.nodes.has(l.svg.part))throw Error('This part is missing from the source SVG.');
      if(scene!==base||dialog.open||recording||drag)throw Error('Select the SVG part again to edit its rig.');
      svgEditor(drawing,l);
    }catch(error){toast(error.message||'Could not read the SVG rig.')}
  }
  async function open(file,mode='auto'){
    if(!file||recording)return;
    pause();
    const base=scene,at=frame;
    try{
      if(file.size>limit)throw Error('Use a layered SVG under 3 MB.');
      const drawing=await read(await file.text(),file.name);
      if(scene!==base||dialog.open||recording||drag)throw Error('The scene changed during import. Try again.');
      if(mode==='demo'){
        const {project,actor}=insert({name:'Wave goodbye',length:150,layers:[Template.demo().layers[0]]},drawing,drawing.draft);
        fresh(flybyScene(project,actor),57);folded.add('ship');folded.add(actor.id);refresh();selectLayer(actor.id);
        const msg=bubble('agent','The bear waves after the spaceship passes. Drag the spaceship clip later, then replay to see the timing follow. Choose All parts in the timeline to edit the bear’s joints and green reaction strips.');
        action(msg,'Replay',()=>play(0));action(msg,'Edit wave',()=>reactionDialog(scene.layers.find(l=>l.role==='Right hand')?.id));
        scrollChat();return;
      }
      if(mode==='edit'||!drawing.rigged)svgEditor(drawing,null,file);
      else await use(drawing,drawing.draft,at);
    }catch(error){toast(error.message||'Could not read the SVG.')}
  }
  return {open,edit,save,use,insert,read,write,parse,isSvg,hasMouth,source};
})();
