// Both storage backends use this catalog. Originals live separately, so opening
// the picker only reads names, thumbnail images and usage information.
const AssetCatalog=(()=>{
  const empty=()=>({version:1,nextId:1,workspaces:[{name:'default',episodes:[]}],items:[]});
  const kinds={actor:'Actor rig',rig:'SVG rig',svg:'SVG',image:'Image',audio:'Sound',layer:'Layer',shader:'Background'};
  const categories={all:'assets',recent:'recent assets',shader:'backgrounds',actor:'actors',rig:'rigs',
    prop:'props',audio:'audio',other:'other assets'};
  // Browsing categories leave the original kind intact for inserting, editing
  // and saving files. Existing libraries need no conversion.
  function category(kind){
    if(kind==='image'||kind==='svg')return 'prop';
    if(['actor','rig','shader','audio'].includes(kind))return kind;
    return 'other';
  }
  const shaders=typeof module!=='undefined'?require('./shader-spec.js'):ShaderSpec;
  const formats={
    'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/avif':'avif',
    'image/bmp':'bmp','image/svg+xml':'svg','image/x-icon':'ico',
    'audio/wav':'wav','audio/x-wav':'wav','audio/mpeg':'mp3','audio/mp3':'mp3','audio/ogg':'ogg',
    'audio/mp4':'m4a','audio/x-m4a':'m4a','audio/flac':'flac','audio/aac':'aac','audio/webm':'webm'
  };
  function check(value,message){if(!value)throw Error(message)}
  function label(value){
    const text=typeof value==='string'?value.trim().normalize():'';
    check(text&&text.length<=80&&!/[\x00-\x1f]/.test(text),'Choose a name of 1–80 characters.');
    return text;
  }
  function folder(value){
    const text=label(value);
    check(!/^[.]|[.]$|[\\/:*?"<>|\x7f]|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(text),
      'Choose a folder name without slashes or special filename characters.');
    return text;
  }
  const key=s=>s.toLowerCase().normalize();
  function unique(names,wanted){
    const taken=new Set(names.map(key));
    let name=label(wanted);
    for(let i=2;taken.has(key(name));i++){
      const suffix=' '+i;
      name=wanted.slice(0,80-suffix.length).trimEnd()+suffix;
    }
    return name;
  }
  function extension(kind,mime){
    if(kind==='actor'||kind==='rig'||kind==='svg')return 'svg';
    if(kind==='layer')return 'rig.mooncut';
    if(kind==='shader')return 'glsl';
    check(['image','audio'].includes(kind)&&Object.hasOwn(formats,mime)&&mime.startsWith(kind+'/'),
      'Use an SVG, a supported image, a sound or a saved layer.');
    return formats[mime];
  }
  function usage(item){
    item.uses++;
    item.lastUsed=Date.now();
  }
  const readonly=action=>['list','read','workspaces','projects','loadMovie'].includes(action);
  // A project is addressed by its workspace and filename. The numeric ID
  // changes on each save and is also the storage key in the portable editor.
  const projects=group=>group.projects??(group.project?[{...group.project,modified:group.modified||0}]:[]);
  function projectName(value){
    const name=typeof value==='string'?value.trim().replace(/\.mooncut$/i,'').trim().normalize():'';
    try{
      if(/\.(?:rig|mooncut)$/i.test(name))throw Error();
      return folder(name);
    }catch{throw Error('Choose a project name of 1–80 characters without special filename characters or a .rig ending.')}
  }
  function description(value=''){
    check(typeof value==='string'&&value.trim().length<=180,'Use up to 180 characters for the description.');
    return value.trim();
  }
  function thumbnail(value){
    check(typeof value==='string'&&value.length<512000&&/^data:image\/(?:webp|png);base64,[\w+/]+=*$/.test(value),'Invalid thumbnail.');
  }
  function summaries({workspaces,items}){
    // Older catalogs have no modification dates. Use their last recorded
    // activity, and prefer art to a sound waveform for the cover.
    const rows=new Map(workspaces.map(w=>{
      const saved=projects(w),last=saved[0];
      return [w.name,{
        name:w.name,description:w.description||'',modified:saved.reduce((t,p)=>Math.max(t,p.modified||0),w.modified||0),assets:0,
        episodes:w.episodes.length,projects:saved.length,project:last?.name,scenes:last?.scenes||0,
        preview:last?.preview||'',revision:last?.id??null
      }];
    }));
    const covers=new Map();
    for(const item of items){
      const row=rows.get(item.workspace);
      if(!row)continue;
      row.assets++;
      row.modified=Math.max(row.modified,item.lastUsed||0);
      const cover=covers.get(item.workspace);
      if(!cover||(cover.kind==='audio'&&item.kind!=='audio')||
        ((cover.kind==='audio')===(item.kind==='audio')&&(item.lastUsed||item.id)>(cover.lastUsed||cover.id)))
        covers.set(item.workspace,item);
    }
    for(const row of rows.values())if(!row.preview)row.preview=covers.get(row.name)?.preview||'';
    return [...rows.values()];
  }
  function apply(catalog,request){
    const {action,workspace='default',episode='',id}=request;
    const {workspaces,items}=catalog;
    const group=workspaces.find(w=>w.name===workspace);
    if(action==='workspaces')return {result:summaries(catalog)};
    if(action==='list'){
      const active=group||workspaces.find(w=>w.name==='default');
      return {result:{workspaces:workspaces.map(({name,episodes})=>({name,episodes})),
        workspace:active.name,items:items.filter(i=>i.workspace===active.name),
        folderUses:active.folderUses||[]}};
    }
    if(action==='workspace'||action==='episode'){
      const name=folder(request.name);
      if(action==='workspace'){
        check(!workspaces.some(w=>key(w.name)===key(name)),'That workspace already exists.');
        workspaces.push({name,episodes:[],description:description(request.description),modified:Date.now()});
        return {folder:{workspace:name,episode:''},result:name};
      }
      check(group,'Choose an existing workspace.');
      check(!group.episodes.some(e=>key(e)===key(name)),'That episode already exists.');
      group.episodes.push(name);group.modified=Date.now();
      return {folder:{workspace,episode:name},result:name};
    }
    check(group&&(!episode||group.episodes.includes(episode))&&typeof episode==='string','Choose an existing folder.');
    // Shared Backgrounds/ files stay on disk. Only remember which version
    // was used here, so removing a file never leaves a broken recent tile.
    if(action==='useFolderBackground'){
      const {digest}=request;
      check(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest),'Invalid background fingerprint.');
      const record={episode,digest,lastUsed:Date.now()};
      group.folderUses=[record,...(group.folderUses||[]).filter(i=>i.digest!==digest||i.episode!==episode)];
      group.modified=record.lastUsed;
      return {result:group.folderUses};
    }
    if(action==='describe'){
      group.description=description(request.description);
      group.modified=Date.now();
      return {result:true};
    }
    if(action==='projects'){
      const rows=projects(group).map(({file,name,scenes,preview,modified,id,external})=>
        ({file,name,scenes,preview,modified,revision:id,external:!!external}));
      return {result:{projects:rows,episodes:group.episodes}};
    }
    if(action==='loadMovie'){
      const saved=projects(group);
      if(request.file===undefined)return saved.length?{read:saved[0]}:{result:null};
      const project=saved.find(p=>p.file===request.file);
      check(project&&(request.revision===undefined||project.id===request.revision),
        'This project changed or moved. Reopen the project list and try again.');
      return {read:project};
    }
    if(action==='saveMovie'){
      const {source,preview,revision}=request;
      check(typeof source==='string'&&source.length,'Choose an editable MoonCut project.');
      const doc=JSON.parse(source);
      check(!doc?.rig&&doc?.library?.workspace===workspace,'Choose a movie from this workspace.');
      const movies=typeof module!=='undefined'?require('./movie.js'):Movie;
      const movie=movies.read(doc),name=label(movie.name);
      const present=id=>typeof doc.media?.[id]==='string'&&doc.media[id].length>0;
      if(movie.soundtrack)check(present(movie.soundtrack.asset),'Missing soundtrack recording.');
      for(const {scene} of movie.scenes)for(const layer of scene.layers){
        if(layer.svg)check(present(layer.svg.asset),'Missing artwork for '+layer.name+'.');
        if(layer.type==='background'&&layer.asset)shaders.check(doc.media?.[layer.asset]);
        if(['image','audio'].includes(layer.type)&&layer.asset!=='chime')
          check(present(layer.asset),'Missing media for '+layer.name+'.');
      }
      if(preview!=='')thumbnail(preview);
      const saved=projects(group),file=request.file??projectName(name)+'.mooncut';
      const previous=saved.find(p=>p.file===file);
      if(revision===null){
        check(file===projectName(name)+'.mooncut','Invalid project filename.');
        check(!saved.some(p=>key(p.file)===key(file)||key(p.name)===key(name)),
          'That project already exists. Choose a different name or open the saved project.');
      }else{
        check(previous&&previous.id===revision,
          'A newer copy was saved or the project moved. Reopen it or use Save as to keep your changes.');
      }
      const id=catalog.nextId++,modified=Date.now();
      const project={id,workspace,file,kind:'project',name,scenes:movie.scenes.length,preview,modified};
      // Only a save changes the most recent project. Loose files on disk
      // stay outside the catalog until the artist explicitly saves them.
      group.projects=[project,...saved.filter(p=>p!==previous&&!p.external)];
      delete group.project;
      group.modified=modified;
      return {write:project,remove:previous,result:id};
    }
    const here=items.filter(i=>i.workspace===workspace&&i.episode===episode);
    if(action==='add'){
      const {kind,digest,preview,source,mime=''}=request;
      const ext=extension(kind,mime);
      if(kind==='shader')shaders.check(source);
      check(typeof source==='string'&&source.length>0&&source.length<=45*1024*1024,'Use a file under 32 MB.');
      check(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest),'Invalid asset fingerprint.');
      thumbnail(preview);
      if(kind==='audio'||kind==='image'){
        check(source.startsWith('data:'+mime+';base64,'),'Invalid media content.');
      }
      const existing=here.find(a=>a.kind===kind&&a.digest===digest);
      if(existing){
        if(request.used)usage(existing);
        return {existing,result:{id:existing.id,name:existing.name,existing:true}};
      }
      const name=unique(here.map(i=>i.name),request.name);
      const id=catalog.nextId++;
      const file=id+'-'+name.replace(/[^ \p{L}\p{N}_-]/gu,'_').slice(0,54)+'.'+ext;
      const item={workspace,episode,id,name,file,kind,mime,digest,preview,uses:0,lastUsed:0};
      if(request.used)usage(item);
      items.push(item);group.modified=Date.now();
      return {write:item,result:{id,name,existing:false}};
    }
    const item=here.find(i=>i.id===id);
    check(item,'This asset is no longer in this folder. Reopen Assets to refresh the list.');
    if(action==='read')return {read:item};
    if(action==='use')usage(item);
    else if(action==='rename'){
      const name=label(request.name);
      check(!here.some(i=>i!==item&&key(i.name)===key(name)),'An asset in this folder already has that name.');
      item.name=name;group.modified=Date.now();
    }else if(action==='remove'){
      items.splice(items.indexOf(item),1);group.modified=Date.now();
      return {remove:item,result:true};
    }else throw Error('Unknown asset action.');
    return {result:true};
  }
  // null is the whole workspace, '' is the shared folder. Only a named
  // episode combines the shared set with its own private set.
  const inScope=(item,scope)=>scope===null||!item.episode||item.episode===scope;
  function visible(items,scope,query='',order='used',view='all'){
    const terms=key(query).trim().split(/\s+/);
    return items.filter(i=>inScope(i,scope))
      .filter(i=>view==='recent'?i.lastUsed>0:view==='all'||category(i.kind)===view)
      .filter(i=>{
        if(!terms[0])return true;
        const haystack=key([i.name,kinds[i.kind],i.kind,categories[category(i.kind)],
          i.episode||'Shared',i.kind==='shader'?'glsl':i.file?.split('.').at(-1)].join(' '));
        return terms.every(t=>haystack.includes(t));
      })
      .sort((a,b)=>view==='recent'?b.lastUsed-a.lastUsed||b.id-a.id:
        order==='name'?a.name.localeCompare(b.name,undefined,{numeric:true}):
        order==='new'?b.id-a.id:b.uses-a.uses||b.lastUsed-a.lastUsed||b.id-a.id);
  }
  return {empty,folder,projectName,projects,apply,visible,inScope,category,categories,kinds,unique,extension,readonly};
})();
if(typeof module!=='undefined')module.exports=AssetCatalog;
