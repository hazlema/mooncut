// The existing editor always operates in one scene's local coordinates.
// Only switch the editor state if the actual scene changes, never on a move.
const Scenes=(()=>{
  let movie=Movie.create(scene);
  const current=()=>movie.scenes[movie.active];
  // A batch can edit a shot before the artist ever visits it. Keep history
  // separate from its live conversation, draft and timeline controls.
  const histories=new WeakMap();
  histories.set(current(),{undoStack,redoStack});
  function history(entry){
    if(!histories.has(entry))histories.set(entry,{undoStack:[],redoStack:[]});
    return histories.get(entry);
  }
  let timed;
  // Preview just the editor's scene at its position on the movie clock.
  // Drafts (e.g. a shader edit) need the same context without changing the movie.
  function timing(s=scene){
    if(!movie.soundtrack)return;
    if(timed?.scene!==s){
      const list=movie.scenes.slice();
      list[movie.active]={scene:s};
      timed=Movie.sequence({...movie,scenes:list},assets).clips[movie.active];
    }
    return timed;
  }
  function project(){
    Object.assign(current(),{scene,frame,folded:[...folded]});
    return movie;
  }
  function header(){
    timed=null;
    const label='Scene '+(movie.active+1),workspace=AssetBrowser.location().workspace;
    $('#workspaceName').textContent=workspace;
    $('#openWorkspaces').title='Switch workspace · '+workspace;
    $('#openWorkspaces').setAttribute('aria-label','Workspace: '+workspace);
    $('#name').textContent=movie.name;
    $('#openProjects').title='Browse projects in '+workspace+' · '+movie.name;
    $('#openProjects').setAttribute('aria-label','Project: '+movie.name);
    $('#currentScene').textContent=label;
    $('#project').title='Project menu · '+movie.name;
    $('#project').setAttribute('aria-label','Project menu for '+movie.name);
    $('#currentScene').title=$('#openScenes').title='Browse scenes · '+label+' of '+movie.scenes.length;
    document.title='Mooncut · '+movie.name+' · '+label;
  }
  function activate(){
    MotionDesigner.exit(false);
    const entry=current(),saved=entry.session;
    Region.clear();
    scene=entry.scene;
    folded=new Set(entry.folded);
    trackView=saved?.trackView||newTrackView();
    picked=saved?.picked||new Set();
    focusLayer=saved?.focusLayer??null;
    layerTints=saved?.layerTints||new Map();
    ({undoStack,redoStack}=history(entry));
    cover=saved?.cover??false;
    promptBox.value=saved?.draft||'';
    $('#zoom').value=saved?.view.zoom||1;
    refresh(entry.frame);
    Workspace.resetView(saved?.view);
    if(saved){
      conversation=saved.conversation;
      $('#messages').replaceChildren(...saved.messages);scrollChat();
    }else intro();
    promptBox.oninput();
    delete entry.session;
  }
  function change(edit){
    pause();
    const previous=current();
    edit(project());
    if(previous===current()){if(movie.soundtrack)refresh();else header();return}
    // Keep live replay buttons and typed directions in memory. These and
    // the edit history are intentionally excluded from saved projects.
    previous.session={picked,focusLayer,layerTints,trackView,cover,conversation,
      draft:promptBox.value,messages:[...$('#messages').children],view:Workspace.viewState()};
    activate();
  }
  function load(next){
    pause();movie=next;activate();
  }
  // Only publish a prepared batch once, after every director response has
  // validated. Keep the edit available from the starting scene even if the
  // director had no suggestions for that particular shot.
  function commitBatch(changes){
    if(!changes.length)return;
    const batch={};
    for(const {next} of changes)Scene.validate(next);
    for(const entry of movie.scenes){
      const change=changes.find(c=>c.entry===entry);
      if(!change&&entry!==current())continue;
      remember(entry.scene,undefined,history(entry),batch);
      if(!change)continue;
      entry.scene=change.next;entry.frame=change.at;
      if(entry.session)entry.session.cover=false;
    }
    cover=false;scene=current().scene;
    refresh(current().frame);
    return batch;
  }
  function stepBatch(batch,redo){
    project();
    // Check all participating scenes before changing any of them. An
    // intervening edit must not silently turn this into a partial undo.
    const ready=[];
    for(const [index,entry] of movie.scenes.entries()){
      const {undoStack,redoStack}=history(entry);
      const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack;
      if(from.at(-1)?.batch===batch)ready.push({entry,from,to});
      else if(from.some(item=>item.batch===batch)){
        toast((redo?'Redo earlier edits':'Undo newer edits')+' in Scene '+(index+1)+' first.');
        return false;
      }
    }
    for(const {entry,from,to} of ready){
      to.push({scene:entry.scene,batch});
      const next=from.pop().scene;
      entry.frame=Commands.retimeFrame(entry.scene,entry.frame,next.length,entry===current()?focusLayer:entry.session?.focusLayer);
      entry.scene=next;
    }
    scene=current().scene;refresh(current().frame);
  }
  function rename(name){movie.name=name;header()}
  return {project,change,load,header,rename,timing,commitBatch,stepBatch,get soundtrack(){return movie.soundtrack},
    get name(){return movie.name},get count(){return movie.scenes.length}};
})();
