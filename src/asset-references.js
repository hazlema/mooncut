// Draft references belong to this visit to Generate asset. The local name
// labels the thumbnail, while only the rendered image can enter a request.
function assetReferences(panel,changed){
  const el=s=>panel.querySelector(s),input=el('#referenceFiles'),add=el('#addReferences');
  const list=el('#referenceList'),hint=el('#referenceHint'),issue=el('#referenceIssue');
  const limit=AssetSpec.maxReferences;
  let items=[],loading=null,locked=false;
  const title='Choose up to '+limit+' reference images, or drop or paste them here.';
  function message(text=''){
    issue.textContent=text;issue.hidden=!text;
  }
  function dragging(value){
    panel.classList.toggle('dropping',value);
    el('#referenceDrop').hidden=!value;
  }
  function lock(value){
    locked=value;
    if(value)dragging(false);
    add.disabled=locked||!!loading||items.length>=limit;
    add.title=items.length>=limit?'Remove a reference to attach another image.':title;
    for(const b of list.querySelectorAll('button'))b.disabled=locked||!!loading;
    hint.textContent=loading?'Reading…':items.length?items.length+' / '+limit:'Drop or paste';
  }
  function render(){
    list.hidden=!items.length;
    list.replaceChildren(...items.map(({name,url},index)=>{
      const tile=document.createElement('div'),img=new Image(),remove=document.createElement('button');
      tile.className='referenceThumb';tile.setAttribute('role','listitem');
      img.src=url;img.alt='Reference '+(index+1)+' · '+name;img.title=name;img.draggable=false;
      const number=document.createElement('span');
      number.textContent=index+1;number.setAttribute('aria-hidden','true');
      remove.title='Remove reference '+(index+1)+' · '+name;
      remove.setAttribute('aria-label',remove.title);remove.innerHTML=icon('close',14);
      remove.onclick=()=>{
        items.splice(index,1);message();render();changed();
        (list.children[Math.min(index,items.length-1)]?.querySelector('button')||add).focus();
      };
      tile.append(img,number,remove);
      return tile;
    }));
    lock(locked);
  }
  function reset(saved=[]){
    loading=null;items=[...saved];input.value='';dragging(false);message();render();
  }
  async function attach(files){
    if(!files.length||locked||loading||panel.hidden)return;
    if(items.length+files.length>limit){
      message('Attach up to '+limit+' images. Remove a reference or choose fewer files.');return;
    }
    // Going back or reopening the generator invalidates any late decodes.
    loading=files;
    message();changed();
    const failures=[];
    for(const file of files){
      try{
        const url=await AssetMedia.reference(file);
        if(loading!==files)return;
        items.push({name:file.name,url});
      }catch(error){failures.push(file.name+' — '+error.message)}
      if(loading!==files)return;
    }
    loading=null;render();changed();message(failures.join(' '));
    if(!panel.contains(document.activeElement))el('#assetPrompt').focus({preventScroll:true});
  }
  add.onclick=()=>input.click();
  input.onchange=()=>{const files=[...input.files];input.value='';attach(files)};
  panel.ondragover=e=>{
    if(!e.dataTransfer.types.includes('Files'))return;
    e.stopPropagation();e.preventDefault();
    dragging(!locked&&!loading);
  };
  panel.ondragleave=e=>{if(!panel.contains(e.relatedTarget))dragging(false)};
  panel.ondrop=e=>{
    e.stopPropagation();e.preventDefault();dragging(false);
    attach([...e.dataTransfer.files]);
  };
  // The file chooser or a click in the preview can leave focus on the
  // dialog itself. Handle image pastes only while this generator is open.
  function paste(e){
    if(!panel.isConnected||panel.hidden||!dialog.open||!e.clipboardData?.files.length)return;
    e.preventDefault();attach([...e.clipboardData.files]);
  }
  document.addEventListener('paste',paste);
  dialog.addEventListener('close',()=>document.removeEventListener('paste',paste),{once:true});
  return {lock,reset,get items(){return items},get loading(){return !!loading}};
}
