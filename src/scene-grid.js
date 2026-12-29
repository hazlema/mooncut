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
function sceneStill(still,{scene:s,frame:at},clip){
  const layers=s.layers.filter(l=>Rig.visual(l)&&l.type!=='folder'&&!l.hidden);
  if(!layers.some(l=>Rig.visible(s,l,at)&&Scene.pose(s,l,at).opacity>0)){
    const part=layers.flatMap(l=>Scene.segments(s,l)).sort((a,b)=>a.from-b.from)[0];
    if(part)at=Math.floor((part.from+part.to)/2);
  }
  Art.draw(still,s,at,assets,false,480,{clip});
}
function openScenes(){
  if(dialog.open||drag||recording)return;
  pause();Workspace.history(false);menu.hidden=true;
  const film=Scenes.project(),where=AssetBrowser.location();
  dialog.replaceChildren($('#scenesTemplate').content.cloneNode(true));
  dialog.setAttribute('aria-labelledby','scenesTitle');
  const root=$('.scenesLayout'),grid=$('#sceneGrid'),actions=$('#sceneMenu'),confirm=$('#sceneConfirm');
  renderIcons(root);
  $('#sceneLocation').textContent=[where.workspace,where.episode].filter(Boolean).join(' / ');
  const still=document.createElement('canvas');
  still.width=1280;still.height=720;
  const cards=new Map(),thumbnails=new WeakMap();
  function thumbnail(el,entry,clip){
    // A new cut can put a reactive shot on a different beat. Reuse the
    // other cards, especially when selecting a shot in a long movie.
    const linked=['*','@music'].includes(entry.scene.layers[0]?.audioSource);
    const music=linked&&clip.music?film.soundtrack:null,old=thumbnails.get(el);
    if(old?.music===music&&(!music||old.from===clip.from&&old.end===clip.music.end))return;
    sceneStill(still,entry,clip);
    el.querySelector('canvas').getContext('2d').drawImage(still,0,0,480,270);
    thumbnails.set(el,{music,from:clip.from,end:clip.music?.end});
  }
  function card(entry){
    const el=document.createElement('div');
    el.setAttribute('role','listitem');el.className='sceneCard';
    el.innerHTML='<div class="scenePiece"><button class="sceneSelect" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight">'+
      '<span class="sceneStill"><canvas width="480" height="270"></canvas>'+
      '<span class="editing">'+icon('check',14)+'Editing</span><span class="sceneTime">'+movieTime(entry.scene.length)+'</span></span>'+
      '<span class="sceneName">'+icon('grip',18)+'<strong></strong></span></button>'+
      '<button class="sceneTransition" hidden></button>'+
      '<button class="sceneMore" aria-haspopup="menu" aria-controls="sceneMenu" aria-expanded="false">'+icon('more',18)+'</button></div>';
    if(emptyScene(entry))
      el.querySelector('.sceneStill').insertAdjacentHTML('beforeend','<span class="emptyScene">Empty scene</span>');
    return el;
  }
  function refreshTransitions(){
    const reel=Movie.sequence(film,assets),n=reel.clips.length;
    Soundtrack.overview(reel,refreshTransitions);
    for(const [i,el] of Array.from(grid.children).entries()){
      thumbnail(el,film.scenes[i],reel.clips[i]);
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
    closeActions();
    const list=film.scenes.map((entry,i)=>{
      if(!cards.has(entry))cards.set(entry,card(entry));
      const el=cards.get(entry),select=el.querySelector('.sceneSelect');
      const more=el.querySelector('.sceneMore');
      const name='Scene '+(i+1);
      el.dataset.index=i;
      select.querySelector('strong').textContent=name;
      select.setAttribute('aria-label',name);
      select.setAttribute('aria-current',i===film.active);
      select.title='Open '+name+'. Drag to reorder or press Alt + ← / →.';
      more.title='Actions for '+name;more.setAttribute('aria-label',more.title);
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
    $('#keepScene').onclick=()=>{hide();el.querySelector('.sceneMore').focus()};
    $('#confirmDeleteScene').onclick=()=>{
      hide();cards.delete(film.scenes[index]);
      Scenes.change(m=>Movie.remove(m,index));refreshGrid();
    };
  }
  function move(from,to){
    if(from===to||!film.scenes[to])return;
    Scenes.change(m=>Movie.move(m,from,to));refreshGrid(to);
  }
  // One menu outside the scrollable grid can reach past a card's edges.
  let anchor;
  function closeActions(restore=false){
    if(!anchor)return;
    const button=anchor;anchor=null;
    actions.hidden=true;button.setAttribute('aria-expanded','false');
    if(restore)button.focus({preventScroll:true});
  }
  function placeActions(){
    if(!anchor)return;
    const area=root.getBoundingClientRect(),r=anchor.getBoundingClientRect();
    const w=actions.offsetWidth,h=actions.offsetHeight;
    const above=r.top-area.top-h-5,below=r.bottom-area.top+5;
    const fitsAbove=above>=grid.offsetTop,overflowBelow=below+h>area.height-8;
    const top=fitsAbove||(overflowBelow&&above>=8)?above:below;
    actions.style.left=clamp(r.right-area.left-w,8,area.width-w-8)+'px';
    actions.style.top=clamp(top,8,area.height-h-8)+'px';
  }
  function toggleActions(button,last=false){
    if(anchor===button){closeActions(true);return}
    closeActions();anchor=button;
    anchor.setAttribute('aria-expanded','true');
    actions.setAttribute('aria-label',anchor.title);
    actions.hidden=false;placeActions();
    (last?actions.lastElementChild:actions.firstElementChild).focus({preventScroll:true});
  }
  function outsideActions(e){
    if(anchor&&!actions.contains(e.target)&&!anchor.contains(e.target))closeActions();
  }
  dialog.addEventListener('pointerdown',outsideActions);
  root.addEventListener('focusin',outsideActions);
  grid.onscroll=()=>closeActions(true);
  window.addEventListener('resize',placeActions);
  actions.onkeydown=e=>{
    if(e.key==='Tab')closeActions(true);
    else menuArrows(e);
  };
  actions.onclick=e=>{
    const choice=e.target.closest('button');
    if(!anchor||!choice)return;
    const el=anchor.closest('.sceneCard'),index=+el.dataset.index;
    closeActions(true);
    if(choice.id==='saveScene')saveScene(film,index);
    else if(choice.id==='duplicateScene'){
      Scenes.change(m=>Movie.duplicate(m,index));refreshGrid();
    }else if(choice.id==='deleteScene')askDelete(el);
  };
  $('#newScene').onclick=()=>{Scenes.change(Movie.add);refreshGrid()};
  $('#soundtrack').onclick=()=>Soundtrack.open({done:refreshTransitions});
  $('#closeScenes').onclick=$('#doneScenes').onclick=()=>dialog.close();
  $('#previewMovie').onclick=()=>presentMovie(film);
  root.onkeydown=e=>{
    // A repeated Escape can produce a non-cancelable dialog cancel event.
    if(e.key==='Escape'){escape(e);return}
    const action=projectShortcut(e);
    if(action&&!e.repeat&&!e.isComposing&&!moving&&confirm.hidden){
      closeActions(true);runProjectShortcut(action,root);
    }
  };
  grid.onkeydown=e=>{
    if(e.target.matches('.sceneMore')&&['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();toggleActions(e.target,e.key==='ArrowUp');return;
    }
    if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key)||moving)return;
    e.preventDefault();
    const from=+e.target.closest('.sceneCard').dataset.index;
    move(from,from+(e.key==='ArrowRight'?1:-1));
  };
  let moving,ignoreClick=false;
  function selectCard(el){
    const index=+el.dataset.index;
    if(index!==film.active)Scenes.change(m=>{m.active=index});
    dialog.close();
  }
  grid.onclick=e=>{
    if(ignoreClick&&e.detail)return;
    const el=e.target.closest('.sceneCard');
    if(!el)return;
    const transition=e.target.closest('.sceneTransition'),more=e.target.closest('.sceneMore');
    if(more)toggleActions(more);
    else if(transition)editTransition(film,+el.dataset.index,save=>{
      if(save){if(film.soundtrack)refresh();refreshTransitions()}
      transition.focus();
    });
    else if(e.target.closest('.sceneSelect'))selectCard(el);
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
    if(!apply)ignoreClick=true;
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
    else if(anchor){e.preventDefault();closeActions(true)}
    else if(!confirm.hidden){e.preventDefault();$('#keepScene').click()}
  }
  dialog.addEventListener('cancel',escape);
  dialog.addEventListener('close',function closed(){
    if(root.isConnected&&dialog.open)return;
    dialog.removeEventListener('close',closed);
    finish(false);dialog.removeEventListener('cancel',escape);
    dialog.removeEventListener('pointerdown',outsideActions);
    window.removeEventListener('resize',placeActions);
    if(!root.isConnected||dialog.open)return;
    dialog.removeAttribute('aria-labelledby');dialog.replaceChildren();
  });
  dialog.showModal();refreshGrid();
}
$('#currentScene').onclick=$('#openScenes').onclick=openScenes;
