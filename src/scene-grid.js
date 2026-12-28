function movieTime(frames){
  const seconds=Math.floor(frames/fps),fraction=Math.round(frames%fps*100/fps);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+
    (fraction?'.'+String(fraction).padStart(2,'0'):'');
}
function emptyScene({scene:s}){
  return s.layers.length===1&&same(s.layers[0],Scene.blank(s.length).layers[0]);
}
// Both pickers use the last frame the artist saw. A fade at the beginning
// should not leave the thumbnail empty when there is artwork later on.
function sceneStill(still,{scene:s,frame:at}){
  const layers=s.layers.filter(l=>Rig.visual(l)&&l.type!=='folder'&&!l.hidden);
  if(!layers.some(l=>Rig.visible(s,l,at)&&Scene.pose(s,l,at).opacity>0)){
    const part=layers.flatMap(l=>Scene.segments(s,l)).sort((a,b)=>a.from-b.from)[0];
    if(part)at=Math.floor((part.from+part.to)/2);
  }
  Art.draw(still,s,at,assets,false,480);
}
function openScenes(){
  if(dialog.open||drag||recording)return;
  pause();Workspace.history(false);menu.hidden=true;
  const film=Scenes.project(),where=AssetBrowser.location();
  dialog.replaceChildren($('#scenesTemplate').content.cloneNode(true));
  dialog.setAttribute('aria-labelledby','scenesTitle');
  const root=$('.scenesLayout'),grid=$('#sceneGrid'),confirm=$('#sceneConfirm');
  renderIcons(root);
  $('#sceneLocation').textContent=[where.workspace,where.episode].filter(Boolean).join(' / ');
  const still=document.createElement('canvas');
  still.width=1280;still.height=720;
  const cards=new Map();
  function card(entry){
    const el=document.createElement('div'),s=entry.scene;
    el.setAttribute('role','listitem');el.className='sceneCard';
    el.innerHTML='<div class="scenePiece"><button class="sceneSelect" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight">'+
      '<span class="sceneStill"><canvas width="480" height="270"></canvas>'+
      '<span class="editing">'+icon('check',14)+'Editing</span><span class="sceneTime">'+movieTime(s.length)+'</span></span>'+
      '<span class="sceneName">'+icon('grip',18)+'<strong></strong></span></button>'+
      '<button class="sceneTransition" hidden></button><div class="sceneActions">'+
      '<button class="duplicateScene">'+icon('duplicate',17)+'</button>'+
      '<button class="deleteScene">'+icon('trash',16)+'</button></div></div>';
    sceneStill(still,entry);
    el.querySelector('canvas').getContext('2d').drawImage(still,0,0,480,270);
    if(emptyScene(entry))
      el.querySelector('.sceneStill').insertAdjacentHTML('beforeend','<span class="emptyScene">Empty scene</span>');
    return el;
  }
  function refreshTransitions(){
    const reel=Movie.sequence(film),n=reel.clips.length;
    for(const [i,el] of Array.from(grid.children).entries()){
      const button=el.querySelector('.sceneTransition');
      button.hidden=i===n-1;
      if(button.hidden)continue;
      const effect=reel.clips[i+1].transition,label=transitionLabel(effect);
      button.classList.toggle('active',!!effect);
      button.innerHTML=icon(effect?.type||'none',16)+'<span>'+label+'</span>'+icon('down',13);
      button.title='Scene '+(i+1)+' → Scene '+(i+2)+' · '+label;
      button.setAttribute('aria-label','Transition from Scene '+(i+1)+' to Scene '+(i+2)+', '+label);
    }
    $('#sceneTotal').textContent=n+(n===1?' scene':' scenes')+' · '+movieTime(reel.length);
    $('#sceneHint').hidden=n===1;
  }
  function refreshGrid(focus=film.active){
    const list=film.scenes.map((entry,i)=>{
      if(!cards.has(entry))cards.set(entry,card(entry));
      const el=cards.get(entry),select=el.querySelector('.sceneSelect');
      const duplicate=el.querySelector('.duplicateScene'),del=el.querySelector('.deleteScene');
      const name='Scene '+(i+1);
      el.dataset.index=i;
      select.querySelector('strong').textContent=name;
      select.setAttribute('aria-label',name);
      select.setAttribute('aria-current',i===film.active);
      select.title='Open '+name+'. Drag to reorder or press Alt + ← / →.';
      duplicate.title='Duplicate '+name;duplicate.setAttribute('aria-label',duplicate.title);
      del.title='Delete '+name;del.setAttribute('aria-label',del.title);
      return el;
    });
    grid.replaceChildren(...list);
    refreshTransitions();
    const target=list[focus];
    target.querySelector('.sceneSelect').focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  }
  function askDelete(el){
    const index=+el.dataset.index;
    $('#sceneQuestion').textContent='Delete Scene '+(index+1)+'?';
    $('#sceneWarning').textContent=film.scenes.length===1?
      'This will leave a blank Scene 1. Your library assets will stay available.':
      'This removes the scene and its sound from the movie. Your library assets will stay available.';
    for(const panel of root.children)if(panel!==confirm)panel.inert=true;
    confirm.hidden=false;$('#keepScene').focus();
    function hide(){
      confirm.hidden=true;
      for(const panel of root.children)panel.inert=false;
    }
    $('#keepScene').onclick=()=>{hide();el.querySelector('.deleteScene').focus()};
    $('#confirmDeleteScene').onclick=()=>{
      hide();cards.delete(film.scenes[index]);
      Scenes.change(m=>Movie.remove(m,index));refreshGrid();
    };
  }
  function move(from,to){
    if(from===to||!film.scenes[to])return;
    Scenes.change(m=>Movie.move(m,from,to));refreshGrid(to);
  }
  $('#newScene').onclick=()=>{Scenes.change(Movie.add);refreshGrid()};
  $('#closeScenes').onclick=$('#doneScenes').onclick=()=>dialog.close();
  $('#previewMovie').onclick=()=>presentMovie(film);
  root.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
      e.preventDefault();
      if(!moving&&confirm.hidden&&!e.repeat)save();
    }
  };
  grid.onkeydown=e=>{
    if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key)||moving)return;
    e.preventDefault();
    const from=+e.target.closest('.sceneCard').dataset.index;
    move(from,from+(e.key==='ArrowRight'?1:-1));
  };
  let moving,ignoreClick=false;
  function selectCard(el){
    const index=+el.dataset.index;
    if(index===film.active)return;
    Scenes.change(m=>{m.active=index});refreshGrid();
  }
  grid.onclick=e=>{
    if(ignoreClick&&e.detail)return;
    const el=e.target.closest('.sceneCard');
    if(!el)return;
    const transition=e.target.closest('.sceneTransition');
    if(transition)editTransition(film,+el.dataset.index,save=>{
      if(save)refreshTransitions();
      transition.focus();
    });
    else if(e.target.closest('.duplicateScene')){
      Scenes.change(m=>Movie.duplicate(m,+el.dataset.index));refreshGrid();
    }
    else if(e.target.closest('.deleteScene'))askDelete(el);
    else selectCard(el);
  };

  // Keep the slots fixed during a drag. Dropping on a thumbnail inserts
  // the moving scene at that slot, in either direction across rows.
  grid.onpointerdown=e=>{
    if(e.button!==0||moving)return;
    ignoreClick=false;
    const select=e.target.closest('.sceneSelect');
    if(!select||film.scenes.length<2)return;
    const el=select.closest('.sceneCard');
    moving={el,select,id:e.pointerId,x:e.clientX,y:e.clientY,start:grid.scrollTop};
    select.setPointerCapture(e.pointerId);
  };
  function slide(){
    const d=moving,b=grid.getBoundingClientRect();
    const speed=d.py<b.top+28?-10:d.py>b.bottom-28?10:0;
    if(speed)grid.scrollTop+=speed;
    const dx=d.px-d.x,dy=d.py-d.y+grid.scrollTop-d.start;
    d.el.firstElementChild.style.transform='translate('+dx+'px,'+dy+'px)';
    const target=document.elementFromPoint(d.px,d.py)?.closest('.sceneCard');
    if(target!==d.target){
      d.target?.removeAttribute('data-drop');d.target=target;
      if(target&&target!==d.el)target.dataset.drop=+target.dataset.index<+d.el.dataset.index?'before':'after';
    }
    if(speed)d.raf=requestAnimationFrame(slide);
  }
  grid.onpointermove=e=>{
    const d=moving;
    if(!d||d.id!==e.pointerId)return;
    if(!ignoreClick&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
    ignoreClick=true;d.el.classList.add('lifting');
    d.px=e.clientX;d.py=e.clientY;cancelAnimationFrame(d.raf);slide();
  };
  function finish(apply){
    const d=moving;
    if(!d)return;
    moving=null;
    cancelAnimationFrame(d.raf);
    d.el.firstElementChild.style.transform='';
    d.el.classList.remove('lifting');d.target?.removeAttribute('data-drop');
    if(d.select.hasPointerCapture(d.id))d.select.releasePointerCapture(d.id);
    if(apply&&d.target)move(+d.el.dataset.index,+d.target.dataset.index);
  }
  grid.onpointerup=e=>{
    if(e.pointerId!==moving?.id)return;
    // Touch browsers can withhold the synthesized click after a drag.
    const tap=e.pointerType==='touch'&&!ignoreClick&&moving.el;
    finish(true);
    if(tap){ignoreClick=true;selectCard(tap)}
  };
  grid.onpointercancel=grid.onlostpointercapture=e=>{if(e.pointerId===moving?.id)finish(false)};
  function escape(e){
    if(moving){e.preventDefault();finish(false)}
    else if(!confirm.hidden){e.preventDefault();$('#keepScene').click()}
  }
  dialog.addEventListener('cancel',escape);
  dialog.addEventListener('close',()=>{
    finish(false);dialog.removeEventListener('cancel',escape);
    if(!root.isConnected||dialog.open)return;
    dialog.removeAttribute('aria-labelledby');dialog.replaceChildren();
  },{once:true});
  dialog.showModal();refreshGrid();
}
$('#currentScene').onclick=$('#openScenes').onclick=openScenes;
