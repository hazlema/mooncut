// Each scene keeps its own layer IDs and local frame numbers.
const Movie=(()=>{
  const S=typeof module!=='undefined'?require('./scene.js'):Scene;
  function entry({scene,frame,folded}){
    S.validate(scene);
    return {scene,frame:Number.isFinite(frame)?S.clamp(Math.round(frame),0,scene.length-1):0,
      folded:Array.isArray(folded)?folded.filter(id=>S.get(scene,id)):[]};
  }
  function create(scene=S.blank(),frame=0){
    return {name:scene.name,active:0,scenes:[entry({scene,frame})]};
  }
  function read(doc){
    if(doc.version===2)return {name:doc.scene.name,active:0,scenes:[entry(doc)]};
    const {name,active,scenes}=doc;
    if(doc.version!==3||typeof name!=='string'||!name.trim()||name.length>80||
       !Array.isArray(scenes)||!Number.isInteger(active)||!scenes[active])throw Error('Invalid movie.');
    return {name,active,scenes:scenes.map(entry)};
  }
  function add(movie){
    movie.active=movie.scenes.push(entry({scene:S.blank()}))-1;
  }
  function check(movie,i){
    if(!Number.isInteger(i)||!movie.scenes[i])throw Error('Choose a scene in this movie.');
  }
  function move(movie,from,to){
    check(movie,from);check(movie,to);
    const list=movie.scenes,current=list[movie.active];
    list.splice(to,0,list.splice(from,1)[0]);
    movie.active=list.indexOf(current);
  }
  function remove(movie,i){
    check(movie,i);
    const list=movie.scenes,current=list[movie.active];
    list.splice(i,1);
    if(!list.length)add(movie);
    else movie.active=i===movie.active?Math.min(i,list.length-1):list.indexOf(current);
  }
  // A single movie clock drives both preview and recording, with hard cuts
  // between scenes. No layer, keyframe or sound is retimed to make a cut.
  function sequence(movie){
    let length=0;
    const clips=movie.scenes.map(({scene},index)=>{
      const from=length;
      length+=scene.length;
      return {scene,index,from};
    });
    return {clips,length,at:f=>clips.findLast(c=>f>=c.from)};
  }
  function media(scenes,files){
    const ids=new Set(scenes.flatMap(s=>s.layers.flatMap(l=>[l.asset,l.svg?.asset])).filter(id=>files.has(id)));
    return Object.fromEntries([...ids].map(id=>[id,files.get(id)]));
  }
  function encode(movie,files,library){
    const {name,active}=movie,scenes=movie.scenes.map(entry);
    const shared={media:media(scenes.map(e=>e.scene),files)};
    if(library)shared.library=library;
    // Leave single scenes and reusable rigs readable by earlier editors.
    if(scenes.length===1){
      const [{scene,frame,folded}]=scenes;
      return {version:2,scene:{...scene,name},frame,folded,rig:false,...shared};
    }
    return {version:3,name,active,scenes,...shared};
  }
  return {create,read,media,encode,add,remove,move,sequence};
})();
if(typeof module!=='undefined')module.exports=Movie;
