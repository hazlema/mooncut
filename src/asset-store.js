// The portable HTML works without a server. Both adapters commit a catalog
// change and its original together, and never send originals to /direct.
const AssetStore=(()=>{
  const loopback=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
  // Resolve endpoints beside the editor, including its private desktop launch path.
  const config=loopback?fetch('config',{signal:AbortSignal.timeout(4000)}).then(r=>r.json()).catch(()=>({})):Promise.resolve({});
  let opening;
  function database(){
    if(!opening)opening=new Promise((resolve,reject)=>{
      const open=indexedDB.open('mooncut-assets',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('library');
      open.onsuccess=()=>{
        const db=open.result;
        db.onversionchange=()=>{db.close();opening=null};
        resolve(db);
      };
      open.onerror=()=>reject(Error('Could not open local storage. Check browser permissions.'));
    }).catch(error=>{opening=null;throw error});
    return opening;
  }
  async function local(request){
    const db=await database();
    return new Promise((resolve,reject)=>{
      const readonly=AssetCatalog.readonly(request.action);
      const tx=db.transaction('library',readonly?'readonly':'readwrite'),store=tx.objectStore('library');
      const index=store.get(0);
      let result,issue;
      index.onsuccess=()=>{
        try{
          const catalog=index.result||AssetCatalog.empty(),op=AssetCatalog.apply(catalog,request);
          if(op.read){
            const data=store.get(op.read.id);
            data.onsuccess=()=>{result=data.result};
          }else{
            result=op.result;
            if(op.write)store.add(request.source,op.write.id);
            if(op.remove)store.delete(op.remove.id);
            if(!readonly)store.put(catalog,0);
          }
        }catch(error){issue=error;tx.abort()}
      };
      tx.oncomplete=()=>result===undefined?reject(Error(request.action==='loadMovie'?
        'Could not find the saved workspace movie.':'Could not find this asset.')):resolve(result);
      tx.onabort=()=>reject(issue||Error(tx.error?.name==='QuotaExceededError'?
        'Browser storage is full. Remove an unused asset and try again.':'Could not access local asset storage.'));
    });
  }
  async function send(request){
    const storage=await config;
    if(storage.assetLibrary!=='disk')return local(request);
    if(!storage.shaderFolder&&request.kind==='shader'&&ShaderSpec.inspect(request.source).toy)
      throw Error('Restart the local MoonCut server and refresh this page to save Shadertoy backgrounds.');
    if(!storage.shaderBackgrounds&&request.kind==='shader')
      throw Error('Restart the local MoonCut server and refresh this page to save shader backgrounds.');
    if(!storage.workspaceProjects&&['workspaces','projects','loadMovie','saveMovie','describe'].includes(request.action))
      throw Error('Restart the local MoonCut server and refresh this page to use workspace projects.');
    const response=await fetch('library',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(request)}).catch(()=>{throw Error('Could not reach the local MoonCut server.')});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not access the asset library.');
    return data.result;
  }
  return {config,send};
})();
