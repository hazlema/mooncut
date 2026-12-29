// The existing editor always operates in one scene's local coordinates.
// Only switch the editor state if the actual scene changes, never on a move.
const Scenes=(()=>{
  let movie=Movie.create(scene);
  const current=()=>movie.scenes[movie.active];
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
    $('#currentScene').textContent=label;
    $('#project').title='Project menu · '+movie.name;
    $('#currentScene').title=$('#openScenes').title='Browse scenes · '+label+' of '+movie.scenes.length;
    document.title='Mooncut · '+movie.name+' · '+label;
  }
  function activate(){
    const entry=current(),saved=entry.session;
    Region.clear();
    scene=entry.scene;
    folded=new Set(entry.folded);
    trackView=saved?.trackView||newTrackView();
    picked=saved?.picked||new Set();
    focusLayer=saved?.focusLayer??null;
    layerTints=saved?.layerTints||new Map();
    undoStack=saved?.undoStack||[];redoStack=saved?.redoStack||[];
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
    previous.session={picked,focusLayer,layerTints,trackView,undoStack,redoStack,cover,conversation,
      draft:promptBox.value,messages:[...$('#messages').children],view:Workspace.viewState()};
    activate();
  }
  function load(next){
    pause();movie=next;activate();
  }
  function rename(name){movie.name=name;header()}
  return {project,change,load,header,rename,timing,get soundtrack(){return movie.soundtrack},
    get name(){return movie.name},get count(){return movie.scenes.length}};
})();
