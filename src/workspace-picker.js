// Files belong to a workspace, independently of the folder open in Assets.
// Only a movie opened or saved here can update that particular file. Blank
// movies, demos and imports get new objects, even if they share its title.
const WorkspacePicker=(()=>{
  const count=(n,word)=>n+' '+word+(n===1?'':'s');
  const saved=new WeakMap();
  function binding(movie,workspace){
    const record=saved.get(movie);
    if(record?.workspace===workspace&&record.name===movie.name)return record;
  }
  async function directory(workspace){
    await AssetBrowser.ready();
    return AssetStore.send(workspace?{action:'projects',workspace}:{action:'workspaces'});
  }
  function coverFor(movie){
    const current=movie.scenes[movie.active],entry=emptyScene(current)?movie.scenes.find(e=>!emptyScene(e)):current;
    if(!entry)return '';
    const still=document.createElement('canvas');
    still.width=1280;still.height=720;
    const clip=movie.soundtrack&&Movie.sequence(movie,assets).clips[movie.scenes.indexOf(entry)];
    sceneStill(still,entry,clip);
    return AssetMedia.thumbnail(still);
  }
  async function persist(asName){
    const where=AssetBrowser.location(),{workspace}=where,movie=Scenes.project();
    const current=asName===undefined?binding(movie,workspace):null,title=movie.name;
    const name=current?.name??AssetCatalog.projectName(asName??title);
    const file=current?.file??name+'.mooncut',preview=coverFor(movie);
    const source=JSON.stringify(Movie.encode({...movie,name},files,where));
    await AssetBrowser.ready();
    const revision=await AssetStore.send({action:'saveMovie',workspace,source,file,preview,revision:current?.revision??null});
    saved.set(movie,{workspace,name,file,revision});
    if(movie===Scenes.project()&&movie.name===title&&name!==title)Scenes.rename(name);
  }
  function available(grid){
    return (!dialog.open||grid?.parentElement===dialog&&!grid.hidden)&&!drag&&!recording&&!$('#openWorkspaces').disabled;
  }
  async function save(grid){
    if(!available(grid))return;
    const movie=Scenes.project(),workspace=AssetBrowser.location().workspace;
    const first=!binding(movie,workspace);
    if(first&&movie.name==='Untitled')return open('save','',grid);
    try{
      await Workspace.reading(()=>persist());
      toast('Saved to '+workspace+'.');
    }catch(e){
      if(first&&movie===Scenes.project()&&available(grid))open('save',e.message,grid);
      else toast('Couldn’t save the project. '+e.message);
    }
  }
  async function retrieve(workspace,record,episodes){
    const {file,revision}=record;
    const source=await AssetStore.send({action:'loadMovie',workspace,file,revision});
    try{
      const doc=JSON.parse(source);
      if(doc.rig)throw Error();
      const prepared=await prepareMovie(doc);
      // A portable file may have been copied from a different workspace
      // or have no library information at all. Its containing folder wins.
      const episode=doc.library?.workspace===workspace?doc.library.episode:null;
      prepared.episode=episode===''||episodes.includes(episode)?episode:null;
      if(record.external)prepared.movie.name=record.name.slice(0,80);
      saved.set(prepared.movie,{workspace,file,revision,name:prepared.movie.name});
      return prepared;
    }catch{throw Error('Couldn’t open the saved movie “'+file+'”. Check the project and its media.')}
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
        const {projects,episodes}=await directory('default'),last=projects[0];
        if(!last||last.external)return;
        const prepared=await retrieve('default',last,episodes);
        // The editor can be used while a large saved movie is decoding.
        if(scene!==base||Scenes.name!==base.name||dialog.open||drag||recording||busy||promptBox.value)return;
        install('default',prepared);
      }catch(e){toast(e.message)}
    });
  }

  function open(start='workspaces',problem='',grid){
    if(!available(grid))return;
    pause();Workspace.history(false);menu.hidden=true;
    // A first save can ask for a name without replacing the scene grid,
    // losing its scroll position or rebuilding all its thumbnails.
    const host=grid?document.body.appendChild(document.createElement('dialog')):dialog;
    host.replaceChildren($('#workspacesTemplate').content.cloneNode(true));
    const root=$('.workspaceLayout'),list=$('#workspaceList'),issue=$('#workspaceIssue');
    const browse=$('#workspaceBrowse'),details=$('#workspaceDetails'),confirm=$('#workspaceConfirm');
    const folder=$('#workspaceFolder'),description=$('#workspaceDescription'),create=$('#createWorkspace');
    const createProject=$('#createProject'),up=$('#workspaceBack'),saveHere=$('#saveHere');
    const saveForm=$('#workspaceSave'),input=$('#projectName'),switchName=$('#switchName');
    const home=AssetBrowser.location().workspace,movie=Scenes.project(),current=binding(movie,home);
    let rows=[],editing,returnTo,locked=false,workspace,projects=[],episodes=[];
    renderIcons(root);
    function message(text=''){
      issue.textContent=text;issue.hidden=!text;
    }
    function show(panel,focus){
      message();
      for(const el of [browse,details,confirm,saveForm])el.hidden=el!==panel;
      host.setAttribute('aria-labelledby',panel.querySelector('h2:not([hidden])').id);
      focus?.focus();
    }
    function back(){
      if(start==='save'||start==='copy')return host.close();
      show(browse,returnTo?.isConnected?returnTo:workspace?createProject:create);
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
        if(host.open&&root.isConnected)(issue.hidden?returnTo:button)?.focus();
      }
    }
    function ask(name,record,newFolder){
      const destination=record?'opening “'+record.name+'” in “'+name+'”':'starting a new project in “'+name+'”';
      $('#workspaceSwitchText').textContent='Save “'+movie.name+'” in “'+home+'” before '+destination+'?';
      $('#switchNameLabel').hidden=!!current;
      switchName.value=movie.name;
      $('#cancelWorkspaceSwitch').onclick=back;
      function change(button,saveFirst){
        return run(button,async()=>{
          // Decode every scene before discarding anything. An invalid destination
          // or a failed write leaves the current movie and undo history intact.
          await Workspace.reading(async()=>{
            const next=record?await retrieve(name,record,episodes):null;
            if(saveFirst)await persist(current?undefined:switchName.value);
            if(newFolder)await AssetStore.send({action:'workspace',name,description:newFolder.description});
            install(name,next);
          });
          host.close();
        });
      }
      $('#skipWorkspaceSave').onclick=e=>change(e.currentTarget,false);
      $('#saveWorkspaceSwitch').onclick=e=>change(e.currentTarget,true);
      show(confirm,$('#saveWorkspaceSwitch'));
    }
    function nameProject(copy=false){
      returnTo=saveHere;
      $('#projectSaveTitle').textContent=copy?'Save as':'Save to workspace';
      const taken=workspace===home?projects.map(p=>p.name):[];
      if(copy&&current)taken.push(movie.name);
      input.value=AssetCatalog.unique(taken,movie.name);
      input.oninput=()=>{
        const stem=input.value.trim().replace(/\.mooncut$/i,'').trim();
        $('#projectPath').textContent=home+' / '+(stem||'…')+'.mooncut';
      };
      input.oninput();show(saveForm,input);input.select();
    }
    function submit(button,name){
      return run(button,async()=>{
        await Workspace.reading(()=>persist(name));
        host.close();toast('Saved to '+home+'.');
      });
    }
    saveForm.onsubmit=e=>{
      e.preventDefault();submit($('#submitProjectSave'),input.value);
    };
    $('#cancelProjectSave').onclick=back;
    saveHere.onclick=()=>current?submit(saveHere):nameProject();
    createProject.onclick=()=>{returnTo=createProject;ask(workspace)};
    function edit(button,row){
      returnTo=button;editing=row;
      $('#workspaceFormTitle').textContent=row?'Edit description':'New workspace';
      folder.value=row?.name||'';folder.readOnly=!!row;
      description.value=row?.description||'';
      $('#submitWorkspaceDetails').textContent=row?'Save description':'Continue';
      show(details,row?description:folder);
    }
    function render(){
      const cards=workspace?projects:rows,live=coverFor(movie);
      if(!workspace)rows.sort((a,b)=>Number(b.name===home)-Number(a.name===home)||b.modified-a.modified||a.name.localeCompare(b.name));
      $('#workspaceCount').textContent=count(cards.length,workspace?'project':'workspace');
      list.replaceChildren(...cards.map(row=>{
        const active=workspace?workspace===home&&current?.file===row.file&&current.revision===row.revision:row.name===home;
        const preview=(active&&live)||row.preview;
        const el=document.createElement('div');
        el.className='workspaceRow'+(workspace?' projectRow':'');el.setAttribute('role','listitem');
        const scenes=active?movie.scenes.length:row.scenes;
        const stats=workspace?(scenes?count(scenes,'scene'):''):[count(row.projects,'project'),count(row.assets,'asset')].join(' · ');
        const note=workspace?(row.file!==row.name+'.mooncut'||row.external?row.file:''):row.description;
        const date=row.modified?new Date(row.modified):null;
        const modified=date?date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';
        el.innerHTML='<button class="workspaceSelect'+(workspace?' projectSelect':'')+'" aria-current="'+active+'">'+
          '<span class="workspaceCover">'+icon(workspace?'scenes':'folder',28)+'</span>'+
          '<span class="workspaceInfo"><span class="workspaceHeading"><strong>'+esc(row.name)+'</strong>'+
          (active?'<span class="workspaceCurrent">'+icon('check',14)+'Current</span>':'')+'</span>'+
          (note?'<span class="workspaceNote">'+esc(note)+'</span>':'')+
          (stats?'<span class="workspaceStats">'+esc(stats)+'</span>':'')+'</span>'+
          '<span class="workspaceDate">'+(date?'Modified<span>'+esc(modified)+'</span>':'No changes yet')+'</span></button>'+
          (workspace?'':'<button class="workspaceEdit">'+icon('pencil',16)+'</button>');
        if(preview){
          const img=new Image();img.alt='';img.src=preview;
          el.querySelector('.workspaceCover').replaceChildren(img);
        }
        if(date)el.querySelector('.workspaceDate').title=date.toLocaleString();
        const select=el.querySelector('.workspaceSelect');
        if(workspace){
          select.title=row.file;
          select.onclick=()=>{
            if(active)return host.close();
            returnTo=select;ask(workspace,row);
          };
        }else{
          select.title='Browse projects in '+row.name;
          select.onclick=()=>browseFolder(row.name);
          const pencil=el.querySelector('.workspaceEdit');
          pencil.title='Edit description of '+row.name;pencil.setAttribute('aria-label',pencil.title);
          pencil.onclick=()=>edit(pencil,row);
        }
        return el;
      }));
      if(workspace&&!cards.length){
        const prompt=document.createElement('div');
        prompt.className='workspaceEmpty';
        prompt.innerHTML=icon('scenes',32)+'<strong>No saved projects yet</strong><span>'+
          (workspace===home?'Save your current movie here or start a new project.':'Start a new project to use this workspace’s assets.')+'</span>';
        list.append(prompt);
      }
    }
    async function browseFolder(name){
      const previous=workspace;
      workspace=name;
      const inside=!!name;
      up.hidden=createProject.hidden=$('#projectsTitle').hidden=!inside;
      create.hidden=$('#workspacesTitle').hidden=inside;
      $('#projectsFolder').textContent=$('#projectsFolder').title=name||'';
      saveHere.hidden=name!==home;
      const add=inside?createProject:create;
      add.disabled=saveHere.disabled=true;
      $('#workspaceCount').textContent='';
      list.textContent=inside?'Loading projects…':'Loading workspaces…';
      list.setAttribute('aria-label',inside?'Projects in '+name:'Workspace folders');
      show(browse);
      try{
        const data=await directory(name);
        if(!root.isConnected||!host.open||workspace!==name)return;
        if(inside)({projects,episodes}=data);
        else rows=data;
        render();
        add.disabled=saveHere.disabled=false;
        const index=previous&&!inside?rows.findIndex(row=>row.name===previous):-1;
        (list.children[index]?.querySelector('button')||list.querySelector('button')||add).focus();
      }catch(e){
        if(!root.isConnected||workspace!==name)return;
        list.replaceChildren();message(e.message);
      }
    }
    details.onsubmit=e=>{
      e.preventDefault();
      if(locked)return;
      const text=description.value.trim();
      if(!editing){
        try{
          const name=AssetCatalog.folder(folder.value);
          if(rows.some(row=>row.name.toLowerCase()===name.toLowerCase()))throw Error('That workspace already exists.');
          ask(name,null,{description:text});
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
    up.onclick=()=>browseFolder();
    $('#cancelWorkspaceDetails').onclick=back;
    $('#closeWorkspaces').onclick=()=>host.close();
    function escape(e){
      if(locked||browse.hidden||workspace&&start==='workspaces')e.preventDefault();
      if(locked)return;
      if(browse.hidden)back();
      else if(workspace&&start==='workspaces')browseFolder();
    }
    host.addEventListener('cancel',escape);
    host.addEventListener('close',function closed(){
      if(root.isConnected&&host.open)return;
      host.removeEventListener('close',closed);
      host.removeEventListener('cancel',escape);
      if(grid)return host.remove();
      if(!root.isConnected||host.open)return;
      host.removeAttribute('aria-labelledby');host.replaceChildren();
    });
    host.showModal();
    if(start==='save'||start==='copy'){
      nameProject(start==='copy');
      message(problem);
    }else{
      browseFolder(start==='projects'?home:undefined);
      AssetStore.config.then(config=>{
        root.querySelector('#workspaceStorage').textContent=config.assetLibrary==='disk'?'Workspaces folder':'This browser';
      });
    }
  }
  const browse=()=>open('projects');
  $('#openWorkspaces').onclick=()=>open();
  $('#openProjects').onclick=browse;
  return {resume,save,saveAs:()=>open('copy'),browse};
})();
