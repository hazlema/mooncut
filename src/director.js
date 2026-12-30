let modelName='',mode='quick',busy=false,conversation=[],nativeState='unavailable',codexStatus='';
const needsCodexSetup=()=>!!codexStatus&&codexStatus!=='ready';
let editLimit=RequestTime.defaultMs;
const promptBox=$('#chat textarea'),commandToggle=$('#quickCommands');
const modelIO={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
function bubble(role,text) {
  const div=document.createElement('div');div.className=role;
  if(role==='user')div.textContent=text;
  else div.innerHTML='<div class="agent-name"><i>'+icon('spark',17)+'</i>Mooncut</div><p>'+esc(text)+'</p>';
  $('#messages').append(div);scrollChat();
  return div;
}
function scrollChat() {$('#messages').scrollTop=$('#messages').scrollHeight}
function action(parent,label,fn,kind='replay'){
  const b=document.createElement('button');b.textContent=label;b.className=kind;b.onclick=fn;
  parent.append(b);return b;
}
function suggestions(){
  const box=$('#ideas');box.replaceChildren();
  const l=Scene.get(scene,focusLayer);
  Workspace.context();
  addSuggestions(box,l);
  box.append(commandToggle);
  if(Workspace.advanced&&l&&(l.type!=='background'||Scene.isShader(l))&&picked.size<=1){
    const label=removalLabel(l),folder=l.type==='folder';
    const remove=action(box,label,()=>removeLayer(l.id),folder?'':'danger');
    remove.id='deleteLayer';
    remove.disabled=!!Rig.locked(scene,l);
    remove.title=label+' (Shift + Delete)';
    if(!folder)remove.insertAdjacentHTML('afterbegin',icon('trash',15));
  }
}
function addSuggestions(box,l){
  if(l) {
    const count=Scene.members(scene,l).length;
    const b=action(box,l.name+(count>1?' · '+count:'')+' ×',()=>selectLayer(null),'selection');
    const lock=Rig.ancestors(scene,l).findLast(p=>p.locked)||Rig.locked(scene,l);
    if(lock){
      b.title='Locked · Clear selection';
      action(box,'Unlock '+(lock!==l?lock.name:''),()=>toggleLayerLock(lock.id),'');
      return;
    }
    b.title=l.pin?'Alt-drag to turn this pinned part. Shift-drag to pose two joints.':
      count>1?'Drag '+(l.group||Rig.root(scene,l).name)+' together. Alt-drag a part or Shift-drag a hinged limb to pose it.':'Clear selection';
    const actor=l.speech?Scene.get(scene,l.speech.actor):Scene.speech.actor(scene,l);
    if(actor&&picked.size<=1){
      const talk=action(box,l.speech?'Edit line':'Talk',()=>Talk.open(actor,l.speech?l:undefined),'');
      talk.id='talk';talk.insertAdjacentHTML('afterbegin',icon('talk',15));
      talk.title='Dialogue and camera zoom for '+actor.name;
      talk.setAttribute('aria-haspopup','dialog');
    }else if(l.svg&&picked.size<=1){
      const setup=Talk.suggestSetup(l);
      if(setup){
        const b=action(box,'Set up actor',setup,'');
        b.id='setupActor';b.setAttribute('aria-haspopup','dialog');
      }
    }
    action(box,Scene.isShader(l)?'Edit background':'Edit',()=>inspector(l.id),'');
    if(Scene.isShader(l)){
      action(box,'Backgrounds…',()=>AssetBrowser.backgrounds(),'');
      return;
    }
    if(Rig.visual(l)&&picked.size<=1){
      const arrange=action(box,'Arrange',e=>arrangeMenu(e.currentTarget),'');
      arrange.id='arrange';arrange.title='Fill the canvas or change layer order. You can also right-click the artwork.';
      arrange.setAttribute('aria-controls','menu');
      arrange.insertAdjacentHTML('afterbegin',icon('layers',15));
    }
    if(l.type==='folder'||l.parent||l.reaction){
      action(box,'Rig',()=>rigDialog(l.id),'');
      action(box,'React',()=>reactionDialog(l.id),'');
    }
    if(l.type==='folder')return;
    if(l.type!=='audio')action(box,'Color',()=>{
      const body='<p>Choose a color for '+esc(l.name)+'.</p><div class="palette"></div>';
      popup('Layer color',body,[['Original',()=>{perform([{id:l.id,set:{color:null}}]);dialog.close()}],['Done',()=>dialog.close()]]);
      for(const name of ['blue','teal','green','gold','orange','red','pink','purple','white','black']){
        const color=Commands.color(name),b=action($('.palette'),'',()=>{perform([{id:l.id,set:{color}}]);dialog.close()},'');
        b.style.background=color;b.title=name;
      }
    },'');
    else action(box,l.hidden?'Unmute':'Mute',()=>perform([{id:l.id,set:{hidden:!l.hidden}}]),'');
  } else if(Workspace.advanced){
    action(box,'Add title',()=>addLayer('text'),'');
    action(box,'Add shape',()=>$('#add').click(),'');
    action(box,'Slideshow',()=>$('#photos').click(),'');
  } else if(!modelName&&needsCodexSetup()&&$('#app').classList.contains('empty')){
    action(box,'Set up Codex',modelSettings,'');
  }
}
function intro(){
  $('#messages').replaceChildren();conversation=[];selectLayer(null);
  const simple=scene.layers.length===1&&scene.layers[0].type==='background'&&!Scene.isShader(scene.layers[0]);
  const b=bubble('agent',simple?'What would you like to make? Drop in a picture, add a title, or start with a shape.':'Click any object or use its name to direct it. Each edit can be undone.');
  const group=document.createElement('div');group.className='try';b.append(group);
  if(simple){
    for(const line of ['Add a gold star','Add title Hello there','Make the background navy'])
      action(group,line,()=>ask(line),'prompt-example');
  } else {
    const candidates=scene.layers.filter(l=>l.type!=='audio'&&l.type!=='background'&&!l.hidden);
    const primary=candidates.find(l=>l.from>0&&l.from<=frame&&!l.follow)||candidates[0];
    const other=candidates.find(l=>l!==primary&&l.keys&&Object.keys(l.keys).length&&!l.follow&&l.type==='art')||candidates.find(l=>l!==primary);
    const actors=candidates.filter(l=>l.baseType&&!l.parent);
    const examples=actors.length ? ['Float the '+actors[0].name,'Add title Hello there'] : [primary&&'Make the '+primary.name+' blue',other&&'Float the '+other.name,'Add title Hello there'];
    for(const line of examples.filter(Boolean))action(group,line,()=>ask(line),'prompt-example');
    const replay=action(b,'Replay video',()=>play(0));replay.insertAdjacentHTML('afterbegin',icon('replay',14));
  }
  if(scene.layers.some(l=>l.type==='art')&&!scene.layers.some(l=>l.baseType)){
    const tip=document.createElement('div');tip.className='tip';
    tip.innerHTML='<strong>Use your own pictures</strong><p>Pick a few photos for a timed slideshow, or build a video from scratch.</p>';
    action(tip,'Choose photos',()=>$('#photos').click(),'outline');action(tip,'Start blank',()=>fresh(Scene.blank()),'');
    $('#messages').append(tip);
  }
  $('#messages').scrollTop=0;
}
function snapshot(direction,project=scene,at=frame,requestedLength,shot){
  const layers=project.layers.map(l=>{
    const {asset,source,svg,segmentAnchor,mount,speech,voice,lips,lipStyle,...rest}=l;
    // The director can time gestures to a line without its script, cast or
    // frame-by-frame mouth data. The default track name quotes the script.
    if(speech){
      rest.speaker=speech.actor;
      rest.name=CommandTemplates.label(project,l);
    }
    if(Scene.isShader(l)){
      rest.shader=true;
      if(ShaderSpec.inspect(files.get(asset)).toy)rest.shadertoy=true;
    }
    // The director can't hear the recording. Give it the frames where it hits.
    if(l.type==='audio')rest.beats=Beats.frames(project,l,soundBuffer(l));
    const lock=Rig.locked(project,l);
    if(lock)rest.locked=true;
    if(Rig.visual(l)){
      const {x,y,scale,rotation}=Scene.pose(project,l,at);
      rest.world={x,y,scale,rotation,visible:Rig.visible(project,l,at)};
      if(!l.parent&&(l.svg||l.type==='image')){
        const box=Workspace.bounds(project,l,at);
        if(box)rest.world.bounds=Object.fromEntries(Object.entries(box).map(([k,v])=>[k,+v.toFixed(2)]));
      }
      if(l.type==='folder')rest.span=Scene.segments(project,l);
      if(l.reaction)rest.reactionFrame=Rig.start(project,l.reaction);
    }
    if(l.segments)rest.segments=Scene.segments(project,l);
    const available=lock?[]:Scene.fields(l).filter(k=>!(rest.shadertoy&&k==='accent')&&(!l.pin||!['x','y','pivot'].includes(k)));
    return {...rest,available,animated:lock||l.type==='audio'?{}:Rig.controls(l)};
  });
  const id=shot?shot.selected:focusLayer;
  const selected=Scene.get(project,id);
  const selectedSegment=selected&&Scene.segmentAt(project,selected,at);
  const region=shot?shot.region:Region.selected(project.length);
  const soundtrackBeats=Beats.soundtrack(shot?shot.clip:Scenes.timing(project));
  const allowRetime=!shot&&!region&&!requestedLength&&!layers.some(l=>l.locked)&&Commands.wholeVideo(direction);
  return {direction,frame:at,region,selected:id,selectedSegment,staged:shot?false:Workspace.staged,allowRetime,requestedLength,
    scene:{name:shot?project.name:Scenes.name,length:project.length,layers,...(soundtrackBeats?{soundtrackBeats}:{})},
    conversation:(shot?shot.conversation:conversation).slice(-6)};
}
function parse(text){
  const result=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
  if(!Array.isArray(result?.edits))throw Error('No valid edits were returned.');
  return result;
}
async function agentPlan(request,thinking){
  const controller=new AbortController(),cancel=()=>controller.abort();
  const chatTime=document.createElement('span'),canvasTime=$('#planElapsed'),start=Date.now();
  chatTime.setAttribute('aria-hidden','true');
  chatTime.className='planElapsed';
  action(thinking,'Cancel',cancel,'').append(' ',chatTime);
  function status(text,detail=''){
    if(controller.signal.aborted)return;
    thinking.querySelector('p').textContent=text+detail;
    Workspace.planning(text,cancel);scrollChat();
  }
  // One clock across model startup, planning and switches between views.
  const tick=()=>{canvasTime.textContent=chatTime.textContent=RequestTime.elapsed(start)};
  tick();
  const ticker=setInterval(tick,1000);
  try{
    if(mode==='server')status(modelName+' is planning the edit…',' Allow up to '+RequestTime.duration(editLimit)+'.');
    const plan=await requestPlan(request,controller,status);
    controller.signal.throwIfAborted();
    return plan;
  }catch(error){
    if(controller.signal.aborted&&controller.signal.reason!=='timeout')throw Error('Edit cancelled.');
    throw error;
  }finally{clearInterval(ticker);canvasTime.textContent=''}
}
// Both the composer and batches use the same transport, timeout and parser.
async function requestPlan(request,controller,status,engine=mode){
  const {signal}=controller;
  if(engine==='server'){
    const name=modelName;
    const timer=setTimeout(()=>controller.abort('timeout'),editLimit+RequestTime.graceMs);
    try{
      const res=await fetch('direct',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(request),signal:controller.signal});
      if(!res.ok){
        const issue=await res.json().catch(()=>({}));
        throw Error(issue.error||name+' didn’t return an edit.');
      }
      return parse(await res.text());
    }catch(err){
      if(controller.signal.aborted)throw Error(controller.signal.reason==='timeout'?RequestTime.editTimeout(name,editLimit):'Edit cancelled.');
      if(err instanceof TypeError)throw Error('Couldn’t reach the Mooncut server. Check that it is still running.');
      throw err;
    }finally{clearTimeout(timer)}
  }
  status('Starting Browser AI…');
  const session=await LanguageModel.create({...modelIO,signal,monitor(m){
    m.addEventListener('downloadprogress',e=>status('Loading browser model · '+Math.round(e.loaded*100)+'%'));
  }});
  try{
    signal.throwIfAborted();
    status('Planning the edit…');
    return parse(await session.prompt(contract+'\n'+JSON.stringify(request),{signal}));
  }finally{session.destroy()}
}
function summarize(a,b,ops){
  const changes=[];
  for(const id of new Set(ops.map(o=>o.id))){
    const l=Scene.get(b,id),prev=Scene.get(a,id);
    if(!l){if(prev)changes.push('Removed '+prev.name+'.');continue}
    if(!prev){changes.push('Added '+l.name+'.');continue}
    const values=[];
    const pieces=ops.filter(op=>op.id===id&&op.segment);
    for(const {segment:{action,frame,to,volume,frames}} of pieces){
      values.push({cut:'cut at frame '+frame,move:'moved segment to frame '+to,
        fadeIn:frames?'added a fade-in to the segment at frame '+frame:'removed the clip fade-in',
        fadeOut:frames?'added a fade-out to the segment at frame '+frame:'removed the clip fade-out',
        volume:'segment at frame '+frame+' to '+Math.round(volume*100)+'% volume',
        delete:'deleted segment at frame '+frame,restore:'restored clip'}[action]);
    }
    for(const k of Scene.fields(l))if(!same(l[k],prev[k])){
      if(pieces.length&&['from','to','follow'].includes(k))continue;
      const v=l[k];
      if(k==='hidden')values.push(v?'hidden':'visible');
      else if(k==='follow')values.push(v?'linked timing':'independent timing');
      else if(k==='color')values.push(v?'color '+v:'original color');
      else values.push(k+' '+(typeof v==='number'?Math.round(v*100)/100:v));
    }
    if(l.parent!==prev.parent)values.push(l.parent?'attached to '+Scene.get(b,l.parent).name:'detached');
    if(!same(l.reaction,prev.reaction)){
      const t=l.reaction&&Rig.start(b,l.reaction);
      values.push(!l.reaction?'reaction removed':t==null?'waiting for event':'reaction at frame '+t);
    }
    if(!same(l.keys,prev.keys))values.push('updated animation');
    if(b.layers.indexOf(l)!==a.layers.indexOf(prev))values.push('changed stacking order');
    if(values.length)changes.push(CommandTemplates.label(b,l)+' · '+values.join(', '));
  }
  return changes.length>5?'Updated '+changes.length+' layers. Select any object to fine-tune it.':changes.join('\n');
}
function needsClarification(plan,request){
  return !plan.edits.length&&(plan.length===undefined||!!request&&typeof plan.help==='string'&&!!plan.help.trim());
}
function planResult(plan,base,request,working,at){
  // The duration and all edits are one transaction. Never commit the working
  // copy used for planning on a failed, stale or cancelled request.
  if(plan.length!==undefined&&plan.length!==working.length){
    if(request&&!request.allowRetime)throw Error('The director returned a different video length. Try specifying the total duration.');
    working=Commands.prepare(base,at,plan.length).project;
  }
  const next=request?Commands.applyModel(working,plan.edits):Scene.apply(working,plan.edits);
  const lengthChanged=base.length!==next.length;
  const timing=lengthChanged?'Video length changed to '+ +(next.length/fps).toFixed(2)+' seconds.':'';
  const message=[timing,summarize(working,next,plan.edits)].filter(Boolean).join('\n');
  return {next,timing,message};
}
function applyPlan(plan,base,text,request=null,working=base) {
  if(base!==scene||recording||drag){
    if(busy&&!promptBox.value){promptBox.value=text;promptBox.oninput()}
    bubble('agent','The scene changed. Send the direction again to use this version.');Workspace.history(true);return
  }
  const note=typeof plan.help==='string'?plan.help.slice(0,500):'';
  if(needsClarification(plan,request)) {
    // Keep a clarification and its original request together for the next turn.
    if(note&&busy)conversation.push({role:'user',text},{role:'assistant',text:note});
    const b=bubble('agent',note||'Nothing changed. Which layer and property should I edit?');
    if(plan.needsDirector){
      if(!promptBox.value)promptBox.value=text;
      action(b,'Choose a director',modelSettings);
      action(b,'Use another chat',handoff);
      if(Workspace.hasExample())action(b,'Open finished example',openFireside);
    }
    for(const id of plan.choices||[]){
      const l=Scene.get(scene,id);if(!l)continue;
      action(b,l.name,()=>{
        if(scene!==base){toast('The scene changed. Select the layer again.');return}
        selectLayer(id);
        if(!Commands.match(scene,text).ids.length){
          const retry=Commands.plan(/\b(it|this|that|its)\b/i.test(text)?text:text+' @'+l.name,scene,id,frame);
          if(retry.edits.length){
            try{applyPlan(retry,scene,text)}catch(e){bubble('agent','Nothing changed. '+e.message)}
            return;
          }
        }
        insertMention(l.name);
      });
    }
    Workspace.history(true);scrollChat();return;
  }
  const {next,timing,message}=planResult(plan,base,request,working,frame);
  if(same(base,next)){bubble('agent','Those settings are already in place.');Workspace.history(true);return}
  const changed=plan.edits.map(op=>Scene.get(next,op.id)).filter(Boolean);
  const target=changed.find(l=>!l.hidden&&l.type!=='audio'&&l.type!=='background')||changed[0];
  // Offer a useful preview without moving the user's playhead on commit.
  const atFrame=Commands.retimeFrame(base,frame,next.length,focusLayer);
  let preview=atFrame;
  const parts=target&&!target.hidden?Scene.segments(next,target):[];
  if(parts.length){
    const edits=plan.edits.filter(op=>op.id===target.id);
    const points=edits.flatMap(op=>Object.values(op.keys||{})).filter(Array.isArray).flat()
      .map(pt=>Scene.timelineFrame(next,target,pt[0])).filter(t=>t!=null);
    const moved=edits.findLast(op=>op.segment?.action==='move');
    const at=moved?.segment.to??atFrame;
    const part=Scene.segmentAt(next,target,at)??parts[0];
    if(moved||!Scene.segmentAt(next,target,atFrame)||Scene.pose(next,target,atFrame).opacity<.25)
      preview=Math.round((part.from+part.to)/2);
    if(points.length){
      const mid=Math.round((Math.min(...points)+Math.max(...points))/2);
      preview=Scene.segmentAt(next,target,mid)?mid:Scene.clamp(points[0],parts[0].from,parts.at(-1).to);
    }
  }
  if(target?.reaction&&plan.edits.some(op=>op.id===target.id&&op.reaction)){
    const t=Rig.start(next,target.reaction);
    if(t!=null)preview=clamp(t+Math.round(Rig.end(target.reaction)/3),0,next.length-1);
  }
  const whole=request&&(request.requestedLength||Commands.wholeVideo(text)||Commands.allAssets(text));
  const animate=request&&plan.edits.some(op=>op.keys||op.reaction||op.set?.motion||op.segment);
  commit(next,atFrame);
  if(target)selectLayer(whole&&!Workspace.advanced?null:target.id);
  Workspace.report(note||timing||message||'Updated the scene.');
  conversation.push({role:'user',text},{role:'assistant',text:message});
  const b=bubble('agent',[message||'Updated the scene.',note].filter(Boolean).join('\n'));
  if(target?.color&&target.color!==Scene.get(base,target.id)?.color){
    const dot=document.createElement('i');dot.className='sample';dot.style.background=target.color;
    b.querySelector('p').prepend(dot);
  }
  if(preview!==frame)action(b,'Show frame '+preview,()=>seek(preview));
  const replay=action(b,'Replay',()=>play(0));replay.insertAdjacentHTML('afterbegin',icon('play',14));
  action(b,'Undo',()=>{if(scene===next)$('#undo').click();else toast('Use the toolbar to undo more recent edits first.')},'');
  scrollChat();
  if(animate&&!Workspace.advanced&&!dialog.open&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)play(0);
}
function quickPlan(text,base,selected,at,timing,template=text){
  // A macro identifies one exact layer, even with duplicate display names.
  if(/%layer%/i.test(template)&&!/^\s*(?:please )?(?:add|create|write|put)\b/i.test(text)){
    const l=Scene.get(base,selected);
    if(l)text=text.replaceAll('@'+CommandTemplates.label(base,l),'it');
  }
  if(timing||Commands.allAssets(text)||Commands.wholeVideo(text)&&/\b(create|make|generate|animate)\b/i.test(text))
    return {edits:[],needsDirector:true,help:'Quick edits can change individual layers and video length. For a full scene, choose an AI director or copy this direction to another chat. Your draft is still here.'};
  return Commands.plan(text,base,selected,at);
}
function promptDirection(template){
  return CommandTemplates.expand(template,{project:scene,index:Scenes.project().active,at:frame,
    selected:focusLayer,region:Region.selected(duration)});
}
function segmentRegion({from,to}){
  return {from,to,frameCount:to-from+1};
}
function chatRequest(direction,project,at,length,part){
  const request=snapshot(direction,project,at,length);
  if(part){request.region=segmentRegion(request.selectedSegment||part);request.allowRetime=false}
  return request;
}
async function ask(text){
  if(!text||busy||recording)return;
  const template=text;
  const pasted=/^(?:\{|```)/.test(text);
  let part;
  if(!pasted&&/%[a-z][a-z0-9_]*%/i.test(text)){
    try{({direction:text,part}=promptDirection(text))}
    catch(e){toast(e.message);return}
  }
  pause();Workspace.history(false);promptBox.value='';promptBox.oninput();
  const message=pasted?'Apply edit from another chat':text;
  bubble('user',message);
  if(/^(undo|redo)( that| last edit)?[.!]?$/i.test(text)){
    const button=$(text.toLowerCase().startsWith('undo')?'#undo':'#redo');
    const enabled=!button.disabled,previous=undoStack.length;
    button.click();
    bubble('agent',!enabled?'No more edits in that direction.':previous===undoStack.length?
      'Another scene has intervening edits.':'Restored the scene.');return;
  }
  const base=scene;let thinking;
  try {
    const fade=part&&CommandTemplates.fade(template,focusLayer,frame);
    const timing=fade?undefined:Commands.timing(text,part||Region.selected(duration));
    const {project,at}=Commands.prepare(base,frame,timing?.length,focusLayer);
    let plan,request;
    if(pasted)plan=parse(text);
    else if(fade)plan=fade;
    else if(timing?.only)plan={edits:[],length:timing.length};
    else if(mode==='quick')plan=quickPlan(text,base,focusLayer,frame,timing,template);
    else {
      busy=true;$('#send').disabled=commandToggle.disabled=true;thinking=bubble('agent','Planning the edit…');
      request=chatRequest(text,project,at,timing?.length,part);
      plan=await agentPlan(request,thinking);thinking.remove();
    }
    applyPlan(plan,base,message,request,project);
  } catch(e){
    bubble('agent','Nothing changed. '+(e instanceof SyntaxError?'The response wasn’t a valid project edit.':e.message));
    if(base===scene&&!promptBox.value)promptBox.value=template;
    Workspace.history(true);
  }
  finally{busy=false;thinking?.remove();Workspace.planning();promptBox.oninput()}
}
$('#chat').onsubmit=e=>{e.preventDefault();ask(promptBox.value.trim())};
promptBox.oninput=()=>{
  promptBox.style.height='auto';promptBox.style.height=promptBox.scrollHeight+'px';
  $('#send').disabled=busy||!promptBox.value.trim();
  commandToggle.disabled=busy;
  updateLengthHint();
  Workspace.context();
};
function updateLengthHint(){
  const timing=Commands.timing(promptBox.value,/%segment?%/i.test(promptBox.value)||Region.selected(duration));
  $('#lengthHint').hidden=!timing;
  if(timing)$('#lengthHint span').textContent=+(timing.length/fps).toFixed(2)+' s';
}
promptBox.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#chat').requestSubmit()}};
function handoff() {
  let contents;
  try{
    const {direction,part}=promptDirection(promptBox.value.trim()||'Suggest one creative change and return it as an edit.');
    const timing=Commands.timing(direction,part||Region.selected(duration));
    const {project,at}=Commands.prepare(scene,frame,timing?.length,focusLayer);
    contents=contract+'\n\n'+JSON.stringify(chatRequest(direction,project,at,timing?.length,part));
  }catch(e){toast(e.message);return}
  popup('Use another chat','<p>Copy this scene and direction into a chat with your agent. Paste its JSON reply into the Mooncut composer and press Enter. You can undo the edit.</p><p>This includes the layer names, settings and recent chat. Media files stay here.</p><textarea readonly aria-label="Scene prompt"></textarea>',[
    ['Close',()=>dialog.close()],
    ['Copy prompt',async()=>{
      const area=$('dialog textarea');area.select();
      try{await navigator.clipboard.writeText(contents)}
      catch{if(!document.execCommand('copy')){$('dialog .accent').textContent='Press Ctrl C';return}}
      dialog.close();promptBox.select();toast('Copied scene prompt');
    }]
  ]);
  $('dialog textarea').value=contents;
}
function choose(next,close=true){
  mode=next;
  $('#engine span').textContent={browser:'Browser AI',server:modelName,quick:'Quick edits'}[mode];
  if(close&&dialog.open)dialog.close();
}
function codexSetup(){
  if(!needsCodexSetup())return modelName||window.mooncutDesktop?'':'<p>To use <b>Codex</b>, run <code>npm start</code> in the project folder containing Mooncut.html and open the address it prints.</p>';
  const missing=codexStatus==='missing';
  const why=missing?'Mooncut couldn’t find the Codex CLI. Use the guide below to install it.':codexStatus==='login'?
    'The Codex CLI is installed. Sign in to enable AI edits and artwork.':'Mooncut couldn’t check your Codex login.';
  const restart=window.mooncutDesktop?'Save your work and reopen Mooncut.':'Save your work, restart the Mooncut server and refresh this page.';
  return '<section class="codexSetup"><h3>Set up Codex</h3><p>'+why+'</p>'+
    (missing?'<div class="group">'+
      '<input id="codexGuide" aria-label="Codex installation guide" readonly value="https://developers.openai.com/codex/cli/">'+
      '<button id="copyCodexGuide" class="outline">Copy link</button></div>':'')+
    '<p>Run <code>codex login</code> in a terminal and finish signing in. '+restart+'</p>'+
    '<details><summary>Already signed in?</summary><p>Run <code>codex login status</code> to check. If Mooncut can’t find the CLI, set <code>MOONCUT_CODEX_BIN</code> to its full executable path before starting Mooncut.</p></details></section>';
}
function modelSettings(){
  const browser=nativeState!=='unavailable';
  const items=[['Quick edits',()=>choose('quick')]];
  if(browser)items.push(['Browser AI',()=>choose('browser')]);
  if(modelName)items.push([modelName,()=>choose('server')]);
  items.push(['Use another chat',handoff]);
  popup('Choose a director','<p><b>Quick edits</b> handles simple commands offline. Name a layer and a change, or click an object and say “Make it blue”.</p>'+
    (browser?'<p><b>Browser AI</b> uses your device for free-form directions. '+(nativeState==='available'?'The model is ready.':'The first request may download a large browser model.')+'</p>':window.mooncutDesktop?'':'<p>This browser hasn’t made an on-device model available.</p>')+
    (modelName?'<p><b>'+esc(modelName)+'</b> sends layer metadata, text and recent directions to your configured provider. Your media stays here.</p>':'')+
    '<p>To use your own chat, type an unsent direction and choose “Use another chat”.</p>'+codexSetup(),items);
  // The desktop window only navigates to the editor. Keep the guide
  // address selectable even on webviews with clipboard access disabled.
  const guide=$('#codexGuide'),copy=$('#copyCodexGuide');
  if(copy)copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(guide.value);copy.textContent='Copied'}
    catch{guide.focus();guide.select();if(document.execCommand('copy'))copy.textContent='Copied'}
  };
}
$('#settings').onclick=$('#engine').onclick=modelSettings;
async function discover(){
  if(location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)){
    busy=true;$('#send').disabled=true;
    try{
      const {model,editTimeoutMs,codexStatus:status}=await AssetStore.config;
      codexStatus=status||(window.mooncutDesktop&&!model?'unavailable':'');
      if(Number.isSafeInteger(editTimeoutMs)&&editTimeoutMs>0&&editTimeoutMs<=3600000)editLimit=editTimeoutMs;
      if(model){modelName=model;choose('server',false)}
      if(needsCodexSetup()){
        $('#engine').title='Choose a director or set up Codex';
        suggestions();
      }
    }catch{}
    finally{busy=false;promptBox.oninput()}
  }
  if(window.LanguageModel?.availability){
    try {
      nativeState=await LanguageModel.availability(modelIO);
      if(!modelName&&!needsCodexSetup()&&nativeState==='available')choose('browser',false);
    }catch{}
  }
}
discover();
