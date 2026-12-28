// Each scene keeps its own layer IDs and local frame numbers.
const Movie=(()=>{
  const S=typeof module!=='undefined'?require('./scene.js'):Scene;
  // Transition lengths are whole movie frames. A null gap is a straight cut.
  const effects={
    none:{name:'No transition',length:0},static:{name:'Static',length:1,volume:.5},
    dissolve:{name:'Dissolve',length:2*S.fps},wipe:{name:'Wipe',length:S.fps/2}
  };
  function transitions({scenes,transitions}){
    if(transitions===undefined)return Array(scenes.length-1).fill(null);
    if(!Array.isArray(transitions)||transitions.length!==scenes.length-1)throw Error('Invalid scene transitions.');
    return transitions.map(effect=>{
      if(effect===null)return null;
      const {type,length,direction,volume}=effect;
      if(typeof type!=='string'||!Object.hasOwn(effects,type)||type==='none'||
         !Number.isInteger(length)||length<1||length>60*S.fps||
         type==='wipe'&&!['right','left','up','down'].includes(direction))throw Error('Invalid scene transition.');
      if(type==='static'&&volume!==undefined){
        if(!Number.isFinite(volume)||volume<0||volume>1)throw Error('Invalid static volume.');
        return {type,length,volume};
      }
      return type==='wipe'?{type,length,direction}:{type,length};
    });
  }
  function entry({scene,frame,folded}){
    S.validate(scene);
    return {scene,frame:Number.isFinite(frame)?S.clamp(Math.round(frame),0,scene.length-1):0,
      folded:Array.isArray(folded)?folded.filter(id=>S.get(scene,id)):[]};
  }
  function create(scene=S.blank(),frame=0){
    return {name:scene.name,active:0,scenes:[entry({scene,frame})],transitions:[]};
  }
  // Movie frames are absolute. No scene owns this track, even if the
  // movie currently has only one scene. A null length uses the rest of
  // the song, so adding scenes can reveal more of the same recording.
  function soundtrack(value){
    const {asset,name,from=0,audioIn=0,length=null,volume=1,fadeIn=0,fadeOut=0,loop=false,muted=false}=value??{};
    if(!S.idOK(asset)||asset==='chime'||typeof name!=='string'||!name.trim()||name.length>80||
       ![from,audioIn,fadeIn,fadeOut].every(n=>Number.isSafeInteger(n)&&n>=0)||
       length!==null&&(!Number.isSafeInteger(length)||length<=0)||
       !Number.isFinite(volume)||volume<0||volume>1||typeof loop!=='boolean'||typeof muted!=='boolean')
      throw Error('Invalid movie soundtrack.');
    return {type:'audio',asset,name,from,audioIn,length,volume,fadeIn,fadeOut,loop,muted};
  }
  // Use an exclusive end and the exact decoded duration for a loop. The
  // last partial frame is sound too. Never round each repeat up to a frame.
  function musicRange(track,frames,buffer){
    if(!track||!buffer)return;
    const {from,audioIn,length,loop,muted,volume,fadeIn,fadeOut}=track;
    const available=(buffer.duration??buffer.length/buffer.sampleRate)*S.fps-audioIn;
    const period=Math.min(available,length??available);
    if(period<=0||from>=frames)return;
    const end=loop?frames:Math.min(frames,from+period);
    const fit=Math.min(1,(end-from)/Math.max(1,fadeIn+fadeOut));
    return {buffer,from,end,audioIn,period,loop,volume:muted?0:volume,fadeIn:fadeIn*fit,fadeOut:fadeOut*fit};
  }
  function musicPosition(music,f){
    return music.audioIn+(f-music.from)%music.period;
  }
  function musicLevel({from,end,volume,fadeIn,fadeOut},f){
    if(f<from||f>=end)return 0;
    if(fadeIn&&f<from+fadeIn)return volume*(f-from)/fadeIn;
    if(fadeOut&&f>end-fadeOut)return volume*(end-f)/fadeOut;
    return volume;
  }
  function read(doc){
    const score=doc.soundtrack===undefined?{}:{soundtrack:soundtrack(doc.soundtrack)};
    if(doc.version===2)return {name:doc.scene.name,active:0,scenes:[entry(doc)],transitions:[],...score};
    const {name,active,scenes}=doc;
    if(doc.version!==3||typeof name!=='string'||!name.trim()||name.length>80||
       !Array.isArray(scenes)||!Number.isInteger(active)||!scenes[active])throw Error('Invalid movie.');
    return {name,active,scenes:scenes.map(entry),transitions:transitions(doc),...score};
  }
  function add(movie){
    if(movie.scenes.length)movie.transitions.push(null);
    movie.active=movie.scenes.push(entry({scene:S.blank()}))-1;
  }
  function check(movie,i){
    if(!Number.isInteger(i)||!movie.scenes[i])throw Error('Choose a scene in this movie.');
  }
  function duplicate(movie,i){
    check(movie,i);
    // Copy the editable shot, never its live chat, undo stack or DOM nodes.
    const copy=structuredClone(entry(movie.scenes[i]));
    movie.scenes.splice(i+1,0,copy);
    // Cut to the copy and keep the old transition into the following shot.
    movie.transitions.splice(i,0,null);
    movie.active=i+1;
  }
  function move(movie,from,to){
    check(movie,from);check(movie,to);
    const list=movie.scenes,current=list[movie.active];
    // Effects belong to the gaps in the sequence, even when shots swap places.
    list.splice(to,0,list.splice(from,1)[0]);
    movie.active=list.indexOf(current);
  }
  function remove(movie,i){
    check(movie,i);
    const list=movie.scenes,current=list[movie.active];
    if(list.length>1)movie.transitions.splice(Math.min(i,list.length-2),1);
    list.splice(i,1);
    if(!list.length)add(movie);
    else movie.active=i===movie.active?Math.min(i,list.length-1):list.indexOf(current);
  }
  // Leave a frame for the shot itself and room for an effect on the other side.
  function available(scene,other,hasNeighbor){
    return scene.length-1-Math.max(other,hasNeighbor?1:0);
  }
  function transitionLimit({clips},gap){
    const a=clips[gap],b=clips[gap+1];
    return Math.min(available(a.scene,a.fadeIn,gap>0),available(b.scene,b.fadeOut,gap+2<clips.length));
  }
  // Overlap local clocks without retiming either scene. A shorter replacement
  // shot must still have a frame of its own and never mix three scenes at once.
  function sequence(movie,assets){
    let length=0,previous;
    const clips=movie.scenes.map(({scene},index)=>{
      const effect=movie.transitions?.[index-1];
      const fadeIn=effect?Math.min(effect.length,available(previous.scene,previous.fadeIn,index>1),
        available(scene,0,index+1<movie.scenes.length)):0;
      if(previous)previous.fadeOut=fadeIn;
      const from=length-fadeIn;
      length=from+scene.length;
      const transition=fadeIn?{...effect,length:fadeIn}:null;
      if(transition?.type==='static')transition.volume??=effects.static.volume;
      previous={scene,index,from,fadeIn,fadeOut:0,transition};
      return previous;
    });
    const music=movie.soundtrack&&musicRange(movie.soundtrack,length,assets?.get(movie.soundtrack.asset));
    if(music)for(const clip of clips)clip.music=music;
    return {clips,length,music,at:f=>clips.findLast(c=>f>=c.from)};
  }
  function media(scenes,files,track){
    const ids=new Set(scenes.flatMap(s=>s.layers.flatMap(l=>[l.asset,l.svg?.asset])).filter(id=>files.has(id)));
    if(track){
      if(!files.has(track.asset))throw Error('Missing soundtrack recording.');
      ids.add(track.asset);
    }
    return Object.fromEntries([...ids].map(id=>[id,files.get(id)]));
  }
  function encode(movie,files,library){
    const {name,active}=movie,scenes=movie.scenes.map(entry);
    const shared={media:media(scenes.map(e=>e.scene),files,movie.soundtrack)};
    if(movie.soundtrack)shared.soundtrack=soundtrack(movie.soundtrack);
    if(library)shared.library=library;
    // Leave single scenes and reusable rigs readable by earlier editors.
    if(scenes.length===1){
      const [{scene,frame,folded}]=scenes;
      return {version:2,scene:{...scene,name},frame,folded,rig:false,...shared};
    }
    if(movie.transitions?.some(Boolean))shared.transitions=transitions(movie);
    return {version:3,name,active,scenes,...shared};
  }
  return {create,read,media,encode,add,duplicate,remove,move,sequence,effects,transitionLimit,
    soundtrack,musicRange,musicPosition,musicLevel};
})();
if(typeof module!=='undefined')module.exports=Movie;
