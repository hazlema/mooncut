const AssetBrowser=(()=>{
  // null browses the whole workspace. New files there go to Shared.
  // Browsing another library lets the artist borrow a drawing without
  // changing which workspace owns the open movie or new canvas imports.
  let home={workspace:'default',episode:null},current=home,pending=Promise.resolve();
  const location=()=>({...home});
  const target=(where=current)=>({workspace:where.workspace,episode:where.episode||''});
  const path=where=>where.workspace+' / '+(where.episode||'Shared');
  const address=item=>({workspace:item.workspace,episode:item.episode,id:item.id});
  function activate(where){
    current=home={workspace:where.workspace,episode:where.episode??null};
    $('#openAssets').title='Browse assets (A) · '+path(target());
    Scenes.header();
  }
  function selectFolder(data,where,switching=false){
    const group=data.workspaces.find(w=>w.name===data.workspace);
    const found=group.name===where.workspace&&(where.episode===''||group.episodes.includes(where.episode));
    current={workspace:group.name,episode:found?where.episode:null};
    if(switching||home.workspace===current.workspace)activate(current);
    return group;
  }
  function enqueue(job){
    const task=pending.then(job);
    pending=task.catch(()=>{});
    return task;
  }
  function restore(where){
    if(typeof where?.workspace!=='string')return;
    const previous=current;
    return enqueue(async()=>{
      const data=await AssetStore.send({action:'list',workspace:where.workspace});
      if(current!==previous)return;
      selectFolder(data,where,true);
    }).catch(()=>toast('Opened the project. Its asset folder is unavailable.'));
  }
  async function store(where,prepared,used=false){
    const result=await AssetStore.send({action:'add',...where,...prepared,used});
    const note=result.name+(result.existing&&!result.restored?' is already in ':' saved to ')+path(where)+'.';
    return {...result,note,kind:prepared.kind};
  }
  function remember(project,added){
    // A drop on the canvas belongs to the open workspace. Show the new
    // artwork the next time Assets opens, even after borrowing another rig.
    current=home;
    const where=target(home);
    enqueue(async()=>{
      for(const layer of added){
        try{await store(where,await AssetMedia.fromLayer(project,layer),true)}
        catch(error){toast('Added to the scene. Couldn’t save '+layer.name+' to Assets. '+error.message)}
      }
    });
  }
  function saveRig(xml,name,browsing=false){
    if(!browsing)current=home;
    const where=target(browsing?current:home);
    return enqueue(async()=>store(where,await AssetMedia.svg(xml,name)));
  }
  // Decode each shelf on its first visit. Only an example actually added to
  // a scene becomes a saved asset in the selected workspace.
  const drawings=exampleDrawings.map(([file,xml])=>[file.slice(0,-4),xml]);
  const shelves={
    all:[{title:'Examples',start:0,entries:[['Lamp',lampSvg],...drawings]}],
    shader:[{title:'Unit 404 backgrounds',start:100,entries:exampleBackgrounds}],
    actor:[
      {title:'Unit 404 actors',start:200,entries:exampleActors},
      {title:'Mooncut actors',start:300,entries:[['Bear',bearSvg],...drawings.filter(([name])=>name==='Grandma')]}
    ]
  };
  const samples=new Map();
  function examples(view){
    // Rigs and All use the same starter drawings. The filter runs after
    // decoding so a speaking rig only appears in Actors.
    if(view==='rig')view='all';
    if(!shelves[view])return [];
    if(!samples.has(view)){
      const prepare=view==='shader'?AssetMedia.shader:AssetMedia.svg;
      const tiles=shelves[view].flatMap(({title,start,entries})=>entries.map(async([name,source],i)=>({
        ...await prepare(source,name),id:-start-i,uses:0,lastUsed:0,example:true,shelf:title
      })));
      samples.set(view,Promise.all(tiles).catch(error=>{samples.delete(view);throw error}));
    }
    return samples.get(view);
  }
  const folderPreviews=new Map();
  async function readBackgrounds(){
    if(!(await AssetStore.config).shaderFolder)return [];
    const files=await AssetStore.send({action:'backgrounds'});
    const rows=await Promise.all(files.map(async({file,source,error},i)=>({
      file,source,error,name:file.replace(/\.[^.]+$/,'').replace(/[-_\s]+/g,' ').trim().slice(0,80)||'Background',
      kind:'shader',fromFolder:true,id:-1000-i,uses:0,lastUsed:0,
      digest:source?await AssetMedia.shaderDigest(source):null
    })));
    const present=new Set(rows.map(r=>r.digest));
    for(const digest of folderPreviews.keys())if(!present.has(digest))folderPreviews.delete(digest);
    return rows;
  }
  const kindIcons={actor:'talk',rig:'rig',svg:'image',image:'image',audio:'music',layer:'layers',shader:'landscape'};
  const searchNames=AssetCatalog.categories;
  const emptyViews={
    recent:['Nothing used yet','Add an asset to a scene to find it here next time.'],
    prop:['No props yet','Drop an image or a flat SVG here to add a prop.'],
    audio:['No audio yet','Drop a recording, sound effect or music file here.'],
    other:['No saved layers yet','Use New asset → Save selection to keep text, shapes or groups here.']
  };
  function lastUsed(at){
    const minutes=Math.floor((Date.now()-at)/60000);
    if(minutes<1)return 'Just now';
    if(minutes<60)return minutes+'m ago';
    if(minutes<1440)return Math.floor(minutes/60)+'h ago';
    return Math.floor(minutes/1440)+'d ago';
  }
  function button(text,symbol,fn,style=''){
    const b=document.createElement('button');
    b.type='button';b.className=style;
    b.innerHTML=icon(symbol,17)+'<span>'+esc(text)+'</span>';
    b.onclick=fn;return b;
  }
  function open({saved,visit={added:0,copies:new Map()},resumeDrawing,view='all'}={}){
    if(dialog.open||recording||drag)return;
    pause();Workspace.history(false);menu.hidden=true;
    dialog.replaceChildren($('#assetTemplate').content.cloneNode(true));
    dialog.setAttribute('aria-labelledby','assetTitle');
    const root=$('.assetLayout'),get=selector=>root.querySelector(selector);
    const alive=()=>dialog.open&&root.isConnected;
    const search=get('#assetSearch'),sort=get('#assetSort'),results=get('#assetResults');
    const tablist=get('.assetTabs'),tabs=[...tablist.querySelectorAll('[role=tab]')];
    const tools=get('#backgroundTools'),paste=get('#pasteShader'),generate=get('#generateBackground'),refresh=get('#refreshShaders');
    const group=get('#assetWorkspace'),list=get('#episodeList'),scope=get('#assetEpisode');
    const notice=get('#assetNotice'),popup=get('#assetMenu'),drop=get('.assetDrop');
    const shade=get('.assetShade'),form=get('#assetForm'),input=get('#assetName'),submit=get('button[type=submit]');
    const upload=get('#assetFiles'),drawing=get('#assetDrawing'),create=get('#newAsset');
    const panels=[get('.assetTop'),get('.assetNav'),get('.assetMain')];
    const queue=[],copies=visit.copies,done=get('#doneAssets'),count=get('#assetAdded');
    let inserting=false,finishing=false,stopPreview,currentBackground;
    let catalog,items=[],starters=[],busy=false,tabLoad,anchor,returnFocus;
    let folderShaders=[],folderError='',pendingPaste;
    const generator=AssetGenerator.attach(root,{
      rig:openRig,
      save:art=>store(target(),art),
      saved:async(result,use)=>{
        search.value='';await run('Loading assets…',()=>reload(result));
        const item=items.find(i=>i.id===result.id);
        if(use&&alive()&&item)await insert(item);
      }
    });
    function pasteShader(code=''){
      if(busy||generator.active()||!shade.hidden)return;
      hideMenu();stopPreview?.();
      generator.show(path(target()),{reply:code},'paste');
    }
    paste.onclick=()=>pasteShader();
    generate.onclick=()=>{stopPreview?.();generator.show(path(target()),null,'shader')};
    function pasteCode(e){
      if(view!=='shader'||!alive()||generator.active()||!shade.hidden||e.defaultPrevented)return;
      const text=e.clipboardData?.getData('text/plain');
      if(!text||!ShaderSpec.looksLikeShader(text))return;
      e.preventDefault();
      if(busy)pendingPaste=text;
      else pasteShader(text);
    }
    // The next paste may arrive on the document before the grid is ready.
    document.addEventListener('paste',pasteCode);
    dialog.addEventListener('cancel',escape);
    dialog.addEventListener('close',()=>{
      stopPreview?.();
      observer.disconnect();cancelAnimationFrame(previewFrame);
      document.removeEventListener('paste',pasteCode);
      dialog.removeEventListener('cancel',escape);
      if(!root.isConnected||dialog.open)return;
      dialog.removeAttribute('aria-labelledby');dialog.replaceChildren();
    },{once:true});
    dialog.showModal();
    function showCount(){
      count.hidden=!visit.added;count.textContent=visit.added+' added';
      done.className=visit.added?'accent':'outline';
    }
    showCount();
    function finish(){
      if(inserting){finishing=true;return}
      dialog.close();
      if(visit.added&&!Workspace.advanced){
        // Match a batch dropped on an empty canvas. The next direction is
        // about the collection, not just the final item under the pointer.
        if(visit.added>1&&Workspace.staged&&Scene.get(scene,focusLayer)?.type!=='audio')selectLayer(null);
        promptBox.focus({preventScroll:true});
      }
    }
    done.onclick=get('#closeAssets').onclick=finish;
    function message(text,problem=false){
      notice.textContent=notice.title=text;notice.classList.toggle('problem',problem);
    }
    function hint(){
      if(view==='shader')return message(folderError||'Paste shader code, drop a file or choose a background for this scene.',!!folderError);
      if(view==='recent')return message(folderError||'Choose a recently used asset to add it again.',!!folderError);
      if(view==='actor')return message('Choose an actor, then Done → Talk.');
      message(current.workspace===home.workspace?'Click to add a layer. Drop files to save in '+(current.episode||'Shared')+'.':
        'Click to add to '+home.workspace+'. Drops here save to '+path(target())+'.');
    }
    function reveal(id){
      const added=get('[data-asset-id="'+id+'"]');
      added?.focus();added?.scrollIntoView({block:'nearest'});
    }
    function working(value){
      busy=value;group.disabled=scope.disabled=submit.disabled=paste.disabled=generate.disabled=refresh.disabled=value;
      // Keep keyboard focus on the active tab while artwork is decoding.
      for(const tab of tabs)tab.setAttribute('aria-disabled',value&&!tabLoad);
      if(value)root.setAttribute('aria-busy','true');
      else{
        root.removeAttribute('aria-busy');
        if(pendingPaste&&alive()&&view==='shader'&&!finishing)pasteShader(pendingPaste);
        pendingPaste=null;
      }
    }
    function hideMenu(){
      popup.hidden=true;anchor?.setAttribute('aria-expanded','false');anchor=null;
    }
    function showMenu(from,choices){
      if(busy)return;
      const toggle=anchor===from;
      hideMenu();if(toggle)return;
      anchor=from;anchor.setAttribute('aria-expanded','true');
      popup.replaceChildren();
      for(const [label,symbol,fn,style] of choices){
        const b=button(label,symbol,()=>{hideMenu();from.focus({preventScroll:true});fn()},style);
        b.disabled=!fn;popup.append(b);
      }
      popup.hidden=false;
      const area=root.getBoundingClientRect(),r=from.getBoundingClientRect();
      const left=r.right-area.left-popup.offsetWidth;
      const below=r.bottom-area.top+6;
      popup.style.left=Math.max(8,Math.min(area.width-popup.offsetWidth-8,left))+'px';
      popup.style.top=Math.max(8,below+popup.offsetHeight+8>area.height?r.top-area.top-popup.offsetHeight-6:below)+'px';
      popup.querySelector('button:not(:disabled)').focus({preventScroll:true});
    }
    root.addEventListener('pointerdown',e=>{
      if(!popup.contains(e.target)&&!anchor?.contains(e.target))hideMenu();
    });
    results.onscroll=()=>{hideMenu();queuePreviews()};
    function dismiss(){
      shade.hidden=true;
      for(const panel of panels)panel.inert=false;
      (returnFocus?.isConnected?returnFocus:search).focus({preventScroll:true});
    }
    function ask(title,detail,value,label,apply){
      returnFocus=document.activeElement;
      const removal=value===null;
      get('#assetFormTitle').textContent=title;get('#assetForm p').textContent=detail;
      get('#assetIssue').textContent='';
      input.value=value||'';input.hidden=removal;input.disabled=removal;
      submit.textContent=label;submit.className=removal?'danger outline':'accent';
      shade.hidden=false;
      for(const panel of panels)panel.inert=true;
      if(removal)get('#cancelAssetForm').focus();else input.select();
      form.onsubmit=async e=>{
        e.preventDefault();if(busy)return;
        working(true);
        try{
          const result=await apply(input.value.trim());
          if(alive()){dismiss();await reload(result)}
        }catch(error){
          if(shade.hidden)message(error.message,true);
          else get('#assetIssue').textContent=error.message;
        }finally{working(false)}
      };
    }
    get('#cancelAssetForm').onclick=()=>{if(!busy)dismiss()};
    // A disabled control can leave focus outside the panel. Also catch the
    // dialog's native close request (Escape or the mobile Back gesture).
    function escape(e){
      if(!alive())return;
      e.preventDefault();
      if(generator.active())generator.escape();
      else if(!shade.hidden){if(!busy)dismiss()}
      else if(!popup.hidden){anchor?.focus();hideMenu()}
      else finish();
    }
    root.onkeydown=e=>{if(e.key==='Escape')escape(e)};
    async function run(text,fn,switchingTab=false){
      // Another tab may supersede a slow example decode or folder scan.
      // Insertions and edits still run to completion before switching.
      if(busy&&!(switchingTab&&tabLoad))return;
      const request=tabLoad=switchingTab?Symbol():null;
      working(true);
      message(text);
      try{await fn()}
      catch(error){if(alive()&&request===tabLoad)message(error.message,true)}
      finally{if(request===tabLoad){tabLoad=null;working(false)}}
    }
    function switchTo(workspace,episode){
      if(busy)return;
      search.value='';hideMenu();
      run('Loading assets…',async()=>{
        try{
          const data=workspace===catalog.workspace?catalog:await AssetStore.send({action:'list',workspace});
          await display(data,{workspace,episode});
        }finally{group.value=current.workspace}
      });
    }
    function folders(data,episodes){
      group.replaceChildren(...data.workspaces.map(w=>new Option(w.name,w.name)));
      group.value=current.workspace;
      group.onchange=()=>switchTo(group.value,null);
      const fixed=get('#assetLocations');
      list.replaceChildren();fixed.replaceChildren();scope.replaceChildren();
      const entries=[[null,'All assets','assets'],['','Shared','shared'],...episodes.map(name=>[name,name,'folder'])];
      for(const [index,[episode,name,symbol]] of entries.entries()){
        const b=button(name,symbol,()=>switchTo(current.workspace,episode),'folderLink');
        b.title=name;b.setAttribute('aria-current',episode===current.episode);
        (index<2?fixed:list).append(b);
        scope.add(new Option(name,String(index),false,episode===current.episode));
      }
      scope.onchange=()=>switchTo(current.workspace,entries[scope.selectedIndex][0]);
      if(!episodes.length)list.append(button('New episode','plus',()=>get('#newEpisode').click(),'createLink'));
      list.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
      drop.querySelector('span').textContent=path(target());
    }
    async function reload(saved){
      await pending;
      if(!alive())return;
      const bg=scene.layers[0];
      currentBackground=Scene.isShader(bg)&&!bg.hidden?await AssetMedia.shaderDigest(files.get(bg.asset)):null;
      if(saved?.kind&&(view!=='all'||saved.kind==='shader'))view=AssetCatalog.category(saved.kind);
      const data=await AssetStore.send({action:'list',workspace:current.workspace});
      await display(data,current);
      if(!alive()||!saved)return;
      message(saved.note||saved);
      if(saved.id)reveal(saved.id);
    }
    async function display(data,where){
      if(!alive())return;
      catalog=data;
      const group=selectFolder(data,where);
      folders(data,group.episodes);items=data.items;
      await showView();
    }
    async function showView(){
      const request=tabLoad;
      starters=[];folderShaders=[];folderError='';
      stopPreview?.();hideMenu();waiting.clear();results.replaceChildren();
      get('#assetCount').textContent='';
      updateTabs();
      // History is newest first. A file can have been used in more than
      // one episode, so keep only the latest use in the current scope.
      const recentFiles=new Map();
      if(view==='recent')for(const record of catalog.folderUses||[]){
        if(AssetCatalog.inScope(record,current.episode)&&!recentFiles.has(record.digest))
          recentFiles.set(record.digest,record);
      }
      if(view==='shader'||recentFiles.size){
        const config=await AssetStore.config;
        if(!alive()||request!==tabLoad)return;
        refresh.hidden=!config.shaderFolder;
        if(config.assetLibrary==='disk'&&!config.shaderFolder)
          folderError='Restart the local Mooncut server and refresh the page to use the Backgrounds folder.';
        try{
          const rows=await readBackgrounds();
          if(!alive()||request!==tabLoad)return;
          folderShaders=view==='shader'?rows:rows.filter(item=>recentFiles.has(item.digest))
            .map(item=>({...item,...recentFiles.get(item.digest)}));
        }catch(error){
          if(request!==tabLoad)return;
          folderError=error.message;
        }
      }
      let issue;
      if(view!=='all'||current.workspace==='default'&&current.episode===null){
        try{
          const demos=await examples(view);
          if(!alive()||request!==tabLoad)return;
          const visible=AssetCatalog.visible(items,current.episode,'','used',view);
          const seen=new Set(visible.map(item=>item.digest));
          const unseen=item=>{
            if(!item.digest)return true;
            if(seen.has(item.digest))return false;
            seen.add(item.digest);return true;
          };
          folderShaders=folderShaders.filter(unseen);
          starters=demos.filter(unseen).map(s=>({...s}));
        }catch(error){issue=error.message}
      }
      if(!alive()||request!==tabLoad)return;
      render();hint();
      if(issue)message(issue,true);
    }
    function updateTabs(){
      for(const tab of tabs){
        const selected=tab.dataset.view===view;
        tab.setAttribute('aria-selected',selected);
        tab.tabIndex=selected?0:-1;
        if(selected)results.setAttribute('aria-labelledby',tab.id);
      }
      const prompt='Search '+searchNames[view];
      search.placeholder=prompt+'…';search.setAttribute('aria-label',prompt);
      tools.hidden=view!=='shader';
      get('.assetOrder').hidden=view==='recent';
      get('#recentOrder').hidden=view!=='recent';
    }
    function changeTab(tab){
      const next=tab.dataset.view;
      if(next===view)return;
      run('Loading '+searchNames[next]+'…',()=>{view=next;return showView()},true);
    }
    for(const tab of tabs)tab.onclick=()=>changeTab(tab);
    tablist.onkeydown=e=>{
      const i=tabs.indexOf(e.target),n=tabs.length;
      if(i<0||e.altKey||e.ctrlKey||e.metaKey)return;
      const next={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[e.key];
      if(next===undefined)return;
      e.preventDefault();
      if(!busy||tabLoad){tabs[next].focus();changeTab(tabs[next])}
    };
    updateTabs();
    refresh.onclick=()=>run('Refreshing backgrounds…',async()=>{
      await reload();
      if(!folderError)message('Refreshed the Backgrounds folder. Add .glsl or .frag files there to share them across workspaces.');
    });
    function createFolder(episode){
      if(busy)return;
      const type=episode?'episode':'workspace';
      ask('New '+type,episode?'Shared assets from '+current.workspace+' will also appear here.':
        'Start a separate library for your project.','','Create',async name=>{
        const workspace=current.workspace;
        const result=await AssetStore.send({action:type,workspace,name});
        if(!alive())return;
        current=episode?{workspace,episode:result}:{workspace:result,episode:null};search.value='';
      });
    }
    get('#newWorkspace').onclick=()=>createFolder(false);
    get('#newEpisode').onclick=()=>createFolder(true);
    function openRig(drawing,file,resume){
      // Let the shared dialog finish closing before reusing it for the rig.
      dialog.addEventListener('close',()=>{
        svgEditor(drawing,null,file,result=>open({saved:result,visit,resumeDrawing:result?null:resume,view}));
      },{once:true});
      dialog.close();
    }
    function editDrawing(file,item){
      run('Opening drawing…',async()=>{
        if(item){
          const source=await AssetStore.send({action:'read',...address(item)});
          file=new File([source],item.name+'.svg',{type:'image/svg+xml'});
        }
        if(file.size>3000000)throw Error('Use a layered SVG under 3 MB.');
        const drawing=await SvgRig.read(await file.text(),file.name);
        if(alive())openRig(drawing,file);
      });
    }
    function mark(tile,item){
      const shader=item.kind==='shader';
      const n=shader?Number(!!item.digest&&currentBackground===item.digest):copies.get(item.id)||0,badge=tile.querySelector('.assetCopies');
      badge.hidden=!n;
      badge.innerHTML=n?icon('check',14)+(n>1?String(n):''):'';
      const detail=tile.querySelector('.assetMeta em');
      if(view==='recent'){
        detail.textContent=lastUsed(item.lastUsed);
        detail.title=new Date(item.lastUsed).toLocaleString();
      }else detail.textContent=item.uses?item.uses+(item.uses===1?' use':' uses'):'';
      if(shader){
        tile.setAttribute('aria-pressed',!!n);
        if(n)tile.setAttribute('aria-description','Current background.');
        else tile.removeAttribute('aria-description');
      }else if(n)tile.setAttribute('aria-description',n+' added. Click again to add another copy.');
    }
    // Keep the current grid in place while picking. Update usage labels now
    // and re-sort the next time the user searches, switches folders or opens Assets.
    async function addOne(item){
      const base=scene,where=target();
      if(item.error)throw Error(item.file+' — '+item.error);
      const shader=item.kind==='shader';
      if(shader&&currentBackground===item.digest){
        selectLayer(base.layers[0].id);
        return message('This is the current background. Choose Done to edit it.');
      }
      const at=item.kind==='audio'||item.kind==='actor'?await Workspace.choosePlacement(frame,'“'+item.name+'”'):frame;
      if(at===null||!alive())return;
      message('Adding '+item.name+'…');
      const source=item.example||item.fromFolder?item.source:await AssetStore.send({action:'read',...address(item)});
      if(!alive())return;
      const actor=await AssetMedia.insert(item,source,at,()=>alive()&&scene===base);
      if(!shader||visit.background==null)visit.added++;
      showCount();
      message(shader?'Set '+actor.name+' as the background. Choose Done to preview the scene.':'Added '+actor.name+'.');
      const oldId=item.id;
      try{
        if(item.example){
          const saved=await store(where,item,true);
          // Promote this example to a real entry without moving its tile.
          starters=starters.filter(s=>s!==item);
          Object.assign(item,where,{example:false,id:saved.id,name:saved.name});
          items.push(item);
        }else if(item.fromFolder){
          if(!catalog.folderUses)throw Error('Restart the local Mooncut server and refresh to track folder backgrounds in Recently used.');
          catalog.folderUses=await AssetStore.send({action:'useFolderBackground',...where,digest:item.digest});
          item.lastUsed=catalog.folderUses[0].lastUsed;
        }else await AssetStore.send({action:'use',...address(item)});
        if(!item.fromFolder){item.uses++;item.lastUsed=Date.now()}
      }catch(error){message('Added '+actor.name+'. '+error.message,true)}
      if(shader){
        currentBackground=item.digest;
        visit.background=item.id;
        for(const old of results.querySelectorAll('.shaderTile[aria-pressed=true]')){
          old.setAttribute('aria-pressed','false');old.removeAttribute('aria-description');
          old.querySelector('.assetCopies').hidden=true;
        }
      }else copies.set(item.id,(copies.get(item.id)||0)+1);
      const tile=get('[data-tile-id="'+oldId+'"]');
      if(tile){tile.dataset.tileId=item.id;mark(tile,item)}
    }
    async function insert(item){
      if(finishing||busy&&!inserting)return;
      queue.push(item);
      if(inserting)return;
      // A second click may arrive while an SVG is decoding. Commit in click
      // order so each layer gets its own IDs, placement and undo step.
      inserting=true;working(true);
      let issue;
      try{
        while(queue.length&&alive()){
          try{await addOne(queue.shift())}
          catch(error){issue=error.message}
        }
      }finally{
        inserting=false;working(false);
        if(issue){finishing=false;message(issue,true)}
        else if(finishing&&alive())finish();
      }
    }
    function manage(item,from){
      const where=address(item);
      const choices=[['Rename…','pencil',()=>ask('Rename asset',path(where),item.name,'Rename',async name=>{
        await AssetStore.send({action:'rename',...where,name});search.value='';
      })]];
      if(['actor','rig','svg'].includes(item.kind)){
        choices.push(['Edit SVG rig…','rig',()=>editDrawing(null,item)]);
      }
      if(item.kind==='shader')choices.push(['Download .glsl','down',()=>run('Reading background…',async()=>{
        const text=await AssetStore.send({action:'read',...where});
        if(alive()){download(new Blob([text],{type:'text/plain'}),item.name+'.glsl');hint()}
      })]);
      choices.push(['Remove from Assets…','trash',()=>ask('Remove '+item.name+'?',
        'Delete the library copy in '+path(where)+'? Your original file and scene copies will stay intact.',null,'Remove',async()=>{
          await AssetStore.send({action:'remove',...where});
          return 'Removed '+item.name+' from Assets.';
        }),'danger']);
      showMenu(from,choices);
    }
    // Decode one hovered or keyboard-focused original. The other tiles stay
    // as stored stills, even when the library has hundreds of backgrounds.
    function animateTile(tile,item){
      tile.classList.add('shaderTile');
      let stop;
      async function start(){
        if(stop||item.error||!alive()||generator.active()||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
        stopPreview?.();
        let cancel;
        const canvas=document.createElement('canvas');
        canvas.width=256;canvas.height=144;
        const end=()=>{cancel?.();canvas.remove();stop=null;if(stopPreview===end)stopPreview=null};
        stop=stopPreview=end;
        const fail=error=>{if(stop===end){end();message(error.message,true)}};
        try{
          const source=item.example||item.fromFolder?item.source:await AssetStore.send({action:'read',...address(item)});
          if(stop!==end||!alive()||!tile.isConnected)return;
          tile.querySelector('.assetArt img').after(canvas);
          cancel=ShaderArt.animate(canvas,source,{failed:fail});
        }catch(error){fail(error)}
      }
      tile.onpointerenter=tile.onfocus=start;
      tile.onpointerleave=tile.onblur=()=>stop?.();
    }
    // Folder files have no catalog thumbnails. Draw at most one new still
    // per frame, and only for the rows in view. Cache by content, not path.
    const waiting=new Map(),observer=new ResizeObserver(queuePreviews);
    let previewFrame;
    observer.observe(results);
    root.addEventListener('focusin',queuePreviews);
    function queuePreviews(){
      if(!waiting.size||previewFrame)return;
      previewFrame=requestAnimationFrame(()=>{
        previewFrame=0;
        if(!alive()||generator.active())return;
        const area=results.getBoundingClientRect();
        for(const [tile,item] of waiting){
          const box=tile.getBoundingClientRect();
          if(box.bottom<area.top)continue;
          if(box.top>area.bottom)break;
          waiting.delete(tile);
          try{
            item.preview=AssetMedia.shaderPreview(item.source);
            folderPreviews.set(item.digest,item.preview);
          }catch(error){item.error=error.message}
          folderTile(tile,item);queuePreviews();break;
        }
      });
    }
    function folderTile(tile,item){
      const image=tile.querySelector('img'),art=tile.querySelector('.assetArt');
      if(item.error){
        tile.title=item.file+' — '+item.error;
        tile.removeAttribute('aria-pressed');tile.removeAttribute('aria-description');
        tile.setAttribute('aria-label',tile.title);tile.classList.add('invalidShader');
        art.removeAttribute('aria-busy');
        art.replaceChildren(document.createTextNode('Check shader'));
      }else if(item.preview){
        image.src=item.preview;image.hidden=false;
        art.removeAttribute('aria-busy');
      }else{
        image.hidden=true;art.setAttribute('aria-busy','true');
        waiting.set(tile,item);
      }
    }
    function grid(entries){
      const grid=document.createElement('div');grid.className='assetGrid';
      for(const item of entries){
        const entry=document.createElement('div'),b=document.createElement('button');
        entry.className='assetEntry';b.className='assetTile';
        b.dataset.tileId=item.id;
        if(!item.example&&!item.fromFolder)b.dataset.assetId=item.id;
        b.title=item.kind==='shader'?'Use '+item.name+' as background':'Add '+item.name+' to the scene';b.setAttribute('aria-label',b.title);
        const type=AssetCatalog.kinds[item.kind],folder=item.example||item.fromFolder?'':item.episode||'Shared';
        const details=type+(folder?' · '+folder:'');
        const caption=view==='all'?details:folder||type;
        b.innerHTML='<span class="assetArt"><img loading="lazy" alt=""><span class="assetCopies" aria-hidden="true" hidden></span><i>'+icon('plus',18)+'</i></span>'+
          '<span class="assetLabel">'+esc(item.name)+'</span><span class="assetMeta">'+icon(kindIcons[item.kind],14)+
          '<span title="'+esc(details)+'">'+esc(caption)+'</span><em></em></span>';
        mark(b,item);
        if(item.fromFolder){
          item.preview=folderPreviews.get(item.digest);
          folderTile(b,item);
        }else b.querySelector('img').src=item.preview;
        if(item.kind==='shader')animateTile(b,item);
        b.onclick=()=>insert(item);entry.append(b);
        if(!item.example&&!item.fromFolder){
          const more=document.createElement('button');
          more.className='assetMore';more.innerHTML=icon('more',17);more.title='Manage '+item.name;
          more.setAttribute('aria-label',more.title);more.setAttribute('aria-haspopup','true');
          more.onclick=()=>manage(item,more);entry.append(more);
        }
        grid.append(entry);
      }
      results.append(grid);
    }
    function render(){
      stopPreview?.();hideMenu();waiting.clear();results.replaceChildren();
      const query=search.value.trim(),order=sort.value;
      const source=view==='recent'?[...items,...folderShaders]:items;
      const visible=AssetCatalog.visible(source,current.episode,query,order,view);
      const demos=AssetCatalog.visible(starters,null,query,order,view);
      const shared=view==='shader'?AssetCatalog.visible(folderShaders,null,query,order):[];
      const heading=view==='all'?'All assets':tablist.querySelector('[aria-selected=true]').textContent;
      get('#assetHeading').textContent=current.episode===null?heading:current.episode||'Shared';
      get('#assetCount').textContent=visible.length+shared.length+demos.length;
      if(visible.length)grid(visible);
      else if(!demos.length&&!shared.length){
        const empty=document.createElement('div');empty.className='assetEmpty';
        const [title,tip]=query?['No matching assets','Try another name, type or episode.']:
          emptyViews[view]||['No assets yet','Drop images, SVG rigs, sounds or .glsl backgrounds here.'];
        empty.innerHTML=icon(query?'search':'folder',34)+'<h3>'+title+'</h3><p>'+tip+'</p>';
        if(query)empty.append(button('Clear search','close',()=>{search.value='';search.focus();render()}));
        else if(view==='recent')empty.append(button('Browse all','assets',()=>{get('#assetAll').focus();changeTab(get('#assetAll'))}));
        else empty.append(button('Import files…','import',()=>upload.click()));
        results.append(empty);
      }
      if(shared.length){
        results.insertAdjacentHTML('beforeend','<h3 class="examplesTitle">Backgrounds folder</h3>');
        grid(shared);
      }
      if(demos.length){
        if(view==='all'&&!visible.length&&!query)results.insertAdjacentHTML('beforeend',
          '<p class="assetIntro">Drop your files here or choose New asset. Click an example to try it in your scene.</p>');
        for(const {title} of shelves[view==='rig'?'all':view]){
          const entries=demos.filter(item=>item.shelf===title);
          if(!entries.length)continue;
          results.insertAdjacentHTML('beforeend','<h3 class="examplesTitle">'+esc(title)+'</h3>');
          grid(entries);
        }
      }
      results.scrollTop=0;queuePreviews();
    }
    search.oninput=sort.onchange=render;
    search.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing&&search.value.trim()){
        e.preventDefault();if(e.repeat)return;
        results.querySelector('.assetTile')?.click();search.select();
      }
    };
    function addFiles(files){
      if(!files.length||busy||!shade.hidden||generator.active())return;
      const where=target();
      run('Saving to '+path(where)+'…',async()=>{
        const failed=[],categories=new Set();let added=0,existing=0,last;
        await enqueue(async()=>{
          for(const file of files){
            try{
              const saved=await store(where,await AssetMedia.fromFile(file));
              categories.add(AssetCatalog.category(saved.kind));
              last=saved;
              if(saved.existing&&!saved.restored)existing++;else added++;
            }catch(error){failed.push(file.name+' — '+error.message)}
          }
        });
        if(!alive())return;
        search.value='';
        if(files.length===1&&last)return reload(last);
        if(categories.size&&view!=='all')view=categories.size===1?[...categories][0]:'all';
        await reload();
        const note=[added&&'Saved '+added+' to '+path(where)+'.',existing&&existing+' already in Assets.',failed[0],
          failed.length>1&&'And '+(failed.length-1)+' more could not be saved.'].filter(Boolean).join(' ');
        message(note,!!failed.length);
      });
    }
    upload.onchange=()=>{const files=[...upload.files];upload.value='';addFiles(files)};
    drawing.onchange=()=>{
      const file=drawing.files[0];drawing.value='';
      if(file)editDrawing(file);
    };
    create.onclick=()=>{
      const base=scene,l=Scene.get(base,focusLayer),where=target();
      const canSave=Rig.visual(l)||Scene.isShader(l)||l?.type==='audio'&&files.has(l.asset);
      function selection(){
        const actor=l.svg?Rig.ancestors(base,l).filter(p=>p.svg?.asset===l.svg.asset).at(-1)||l:
          ['image','audio'].includes(l.type)?l:Rig.root(base,l);
        const what=l.svg?'the whole SVG rig':actor!==l?'the whole group':'a reusable copy';
        ask('Save selection','Save '+what+' to '+path(where)+'.',actor.name,'Save',async name=>{
          if(!name)throw Error('Choose a name.');
          const prepared=await AssetMedia.fromLayer(base,l);
          const result=await store(where,{...prepared,name});
          search.value='';return result;
        });
      }
      showMenu(create,[['Import files…','import',()=>upload.click()],['Generate asset…','spark',()=>generator.show(path(where))],
        ['Generate background…','landscape',generate.onclick],
        ['Paste shader…','code',paste.onclick],
        ['Save selection…','layers',canSave?selection:null],
        ['Rig an SVG…','rig',()=>drawing.click()]]);
    };
    root.ondragover=e=>{
      e.preventDefault();e.stopPropagation();
      if(!busy&&shade.hidden&&!generator.active()&&e.dataTransfer.types.includes('Files'))drop.hidden=false;
    };
    root.ondragleave=e=>{if(!root.contains(e.relatedTarget))drop.hidden=true};
    root.ondrop=e=>{e.preventDefault();e.stopPropagation();drop.hidden=true;hideMenu();addFiles([...e.dataTransfer.files])};
    AssetStore.config.then(data=>{get('#assetStorage').textContent=data.assetLibrary==='disk'?'Workspaces folder':'This browser'});
    run('Loading assets…',async()=>{
      await reload(saved);
      if(resumeDrawing&&alive())generator.show(path(target()),resumeDrawing);
    });
  }
  $('#openAssets').onclick=()=>open();
  return {location,activate,restore,remember,saveRig,
    backgrounds:()=>open({view:'shader'}),actors:()=>open({view:'actor'}),
    ready:()=>pending,destination:browsing=>path(target(browsing?current:home))};
})();

