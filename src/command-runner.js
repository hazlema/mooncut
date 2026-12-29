// A run never navigates the editor through the movie. Resolve targets up
// front, work on copies in movie order, then publish one undoable edit.
const CommandRunner=(()=>{
  function prepare(command,all){
    const movie=Scenes.project(),active=movie.active;
    const originals=movie.scenes.map(entry=>({entry,scene:entry.scene}));
    const selectedLayer=Scene.get(scene,focusLayer);
    const selection=command.steps.some(CommandTemplates.usesSelection);
    const jobs=[];
    let requests=0;
    for(const [index,{entry,scene:project}] of originals.entries()){
      if(!all&&index!==active)continue;
      try{
        if(selection&&picked.size>1)throw Error('Select just one layer first.');
        if(all&&command.steps.some(s=>/%region%/i.test(s)))throw Error('A marked region belongs to one scene. Choose This scene.');
        const selected=all?(selection?CommandTemplates.target(project,selectedLayer):null):focusLayer;
        const job={entry,index,project,selected,at:entry.frame,region:all?undefined:Region.selected(project.length)};
        // Check every shot before the first request. A missing target should
        // not leave the artist waiting for earlier scenes to finish.
        job.preview=command.steps.map(text=>{
          const {direction,part}=CommandTemplates.expand(text,job);
          const fade=part&&CommandTemplates.fade(text,selected,job.at);
          if(fade){
            const layer=Scene.get(project,selected);
            if(layer.type==='background')throw Error('Choose a drawing or sound segment to fade.');
            if(Rig.locked(project,layer))throw Error('Unlock “'+layer.name+'” first.');
            if(part.from===part.to&&fade.edits[0].segment.frames)throw Error('Use a segment at least two frames long.');
          }else if(!Commands.timing(direction)?.only)requests++;
          return direction;
        });
        jobs.push(job);
      }catch(e){throw Error((all?'Scene '+(index+1)+' · ':'')+e.message)}
    }
    return {movie,active,originals,jobs,command,all,requests,soundtrack:movie.soundtrack};
  }
  function checkMovie({movie,active,originals,soundtrack}){
    if(Scenes.project()!==movie||movie.active!==active||movie.soundtrack!==soundtrack||
       movie.scenes.length!==originals.length||drag||recording||originals.some(({entry,scene},i)=>
         entry!==movie.scenes[i]||entry.scene!==scene))throw Error('The movie changed. Run the command again on the new version.');
  }
  function checkPolish(base,next){
    if(base.length!==next.length||base.layers.length!==next.layers.length||base.layers.some(l=>{
      const after=Scene.get(next,l.id);
      return !after||l.type!==after.type||l.type==='audio'&&(!same(l,after)||
        !same(Scene.segments(base,l),Scene.segments(next,after)))||l.from!==after.from||l.to!==after.to||
        !same(l.trim,after.trim)||!same(l.follow,after.follow)||!same(l.segments,after.segments);
    }))throw Error('The director changed layers, cuts or sound timing. Try again to keep the original edit.');
  }
  async function execute(run,engine,controller,progress){
    const {command,all,jobs,movie}=run,{signal}=controller;
    const staged=movie.scenes.map(({scene})=>({scene}));
    const changes=[],notes=[];
    let completed=0;
    for(const job of jobs){
      const {entry,index,selected}=job;
      const messages=all?[]:conversation.slice(-6);
      for(const [step,template] of command.steps.entries()){
        signal.throwIfAborted();checkMovie(run);
        const {direction,part}=CommandTemplates.expand(template,job);
        const show=status=>progress({index,step,completed,status,direction});
        show('');
        const fade=part&&CommandTemplates.fade(template,selected,job.at);
        const base=job.project,timing=fade?undefined:Commands.timing(direction);
        const {project,at}=Commands.prepare(base,job.at,timing?.length,selected);
        let plan,request;
        if(fade)plan=fade;
        else if(timing?.only)plan={edits:[],length:timing.length};
        else if(engine==='quick'){
          plan=quickPlan(direction,base,selected,at,timing,template);
          if(!plan.edits.length)throw Error(plan.help||'Quick edits could not match this direction.');
        }else{
          staged[index].scene=project;
          const clip=movie.soundtrack?Movie.sequence({...movie,scenes:staged},assets).clips[index]:undefined;
          const region=part?segmentRegion(Scene.segmentAt(project,Scene.get(project,selected),at)||part):all?undefined:Region.selected(project.length);
          request=snapshot(direction,project,at,timing?.length,{selected,region,clip,conversation:messages});
          plan=await requestPlan(request,controller,show,engine);
          signal.throwIfAborted();checkMovie(run);
        }
        const targets=command.polish?[]:macroTargets(template,project,selected);
        // A director can ask for clarification after seeing a retimed
        // preview. Never publish the preview itself as an accepted edit.
        const {next,message}=needsClarification(plan,request)?{next:base}:
          planResult(plan,base,direction,request,project,job.at,targets);
        if(command.polish)checkPolish(base,next);
        const note=typeof plan.help==='string'?plan.help.slice(0,500):'';
        messages.push({role:'user',text:direction},{role:'assistant',text:note||message||'No changes.'});
        if(note)notes.push((all?'Scene '+(index+1)+' · ':'')+note);
        job.at=Commands.retimeFrame(base,job.at,next.length,selected);
        job.project=staged[index].scene=next;
        if(!all)job.region=Region.selected(next.length);
        completed++;
      }
      if(!same(entry.scene,job.project))changes.push({entry,next:job.project,at:job.at});
      if(!all)run.messages=messages.slice(-command.steps.length*2);
    }
    signal.throwIfAborted();checkMovie(run);
    const batch=Scenes.commitBatch(changes);
    if(!all)conversation.push(...run.messages);
    const count=changes.length;
    const summary=count?'Updated '+count+(count===1?' scene.':' scenes.'):'No scenes changed.';
    bubble('user',all?command.name+' · All scenes':run.messages.filter(m=>m.role==='user').map(m=>m.text).join('\n'));
    const b=bubble('agent',[summary,...notes].join('\n'));
    if(batch)action(b,all?'Undo batch':'Undo',()=>{
      if(undoStack.at(-1)?.batch===batch)$('#undo').click();
      else toast('Undo newer edits first.');
    });
    scrollChat();Workspace.report(summary);
    return summary;
  }
  async function start(run){
    if(busy||dialog.open||recording||drag)return;
    const {command,jobs}=run,engine=command.fade?'quick':mode,controller=new AbortController();
    const total=command.steps.length*jobs.length;
    let current='',stopped=false;
    const cancel=()=>{stopped=true;controller.abort()};
    busy=true;promptBox.oninput();Workspace.history(false);
    popup(command.name,'<div id="commandProgress" role="status"><strong></strong><progress></progress><p></p></div>',
      [['Cancel',cancel,'outline']]);
    const meter=$('#commandProgress progress'),label=$('#commandProgress strong'),info=$('#commandProgress p');
    meter.max=total;
    const close=()=>{if(!dialog.open)cancel()};
    dialog.addEventListener('close',close);
    dialog.querySelector('.top button').onclick=cancel;
    const escape=e=>{e.preventDefault();cancel()};
    dialog.addEventListener('cancel',escape);
    try{
      const summary=await execute(run,engine,controller,({index,step,completed,status,direction})=>{
        current='Scene '+(index+1)+(run.all?' of '+jobs.length:'')+
          (command.steps.length>1?' · Step '+(step+1)+' of '+command.steps.length:'');
        label.textContent=current;meter.value=completed;
        info.textContent=status||(engine==='quick'?'Quick edits':$('#engine span').textContent)+' · '+direction;
        Workspace.planning(current,cancel);
      });
      dialog.close();toast(summary);
    }catch(e){
      if(stopped){
        dialog.close();toast('Cancelled. No changes applied.');
      }else{
        const why=e instanceof SyntaxError?'The response was not a valid edit.':e.message;
        popup('Command stopped','<p class="danger">'+esc([current,why].filter(Boolean).join(' · '))+'</p><p>No changes were applied.</p>',
          [['Close',()=>dialog.close()]]);
      }
    }finally{
      dialog.removeEventListener('close',close);
      dialog.removeEventListener('cancel',escape);
      busy=false;Workspace.planning();promptBox.oninput();
    }
  }
  return {prepare,start};
})();
