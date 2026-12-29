const CommandPanel=(()=>{
  const panel=$('#commandPanel'),key='mooncut.quickCommands.v1';
  const {defaults,macros}=CommandTemplates;
  let saved=[],temporary=false,back;
  function read(){
    if(temporary)return;
    try{saved=JSON.parse(localStorage.getItem(key)||'[]').map(CommandTemplates.read)}
    catch{temporary=true}
  }
  function store(){
    if(!temporary)try{localStorage.setItem(key,JSON.stringify(saved))}catch{temporary=true}
  }
  function position(){
    if(panel.hidden)return;
    const r=commandToggle.getBoundingClientRect(),box=$('#chat').getBoundingClientRect();
    const left=Workspace.advanced?box.right-panel.offsetWidth:r.left;
    panel.style.left=clamp(left,8,innerWidth-panel.offsetWidth-8)+'px';
    panel.style.top=clamp(r.top-8-panel.offsetHeight,8,innerHeight-panel.offsetHeight-8)+'px';
  }
  function close(focus=true){
    if(panel.hidden)return;
    Mentions.close();panel.hidden=true;commandToggle.setAttribute('aria-expanded','false');
    panel.replaceChildren();back=null;
    if(focus)commandToggle.focus({preventScroll:true});
  }
  function page(title,body,previous){
    back=previous;
    panel.innerHTML='<div class="commandHead">'+(previous?'<button id="backCommand" aria-label="Back">'+icon('back',16)+'</button>':icon('bolt',17))+
      '<strong id="commandTitle">'+esc(title)+'</strong><button id="closeCommands" aria-label="Close quick commands">'+icon('close',17)+'</button></div>'+
      body+(temporary?'<p class="commandWarning">Browser storage is unavailable. Commands will last for this tab only.</p>':'');
    $('#closeCommands').onclick=()=>close();
    if(back)$('#backCommand').onclick=back;
    panel.scrollTop=0;position();
  }
  function scope(all){
    return '<div class="commandScope" role="group" aria-label="Run on">'+
      '<button aria-pressed="'+!all+'">This scene</button><button aria-pressed="'+all+'">All scenes'+(Scenes.count>1?' ('+Scenes.count+')':'')+'</button></div>';
  }
  function bindScope(update){
    const buttons=[...panel.querySelectorAll('.commandScope button')];
    for(const [i,b] of buttons.entries())b.onclick=()=>{
      for(const other of buttons)other.setAttribute('aria-pressed',String(b===other));
      update(i===1);
    };
  }
  function list(focus=0,removed){
    const commands=[...defaults,...saved];
    page('Quick commands','<div class="commandList">'+commands.map(c=>{
      const iconName=c.fade||(c.polish?'spark':c.all?'scenes':'bolt');
      const detail=c.all?(Scenes.count>1?'All '+Scenes.count+' scenes':'All scenes'):'This scene';
      return '<button class="commandItem">'+icon(iconName,18)+'<span><strong>'+esc(c.name)+'</strong><small>'+
        detail+(c.steps.length>1?' · '+c.steps.length+' steps':'')+'</small></span>'+icon('down',15)+'</button>';
    }).join('')+'</div><div class="commandFoot"><button id="newCommand">'+icon('plus',16)+'New command</button>'+
      (removed?'<button id="undoCommandRemove">Undo removal</button>':'')+'</div>');
    const buttons=[...panel.querySelectorAll('.commandItem')];
    for(const [i,b] of buttons.entries())b.onclick=()=>preview(commands[i]);
    $('#newCommand').onclick=()=>edit();
    if(removed)$('#undoCommandRemove').onclick=()=>{
      saved.splice(removed.index,0,removed.item);store();list(defaults.length+removed.index);
    };
    (removed?$('#undoCommandRemove'):buttons[focus]||buttons[0]).focus({preventScroll:true});
  }
  function preview(command){
    let all=command.all,previewIndex=Scenes.project().active;
    const custom=saved.includes(command);
    const selected=Scene.get(scene,focusLayer);
    const edge=command.fade==='fadeOut'?'out':'in';
    const fade=command.fade&&selected&&Scene.segmentAt(scene,selected,frame)?.[command.fade];
    page(command.name,'<div class="commandBody">'+scope(all)+
      '<div id="commandPreview"></div>'+
      (command.fade?'<label class="commandFade">Fade '+edge+' (frames)<input id="commandFade" type="number" required min="0" max="1800" value="'+(fade?.frames??15)+'"></label>':'')+
      '<p id="commandNote" aria-live="polite"></p></div>'+
      '<div class="commandFoot"><button id="editCommand">'+icon(custom?'pencil':'duplicate',15)+(custom?'Edit':'Make a copy')+
      '</button><button class="accent" id="runCommand"></button></div>',()=>list([...defaults,...saved].indexOf(command)));
    const run=$('#runCommand'),note=$('#commandNote'),display=$('#commandPreview');
    function recipe(){
      if(!command.fade)return command;
      const duration=$('#commandFade');
      if(!duration.validity.valid)throw Error('Choose a duration from 0 to 1800 frames.');
      const text=+duration.value?command.steps[0]+' over '+Number(duration.value)+' frames':'Remove the fade-'+edge+' from %segment%';
      return {...command,steps:[text]};
    }
    function update(value){
      all=value;
      let prepared,error;
      try{prepared=CommandRunner.prepare(recipe(),all)}catch(e){error=e.message}
      const count=all?Scenes.count:1;
      const steps=prepared?.jobs.find(j=>j.index===prepared.active).preview||command.steps;
      display.replaceChildren();
      const lines=steps.map(()=>document.createElement('p'));
      function show(directions){directions.forEach((text,i)=>lines[i].textContent=text)}
      // Only add a scene selector when the macro expansion actually varies.
      if(all&&prepared?.jobs.some(job=>job.preview.some((text,i)=>text!==steps[i]))){
        const label=document.createElement('label'),select=document.createElement('select');
        label.textContent='Preview';select.id='commandPreviewScene';
        for(const {index} of prepared.jobs)select.add(new Option('Scene '+(index+1),index));
        select.value=String(previewIndex);
        select.onchange=()=>{
          previewIndex=select.selectedIndex;
          show(prepared.jobs[previewIndex].preview);position();
        };
        label.append(select);display.append(label);
        show(prepared.jobs[previewIndex].preview);
      }else show(steps);
      display.append(...lines);
      const needsDirector=command.polish&&mode==='quick';
      const calls=mode==='quick'?count*steps.length:prepared?.requests;
      note.className=error?'commandWarning':'';
      note.textContent=error||(command.fade?'On device · Set to 0 to remove the fade-'+edge+'.':needsDirector?'Choose an AI director for this command.':
        (!calls?'On device':$('#engine span').textContent+' · '+calls+(mode==='quick'?(calls===1?' edit':' edits'):(calls===1?' request':' requests')))+
        (all&&Region.selected(duration)?' · Ignores the marked region':''));
      run.disabled=!!error;
      run.textContent=needsDirector?'Choose director':all&&count>1?'Run on '+count+' scenes':'Run command';
      run.onclick=()=>{
        if(needsDirector){close();modelSettings();return}
        // Resolve against the live selection again just before execution.
        try{
          const current=CommandRunner.prepare(recipe(),all);
          close();CommandRunner.start(current);
        }catch{update(all)}
      };
      position();
    }
    $('#editCommand').onclick=()=>{
      try{edit(command,{...recipe(),all})}
      catch{update(all)}
    };
    if(command.fade)$('#commandFade').oninput=()=>update(all);
    bindScope(update);update(all);
    (run.disabled?$('#backCommand'):run).focus({preventScroll:true});
  }
  function edit(command,draft=command){
    const original=saved.indexOf(command),custom=original>=0;
    let all=draft?.all||false,active;
    page(custom?'Edit command':'New command','<div class="commandBody">'+
      '<label for="commandName">Name</label><input id="commandName" type="text" maxlength="60" autocomplete="off" placeholder="e.g. Slow reveal">'+
      scope(all)+'<div id="commandSteps"></div><div id="commandMacros"></div>'+
      '<button id="addCommandStep">'+icon('plus',15)+'Add step</button><p class="commandWarning" id="commandError" role="alert"></p></div>'+
      '<div class="commandFoot">'+(custom?'<button class="danger" id="removeCommand">'+icon('trash',15)+'Delete</button>':'<button id="cancelCommand">Cancel</button>')+
      '<button id="saveCommand" class="accent">Save command</button></div>',()=>command?preview(command):list());
    bindScope(value=>all=value);
    const name=$('#commandName'),steps=$('#commandSteps'),macroBar=$('#commandMacros'),error=$('#commandError');
    name.value=command?(custom?command.name:(command.name+' copy').slice(0,60)):'';
    function number(){
      const multiple=steps.children.length>1;
      for(const [i,row] of [...steps.children].entries()){
        const label=row.querySelector('label'),box=row.querySelector('textarea');
        label.textContent=multiple?'Step '+(i+1):'Direction';
        label.htmlFor=box.id='commandStep'+i;
        const remove=row.querySelector('button');
        remove.hidden=!multiple;remove.setAttribute('aria-label','Remove step '+(i+1));
      }
      position();
    }
    function add(text){
      const row=document.createElement('div');
      row.innerHTML='<label></label><button>'+icon('close',14)+'</button><textarea rows="2" maxlength="100000" placeholder="Fade in the segment %segment%"></textarea>';
      const box=row.querySelector('textarea');box.value=text;Mentions.bind(box);
      box.onfocus=()=>active=box;
      row.querySelector('button').onclick=()=>{
        row.remove();number();
        if(box===active)active=steps.querySelector('textarea');
        active.focus();
      };
      steps.append(row);number();
      return box;
    }
    for(const step of draft?.steps||[promptBox.value.trim()])add(step);
    active=steps.querySelector('textarea');
    for(const [key,title] of Object.entries(macros)){
      const b=document.createElement('button'),token='%'+key+'%';
      b.textContent=token;b.title=title;
      b.onclick=()=>{
        const {value,selectionStart:a,selectionEnd:z}=active;
        const text=(a&&!/\s$/.test(value.slice(0,a))?' ':'')+token+(/^[\p{L}\p{N}]/u.test(value.slice(z))?' ':'');
        active.focus();active.setRangeText(text,a,z,'end');
      };
      macroBar.append(b);
    }
    $('#addCommandStep').onclick=()=>add('').focus();
    if(custom)$('#removeCommand').onclick=()=>{
      saved.splice(original,1);store();list(0,{item:command,index:original});
    };
    else $('#cancelCommand').onclick=back;
    $('#saveCommand').onclick=()=>{
      try{
        const next=CommandTemplates.read({name:name.value,all,steps:[...steps.querySelectorAll('textarea')].map(el=>el.value)});
        if([...defaults,...saved].some(c=>(!custom||c!==command)&&c.name.toLowerCase()===next.name.toLowerCase()))
          throw Error('That name is already in use. Choose another.');
        if(custom)saved[original]=next;else saved.unshift(next);
        store();preview(next);
      }catch(e){error.textContent=e.message;position();error.scrollIntoView({block:'nearest'})}
    };
    position();name.focus({preventScroll:true});name.select();
  }
  commandToggle.onclick=()=>{
    if(!panel.hidden){close();return}
    if(busy||dialog.open||recording||drag)return;
    pause();menu.hidden=true;Workspace.history(false);read();
    panel.hidden=false;commandToggle.setAttribute('aria-expanded','true');list();
  };
  panel.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();if(back)back();else close()}
    if(e.target.matches('.commandItem,#newCommand')&&['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
      const items=[...panel.querySelectorAll('.commandItem,#newCommand')],i=items.indexOf(e.target);
      e.preventDefault();
      items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
    }
  };
  document.addEventListener('pointerdown',e=>{
    if(!panel.contains(e.target)&&!commandToggle.contains(e.target)&&!menu.contains(e.target))close(false);
  });
  document.addEventListener('focusin',e=>{
    if(!panel.contains(e.target)&&e.target!==commandToggle&&!menu.contains(e.target))close(false);
  });
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position);
})();
