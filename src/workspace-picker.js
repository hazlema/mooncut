// A workspace owns one editable movie and its asset folders. Browsing another
// folder in Assets does not change the destination of a movie save.
const WorkspacePicker=(()=>{
  const count=(n,word)=>n+' '+word+(n===1?'':'s');
  const summaries=async()=>{
    await AssetBrowser.ready();
    return AssetStore.send({action:'workspaces'});
  };
  function coverFor(movie){
    const current=movie.scenes[movie.active],entry=emptyScene(current)?movie.scenes.find(e=>!emptyScene(e)):current;
    if(!entry)return '';
    const still=document.createElement('canvas');
    still.width=1280;still.height=720;
    const clip=movie.soundtrack&&Movie.sequence(movie,assets).clips[movie.scenes.indexOf(entry)];
    sceneStill(still,entry,clip);
    return AssetMedia.thumbnail(still);
  }
  async function persist(row){
    const where=AssetBrowser.location(),movie=Scenes.project();
    if(row?.name!==where.workspace)throw Error('Reopen Workspaces to refresh the current folder.');
    const source=JSON.stringify(Movie.encode(movie,files,where));
    row.revision=await AssetStore.send({action:'saveMovie',workspace:where.workspace,source,
      preview:coverFor(movie),revision:row.revision});
  }
  function confirmReplace(row){
    return new Promise(resolve=>{
      let replace=false;
      popup('Replace the saved movie?',
        '<p>Saving “'+esc(Scenes.name)+'” in “'+esc(row.name)+'” will replace “'+esc(row.project)+'”.</p>',[
          ['Cancel',()=>dialog.close()],
          ['Replace movie',()=>{replace=true;dialog.close()}]
        ]);
      dialog.addEventListener('close',()=>resolve(replace),{once:true});
    });
  }
  async function save(){
    if($('#openWorkspaces').disabled||recording||drag)return;
    const current=Scenes.project(),name=AssetBrowser.location().workspace;
    await Workspace.reading(async()=>{
      try{
        const row=(await summaries()).find(row=>row.name===name);
        if(current!==Scenes.project()||dialog.open)throw Error('The editor changed. Try saving again.');
        if(row?.project&&row.project!==current.name&&!await confirmReplace(row))return;
        await persist(row);
        toast('Saved to '+name+'.');
      }catch(e){toast('Couldn’t save the movie. '+e.message)}
    });
  }
  async function retrieve(workspace){
    const source=await AssetStore.send({action:'loadMovie',workspace});
    if(source===null)return null;
    try{
      const doc=JSON.parse(source);
      if(doc.rig||doc.library?.workspace!==workspace)throw Error();
      return {...await prepareMovie(doc),episode:doc.library.episode};
    }catch{throw Error('Couldn’t open the saved movie in “'+workspace+'”. Check the project and its media.')}
  }
  function install(workspace,prepared){
    files.clear();assets.clear();
    if(prepared)publishMedia(prepared);
    AssetBrowser.activate({workspace,episode:prepared?.episode});
    Scenes.load(prepared?.movie||Movie.create());
  }
  function resume(){
    const base=scene;
    return Workspace.reading(async()=>{
      try{
        const prepared=await retrieve('default');
        // The editor can be used while a large saved movie is decoding.
        if(!prepared||scene!==base||Scenes.name!==base.name||dialog.open||drag||recording||busy||promptBox.value)return;
        install('default',prepared);
      }catch(e){toast(e.message)}
    });
  }

  function open(){
    if(dialog.open||drag||recording||$('#openWorkspaces').disabled)return;
    pause();Workspace.history(false);menu.hidden=true;
    dialog.replaceChildren($('#workspacesTemplate').content.cloneNode(true));
    const root=$('.workspaceLayout'),list=$('#workspaceList'),issue=$('#workspaceIssue');
    const browse=$('#workspaceBrowse'),details=$('#workspaceDetails'),confirm=$('#workspaceConfirm');
    const folder=$('#workspaceFolder'),description=$('#workspaceDescription'),create=$('#createWorkspace');
    const home=AssetBrowser.location().workspace;
    const warning=$('#workspaceWarning'),defaultWarning=warning.textContent;
    let rows=[],editing,returnTo,locked=false;
    renderIcons(root);
    function message(text=''){
      issue.textContent=text;issue.hidden=!text;
    }
    function show(panel,focus){
      message();
      for(const el of [browse,details,confirm])el.hidden=el!==panel;
      dialog.setAttribute('aria-labelledby',panel.querySelector('h2').id);
      focus?.focus();
    }
    function back(){
      show(browse,returnTo?.isConnected?returnTo:create);
    }
    async function run(button,task){
      if(locked)return;
      message();locked=true;
      root.setAttribute('aria-busy','true');
      const label=button.textContent;
      button.textContent='Working…';
      for(const el of root.querySelectorAll('button,input,textarea'))el.disabled=true;
      try{await task()}
      catch(e){message(e.message)}
      finally{
        locked=false;root.removeAttribute('aria-busy');button.textContent=label;
        for(const el of root.querySelectorAll('button,input,textarea'))el.disabled=false;
        if(dialog.open&&root.isConnected)(issue.hidden?returnTo:button)?.focus();
      }
    }
    function ask(target,isNew=false){
      const name=target.name,from=rows.find(row=>row.name===home);
      $('#workspaceSwitchText').textContent='Save “'+Scenes.name+'” in “'+home+'” before opening “'+name+'”?';
      warning.textContent=from?.project&&from.project!==Scenes.name?
        'Saving replaces “'+from.project+'”. If you don’t save, you’ll lose unsaved changes to this movie.':defaultWarning;
      $('#cancelWorkspaceSwitch').onclick=back;
      function change(button,saveFirst){
        return run(button,async()=>{
          // Decode every scene before discarding anything. An invalid destination
          // or a failed write leaves the current movie and undo history intact.
          await Workspace.reading(async()=>{
            const next=isNew?null:await retrieve(name);
            if(saveFirst)await persist(from);
            if(isNew)await AssetStore.send({action:'workspace',name,description:target.description});
            install(name,next);
          });
          dialog.close();
        });
      }
      $('#skipWorkspaceSave').onclick=e=>change(e.currentTarget,false);
      $('#saveWorkspaceSwitch').onclick=e=>change(e.currentTarget,true);
      show(confirm,$('#saveWorkspaceSwitch'));
    }
    function edit(button,row){
      returnTo=button;editing=row;
      $('#workspaceFormTitle').textContent=row?'Edit description':'New workspace';
      folder.value=row?.name||'';folder.readOnly=!!row;
      description.value=row?.description||'';
      $('#submitWorkspaceDetails').textContent=row?'Save description':'Continue';
      show(details,row?description:folder);
    }
    function render(){
      rows.sort((a,b)=>Number(b.name===home)-Number(a.name===home)||b.modified-a.modified||a.name.localeCompare(b.name));
      $('#workspaceCount').textContent=count(rows.length,'workspace');
      const movie=Scenes.project(),live=coverFor(movie);
      list.replaceChildren(...rows.map(row=>{
        const active=row.name===home,preview=(active&&live)||row.preview;
        const el=document.createElement('div');
        el.className='workspaceRow';el.setAttribute('role','listitem');
        const n=active?movie.scenes.length:row.scenes;
        const stats=[count(row.assets,'asset'),n?count(n,'scene'):''].filter(Boolean).join(' · ');
        const date=row.modified?new Date(row.modified):null;
        const modified=date?date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';
        el.innerHTML='<button class="workspaceSelect" aria-current="'+active+'">'+
          '<span class="workspaceCover">'+icon('folder',28)+'</span>'+
          '<span class="workspaceInfo"><span class="workspaceHeading"><strong>'+esc(row.name)+'</strong>'+
          (active?'<span class="workspaceCurrent">'+icon('check',14)+'Current</span>':'')+'</span>'+
          (row.description?'<span class="workspaceNote">'+esc(row.description)+'</span>':'')+
          '<span class="workspaceStats">'+esc(stats)+'</span></span>'+
          '<span class="workspaceDate">'+(date?'Modified<span>'+esc(modified)+'</span>':'No changes yet')+'</span></button>'+
          '<button class="workspaceEdit">'+icon('pencil',16)+'</button>';
        if(preview){
          const img=new Image();img.alt='';img.src=preview;
          el.querySelector('.workspaceCover').replaceChildren(img);
        }
        if(date)el.querySelector('.workspaceDate').title=date.toLocaleString();
        const select=el.querySelector('.workspaceSelect'),pencil=el.querySelector('.workspaceEdit');
        select.title=[row.name,active?Scenes.name:row.project].filter(Boolean).join(' · ');
        select.onclick=()=>{
          if(active)return dialog.close();
          returnTo=select;ask(row);
        };
        pencil.title='Edit description of '+row.name;pencil.setAttribute('aria-label',pencil.title);
        pencil.onclick=()=>edit(pencil,row);
        return el;
      }));
    }
    details.onsubmit=e=>{
      e.preventDefault();
      if(locked)return;
      const text=description.value.trim();
      if(!editing){
        try{
          const name=AssetCatalog.folder(folder.value);
          if(rows.some(row=>row.name.toLowerCase()===name.toLowerCase()))throw Error('That workspace already exists.');
          ask({name,description:text},true);
        }catch(e){message(e.message);folder.focus()}
        return;
      }
      run($('#submitWorkspaceDetails'),async()=>{
        await AssetStore.send({action:'describe',workspace:editing.name,description:text});
        editing.description=text;editing.modified=Date.now();
        render();
        returnTo=list.children[rows.indexOf(editing)].querySelector('.workspaceEdit');
        back();
      });
    };
    create.onclick=()=>edit(create);
    $('#cancelWorkspaceDetails').onclick=back;
    $('#closeWorkspaces').onclick=()=>dialog.close();
    function escape(e){
      if(locked||browse.hidden)e.preventDefault();
      if(!locked&&browse.hidden)back();
    }
    dialog.addEventListener('cancel',escape);
    dialog.addEventListener('close',()=>{
      dialog.removeEventListener('cancel',escape);
      if(!root.isConnected||dialog.open)return;
      dialog.removeAttribute('aria-labelledby');dialog.replaceChildren();
    },{once:true});
    create.disabled=true;list.textContent='Loading workspaces…';
    show(browse);dialog.showModal();
    summaries().then(async data=>{
      const config=await AssetStore.config;
      if(!root.isConnected||!dialog.open)return;
      $('#workspaceStorage').textContent=config.assetLibrary==='disk'?'Workspaces folder':'This browser';
      rows=data;render();create.disabled=false;
    }).catch(e=>{list.textContent='';message(e.message)});
  }
  $('#openWorkspaces').onclick=open;
  return {resume,save};
})();
