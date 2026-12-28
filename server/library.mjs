// Local files are never served as web pages. The editor reads a single
// original by catalog ID over the loopback bridge when it needs a copy.
import {constants} from 'node:fs';
import {lstat,mkdir,open,readdir,rename,unlink,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import Catalog from '../src/catalog.js';
import ShaderSpec from '../src/shader-spec.js';
const workspaceRoot=fileURLToPath(new URL('../Workspaces/',import.meta.url));
const sharedBackgrounds=fileURLToPath(new URL('../Backgrounds',import.meta.url));

async function directory(path){
  try{await mkdir(path,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  if(!(await lstat(path)).isDirectory())throw Error('Choose a local folder for the asset library.');
  return path;
}
async function read(path,limit=Infinity){
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await handle.stat();
    if(!stat.isFile()||stat.nlink!==1)throw Error('Expected a regular asset file.');
    if(stat.size>limit)throw Error('Use a background shader up to 32 KB.');
    return await handle.readFile();
  }finally{await handle.close()}
}
// This folder belongs to the artist. Only enumerate plain shader files at
// its top level. No catalog writes, renames or deletes target these files.
async function listBackgrounds(path){
  if(!path)return [];
  let entries;
  try{
    if(!(await lstat(path)).isDirectory())throw Error();
    entries=await readdir(path,{withFileTypes:true});
  }catch(error){
    if(error.code==='ENOENT')return [];
    throw Error('Couldn’t read the Backgrounds folder. Choose a local directory beside Mooncut.html.');
  }
  const files=[];
  for(const entry of entries){
    const file=entry.name;
    if(!entry.isFile()||file.startsWith('.')||!ShaderSpec.filename(file))continue;
    try{
      const bytes=await read(join(path,file),ShaderSpec.limit);
      const source=ShaderSpec.check(bytes.toString('utf8'));
      files.push({file,source});
    }catch(error){
      files.push({file,error:error.code?'Couldn’t read this file. Check its permissions.':error.message});
    }
  }
  return files.sort((a,b)=>a.file.localeCompare(b.file,undefined,{numeric:true}));
}
export function makeLibrary(root=workspaceRoot,backgrounds=root===workspaceRoot?sharedBackgrounds:null){
  root=resolve(root);
  const index=join(root,'.mooncut-library.json');
  async function folder({workspace,episode}){
    let path=await directory(join(root,Catalog.folder(workspace)));
    if(episode){
      path=await directory(join(path,'Episodes'));
      path=await directory(join(path,Catalog.folder(episode)));
    }
    return directory(join(path,'Assets'));
  }
  async function location(item){
    if(!Number.isSafeInteger(item.id)||!item.file.startsWith(item.id+'-')||
       !/^\d+-[ \p{L}\p{N}_-]+\.(?:rig\.mooncut|[a-z0-9]+)$/u.test(item.file))
      throw Error('Invalid asset filename.');
    const base=item.kind==='project'?await directory(join(root,Catalog.folder(item.workspace))):await folder(item);
    return join(base,item.file);
  }
  const binary=item=>item.kind==='image'||item.kind==='audio';
  async function execute(request){
    if(request.action==='backgrounds')return listBackgrounds(backgrounds);
    await directory(root);
    let catalog;
    try{catalog=JSON.parse((await read(index)).toString('utf8'))}
    catch(e){
      if(e.code!=='ENOENT')throw Error('Could not read the asset catalog. Check your Workspaces folder.');
      catalog=Catalog.empty();
      await folder({workspace:'default'});
    }
    if(catalog?.version!==1)throw Error('Unsupported asset catalog version.');
    const op=Catalog.apply(catalog,request);
    if(op.read){
      const data=await read(await location(op.read));
      return binary(op.read)?'data:'+op.read.mime+';base64,'+data.toString('base64'):data.toString('utf8');
    }
    if(Catalog.readonly(request.action))return op.result;
    if(op.folder)await folder(op.folder);
    const removed=op.remove&&await location(op.remove);
    let created;
    const item=op.write||op.existing;
    if(item){
      const file=await location(item);
      // A user may restore a missing original by importing it again. Never
      // overwrite a file that is present, including any edits made outside Mooncut.
      const stat=op.existing&&await lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e});
      if(stat){
        if(!stat.isFile()||stat.nlink!==1)throw Error('Expected a regular asset file.');
      }else{
        const data=binary(item)?Buffer.from(request.source.slice(request.source.indexOf(',')+1),'base64'):request.source;
        await writeFile(file,data,{flag:'wx',mode:0o600});
        if(op.existing)op.result.restored=true;
        else created=file;
      }
      if(op.existing&&!request.used)return op.result;
    }
    const temp=index+'.'+process.pid+'.tmp';
    try{
      await writeFile(temp,JSON.stringify(catalog),{flag:'wx',mode:0o600});
      await rename(temp,index);
    }catch(e){
      if(created)await unlink(created).catch(()=>{});
      if(e.code!=='EEXIST')await unlink(temp).catch(()=>{});
      throw e;
    }
    if(removed)await unlink(removed).catch(e=>{
      if(e.code!=='ENOENT')throw Error('Removed the entry, but its library file could not be deleted.');
    });
    return op.result;
  }
  // Two editor tabs can import files at the same time. Serialize the
  // read/modify/rename cycle and keep a failed request from blocking the next.
  let queue=Promise.resolve();
  return request=>{
    const task=queue.then(()=>execute(request));
    queue=task.catch(()=>{});
    return task;
  };
}
