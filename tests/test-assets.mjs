import test from 'node:test';
import assert from 'node:assert/strict';
import {link,mkdir,mkdtemp,readFile,readdir,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Catalog from '../src/catalog.js';
import Movie from '../src/movie.js';
import {makeLibrary} from '../server/library.mjs';
import {makeHandler} from '../server/server.mjs';

const lamp=await readFile(new URL('../Examples/Lamp-rigged.svg',import.meta.url),'utf8');
const add={action:'add',name:'Lamp',kind:'rig',digest:'a'.repeat(64),source:lamp,preview:'data:image/png;base64,AA=='};
const list={action:'list'};
const reference=(item,action='read')=>({action,workspace:item.workspace,episode:item.episode,id:item.id});

test('asset filters separate speaking rigs, props and saved layers without changing file kinds',()=>{
  const items=['actor','rig','shader','image','svg','audio','layer'].map((kind,i)=>({
    name:'Sample '+i,id:i+1,kind,uses:0,lastUsed:0,episode:''
  }));
  const kinds=view=>Catalog.visible(items,null,'','new',view).map(i=>i.kind);
  assert.deepEqual(kinds('all'),items.map(i=>i.kind).reverse());
  assert.deepEqual(kinds('actor'),['actor']);
  assert.deepEqual(kinds('rig'),['rig']);
  assert.deepEqual(kinds('shader'),['shader']);
  assert.deepEqual(kinds('prop'),['svg','image']);
  assert.deepEqual(kinds('audio'),['audio']);
  assert.deepEqual(kinds('other'),['layer']);
  assert.deepEqual(kinds('recent'),[]);
  assert.deepEqual(Catalog.visible(items,null,'prop svg').map(i=>i.kind),['svg']);
  assert.deepEqual(Catalog.visible(items,null,'props').map(i=>i.kind),['svg','image']);
  assert.deepEqual(Catalog.visible(items,null,'actors').map(i=>i.kind),['actor']);
});

test('recent assets use the last insertion, scoped to the folder, independent of popularity and sort order',()=>{
  const items=[
    {id:1,name:'Desk',kind:'image',uses:1,lastUsed:300,episode:'Pilot'},
    {id:2,name:'Lamp',kind:'rig',uses:12,lastUsed:100,episode:''},
    {id:3,name:'Desk bell',kind:'audio',uses:2,lastUsed:200,episode:''},
    {id:4,name:'Door',kind:'image',uses:1,lastUsed:400,episode:'Finale'},
    {id:5,name:'Unused',kind:'actor',uses:0,lastUsed:0,episode:''},
    {id:6,name:'Unplayed',kind:'audio',uses:0,episode:''}
  ];
  const recent=(folder,query='',sort='used')=>Catalog.visible(items,folder,query,sort,'recent').map(i=>i.id);
  assert.deepEqual(recent(null),[4,1,3,2]);
  assert.deepEqual(recent(''),[3,2]);
  assert.deepEqual(recent('Pilot','','name'),[1,3,2]);
  assert.deepEqual(recent('Pilot','DESK','new'),[1,3]);
  assert.deepEqual(recent('Finale','Pilot'),[]);
  assert.deepEqual(Catalog.visible(items,null).slice(0,2).map(i=>i.id),[2,3]);
});

async function library(t){
  const temp=await mkdtemp(join(tmpdir(),'mooncut-test-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const root=join(temp,'Workspaces');
  return {temp,root,send:makeLibrary(root)};
}

test('recent folder backgrounds persist by workspace and episode without creating library copies',async t=>{
  const {root,send}=await library(t);
  const use={action:'useFolderBackground',digest:'b'.repeat(64)};
  await send({action:'workspace',name:'Cartoons'});
  await send({action:'episode',name:'Pilot'});
  await send({...use,episode:'Pilot'});
  await send(use);
  await send({...use,episode:'Pilot'});
  await assert.rejects(send({...use,digest:'bad'}),/fingerprint/);
  await assert.rejects(send({...use,episode:'Unknown'}),/folder/);
  const reopen=makeLibrary(root);
  const {items,folderUses}=await reopen(list);
  assert.deepEqual(items,[]);
  assert.deepEqual(folderUses.map(i=>i.episode),['Pilot','']);
  assert.ok(folderUses.every(i=>i.digest===use.digest&&i.lastUsed>0));
  assert.deepEqual((await reopen({...list,workspace:'Cartoons'})).folderUses,[]);
  assert.deepEqual(await readdir(join(root,'default','Episodes','Pilot','Assets')),[]);
});

test('Backgrounds scans only the designated folder, isolates bad files and never imports them into a workspace',async t=>{
  const {temp,root}=await library(t);
  const folder=join(temp,'Backgrounds'),send=makeLibrary(root,folder);
  const scan=()=>send({action:'backgrounds',path:temp,workspace:'..'});
  assert.deepEqual(await scan(),[]);
  await mkdir(folder);
  const good='void mainImage(out vec4 c, in vec2 p){c=vec4(p/iResolution.xy,iTime,1.);}\n';
  const put=(name,text)=>writeFile(join(folder,name),text);
  await put('Sky.frag',good);await put('Bad.glsl','no code');
  await put('Oversize.GLSL',' '.repeat(33000));await put('.secret.glsl',good);
  await put('other.txt',good);await mkdir(join(folder,'nested.glsl'));
  await writeFile(join(temp,'private.glsl'),good);
  await symlink(join(temp,'private.glsl'),join(folder,'link.glsl'));
  const entries=await scan();
  assert.deepEqual(entries.map(e=>e.file),['Bad.glsl','Oversize.GLSL','Sky.frag']);
  assert.match(entries[0].error,/mainImage/);assert.match(entries[1].error,/32 KB/);
  assert.equal(entries[2].source,good);
  await assert.rejects(readdir(root),{code:'ENOENT'});
  await put('Sky.frag',good+'// change');
  assert.equal((await scan()).at(-1).source,good+'// change');
  assert.deepEqual((await send(list)).items,[]);
  await symlink(folder,join(temp,'link'),'dir');
  await assert.rejects(makeLibrary(root,join(temp,'link'))({action:'backgrounds'}),/Backgrounds folder/);
});

test('shader originals are plain .glsl files with workspace and episode scope',async t=>{
  const {root,send}=await library(t);
  const source=await readFile(new URL('../Examples/Backgrounds/Context-Window.glsl',import.meta.url),'utf8');
  await send({action:'episode',name:'Pilot'});
  const asset={...add,name:'Context Window',kind:'shader',episode:'Pilot',source};
  await send(asset);assert.equal((await send(asset)).existing,true);
  const {items}=await send(list),[item]=items;
  assert.equal(items.length,1);
  assert.match(item.file,/\.glsl$/);assert.equal(item.source,undefined);
  assert.equal(Catalog.visible(items,'Pilot','background glsl').length,1);
  assert.equal(Catalog.visible(items,'','shader').length,0);
  assert.equal(await readFile(join(root,'default','Episodes','Pilot','Assets',item.file),'utf8'),source);
  assert.equal(await send(reference(item)),source);
  await assert.rejects(send({...asset,source:'not a shader'}),/bg\(/);
});

test('workspace cards summarize legacy folders, shared assets and episodes without leaking originals',()=>{
  const catalog=Catalog.empty(),send=req=>Catalog.apply(catalog,req).result;
  send(add);
  delete catalog.workspaces[0].modified;
  catalog.items[0].lastUsed=123;
  const cards={action:'workspaces'};
  const [legacy]=send(cards);
  assert.equal(legacy.modified,123);
  assert.equal(legacy.preview,add.preview);
  assert.equal(legacy.assets,1);
  assert.equal(legacy.revision,null);
  assert.equal(legacy.description,'');
  send({action:'workspace',name:'Shorts',description:'  Small stories  '});
  send({action:'episode',name:'Pilot'});
  send({...add,episode:'Pilot'});
  send({...add,workspace:'Shorts'});
  let [first,second]=send(cards);
  assert.equal(first.assets,2);
  assert.equal(first.episodes,1);
  assert.ok(first.modified>123);
  assert.equal(second.assets,1);assert.equal(second.description,'Small stories');
  assert.ok(!JSON.stringify(send(cards)).includes('<svg'));
  assert.throws(()=>send({action:'describe',workspace:'Shorts',description:'X'.repeat(181)}),/180/);
  send({action:'describe',workspace:'Shorts',description:'The lamp & the mouse'});
  assert.equal(send(cards)[1].description,'The lamp & the mouse');
  assert.throws(()=>send({action:'workspace',name:'shorts'}),/already/);
  assert.throws(()=>send({action:'describe',workspace:'Missing',description:''}),/folder/);
});

test('workspace projects share assets but keep independent filenames, revisions and scenes after restart',async t=>{
  const {root,send}=await library(t),workspace='Shorts';
  await send({action:'workspace',name:workspace});
  await send({action:'episode',workspace,name:'Pilot'});
  await send({...add,workspace,episode:'Pilot'});
  const movie=Movie.create();
  Movie.add(movie);movie.name='Pip & Lamp';movie.scenes[1].frame=70;
  const encode=()=>JSON.stringify(Movie.encode(movie,new Map(),{workspace,episode:'Pilot'}));
  const save={action:'saveMovie',workspace,source:encode(),preview:'data:image/webp;base64,QQ==',revision:null};
  const load={action:'loadMovie',workspace},cards={action:'workspaces'};
  assert.equal(await send(load),null);
  const id=await send(save);
  const fresh=makeLibrary(root);
  assert.equal(await fresh(load),save.source);
  assert.equal(await fresh({action:'loadMovie'}),null);
  const [blank,row]=await fresh(cards);
  assert.equal(blank.revision,null);
  assert.equal(row.revision,id);assert.equal(row.scenes,2);assert.equal(row.assets,1);
  assert.equal(row.project,movie.name);assert.equal(row.preview,save.preview);
  const {items,workspaces}=await fresh({...list,workspace});
  assert.deepEqual(workspaces[1],{name:workspace,episodes:['Pilot']});
  const dir=join(root,workspace);
  const original='Pip & Lamp.mooncut';
  assert.equal(await readFile(join(dir,original),'utf8'),save.source);
  await writeFile(join(dir,'Personal copy.mooncut'),'my other movie');
  movie.name='Take two';Movie.remove(movie,0);
  const second=encode();
  const next=await fresh({...save,source:second,preview:''});
  assert.notEqual(next,id);
  assert.equal(await fresh(load),encode());
  assert.equal((await fresh(cards))[1].scenes,1);
  assert.equal((await fresh(cards))[1].preview,add.preview);
  const projects={action:'projects',workspace};
  const rows=(await fresh(projects)).projects;
  assert.deepEqual(rows.map(p=>p.file),['Take two.mooncut',original,'Personal copy.mooncut']);
  assert.deepEqual(rows.map(p=>p.external),[false,false,true]);
  assert.equal((await fresh(cards))[1].projects,3);
  assert.equal(await fresh({...load,file:original,revision:id}),save.source);
  assert.equal(await readFile(join(dir,original),'utf8'),save.source);
  await assert.rejects(fresh({...save,revision:next}),/newer copy/);
  await assert.rejects(fresh(save),/already exists/);
  movie.name='PIP & lamp';
  await assert.rejects(fresh({...save,source:encode()}),/already exists/);
  movie.name='Pip & Lamp';
  const edited=encode();
  const revision=await fresh({...save,file:original,revision:id,source:edited});
  assert.notEqual(revision,id);
  assert.equal(await readFile(join(dir,original),'utf8'),edited);
  assert.equal(await readFile(join(dir,'Take two.mooncut'),'utf8'),second);
  assert.equal(await makeLibrary(root)(load),edited);
  assert.equal(await fresh({...load,file:'Take two.mooncut'}),second);
  await assert.rejects(fresh({...load,file:original,revision:id}),/changed or moved/);
  await assert.rejects(fresh({...load,file:'Missing.mooncut'}),/changed or moved/);
  assert.equal(await readFile(join(dir,'Personal copy.mooncut'),'utf8'),'my other movie');
  assert.equal(await fresh(reference(items[0])),lamp);
  await assert.rejects(fresh({...save,revision:id}),/newer copy/);
  await assert.rejects(fresh({...save,workspace:'default'}),/movie from this workspace/);
  await assert.rejects(fresh({...save,revision:next,preview:'https://untrusted.invalid/'}),/thumbnail/);
  const missing={...JSON.parse(save.source),soundtrack:{asset:'gone',name:'Theme'}};
  await assert.rejects(fresh({...save,source:JSON.stringify(missing),revision:next}),/Missing soundtrack/);
  const damaged=JSON.parse(save.source);
  damaged.scenes[1].scene.length=0;
  await assert.rejects(fresh({...save,source:JSON.stringify(damaged),revision:next}),/seconds/);
  assert.equal(await fresh(load),edited);
  assert.deepEqual((await readdir(dir)).sort(),['Assets','Episodes','Personal copy.mooncut',original,'Take two.mooncut']);
});

test('a failed workspace write keeps the previous movie and any untracked files intact',async t=>{
  const {root,send}=await library(t),workspace='default';
  const source=JSON.stringify(Movie.encode(Movie.create(),new Map(),{workspace}));
  const save={action:'saveMovie',workspace,source,preview:'',revision:null};
  const revision=await send(save);
  const file=join(root,'.mooncut-library.json.'+process.pid+'.tmp');
  await writeFile(file,'a file outside the catalog');
  const changed=JSON.parse(source);changed.frame=30;
  await assert.rejects(send({...save,source:JSON.stringify(changed),revision}),{code:'EEXIST'});
  assert.equal(await readFile(file,'utf8'),'a file outside the catalog');
  assert.equal(await send({action:'loadMovie',workspace}),source);
  assert.equal((await send({action:'workspaces'}))[0].revision,revision);
  assert.deepEqual((await readdir(join(root,workspace))).sort(),['Assets','Untitled.mooncut']);
});

test('legacy projects and loose files open beside new projects without eager migration or cross-workspace writes',async t=>{
  const {root,send}=await library(t),workspace='default';
  await send(add);
  const dir=join(root,workspace),index=join(root,'.mooncut-library.json');
  const catalog=JSON.parse(await readFile(index,'utf8')),movie=Movie.create();
  const legacy='2-Untitled.mooncut',source=JSON.stringify(Movie.encode(movie,new Map(),{workspace}));
  catalog.workspaces[0].project={kind:'project',workspace,id:catalog.nextId++,file:legacy,name:'Untitled',scenes:1,preview:''};
  const before=JSON.stringify(catalog);
  await writeFile(index,before);
  await writeFile(join(dir,legacy),source);
  const copied=JSON.stringify(Movie.encode(movie,new Map()));
  await writeFile(join(dir,'Voices.mooncut'),copied);
  const projects={action:'projects',workspace},read={action:'loadMovie',workspace};
  const [first,loose]=(await send(projects)).projects;
  assert.equal(first.name,'Untitled');assert.equal(first.file,legacy);
  assert.equal(loose.name,'Voices');assert.equal(loose.external,true);
  assert.equal(await send(read),source);
  assert.equal(await send({...read,file:loose.file}),copied);
  assert.equal(await readFile(index,'utf8'),before,'listing and opening must not rewrite older libraries');
  const save={action:'saveMovie',workspace,preview:'',revision:null};
  movie.name='Second episode';
  const encode=()=>JSON.stringify(Movie.encode(movie,new Map(),{workspace}));
  await send({...save,source:encode()});
  assert.equal(await readFile(join(dir,legacy),'utf8'),source);
  assert.equal(await readFile(join(dir,'Voices.mooncut'),'utf8'),copied);
  assert.equal((await send(projects)).projects.length,3);
  movie.name='Voices';
  await assert.rejects(send({...save,source:encode()}),/already exists/);
  const changed=encode();
  const revision=await send({...save,source:changed,file:loose.file,revision:loose.revision});
  assert.equal(await readFile(join(dir,loose.file),'utf8'),changed);
  await send({...save,source,file:legacy,revision:first.revision});
  assert.equal((await send(projects)).projects.length,3);
  await writeFile(join(dir,loose.file),copied);
  await assert.rejects(send({...save,file:loose.file,revision,source:changed}),/newer copy/);
  assert.equal(await readFile(join(dir,loose.file),'utf8'),copied);
  await send({action:'workspace',name:'Other'});
  await send({...save,source:JSON.stringify(Movie.encode(movie,new Map(),{workspace:'Other'})),workspace:'Other'});
  assert.equal((await send({...projects,workspace:'Other'})).projects.length,1);
  assert.equal((await send({...list,workspace:'Other'})).items.length,0);
  assert.equal((await send(list)).items.length,1);
});

test('project paths are confined to plain .mooncut files at the workspace root',async t=>{
  const {temp,root,send}=await library(t),workspace='default',movie=Movie.create();
  await send(list);
  const target=join(temp,'outside.mooncut'),dir=join(root,workspace);
  await writeFile(target,'outside');
  await symlink(target,join(dir,'pointer.mooncut'));
  await link(target,join(dir,'alias.mooncut'));
  await mkdir(join(dir,'folder.mooncut'));
  for(const file of ['actor.rig.mooncut','Assets/layer.mooncut','.hidden.mooncut'])await writeFile(join(dir,file),'ignored');
  assert.deepEqual((await send({action:'projects'})).projects,[]);
  const save={action:'saveMovie',workspace,revision:null,preview:''};
  const encode=()=>JSON.stringify(Movie.encode(movie,new Map(),{workspace}));
  for(const file of ['../outside.mooncut','pointer.mooncut','alias.mooncut','Assets/layer.mooncut','actor.rig.mooncut']){
    await assert.rejects(send({action:'loadMovie',workspace,file}),/changed or moved/);
    await assert.rejects(send({...save,file,source:encode()}),/Invalid project filename/);
  }
  for(const name of ['../x','a/b','.hidden','NUL','actor.rig','name?']){
    movie.name=name;
    await assert.rejects(send({...save,source:encode()}),/project name/);
  }
  movie.name='pointer';
  await assert.rejects(send({...save,source:encode()}),{code:'EEXIST'});
  assert.equal(await readFile(target,'utf8'),'outside');
  movie.name='Étoile 1.2';
  await send({...save,source:encode()});
  assert.equal(await readFile(join(dir,'Étoile 1.2.mooncut'),'utf8'),encode());
  assert.equal(Catalog.projectName(' Étoile 1.2.mooncut '),movie.name);
});

test('asset catalog separates shared art, episode art, workspaces and searches',()=>{
  const catalog=Catalog.empty(),send=req=>Catalog.apply(catalog,req).result;
  assert.deepEqual(send(list),{workspace:'default',workspaces:[{name:'default',episodes:[]}],items:[],folderUses:[]});
  send({action:'workspace',name:'Cartoons'});
  send({action:'episode',name:'Episode 1'});
  send({action:'episode',name:'Episode 2'});
  send(add);send({...add,name:'Desk',episode:'Episode 1'});send({...add,name:'Window',episode:'Episode 2'});
  send({...add,name:'Private',workspace:'Cartoons'});
  const {items}=send(list);
  assert.deepEqual(Catalog.visible(items,null).map(i=>i.name),['Window','Desk','Lamp']);
  assert.deepEqual(Catalog.visible(items,'').map(i=>i.name),['Lamp']);
  assert.deepEqual(Catalog.visible(items,'Episode 1').map(i=>i.name),['Desk','Lamp']);
  assert.deepEqual(Catalog.visible(items,'Episode 2','LAMP rig').map(i=>i.name),['Lamp']);
  assert.deepEqual(Catalog.visible(items,null,'episode 1 SVG').map(i=>i.name),['Desk']);
  assert.deepEqual(send({...list,workspace:'Cartoons'}).items.map(i=>i.name),['Private']);
  assert.deepEqual(send({...list,workspace:'unknown'}).items,items);
  for(const action of ['read','remove','use','rename']){
    assert.throws(()=>send({...reference(items[1],action),episode:'Episode 2',name:'Try'}),/no longer/);
    assert.throws(()=>send({...reference(items[0],action),workspace:'Cartoons',name:'Try'}),/no longer/);
  }
  assert.throws(()=>send({...add,episode:'Missing'}),/folder/);
});

test('asset names are unique within a folder, downloads and ratings stay tied to IDs',()=>{
  const catalog=Catalog.empty(),send=req=>Catalog.apply(catalog,req).result;
  const a=send(add),b=send({...add,name:'lamp',digest:'b'.repeat(64)});
  assert.equal(b.name,'lamp 2');
  const dupe=send({...add,name:'Other name'});
  assert.equal(dupe.id,a.id);assert.equal(dupe.existing,true);
  const {items}=send(list);
  assert.equal(items.length,2);
  assert.equal(items[0].uses,0);
  send({...add,used:true});send(reference(items[0],'use'));
  send({...reference(items[0],'rename'),name:'Desk lamp'});
  assert.equal(items[0].uses,2);
  for(const [order,id] of [['used',a.id],['new',b.id],['name',a.id]]){
    assert.equal(Catalog.visible(items,null,'',order)[0].id,id);
  }
  assert.throws(()=>send({...reference(items[0],'rename'),name:'LAMP 2'}),/already/);
  assert.equal(Catalog.unique(['x'.repeat(80)],'x'.repeat(80)).length,80);
  for(const name of ['','..','../workspace','/tmp','a\\b','NUL','file:1','.hidden','x'.repeat(81)]){
    assert.throws(()=>send({action:'episode',name}),/name/);
  }
  assert.throws(()=>send({action:'workspace',name:' DEFAULT '}),/already/);
  assert.throws(()=>send({...add,kind:'javascript'}),/SVG/);
  assert.throws(()=>send({...add,preview:'https://example.invalid/'}),/thumbnail/);
  assert.throws(()=>send({...add,kind:'image',mime:'image/png'}),/media/);
});

test('managed files survive a restart and remove affects only the chosen copy',async t=>{
  const {root,send}=await library(t);
  assert.equal((await send(list)).workspace,'default');
  assert.deepEqual(await readdir(join(root,'default','Assets')),[]);
  const where={workspace:'A show',episode:'Pilot'};
  await send({action:'workspace',name:where.workspace});
  await send({action:'episode',workspace:where.workspace,name:where.episode});
  const saved=await send({...add,...where});
  const binary=Buffer.from([0,1,0,13,255,220,77]);
  const image={...add,...where,kind:'image',name:'Night',mime:'image/png',source:'data:image/png;base64,'+binary.toString('base64')};
  await send(image);
  const another=makeLibrary(root);
  const {items}=await another({...list,workspace:where.workspace});
  const folder=join(root,where.workspace,'Episodes',where.episode,'Assets');
  assert.equal(items[0].id,saved.id);
  assert.equal(await readFile(join(folder,items[0].file),'utf8'),lamp);
  assert.deepEqual(await readFile(join(folder,items[1].file)),binary);
  assert.ok(items.every(i=>!('source' in i)),'list must contain only metadata and previews');
  assert.equal(await another(reference(items[0])),lamp);
  assert.equal(await another(reference(items[1])),image.source);
  await another({...reference(items[0],'rename'),name:'Renamed'});
  assert.equal(await another(reference(items[0])),lamp);
  await another(reference(items[0],'remove'));
  await assert.rejects(another(reference(items[0])),/no longer/);
  assert.deepEqual(await readdir(folder),[items[1].file]);
  assert.equal(await another(reference(items[1])),image.source);
});

test('concurrent library calls preserve usage counts and never replace an unrelated file',async t=>{
  const {root,send}=await library(t);
  await send(list);
  const path=join(root,'default','Assets','1-Lamp.svg');
  await writeFile(path,'user artwork');
  await assert.rejects(send(add),{code:'EEXIST'});
  assert.equal(await readFile(path,'utf8'),'user artwork');
  await Promise.all(Array.from({length:8},()=>send({...add,name:'Anglepoise',used:true})));
  const {items}=await send(list);
  assert.equal(items.length,1);
  assert.equal(items[0].uses,8);
  await Promise.all(Array.from({length:12},()=>send(reference(items[0],'use'))));
  assert.equal((await send(list)).items[0].uses,20);
});

test('a linked folder or a broken catalog cannot redirect or erase new files',async t=>{
  const {temp,root,send}=await library(t);
  await send(list);
  await symlink(temp,join(root,'Linked'),'dir');
  await assert.rejects(send({action:'workspace',name:'Linked'}),/local folder/);
  assert.deepEqual(await readdir(temp),['Workspaces']);
  await send(add);
  const index=join(root,'.mooncut-library.json');
  await writeFile(index,'corrupted');
  await assert.rejects(send(add),/asset catalog/);
  assert.equal(await readFile(index,'utf8'),'corrupted');
  assert.equal(await readFile(join(root,'default','Assets','1-Lamp.svg'),'utf8'),lamp);
});

test('loopback library accepts local requests only and never contacts a model',async t=>{
  const {send}=await library(t);
  let modelCalls=0;
  const handle=makeHandler({library:send,run:()=>{modelCalls++}});
  const host='127.0.0.1:'+(process.env.PORT||'4318');
  async function request(data,override={}){
    const req={url:'/library',method:'POST',headers:{host,origin:'http://'+host,'content-type':'application/json',...override},
      setEncoding(){},async *[Symbol.asyncIterator](){yield JSON.stringify(data)}};
    const res={setHeader(){},writeHead(n){this.code=n},end(s){this.data=JSON.parse(s)}};
    await handle(req,res);return res;
  }
  assert.equal((await request(add,{origin:'https://elsewhere.invalid'})).code,403);
  assert.equal((await request(add,{host:'example.invalid'})).code,403);
  assert.equal((await request(add,{'content-type':'text/plain'})).code,403);
  assert.equal((await request({action:'workspace',name:'..'})).code,400);
  assert.equal((await request(list)).data.result.items.length,0);
  assert.equal((await request({...add,source:'x'.repeat(257000)})).code,200);
  assert.equal((await request(list)).data.result.items.length,1);
  assert.equal(modelCalls,0);
});


test('Reusable actor rigs keep their SVG source and have a separate library label',async t=>{
  const {send}=await library(t);
  const source=await readFile(new URL('../Examples/Fireplace/Grandma.svg',import.meta.url),'utf8');
  await send({...add,kind:'actor',source,name:'Grandma'});
  const [actor]=(await send(list)).items;
  assert.equal(Catalog.kinds[actor.kind],'Actor rig');
  assert.equal(Catalog.extension(actor.kind),'svg');
  assert.equal(await send(reference(actor)),source);
});

test('The loopback voice pack serves its manifest and numbered chunks only',async t=>{
  const {temp,send}=await library(t);
  for(const path of ['kokoro.js','data-1.js','extra.js','data-2.js.tmp'])await writeFile(join(temp,path),path);
  const {pathToFileURL}=await import('node:url');
  const handle=makeHandler({library:send,voices:pathToFileURL(temp+'/')});
  const host='localhost:'+(process.env.PORT||'4318');
  async function get(url,address=host){
    const res={setHeader(){},writeHead(code,headers){Object.assign(this,{code,headers})},end(data){this.data=String(data)}};
    await handle({method:'GET',url,headers:{host:address}},res);
    return res;
  }
  for(const name of ['kokoro.js','data-1.js']){
    const res=await get('/Voices/'+name);
    assert.equal(res.code,200);assert.equal(res.data,name);
    assert.equal(res.headers['Cross-Origin-Resource-Policy'],'same-origin');
    assert.equal(res.headers['Content-Type'],'text/javascript');
  }
  assert.equal((await get('/Voices/kokoro.js','example.invalid')).code,403);
  for(const name of ['extra.js','data-99.js','../server/server.mjs','data-2.js.tmp','%2e%2e/kokoro.js'])
    assert.equal((await get('/Voices/'+name)).code,404);
});
