// Keep the text on both sides of the caret, including a second mention
// later in the sentence. A typed search replaces just its @ and query.
function insertMention(name,box=promptBox,start=box.selectionStart,end=box.selectionEnd){
  const before=box.value.slice(0,start);
  const prefix=before.endsWith('@')?'':/[\p{L}\p{N}_]$/u.test(before)?' @':'@';
  const space=/^[\s.,!?;:…)\]}"'’”]/.test(box.value.slice(end))?'':' ';
  box.focus({preventScroll:true});
  box.setRangeText(prefix+name+space,start,end,'end');
  box.dispatchEvent(new Event('input',{bubbles:true}));
}
const Mentions=(()=>{
  let active;
  const button=$('#mention');
  function close(){
    if(!active)return;
    active.box.removeAttribute('aria-activedescendant');
    active.box.removeAttribute('aria-controls');
    if(menu.classList.contains('mentionList')){
      menu.hidden=true;
      menu.classList.remove('mentionList');
      menu.removeAttribute('role');
      menu.removeAttribute('aria-label');
    }
    active=null;
  }
  function choose(l,box,start,end){
    close();
    if(box===promptBox)selectLayer(l.id);
    insertMention(l.name,box,start,end);
  }
  button.onclick=()=>{
    const start=active?.box===promptBox?active.start:promptBox.selectionStart,end=promptBox.selectionEnd;
    close();
    dropdown(button,trackList().map(l=>[l.name,()=>choose(l,promptBox,start,end)]));
  };
  function highlight(index){
    const options=menu.children;
    options[active.index]?.setAttribute('aria-selected','false');
    active.index=(index+options.length)%options.length;
    const option=options[active.index];
    option.setAttribute('aria-selected','true');
    active.box.setAttribute('aria-activedescendant',option.id);
    option.scrollIntoView({block:'nearest'});
  }
  function search(box,e){
    const end=box.selectionStart;
    if(end!==box.selectionEnd||e.isComposing)return close();
    const before=box.value.slice(0,end);
    if(/(?:^|[^\p{L}\p{N}_@])@$/u.test(before)&&e.inputType!=='insertFromPaste'){
      active={box,start:end-1};
    }
    if(active?.box!==box)return;
    const {start}=active,query=before.slice(start+1).toLowerCase();
    if(before[start]!=='@'||/[@\n]/.test(query)||query.startsWith(' '))return close();
    const matches=trackList().filter(l=>l.name.toLowerCase().includes(query));
    if(!matches.length){
      // A typo should be recoverable with Backspace. Hide the results
      // without losing the start of this search.
      close();
      active={box,start,end};
      return;
    }
    const r=box.getBoundingClientRect();
    // Share the button's list and ordering. Focus stays in the textarea.
    menu.classList.add('mentionList');
    const above=r.top,below=innerHeight-r.bottom;
    menu.style.setProperty('--mention-space',Math.max(above,below)-14+'px');
    dropdown(box,matches.map(l=>[l.name,()=>choose(l,box,start,end)]),{at:{clientX:r.left,clientY:r.top}});
    menu.style.top=(above>=below?r.top-menu.offsetHeight-6:r.bottom+6)+'px';
    menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Mention a layer');
    box.setAttribute('aria-controls','menu');
    active.end=end;
    for(const [i,b] of [...menu.children].entries()){
      b.id='mentionOption'+i;b.tabIndex=-1;
      b.setAttribute('role','option');
      b.onpointermove=()=>{if(active&&active.index!==i)highlight(i)};
    }
    highlight(0);
  }
  function bind(box){
    box.setAttribute('aria-autocomplete','list');
    box.addEventListener('input',e=>search(box,e));
    box.addEventListener('blur',()=>{if(active?.box===box)close()});
    box.addEventListener('selectionchange',()=>{
      if(active?.box===box&&(box.selectionStart!==active.end||box.selectionEnd!==active.end))close();
    });
    box.addEventListener('keydown',e=>{
      if(e.isComposing||active?.box!==box||menu.hidden)return;
      if(!['Escape','ArrowDown','ArrowUp','Enter','Tab'].includes(e.key))return;
      if(e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)return close();
      e.preventDefault();e.stopImmediatePropagation();
      if(e.key==='Escape')close();
      else if(e.key==='ArrowDown'||e.key==='ArrowUp')highlight(active.index+(e.key==='ArrowDown'?1:-1));
      else menu.children[active.index].click();
    },true);
  }
  menu.addEventListener('mousedown',e=>{if(active)e.preventDefault()});
  button.addEventListener('mousedown',e=>{if(active)e.preventDefault()});
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!button.contains(e.target))close()});
  window.addEventListener('resize',close);
  bind(promptBox);
  return {bind,close};
})();
