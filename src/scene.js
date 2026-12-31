// The project is a stack of addressable layers. Neither rendering nor
// changing a property depends on the layer's display name.
const Scene=(()=>{
  const curves=typeof module!=='undefined'?require('./curves.js'):Curves;
  const artwork=()=>typeof module!=='undefined'?require('./template.js').parts:Template.parts;
  const fps=30,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const fadeKeys=['fadeIn','fadeOut'];
  const visual={x:[-2560,3840],y:[-1440,2160],scale:[0,20],rotation:[-7200,7200],opacity:[0,1]};
  const motion=['still','float','spin','bounce','slide left','slide right','zoom'];
  const shapes=['circle','rectangle','triangle','star','heart'];
  const createTypes=['folder','text','path',...shapes];
  const rig=(typeof module!=='undefined'?require('./rig.js'):setupRig)({
    get:(s,id)=>get(s,id),check,clamp,object:x=>object(x),only,basePose,segmentAt:(...args)=>segmentAt(...args),
    segments,ranges,sample,putKey:curves.put,timelineFrame,moveClip:editSegment,anchor,sourceTime:sourceFrame
  });
  const copy=x=>structuredClone(x);
  const get=(s,id)=>s.layers.find(l=>l.id===id);
  function check(ok,why){if(!ok)throw new Error(why)}
  const object=o=>o&&typeof o==='object'&&!Array.isArray(o);
  function only(obj,fields,where=''){
    check(object(obj),'Expected a list of properties.');
    for(const k of Object.keys(obj))check(fields.includes(k),'Unsupported property “'+k+'”'+where+'.');
  }
  const idOK=id=>typeof id==='string'&&/^[a-zA-Z][\w-]{0,59}$/.test(id)&&!(id in Object.prototype);
  function layer(id,type,name,length,props={}){
    const common={id,name,type,hidden:false,from:0,to:length-1,keys:{},follow:null};
    if(type==='audio')return {...common,volume:1,...props};
    return {...common,x:640,y:360,scale:1,rotation:0,opacity:1,color:null,fade:0,motion:'still',
      ...(type==='path'?{d:'',color:'#ffffff'}:{}),
      ...(type==='text'?{text:'Your title',fontSize:76,color:'#ffffff'}:{}),
      ...(shapes.includes(type)?{width:240,height:240,color:'#bca6ff'}:{}),...props};
  }
  const blank=(length=150)=>({name:'Untitled',length,layers:[layer('canvas','background','Background',length,{color:'#1a1a2b'})]});
  const isShader=l=>l?.type==='background'&&l.asset!=null;
  // A shader is the fill of the fixed bottom layer. Replacing the fill
  // preserves placement of every actor, and any existing background keys.
  function withShader(scene,asset,name){
    const s=copy(scene);
    let bg=s.layers.find(l=>l.type==='background');
    if(!bg){
      bg=layer(uid(s,'canvas'),'background','Background',s.length,{color:'#1a1a2b'});
      s.layers.unshift(bg);
    }
    requireUnlocked(bg);
    if(!isShader(bg))Object.assign(bg,{speed:1,opacity:1,audioSource:'*',accent:'#bca6ff'});
    Object.assign(bg,{asset,name,hidden:false,from:0,to:s.length-1,follow:null,tags:['background']});
    return validate(s);
  }
  function ranges(l){
    if(l.type==='audio')return {volume:[0,1]};
    if(l.type==='background')return isShader(l)?{speed:[0,4],opacity:[0,1]}:{};
    return {...visual,...(l.type==='text'?{fontSize:[10,360]}:{}),
      ...(shapes.includes(l.type)?{width:[1,4000],height:[1,4000]}:{}),
      ...(l.type==='art'?artwork()[l.source]?.controls:{})};
  }
  function fields(l){
    if(isShader(l))return ['name','hidden','speed','opacity','color','accent','audioSource'];
    return ['name','hidden',...(l.segments||l.type==='folder'?[]:['from','to','follow']),...Object.keys(ranges(l)),
      ...(['audio','folder'].includes(l.type)?[]:['color']),...(l.type==='background'||l.type==='audio'?[]:['motion','fade']),
      ...(l.type==='text'?['text']:[]),...(l.type==='path'?['d']:[]),
      ...(rig.visual(l)&&(!l.parent||l.placementAngle!=null)?['placementAngle']:[]),
      ...(['background','audio'].includes(l.type)?[]:['group','pivot','limits','role','joint','baseType','actions','facing'])];
  }
  function validate(s){
    check(typeof s.name==='string'&&s.name.trim()&&s.name.length<=80,'Choose a project name.');
    check(Number.isInteger(s.length)&&s.length>=30&&s.length<=1800,'Videos can be 1–60 seconds long.');
    check(Array.isArray(s.layers)&&s.layers.length<=100,'Use up to 100 layers.');
    const ids=new Set();
    for(const l of s.layers) {
      check(idOK(l.id)&&!ids.has(l.id),'Choose a unique layer ID.');ids.add(l.id);
      check([...createTypes,'art','audio','background','image'].includes(l.type),'Unknown type of layer.');
      check(typeof l.name==='string'&&l.name.trim()&&l.name.length<=80,'Each layer needs a name.');
      if(l.group!=null)check(typeof l.group==='string'&&l.group.trim()&&l.group.length<=60&&
        !['background','audio'].includes(l.type),'Choose a group name up to 60 characters for visual layers.');
      check(typeof l.hidden==='boolean','Visibility must be on or off.');
      check(l.locked===undefined||typeof l.locked==='boolean','Layer locks must be on or off.');
      check(Number.isInteger(l.from)&&Number.isInteger(l.to)&&l.from>=0&&l.to<s.length&&l.from<=l.to,'Check the frame range on '+l.name+'.');
      if(l.audioIn!==undefined)check(l.type==='audio'&&validAudioIn(l.audioIn),'Check the audio start on '+l.name+'.');
      if(l.recordingFrames!==undefined)check(l.type==='audio'&&validAudioIn(l.recordingFrames),'Check the recording length on '+l.name+'.');
      if(l.segmentAnchor!==undefined)check(l.follow&&l.segments&&Number.isInteger(l.segmentAnchor)&&
        l.segmentAnchor>=0&&l.segmentAnchor<s.length,'Check the segment cue on '+l.name+'.');
      for(const key of fadeKeys)if(l[key]!==undefined){
        check(!l.segments&&l.type!=='background','Choose a clip for the fade.');
        validateFade(l[key]);
      }
      if(l.segments!==undefined){
        check(Array.isArray(l.segments)&&l.segments.length<=s.length&&l.type!=='background','Invalid segments.');
        let end=-1,sourceEnd=-1;
        for(const part of l.segments){
          only(part,l.type==='audio'?['from','to','source','audioIn','volume',...fadeKeys]:['from','to','source',...fadeKeys]);
          for(const key of fadeKeys)if(part[key]!==undefined)validateFade(part[key]);
          if(part.audioIn!==undefined)check(validAudioIn(part.audioIn),'Check the audio start on '+l.name+'.');
          if(part.volume!==undefined)check(validVolume(part.volume),'Check the segment volume on '+l.name+'.');
          const {from,to,source}=part;
          check([from,to,source].every(Number.isInteger)&&from>end&&from<=to&&to<s.length&&
            source>sourceEnd&&source>=l.from&&source+to-from<=l.to,'Check the segments on '+l.name+'.');
          end=to;sourceEnd=source+to-from;
        }
      }
      if(l.type==='art')check(Object.hasOwn(artwork(),l.source),'Unknown artwork.');
      if(l.type==='image'||l.type==='audio')check(idOK(l.asset),'Missing media.');
      if(isShader(l)){
        check(l===s.layers[0]&&idOK(l.asset)&&l.from===0&&l.to===s.length-1&&!l.follow,'A shader must fill the scene at the back.');
        check(typeof l.accent==='string'&&/^#[0-9a-f]{6}$/i.test(l.accent),'Choose a valid background accent.');
        check(l.audioSource===null||l.audioSource==='*'||l.audioSource==='@music'||get(s,l.audioSource)?.type==='audio','Choose a sound from this scene.');
      }
      if(l.svg!=null)check(['image','folder'].includes(l.type)&&object(l.svg)&&idOK(l.svg.asset)&&idOK(l.svg.part),'Invalid SVG part.');
      speech.validate(s,l);
      if(l.type==='path')check(typeof l.d==='string'&&l.d.length<=8000&&/^\s*[Mm][MmLlHhVvCcSsQqTtAaZz\d.,+\-\s]+$/.test(l.d),'Use only SVG path commands and coordinates.');
      if(l.type==='text')check(typeof l.text==='string'&&l.text.length<=500,'Use up to 500 characters per text layer.');
      if(l.type!=='audio'){
        check(l.color===null || (typeof l.color==='string'&&/^#[0-9a-f]{6}$/i.test(l.color)),'Choose a valid color.');
        check(motion.includes(l.motion)&&Number.isInteger(l.fade)&&l.fade>=0&&l.fade<=s.length,'Check the motion or fade.');
      }
      const props=ranges(l);
      only(l.keys,l.type==='audio'?[]:Object.keys(props));
      for(const [k,[lo,hi]] of Object.entries(props)) {
        const valid=n=>Number.isFinite(n)&&n>=lo&&n<=hi;
        check(valid(l[k]),l.name+' · '+k+' must be between '+lo+' and '+hi+'.');
        if(!Object.hasOwn(l.keys,k))continue;
        const track=l.keys[k];let last=-1;
        check(Array.isArray(track)&&track.length>0&&track.length<=240,'Use 1–240 keyframes per property.');
        for(const pair of track){
          check(Array.isArray(pair)&&(pair.length===2||pair.length===3&&curves.valid(pair[2]))&&Number.isInteger(pair[0])&&pair[0]>last&&pair[0]<s.length&&valid(pair[1]),'Check keyframes on '+l.name+' · '+k+'. Frames must be in increasing order.');
          last=pair[0];
        }
      }
    }
    for(const l of s.layers)rig.validate(s,l);
    for(const l of s.layers)if(l.follow){
      const {id,channel,offset}=l.follow,source=get(s,id);
      check(source&&source!==l&&Object.hasOwn(source.keys,channel)&&Number.isInteger(offset)&&Math.abs(offset)<s.length,'Check the cue linked to '+l.name+'.');
      const visited=new Set([l]);
      for(let link=source;link?.follow;link=get(s,link.follow.id)){
        check(!visited.has(link),'A layer cannot follow itself.');
        visited.add(link);
      }
    }
    return s;
  }
  function peakTime(s,l,depth=0){
    check(depth<s.layers.length,'A layer cannot follow itself.');
    const {id,channel}=l.follow,src=get(s,id),points=src.keys[channel];
    const peak=points.reduce((best,p)=>p[1]>best[1]?p:best);
    return timelineFrame(s,src,peak[0],depth+1)??peak[0];
  }
  function anchor(s,l,depth=0){
    return l.follow?clamp(peakTime(s,l,depth)+l.follow.offset,0,s.length-1):l.from;
  }
  // Each ramp is measured from its own edge. After a cut, elapsed is
  // the distance to that original edge, even if the piece has moved.
  function validateFade(fade){
    only(fade,['frames','elapsed']);
    check(Number.isInteger(fade.frames)&&fade.frames>0&&fade.frames<=60*fps&&
      Number.isInteger(fade.elapsed)&&fade.elapsed>=0&&fade.elapsed<fade.frames,'Check the clip fade.');
  }
  function continueFade(part,key,delta){
    if(!part[key]||!delta)return;
    const {frames,elapsed}=part[key];
    if(elapsed+delta>=frames)delete part[key];
    else part[key]={frames,elapsed:elapsed+delta};
  }
  function fadeLevel(part,f,end=part?.to){
    const up=part?.fadeIn,down=part?.fadeOut;
    return clamp(Math.min(up?(f-part.from+up.elapsed)/up.frames:1,
      down?(end-f+down.elapsed)/down.frames:1),0,1);
  }
  // The last picture is at "to". Sound plays through that frame and
  // reaches silence at its end, without losing a frame of audio.
  const audioFadeLevel=(part,f)=>fadeLevel(part,f,part.to+1);
  // A cut keeps the original source clock. Each piece stores inclusive
  // timeline bounds and the source frame to sample at its left edge.
  function segments(s,l,depth=0){
    const first=l.type==='folder'?0:anchor(s,l,depth);
    if(!l.segments){
      const parts=l.type==='folder'?rig.span(s,l):[{from:first,to:Math.min(s.length-1,first+l.to-l.from),source:first}];
      if(parts.length)for(const key of fadeKeys)if(l[key])parts[0][key]=l[key];
      return parts;
    }
    const shift=first-(l.segmentAnchor??l.from);
    if(!shift)return l.segments;
    return l.segments.map(p=>{
      const trim=Math.max(0,-p.from-shift);
      const part={...p,from:Math.max(0,p.from+shift),to:Math.min(s.length-1,p.to+shift),
        source:p.source+trim,...(p.audioIn===undefined?{}:{audioIn:p.audioIn+trim})};
      continueFade(part,'fadeIn',trim);
      // Keep the fade-out at the visible end when a linked cue runs
      // past the scene. A ramp split across pieces shares that same end.
      if(part.fadeOut&&part.to+part.fadeOut.elapsed>=s.length)
        part.fadeOut={...part.fadeOut,elapsed:s.length-1-part.to};
      return part;
    }).filter(p=>p.from<=p.to);
  }
  const start=(s,l)=>segments(s,l)[0]?.from??anchor(s,l);
  const finish=(s,l)=>segments(s,l).at(-1)?.to??anchor(s,l);
  const segmentAt=(s,l,f)=>segments(s,l).find(p=>p.from<=f&&f<=p.to);
  // Older projects and untouched pieces inherit the layer level. A piece
  // can override it in either direction, including to or from silence.
  const validVolume=n=>Number.isFinite(n)&&n>=0&&n<=1;
  const audioVolume=(l,p)=>p?.volume??l.volume;
  const audible=(s,l)=>l.type==='audio'&&!l.hidden&&segments(s,l).some(p=>audioVolume(l,p)>0);
  // Source keys stay on the original scene clock. Audio can start anywhere
  // in a much longer recording. Store that position in 30 fps file frames.
  const validAudioIn=n=>Number.isSafeInteger(n)&&n>=0;
  const fileFrames=buffer=>(buffer.duration??buffer.length/buffer.sampleRate)*fps;
  const audioFrames=buffer=>Math.ceil(fileFrames(buffer)-1e-7);
  const wholeFrames=buffer=>Math.floor(fileFrames(buffer)+1e-7);
  function passageStart(l,p,whole){
    const base=Math.min(l.audioIn??0,Math.max(0,whole-(l.to-l.from+1)));
    return p.audioIn??(base+p.source-l.from);
  }
  function audioRange(l,p,buffer){
    // Import even a partial last frame. Choose a start that leaves enough
    // complete frames for the clip whenever the recording is long enough.
    const total=audioFrames(buffer),whole=wholeFrames(buffer),length=p.to-p.from+1;
    let limit=Math.max(0,whole-length),offset=Math.min(limit,l.audioIn??0);
    if(l.segments){
      // A cut inherits the original clock, even when the artist extended a
      // short sound into silence. Clamping each half would replay its tail.
      offset=Math.min(total,passageStart(l,p,whole));
      if(offset+length===total)limit=Math.max(limit,offset);
    }
    return {offset,length,limit,total};
  }
  // Change the duration from a fixed timeline start. A trimmed piece can
  // grow back into its gap, but never consume a neighbouring cut or its
  // original source frames. Voice and linked cues keep their own timing.
  function audioRoom(s,l,p){
    if(l.type!=='audio'||l.speech||l.follow||l.asset==='chime')return 0;
    if(!l.segments)return s.length-p.from;
    const next=l.segments.find(q=>q.from>p.from);
    return Math.min((next?.from??s.length)-p.from,(next?.source??l.to+1)-p.source);
  }
  function withAudioIn(scene,id,frame,offset,buffer,length){
    const s=copy(scene),l=get(s,id);
    check(l?.type==='audio','Choose a sound layer.');
    requireUnlocked(l);
    const p=segmentAt(s,l,frame);
    check(p,'Choose a sound segment.');
    if(length!==undefined&&length!==p.to-p.from+1){
      check(Number.isInteger(length)&&length>=1&&length<=audioRoom(s,l,p),'Keep the sound inside the scene and clear of the next segment.');
      p.to=p.from+length-1;
      if(!l.segments)l.to=p.to;
    }
    const range=audioRange(l,p,buffer);
    if(offset===range.offset)return validate(s);
    check(validAudioIn(offset)&&offset<=range.limit,'Keep the selection inside the recording.');
    if(l.segments){
      rebaseSegments(s,l);
      // Retiming runs without decoded media. Keep the recording bound so
      // a fitted piece can be cut again without jumping back to its old in.
      l.recordingFrames=wholeFrames(buffer);
      l.segments.find(part=>part.from===p.from).audioIn=offset;
    }else if(offset){
      l.audioIn=offset;
      if(l.speech)l.recordingFrames=wholeFrames(buffer);
    }else {delete l.audioIn;delete l.recordingFrames}
    return validate(s);
  }
  function sourceFrame(s,l,f){
    if(!l.segments)return f;
    const p=segmentAt(s,l,f);
    return p?p.source+f-p.from:null;
  }
  function timelineFrame(s,l,f,depth=0){
    if(l.trim&&(f<l.trim[0]||f>l.trim[1]))return null;
    if(!l.segments)return f;
    const p=segments(s,l,depth).find(p=>f>=p.source&&f<=p.source+p.to-p.from);
    return p?p.from+f-p.source:null;
  }
  function moveBounds(s,l,f){
    const parts=segments(s,l),index=parts.findIndex(p=>p.from<=f&&f<=p.to);
    check(index>=0,'Select a segment first.');
    const p=parts[index];
    if(l.trim)return rig.slideBounds(s,l);
    return [(parts[index-1]?.to??-1)+1,(parts[index+1]?.from??s.length)-1-(p.to-p.from)];
  }
  // Both edges are inclusive. A split piece has to fit in two places:
  // its gap on the timeline and the unused part of its original source.
  function trimBounds(s,l,p,edge,buffer){
    check(p&&(edge==='from'||edge==='to'),'Choose a clip edge.');
    check(l.type!=='background','The background fills the video.');
    let first=0,last=s.length-1;
    if(l.type==='folder'){
      const all=l.trim?rig.span(s,l,true)[0]??p:p;
      first=Math.min(all.from,p.from);last=Math.max(all.to,p.to);
    }
    if(l.segments){
      const i=l.segments.findLastIndex(q=>q.source<=p.source);
      const prev=l.segments[i-1],next=l.segments[i+1];
      const shift=anchor(s,l)-(l.segmentAnchor??l.from),offset=p.from-p.source;
      first=Math.max(first,shift+(prev?prev.to+1:0),offset+(prev?prev.source+prev.to-prev.from+1:0));
      last=Math.min(last,shift+(next?.from??s.length)-1,offset+(next?.source??s.length)-1);
    }
    if(l.type==='audio'){
      check(buffer,'Missing recording.');
      const {offset,total}=audioRange(l,p,buffer);
      // A cut in the silent tail of an older project can be beyond the
      // decoded recording. Its true distance back to the start still matters.
      const start=l.segments?passageStart(l,p,wholeFrames(buffer)):offset;
      first=Math.max(first,p.from-start);
      // A legacy clip can already include silent frames after the file.
      last=Math.min(last,Math.max(p.to,p.from+total-offset-1));
    }
    return edge==='from'?[first,p.to]:[p.from,last];
  }
  function trim(scene,id,frame,edge,value,buffer){
    const s=copy(scene),l=get(s,id);
    check(l&&Number.isInteger(frame),'Select a clip first.');
    for(const item of [...rig.ancestors(s,l),...rig.branch(s,l)])requireUnlocked(item);
    const p=segmentAt(s,l,frame);
    const [min,max]=trimBounds(s,l,p,edge,buffer);
    check(Number.isInteger(value)&&value>=min&&value<=max,'Keep the edge inside the available clip range.');
    if(value===p[edge])return scene;
    const from=edge==='from'?value:p.from,to=edge==='to'?value:p.to;
    if(l.type==='folder'){
      const all=rig.span(s,l,true)[0];
      if(from===all?.from&&to===all?.to)delete l.trim;
      else l.trim=[from,to];
      return validateChange(scene,s);
    }
    const sound=l.type==='audio',whole=sound?wholeFrames(buffer):0;
    const original=sound?audioRange(l,p,buffer).offset:0,offset=original+from-p.from;
    // Keep simple layers editable with their existing first/last fields.
    // A partial last frame, like a cut, needs the precise recording clock.
    const simple=sound?offset===0||offset+to-from+1<=whole:
      l.type!=='art'&&!l.fade&&l.motion==='still'&&!Object.keys(l.keys).length;
    if(!l.segments&&!l.follow&&simple){
      l.from=from;l.to=to;
      if(sound){
        if(offset)l.audioIn=offset;else delete l.audioIn;
        if(l.speech&&offset)l.recordingFrames=whole;else delete l.recordingFrames;
      }
      return validateChange(scene,s);
    }
    // As with a cut, keep animation, fade and speech timing on the source
    // clock. Work on the stored piece so a clipped follow cue keeps even
    // its other pieces currently outside the scene.
    if(!l.segments){
      l.from=p.from;l.to=p.to;l.segments=[p];
      for(const key of fadeKeys)delete l[key];
      if(sound)p.audioIn=original;
    }
    const q=l.segments.findLast(part=>part.source<=p.source);
    // Like a selection in Full song, a trimmed piece keeps its recording
    // position even if the user later changes the scene length.
    if(sound){
      q.audioIn=passageStart(l,q,whole);
      l.recordingFrames=whole;
    }
    const shift=anchor(s,l)-(l.segmentAnchor??l.from);
    const delta=value-shift-q[edge];
    const source=q.source+(edge==='from'?delta:0);
    const end=q.source+q.to-q.from+(edge==='to'?delta:0);
    // Growing past the initial layer bounds changes the default offset
    // inherited by cuts. Pin their actual recording positions first.
    if(source<l.from||end>l.to){
      if(sound)for(const part of l.segments)part.audioIn=passageStart(l,part,whole);
      if(l.follow)l.segmentAnchor??=l.from;
      l.from=Math.min(l.from,source);l.to=Math.max(l.to,end);
    }
    q[edge]+=delta;
    if(edge==='from'){
      q.source=source;
      if(q.audioIn!==undefined)q.audioIn+=delta;
    }
    // Reopening a single unmoved take all the way also restores its
    // ordinary timing fields and the ability to replace a voice line.
    if(!l.follow&&l.segments.length===1&&q.source===l.from&&q.from===l.from&&q.to===l.to&&
      q.volume===undefined&&(!sound||q.audioIn===passageStart(l,{source:l.from},whole))){
      for(const key of fadeKeys)if(q[key])l[key]=q[key];
      delete l.segments;
      if(!l.speech||!l.audioIn)delete l.recordingFrames;
    }
    return validateChange(scene,s);
  }
  function rebaseSegments(s,l){
    const first=anchor(s,l);
    if((l.segmentAnchor??l.from)===first)return;
    l.segments=segments(s,l);
    l.segmentAnchor=first;
  }
  function editSegment(s,l,op){
    const fade=fadeKeys.includes(op?.action);
    only(op,['action','frame',op?.action==='volume'?'volume':fade?'frames':'to']);
    check(l.type!=='background','The background fills the video.');
    const {action,frame,to}=op;
    if(l.type==='folder'&&!fade)return rig.slide(s,l,op);
    if(action==='restore'){
      check(l.segments?.length===0,'Only empty layers need restoring.');
      delete l.segments;delete l.segmentAnchor;delete l.recordingFrames;return;
    }
    check(Number.isInteger(frame),'Choose a frame on a segment.');
    const p=segmentAt(s,l,frame);
    check(p,'Select a segment first.');
    if(fade){
      check(Number.isInteger(op.frames)&&op.frames>=0&&op.frames<=60*fps,'Use 0–1800 frames for a fade.');
      check(p.from<p.to||!op.frames,'Use a segment at least two frames long.');
      const target=l.segments?l.segments.findLast(q=>q.source<=p.source):l;
      if(op.frames)target[action]={frames:Math.min(op.frames,p.to-p.from),elapsed:0};
      else delete target[action];
      return;
    }
    if(action==='volume'){
      check(l.type==='audio'&&validVolume(op.volume),'Choose a sound volume between 0 and 1.');
      if(!l.segments){l.volume=op.volume;return}
      // A linked cue can shift or clip the visible piece. Match its source
      // without rewriting the placement of any temporarily hidden pieces.
      const part=l.segments.findLast(q=>q.source<=p.source);
      if(op.volume===l.volume)delete part.volume;
      else part.volume=op.volume;
      return;
    }
    if(action==='move'){
      const [min,max]=moveBounds(s,l,frame);
      check(Number.isInteger(to)&&to>=min&&to<=max,'Keep the segment within the timeline and clear of its neighbours.');
      const delta=to-p.from;
      if(!delta)return;
      // Keep ordinary, uncut layers in the original absolute-key format.
      if(!l.segments&&Object.values(l.keys).every(points=>points.every(([t])=>t+delta>=0&&t+delta<s.length))){
        if(l.follow){
          l.follow.offset=to-peakTime(s,l);
          l.to=l.from+(p.to-p.from);
        }
        else {l.from+=delta;l.to+=delta}
        for(const points of Object.values(l.keys))for(const pair of points)pair[0]+=delta;
        return;
      }
    }
    // When a linked cue moves, rebase only the timeline positions. Moving
    // source frames too would lose the original animation and audio age.
    if(!l.segments){
      l.from=p.from;l.to=p.to;
      l.segments=[p];
      for(const key of fadeKeys)delete l[key];
    }else rebaseSegments(s,l);
    const index=l.segments.findIndex(part=>part.from===p.from),part=l.segments[index];
    if(action==='cut'){
      check(frame>part.from,'Cut inside the segment.');
      const delta=frame-part.from,left={...part,to:frame-1},right={...part,from:frame,source:part.source+delta};
      continueFade(left,'fadeOut',part.to-left.to);
      continueFade(right,'fadeIn',delta);
      if(part.audioIn!==undefined)right.audioIn=part.audioIn+delta;
      l.segments.splice(index,1,left,right);
    }else if(action==='delete')l.segments.splice(index,1);
    else if(action==='move'){part.to+=to-part.from;part.from=to}
    else throw Error('Unknown segment action.');
  }
  function sample(track,f){
    if(f<=track[0][0])return track[0][1];
    for(let i=1;i<track.length;i++){
      const [t,b]=track[i];if(f>t)continue;
      const [prev,a]=track[i-1],u=(f-prev)/(t-prev);
      if(track[i-1][2]||track[i][2])return curves.sample(track[i-1],track[i],u);
      return a+(b-a)*u*u*(3-2*u);
    }
    return track.at(-1)[1];
  }
  function basePose(s,l,f,source=sourceFrame(s,l,f)??f){
    const folder=l.type==='folder'&&(l.fade||l.motion!=='still')?rig.span(s,l,true)[0]:null;
    const p={...l},age=source-(folder?folder.from:l.segments?l.from:anchor(s,l));
    const length=!l.fade&&l.motion==='still'?1:folder?folder.to-folder.from+1:l.segments?l.to-l.from+1:finish(s,l)-start(s,l)+1;
    p.age=age;
    for(const [k,track] of Object.entries(l.keys)){
      const v=sample(track,source);
      p[k]=visual[k]?clamp(v,...visual[k]):v;
    }
    if(l.fade)p.opacity*=clamp(Math.min(age+1,length-age)/l.fade,0,1);
    if(l.type!=='audio'&&(l.fadeIn||l.fadeOut||l.segments))p.opacity*=fadeLevel(segmentAt(s,l,f),f);
    const t=age/Math.max(1,length-1);
    switch(l.motion){
      case 'bounce':p.y-=88*Math.abs(Math.sin(age*.12));break;
      case 'float':p.y-=32*Math.sin(age*.12);break;
      case 'slide left':p.x-=420*t;break;
      case 'slide right':p.x+=420*t;break;
      case 'zoom':p.scale*=1+.18*t;break;
      case 'spin':p.rotation+=t*360;break;
    }
    return p;
  }
  const pose=rig.pose;
  // Locks are project state controlled by the editor, never an editable field
  // in a director transaction. Older projects omit the flag.
  function toggleLock(scene,id){
    const s=copy(scene),l=get(s,id);
    check(l,'I couldn’t find the requested layer.');
    for(const p of rig.ancestors(s,l))requireUnlocked(p);
    if(l.locked)delete l.locked;else l.locked=true;
    return s;
  }
  function requireUnlocked(l){
    check(!l.locked,'“'+l.name+'” is locked. Unlock it in the timeline first.');
  }
  // Apply a whole transaction to a copy. A bad target or invalid channel
  // aborts every edit. No implicit redirect to a different layer.
  function apply(scene,edits) {
    check(Array.isArray(edits)&&edits.length<=100,'Expected a list of edits.');
    const s=copy(scene);
    for(const op of edits){
      only(op,['id','add','set','keys','remove','order','segment','parent','at','reaction']);
      rig.clear(s);
      check(idOK(op.id),'Choose a specific layer.');
      let l=get(s,op.id);
      if(op.add){
        check(!l&&createTypes.includes(op.add),'That layer cannot be added.');
        l=layer(op.id,op.add,op.add[0].toUpperCase()+op.add.slice(1),s.length);
        s.layers.push(l);
      }
      check(l,'I couldn’t find the requested layer.');
      for(const item of [...rig.ancestors(s,l),...rig.branch(s,l)])requireUnlocked(item);
      if(op.parent!==undefined)rig.attach(s,l,op.parent,op.at??0);
      if(op.reaction!==undefined){
        if(op.reaction===null)delete l.reaction;
        else l.reaction=copy(op.reaction);
      }
      if(op.segment!==undefined){
        check(Object.keys(op).length===2,'Use a separate edit for segment operations.');
        editSegment(s,l,op.segment);continue;
      }
      if(op.remove===true){
        check(l.type!=='background'||isShader(l),'The background can be recolored or hidden.');
        for(const bg of s.layers)if(isShader(bg)&&bg.audioSource===l.id){
          requireUnlocked(bg);bg.audioSource=null;
        }
        for(const child of rig.children(s,l))rig.attach(s,child,l.parent??null,op.at??0);
        for(const dep of s.layers)if(dep.reaction&&(dep.reaction.source===l.id||dep.reaction.target===l.id)){
          requireUnlocked(rig.locked(s,dep)||dep);
          for(const part of rig.branch(s,dep))requireUnlocked(part);
          delete dep.reaction;
        }
        for(const dep of s.layers)if(dep.follow?.id===l.id){
          requireUnlocked(rig.locked(s,dep)||dep);
          if(dep.segments){dep.segments=segments(s,dep);delete dep.segmentAnchor}
          else {const from=start(s,dep),to=finish(s,dep);Object.assign(dep,{from,to})}
          dep.follow=null;
        }
        if(isShader(l))s.layers[0]=layer(l.id,'background','Background',s.length,{color:l.color});
        else s.layers.splice(s.layers.indexOf(l),1);
        continue;
      }
      if(op.order!==undefined){
        check(l.type!=='background','The background must stay at the back.');
        s.layers.splice(s.layers.indexOf(l),1);
        const bottom=s.layers[0],floor=Number(bottom?.type==='background');
        let index;
        if(op.order==='front')index=s.layers.length;
        // Artwork can serve as a project's backdrop in place of a solid fill.
        else if(op.order==='back')index=bottom?.tags?.includes('background')?1:floor;
        else {
          only(op.order,['above','below']);
          check(Object.keys(op.order).length===1,'Choose one layer to place above or below.');
          const anchor=s.layers.findIndex(item=>item.id===(op.order.above??op.order.below));
          check(anchor>=0,'Choose another layer for placement.');
          index=anchor+Number(Object.hasOwn(op.order,'above'));
          check(index>=floor,'Cannot place a layer behind the background.');
        }
        s.layers.splice(index,0,l);
      }
      if(op.set!==undefined){
        only(op.set,fields(l),' in settings for “'+l.name+'”');
        for(const [k,v] of Object.entries(op.set)){
          if(k==='volume'&&l.segments)for(const part of l.segments)delete part.volume;
          if(k==='placementAngle'&&v===0){delete l.placementAngle;continue}
          if(Object.hasOwn(l.keys,k)&&typeof v==='number'){
            const shift=v-l[k];
            for(const key of l.keys[k])key[1]+=shift;
          }
          l[k]=copy(v);
        }
      }
      if(op.keys!==undefined){
        const channels=l.type==='audio'?[]:Object.keys(ranges(l));
        // A director may clear color alongside a real opacity track. Color
        // lives in set, so clearing the absent track must preserve the tint.
        if(op.keys?.color!==undefined&&fields(l).includes('color')){
          check(op.keys.color===null,'Use a fixed color for “'+l.name+'” and animate opacity to vary its intensity.');
          channels.push('color');
        }
        only(op.keys,channels,' in keyframes for “'+l.name+'”');
        for(const [k,v] of Object.entries(op.keys)) {
          if(v===null)delete l.keys[k];else l.keys[k]=copy(v);
        }
      }
    }
    // Losing the actor or its last mouth leaves the take as ordinary sound.
    for(const l of s.layers)if(l.speech&&speech.actor(s,get(s,l.speech.actor))?.id!==l.speech.actor){
      requireUnlocked(l);delete l.speech;
    }
    return validateChange(scene,s);
  }
  function validateChange(scene,s){
    rig.clear(s);validate(s);
    // Editing the source of a linked cue can retime a different layer.
    for(const l of s.layers){
      const lock=rig.locked(s,l);
      if(!lock)continue;
      if(l.follow&&anchor(s,l)!==anchor(scene,l))requireUnlocked(lock);
      if(l.reaction&&rig.start(s,l.reaction)!==rig.start(scene,l.reaction))requireUnlocked(lock);
    }
    return s;
  }
  function members(s,l){
    if(l.parent||l.type==='folder'||rig.children(s,l).length)return rig.branch(s,rig.root(s,l));
    return l.group?s.layers.filter(item=>item.group===l.group):[l];
  }
  // All canvas transforms use the same roots. A rig inherits
  // its transform once, while a named drag group has independent layers.
  function transformRoots(s,l){
    return l.parent||l.type==='folder'||rig.children(s,l).length?[rig.root(s,l)]:members(s,l);
  }
  function translate(s,id,dx,dy,single=false,f=0){
    const l=get(s,id);
    const parts=single?[l]:transformRoots(s,l);
    return apply(s,parts.map(part=>{
      const [x,y]=rig.vector(rig.inverse(rig.inherited(s,part,f)),dx,dy);
      return {id:part.id,set:{x:part.x+x,y:part.y+y}};
    }));
  }
  function rotateAbout(s,id,angle,origin,f=0){
    const l=get(s,id);
    check(rig.visual(l)&&Number.isFinite(angle)&&Array.isArray(origin)&&origin.length===2&&origin.every(Number.isFinite),
      'Choose a visual layer, an angle and a center of rotation.');
    angle%=360;
    if(Math.abs(angle)<1e-9)return s;
    return apply(s,transformRoots(s,l).map(part=>{
      const set={};
      // Preserve joint stops and their entire range of motion. A placement
      // turn is applied after those stops, independently of the saved SVG.
      const exceeds=value=>Math.abs(value+angle)>visual.rotation[1];
      if(part.limits||part.placementAngle!=null||exceeds(part.rotation)||part.keys.rotation?.some(([,v])=>exceeds(v))){
        set.placementAngle=((part.placementAngle||0)+angle)%360;
      }else set.rotation=part.rotation+angle;
      // Orbit each pivot about the same point, converting the displacement
      // back to the layer's own axes. A pivot at the origin stays put.
      const [x,y]=rig.point(rig.matrix(pose(s,part,f)),...(part.pivot||[0,0]));
      const [u,v]=rig.vector([0,0,angle,1],x-origin[0],y-origin[1]);
      const [dx,dy]=rig.vector(rig.inverse(rig.inherited(s,part,f)),u+origin[0]-x,v+origin[1]-y);
      if(Math.abs(dx)>1e-9)set.x=part.x+dx;
      if(Math.abs(dy)>1e-9)set.y=part.y+dy;
      return {id:part.id,set};
    }));
  }
  function scaleAbout(s,id,factor,origin,f=0){
    const l=get(s,id);
    check(rig.visual(l)&&Number.isFinite(factor)&&factor>0,'Choose a positive scale for a visual layer.');
    if(factor===1)return s;
    const parts=transformRoots(s,l).map(part=>{
      // Inherited transforms can include a rotated mount, even on a root
      // that was previously ungrouped. The pivot stays fixed in local space.
      const inverse=rig.inverse(rig.inherited(s,part,f));
      const pivot=rig.point(rig.matrix(pose(s,part,f)),...(part.pivot||[0,0]));
      const [dx,dy]=rig.vector(inverse,pivot[0]-origin[0],pivot[1]-origin[1]);
      return {part,shift:{x:dx,y:dy}};
    });
    // Respect channel limits with one ratio for the entire selection.
    for(const {part,shift} of parts){
      for(const k of ['x','y','scale']){
        const [lo,hi]=visual[k];
        for(const value of [part[k],...(part.keys[k]||[]).map(pair=>pair[1])]){
          const delta=k==='scale'?value:shift[k];
          if(!delta)continue;
          const a=1+(lo-value)/delta,b=1+(hi-value)/delta;
          factor=clamp(factor,Math.min(a,b),Math.max(a,b));
        }
      }
    }
    if(factor===1)return s;
    return apply(s,parts.map(({part,shift})=>{
      const op={id:part.id,set:{},keys:{}};
      // Position keys move with the layer. Scale keys are multiplicative,
      // including zero-size frames. Clamp floating point roundoff at limits.
      for(const k of ['x','y','scale']){
        const adjust=v=>clamp(k==='scale'?v*factor:v+shift[k]*(factor-1),...visual[k]);
        op.set[k]=adjust(part[k]);
        if(part.keys[k])op.keys[k]=part.keys[k].map(([t,v,c])=>{
          const key=[t,adjust(v)];
          if(c){
            key.push({...c});
            if(k==='scale')for(const side of ['in','out'])if(c[side]!=null)key[2][side]*=factor;
          }
          return key;
        });
      }
      if(part.reaction?.keys.scale){
        op.reaction=copy(part.reaction);
        op.reaction.keys.scale=part.reaction.keys.scale.map(([t,v])=>[t,v*factor]);
      }
      return op;
    }));
  }
  function uid(s,stem='layer'){
    let i=1;while(get(s,stem+i))i++;return stem+i;
  }
  // Only pieces still on the timeline count. The original take can extend
  // well beyond the last word after the editor cuts or moves a line.
  function dialogueEnd(s){
    let end=-1;
    for(const l of s.layers)if(l.speech)end=Math.max(end,segments(s,l).at(-1)?.to??-1);
    return end+1;
  }
  function fitDialogue(before,s,l){
    if(l.follow){
      // The visual key moved. Keep this cue at the same instant and keep
      // following any subsequent edits to that key.
      const at=Math.min(s.length-1,anchor(before,l));
      if(l.segments){rebaseSegments(before,l);l.segmentAnchor=at}
      l.follow.offset=at-peakTime(s,l);
    }
    if(l.to<s.length)return;
    const span=l.to-l.from+1,from=Math.max(0,s.length-span);
    for(const p of l.segments||[]){
      if(span<=s.length)p.source-=l.from-from;
      else {
        // There is no room for the old source clock. Pin the passage in
        // recording frames before fitting its source into the shorter scene.
        p.audioIn=passageStart(l,p,l.recordingFrames??l.speech.cues.length);
        p.source=p.from;
      }
    }
    l.from=from;l.to=s.length-1;
  }
  function resize(scene,length){
    if(length!==scene.length)for(const l of scene.layers)requireUnlocked(l);
    const end=dialogueEnd(scene);
    check(length>=end,'Dialogue ends at '+Number((end/fps).toFixed(2))+' s. Move or trim the last line before shortening the scene.');
    const s=copy(scene),ratio=(length-1)/(scene.length-1),time=f=>Math.round(f*ratio);
    // Map both ends from the original source clock. Two pieces of the
    // same ramp must agree on its duration even across rounded cuts.
    function retimeFades(part,scale){
      const cut=Number.isInteger(part.source);
      for(const key of fadeKeys){
        const fade=part[key];
        if(!fade)continue;
        const outgoing=key==='fadeOut';
        const start=cut?part.source:part.from,end=cut?start+part.to-part.from+1:part.to;
        const source=outgoing?end:start,sign=outgoing?-1:1;
        const origin=source-sign*fade.elapsed;
        const frames=Math.min(60*fps,Math.abs(scale(origin+sign*fade.frames)-scale(origin)));
        const elapsed=Math.abs(scale(source)-scale(origin));
        if(elapsed>=frames)delete part[key];
        else part[key]={frames,elapsed};
      }
    }
    for(const l of s.layers){
      if(l.speech)continue;
      retimeFades(l,time);
      if(l.segments){
        const edge=f=>Math.round(f*length/scene.length);
        l.from=Math.min(length-1,edge(l.from));l.to=Math.max(l.from,edge(l.to+1)-1);
        l.segments=l.segments.flatMap(p=>{
          const from=edge(p.from),source=edge(p.source);
          const size=Math.min(edge(p.to+1)-from,edge(p.source+p.to-p.from+1)-source);
          retimeFades(p,edge);
          // A lone trimmed animation still occupies one frame even when
          // both its edges round to the same boundary during a retime.
          if(size<=0&&l.segments.length===1){
            const at=time(p.from);
            return [{...p,from:at,to:at,source:clamp(time(p.source),l.from,l.to)}];
          }
          if(size<=0)return [];
          if(p.audioIn!==undefined&&l.recordingFrames!==undefined&&size>p.to-p.from+1)
            p.audioIn=Math.min(p.audioIn,Math.max(0,l.recordingFrames-size));
          return [{...p,from,to:from+size-1,source}];
        });
      }else {l.from=time(l.from);l.to=time(l.to)}
      if(l.trim)l.trim=l.trim.map(time);
      if(l.reaction){
        l.reaction.delay=clamp(time(l.reaction.delay),-1800,1800);
        for(const [k,points] of Object.entries(l.reaction.keys))
          l.reaction.keys[k]=Array.from(new Map(points.map(([t,n])=>[Math.min(1800,time(t)),n])));
      }
      if(l.fade)l.fade=time(l.fade);
      if(l.follow)l.follow.offset=time(l.follow.offset);
      if(l.segmentAnchor!==undefined)l.segmentAnchor=time(l.segmentAnchor);
      for(const [k,points] of Object.entries(l.keys))
        l.keys[k]=Array.from(new Map(points.map(([t,...rest])=>[time(t),[time(t),...rest]])).values());
    }
    s.length=length;
    for(const l of s.layers)if(l.speech)fitDialogue(scene,s,l);
    return validate(s);
  }
  function storyboard(photos){
    check(photos.length>0&&photos.length<=20,'Choose between 1 and 20 images.');
    const s=blank(photos.length*90);s.name='My slideshow';
    photos.forEach(({id,name,asset,width,height},i)=>{
      const from=i*90,to=from+89,scale=Math.min(1280/width,720/height);
      const l=layer(id,'image',name,s.length,{asset,from,to,scale,fade:10,keys:{scale:[[from,scale],[to,scale*1.09]]}});
      s.layers.push(l);
    });
    return validate(s);
  }
  const api={rig,putKey:curves.put,basePose,fps,clamp,shapes,createTypes,motion,blank,layer,isShader,withShader,sample,validate,ranges,fields,apply,pose,start,finish,uid,get,idOK,resize,storyboard,members,translate,toggleLock,
    segments,segmentAt,sourceFrame,timelineFrame,moveBounds,trimBounds,trim,audioFrames,audioRange,audioRoom,audioVolume,fadeKeys,fadeLevel,audioFadeLevel,audible,withAudioIn,dialogueEnd,scaleAbout,rotateAbout};
  const speech=(typeof module!=='undefined'?require('./speech.js'):setupSpeech)(api);
  return {...api,speech};
})();
if(typeof module!=='undefined')module.exports=Scene;
