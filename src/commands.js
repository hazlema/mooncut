// Small offline shortcuts. Layer names, tags, custom channels and saved
// motions come from the open project, never from a list of supported nouns.
const Commands=(()=>{
  // Only infer a project length when the words describe the whole video.
  // "Hold the sign for 2 seconds" and "turn at 2s" are cues for the director.
  function timing(text){
    if(/^\s*(?:\{|\x60|(?:please )?(?:add|create|write|put) (?:a |the )?(?:text|title|caption)\b)/i.test(text))return;
    const line=text.toLowerCase().replace(/"[^"]*"|“[^”]*”/g,' ').replace(/\s+/g,' ').trim();
    const amount=/\b(\d+(?:\.\d+)?)\s*[-–—]?\s*(seconds?|secs?|s|minutes?|mins?|frames?)\b/g;
    for(const match of line.matchAll(amount)){
      const before=line.slice(0,match.index).trim().replace(/(?: (?:to|of|is|should be|should last|should run|to last|to be|to run|last|run)(?: for)?)?:?$/,'');
      const after=line.slice(match.index+match[0].length).replace(/^[ -]long\b/,'').trim().replace(/[.!?]+$/,'');
      const project=/\b(?:video|movie|clip|animation|loop|scene|shot|project|film|duration|total length)\b/;
      const subject=before.replace(/^(?:please )?(?:make|set|change|extend|shorten|retime|resize|trim) /,'')
        .replace(/^(?:the |my |this |our |a |an )?(?:whole |entire |total )?/,'').replace(/ (?:duration|length)$/,'');
      const simple=(!subject||/^(it|length|a|an)$/.test(subject)||subject.match(project)?.[0]===subject);
      const noun=after.match(project);
      const describesVideo=noun?.index===0||/^(?:in )?total\b/.test(after)||
        /\b(?:video|movie|animation|scene|project|film|duration|total length)(?: length)?$/.test(before);
      const only=simple&&(!after||noun?.[0]===after||/^(?:please|(?:in )?total)$/.test(after));
      if(!only&&!describesVideo)continue;
      const [,number,unit]=match;
      const length=Math.round(+number*(unit.startsWith('m')?60*Scene.fps:unit.startsWith('f')?1:Scene.fps));
      return {length,only};
    }
  }
  const wholeVideo=text=>/\b(?:video|movie|animation|film|project|scene|loop|duration|total length|whole clip|entire clip)\b/i.test(text);
  const allAssets=text=>/\b(?:all (?:the |my )?(?:uploaded |imported )?|(?:uploaded|imported|provided) )(?:rigged )?(?:assets|files|rigs|drawings|artwork|images)\b|\b(?:assets|files|rigs|drawings|artwork|images) (?:i |we |you |i've |we've )?(?:uploaded|imported|provided)\b/i.test(text);
  function retimeFrame(base,at,length,selected){
    return Scene.get(base,selected)?.speech?Math.min(at,length-1):Math.round(at*(length-1)/(base.length-1));
  }
  function prepare(base,at,length=base.length,selected){
    if(!Number.isInteger(length)||length<Scene.fps||length>60*Scene.fps)throw Error('Videos can be 1–60 seconds long.');
    if(length===base.length)return {project:base,at};
    return {project:Scene.resize(base,length),at:retimeFrame(base,at,length,selected)};
  }
  const norm=t=>t.toLowerCase().replace(/[’']/g,'').replace(/\.(svg|png|jpg|jpeg|gif|webp|mp3|wav|ogg)\b/g,'')
    .replace(/[^a-z0-9#%\u00c0-\uffff.-]+/g,' ').replace(/[.?]+$/,'').trim();
  function match(s,text) {
    let q=' '+norm(text)+' ',matched=[];
    const list=s.layers.flatMap(l=>[l.name,...(l.tags||[])].map(name=>({id:l.id,key:norm(name)})))
      .filter(m=>m.key).sort((a,b)=>b.key.length-a.key.length);
    for(const m of list) {
      const needle=' '+m.key+' ';
      if(!q.includes(needle))continue;
      matched.push(...list.filter(t=>t.key===m.key).map(t=>t.id));
      q=q.replaceAll(needle,' @ ');
    }
    return {ids:[...new Set(matched)],q:q.trim()};
  }
  function pinHint(l,op){
    if(l?.pin&&op.parent===undefined&&(['x','y'].some(k=>op.set?.[k]!=null||op.keys?.[k]!=null||op.reaction?.keys?.[k])||
      ['bounce','float','slide left','slide right'].includes(op.set?.motion)))
      return l.name+' is pinned. Rotate it, move its parent or unpin it in Rig & pivots.';
  }
  function applyModel(base,text,edits,targetsById){
    // Validate the whole transaction on a copy. A new ID can appear again
    // for animation, styling or placement without naming an existing layer.
    const next=Scene.apply(base,edits);
    for(const op of edits){
      const hint=pinHint(Scene.get(next,op.id),op);
      if(hint)throw Error(hint);
    }
    // A whole-scene preset has no named target. Literal words in a stock
    // direction (such as "sound") may happen to match an asset tag.
    const ids=targetsById??match(base,text).ids;
    if(!ids.length)return next;
    const targets=new Set(ids.flatMap(id=>Scene.members(base,Scene.get(base,id)).map(l=>l.id)));
    if(allAssets(text))for(const l of base.layers){
      if(l.svg||l.type==='image'||l.type==='background')targets.add(l.id);
    }
    const existing=new Map(base.layers.map(l=>[l.id,l]));
    const extra=edits.filter(op=>existing.has(op.id)&&!targets.has(op.id));
    if(!extra.length)return next;

    // A director may bring the foreground forward to insert something behind
    // it. Only allow that when the original visuals keep their relative order.
    const invalid=extra.find(op=>!op.order||Object.keys(op).some(k=>!['id','order'].includes(k))||existing.get(op.id).type==='audio');
    if(!invalid && next.layers.some(l=>!existing.has(l.id))){
      const stack=s=>s.layers.filter(l=>l.type!=='audio'&&existing.has(l.id)).map(l=>l.id).join(',');
      if(stack(base)===stack(next))return next;
    }
    const layer=existing.get((invalid||extra[0]).id);
    throw Error('The edit also targeted “'+layer.name+'”. Name that layer if you want to change it.');
  }
  const baseColors={red:'#ff333e',blue:'#368bff',pink:'#ff6699',gold:'#ffca38',white:'#ffffff',black:'#000000',
    purple:'#a262ee',green:'#32bc73',orange:'#ff852f',yellow:'#ffe159',teal:'#22bbba',cyan:'#00e4ff',violet:'#9e6bff'};
  function color(value) {
    const token=value.replace(/\s/g,'');
    if(Object.hasOwn(baseColors,token))return baseColors[token];
    if(/^#[0-9a-f]{6}$/.test(token))return token;
    if(/^#[0-9a-f]{3}$/.test(token))return '#'+[...token.slice(1)].map(c=>c+c).join('');
    if(typeof document==='undefined'||!/^[a-z]+$/.test(token))return;
    const c=document.createElement('canvas').getContext('2d');
    c.fillStyle='#123abc'; c.fillStyle=token;
    if(c.fillStyle!=='#123abc'&&/^#[0-9a-f]{6}$/.test(c.fillStyle))return c.fillStyle;
  }
  function plan(text,s,focus,frame=0) {
    const edits=[];
    const stop=(help,choices)=>({edits:[],help,choices});
    const unknown=()=>stop('I couldn’t match that edit. Nothing changed. Select a layer or use @ to name it. For open-ended directions, choose an AI director.');
    const parts=text.trim().split(/[\n;]|\s+(?:and then|then|and)\s+(?=(?:make|change|set|add|move|turn|hide|show|fade|spin|rotate|scale|color)\b)/i)
      .flatMap(line=>{
        const phrases=line.split(/\s+and\s+/i);
        return phrases.length>1&&phrases.every(p=>match(s,p).ids.length===1)?phrases:[line];
      });
    // Preserve the exact case and punctuation of title text.
    const title=text.trim().match(/^(?:please )?(?:add|create|write|put)\s+(?:a |the )?(?:text|title|caption)(?:\s+(?:that says|saying|reading))?\s*[: ]\s*["“]?(.+?)["”]?$/i);
    if(title)return {edits:[{id:Scene.uid(s),add:'text',set:{name:'Title',text:title[1],y:590,fade:8}}]};
    for(const raw of parts){
      const line=raw.replace(/[.!?]+$/,'').trim();
      if(!line)continue;
      const add=norm(line).match(/^(?:please )?(?:add|create|draw)\s+(?:a |an )?(?:(\w+|#[a-f0-9]+) )?(\w+)$/);
      if(add&&Scene.shapes.includes(add[2])){
        const fill=add[1]?color(add[1]):'#bca6ff';if(!fill)return unknown();
        edits.push({id:Scene.uid(s,'shape'+edits.length+'x'),add:add[2],set:{color:fill}});continue;
      }
      const {ids,q}=match(s,line);
      const candidates=ids.length?ids:s.layers.filter(l=>l.type!=='audio').map(l=>l.id);
      if(ids.length>1)return stop('Which layer should I change? Nothing has been applied.',ids);
      const pronoun=/\b(it|this|that|selected|its)\b/.test(q);
      let l=Scene.get(s,ids[0]??(pronoun?focus:null));
      const words=q.replace(/\b(?:please|can you|could you|would you|lets|i want|the|a|an|his|her|its|this|that|selected|layer|it)\b/g,' ')
        .replace(/\s+/g,' ').trim();
      // Allow a named channel or saved action to identify a unique owner.
      if(!l&&!ids.length){
        const owners=s.layers.filter(t=>[...Object.keys(Scene.ranges(t)),...Object.keys(t.clips||{})].some(k=>words.split(' ').includes(k)));
        if(owners.length===1)l=owners[0];
      }
      if(!l)return stop('Which layer should I change? Pick a layer to continue.',candidates);
      const id=l.id;
      let cmd=words.replace('@',' ').replace(/\s+/g,' ').trim();
      const op={id,set:{}},set=op.set;
      const clean=cmd.replace(/^(?:make|turn|paint|color|colour|recolor|tint|change|set|give|move|put)\s+/,'')
        .replace(/^(?:color|colour|tint)\s+/,'').replace(/^(?:to|into|is)\s+/,'');
      const tint=color(clean.replace(/^(?:a |an )/,''));
      const range=cmd.match(/\b(?:from )?(?:frames? )?(\d+)\s*(?:through|to|[-–—])\s*(?:frame )?(\d+)$/);
      const at=cmd.match(/\b(?:at|around|by|on|to|until|till|from|frame) (?:frame )?(\d+)$/);
      const abs=at?+at[1]:null;
      const relative=cmd.match(/(?:^| )(\d+) frames? (later|earlier|sooner)$/);
      const action=cmd.slice(0,range?.index??relative?.index??at?.index??cmd.length).trim()
         .replace(/^(?:have|add|make|play|move|set|change|animate) /,'');
      const number=clean.match(/^(\w+) (?:to |by )?(-?\d+(?:\.\d+)?)(%)?$/);
      const props=Scene.ranges(l);
      const named=Object.keys(props).find(k=>[k,k+'s',k+'ing'].includes(action));
      const peakChannel=Object.keys(l.keys).length===1?Object.keys(l.keys)[0]:null;
      const inGap=()=>stop('Choose a frame inside a segment of '+l.name+'.');
      const when=t=>abs??(t+Number(relative[1])*(relative[2]==='later'?1:-1));
      const clips=Object.keys(l.clips||{}).filter(k=>action.split(' ').some(w=>w===k||w===k+'ing'||w===k+'s'||w==='a'+k));
      if(tint)set.color=tint;
      else if(/^(?:reset|restore|original|remove) (?:color|tint)$/.test(cmd))set.color=null;
      else if(/^(?:hide|mute|silence|show|unmute|restore)$/.test(cmd))set.hidden=/^(?:hide|mute|silence)$/.test(cmd);
      else if(/^(?:bring to front|send to back)$/.test(cmd))op.order=cmd.endsWith('front')?'front':'back';
      else if(/^\d+% (?:bigger|larger|smaller)$/.test(clean))set.scale=l.scale*(1+parseInt(clean)/100*(clean.includes('smaller')?-1:1));
      else if(/^(?:bigger|larger|smaller|twice as big|half as big)$/.test(clean))
        set.scale=l.scale*({smaller:.75,'twice as big':2,'half as big':.5}[clean]||1.25);
      else if(/^(?:top|bottom|left|right|center|middle)(?: (?:left|right|corner|center))?(?: corner)?$/.test(clean.replace(/^(?:at |in )/,''))){
        if(/left|right|center|middle/.test(clean))set.x=clean.includes('left')?250:clean.includes('right')?1030:640;
        if(/top|bottom|center|middle/.test(clean))set.y=clean.includes('top')?155:clean.includes('bottom')?565:360;
      } else if(Scene.motion.includes(clean.replace(/^motion /,'')))set.motion=clean.replace(/^motion /,'');
      else if(/^rotate (?:by )?-?\d+(?: degrees)?$/.test(cmd))set.rotation=l.rotation+Number(cmd.match(/-?\d+/)[0]);
      else if(number&&Object.hasOwn(props,number[1]))set[number[1]]=+number[2]/(number[3]?100:1);
      else if(/^\d+% (?:opacity|opaque|size|scale|volume)$/.test(clean))set[clean.split(' ')[1].replace('opaque','opacity').replace('size','scale')]=parseInt(clean)/100;
      else if(/^(more|fewer|less|double|halve)$/.test(clean)&&Object.hasOwn(props,'count'))
        set.count=Math.max(0,Math.round(l.count*({more:1.5,fewer:.6,less:.6,double:2,halve:.5}[clean])));
      else if(/^(fade|fade in|fade out|fade in and out)(?: (?:over )?\d+ frames?)?$/.test(cmd))set.fade=Number(cmd.match(/\d+/)?.[0]||15);
      else if(clips.length){
        // Compose the asset's saved motions from keyframes, anchored to the requested beat.
        op.keys={};let end=abs??frame;
        for(const name of [...clips].reverse()){
          const clip=l.clips[name],len=Math.max(...Object.values(clip).map(points=>points.at(-1)[0]));
          const from=clips.length===1&&!/before|by /.test(cmd)?end:end-len;
          for(const [k,points] of Object.entries(clip))op.keys[k]=points.map(([t,v])=>[from+t,v]);
          if(name!==clips.at(-1))end=from;
        }
      } else if(range&&named)op.keys={[named]:[[+range[1],0],[+range[2],1]]};
      else if(range&&(!action||Scene.motion.includes(action)||/^(show|display|play|visible)$/.test(action))){
        set.from=+range[1];set.to=+range[2];set.follow=null;
        if(Scene.motion.includes(action))set.motion=action;
      } else if((at||relative)&&/^(peak|peaks|brightest|peak brightness|peak glow|full glow)$/.test(action)&&peakChannel){
        const points=structuredClone(l.keys[peakChannel]);
        const peak=points.reduce((a,b)=>b[1]>a[1]?b:a);
        const time=Scene.timelineFrame(s,l,peak[0]);
        if(time==null)return inGap();
        peak[0]=Scene.sourceFrame(s,l,when(time));
        if(peak[0]==null)return inGap();
        edits.push({id,keys:{[peakChannel]:points}});focus=id;continue;
      } else if((at||relative)&&/^(start|starts|appear|appears|show|begin|begins|enter|enters|come in|delay|move|play)?$/.test(action)){
        if(l.segments){
          const piece=Scene.segmentAt(s,l,frame);
          if(!piece)return inGap();
          edits.push({id,segment:{action:'move',frame,to:when(piece.from)}});focus=id;continue;
        }
        const from=Scene.start(s,l),to=Scene.finish(s,l);
        const value=when(from);
        if(l.follow)set.follow={...l.follow,offset:l.follow.offset+value-from};
        else {set.from=value;if(relative)set.to=Math.min(s.length-1,to+value-from)}
      } else if(at&&/^(stop|end|ends|disappear|disappears|hide)$/.test(action))set.to=abs;
      else return unknown();
      if(l.type==='audio'&&l.segments&&set.volume!==undefined){
        if(!Scene.segmentAt(s,l,frame))return inGap();
        edits.push({id,segment:{action:'volume',frame,volume:set.volume}});focus=id;continue;
      }
      // New gestures use timeline coordinates. Existing tracks above are
      // already in source coordinates, including any keys inside gaps.
      if(l.segments&&op.keys)for(const points of Object.values(op.keys))for(const point of points){
        point[0]=Scene.sourceFrame(s,l,point[0]);
        if(point[0]==null)return inGap();
      }
      const hint=pinHint(l,op);
      if(hint)return stop(hint);
      edits.push(op);focus=id;
    }
    return edits.length?{edits}:unknown();
  }
  return {plan,match,color,applyModel,timing,prepare,retimeFrame,wholeVideo,allAssets};
})();
if(typeof module!=='undefined')module.exports=Commands;
