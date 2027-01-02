// A generation is a draft. Until the artist saves it, it owns no media
// IDs, files, library entries or scene layers.
const AssetGenerator=(()=>{
  const svgType='image/svg+xml';
  const allowed=new Set(['svg','g','path','rect','circle','ellipse','polygon','polyline','line','text',
    'title','desc','defs','linearGradient','radialGradient','stop']);
  async function inspect(reply){
    const result=AssetSpec.parse(reply),root=SvgRig.parse(result.svg);
    if(root.querySelectorAll('*').length>1000)throw Error('Try a simpler drawing with fewer shapes.');
    for(const el of [root,...root.querySelectorAll('*')]){
      if(!allowed.has(el.localName)||el.namespaceURI!==root.namespaceURI||el!==root&&el.localName==='svg')
        throw Error('Use a static drawing made of SVG shapes and groups.');
      for(const attr of el.attributes){
        if(/^(style|href|base|data-mooncut-.*|data-pivot|data-joint|data-limits)$/i.test(attr.localName))
          throw Error('Use a plain SVG with presentation attributes and no links, styles or rig data.');
      }
    }
    const box=root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    if(box?.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)
      throw Error('The SVG needs a valid viewBox. Ask for a new drawing.');
    // Keep the preview and the saved file at a predictable intrinsic size,
    // preserving the vector geometry, aspect ratio and names of the parts.
    const scale=1024/Math.max(box[2],box[3]);
    root.setAttribute('width',Math.max(1,Math.round(box[2]*scale)));
    root.setAttribute('height',Math.max(1,Math.round(box[3]*scale)));
    const svg=new XMLSerializer().serializeToString(root);
    const name=result.name||root.querySelector('title')?.textContent.trim().slice(0,80)||'Drawing';
    const drawing=await SvgRig.read(svg,name+'.svg');
    const url=await fileData(new Blob([svg],{type:svgType}));
    await decode('image',url);
    return {name,svg,url,parts:drawing.images.size};
  }
  async function generate(provider,body,signal){
    if(provider==='browser'){
      const {references=[]}=body;
      const options=references.length?{...modelIO,expectedInputs:[...modelIO.expectedInputs,{type:'image'}]}:modelIO;
      let model;
      try{
        if(references.length&&await LanguageModel.availability?.(options)==='unavailable')
          throw Error('Browser AI can’t use images here. Choose another model or remove the references.');
        model=await LanguageModel.create({...options,signal});
        const text=AssetSpec.brief(body);
        if(!references.length)return await model.prompt(text,{signal});
        const images=await Promise.all(references.map(url=>decode('image',url)));
        const content=[{type:'text',value:text},...images.map(value=>({type:'image',value}))];
        return await model.prompt([{role:'user',content}],{signal});
      }catch(error){
        if(references.length&&(error.name==='NotSupportedError'||error instanceof TypeError))
          throw Error('Browser AI couldn’t use these images. Choose another model or remove the references.');
        throw error;
      }finally{model?.destroy()}
    }
    const response=await fetch('generate-asset',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body),signal});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not generate the asset. Please try again.');
    return data;
  }
  function attach(root,{save,saved,rig}){
    const el=s=>root.querySelector(s),panel=el('#assetGenerator');
    const inputs=el('.generateInputs'),stage=el('.generateStage'),prompt=el('#assetPrompt');
    const source=el('#generateSource'),send=el('#generateAsset'),stop=el('#stopGenerating');
    const copy=el('#copyAssetBrief'),brief=el('#assetBrief'),reply=el('#assetReply'),preview=el('#previewReply');
    const name=el('#generatedName'),saveButton=el('#saveGenerated'),rigButton=el('#rigGenerated');
    const image=el('#generatedArt'),contrast=el('#generateContrast'),status=el('#generateStatus');
    const canvas=el('#generatedShader'),play=el('#shaderPreviewPlay'),pulse=el('#shaderPulse'),use=el('#useGenerated');
    const svgHint=prompt.placeholder;
    const background=[el('.assetTop'),el('.assetNav'),el('.assetMain')];
    const references=assetReferences(panel,provider);
    const description=()=>AssetSpec.request({prompt:prompt.value,...(shader?{kind:'shader'}:{}),references:references.items.map(item=>item.url)});
    let job,draft,saving=false,serverAvailable=false,oldServer=false,serverLimit=AssetSpec.timeoutMs;
    let shader=false,pasting=false,reviewed='',oldShaders=false,stopPreview,previewTime=1.35;
    AssetStore.config.then(data=>{
      serverAvailable=data.generateAssets;
      oldServer=data.assetLibrary==='disk'&&!data.assetReferences;
      oldShaders=data.assetLibrary==='disk'&&!data.shaderBackgrounds;
      if(Number.isSafeInteger(data.assetTimeoutMs)&&data.assetTimeoutMs>0)serverLimit=data.assetTimeoutMs;
    });
    const active=()=>root.isConnected&&dialog.open&&!panel.hidden;
    const manual=()=>pasting||source.value==='chat';
    const needsRestart=()=>!pasting&&source.value==='server'&&(shader&&oldShaders||oldServer&&references.items.length>0);
    const stale=()=>pasting&&reviewed!==reply.value;
    function note(message,problem=false){
      status.textContent=message;status.classList.toggle('problem',problem);
      if(problem&&active())status.scrollIntoView({block:'nearest'});
    }
    function controls(){
      const waiting=!!job||saving;
      references.lock(waiting||pasting);
      prompt.disabled=source.disabled=reply.disabled=name.disabled=waiting;
      stop.hidden=!job;send.hidden=manual()||!!job;preview.hidden=!!job;
      copy.hidden=el('#assetHandoff').hidden=!manual();
      preview.disabled=waiting||references.loading||!reply.value.trim();
      send.disabled=copy.disabled=waiting||references.loading||needsRestart()||!prompt.value.trim();
      rigButton.disabled=use.disabled=saveButton.disabled=waiting||references.loading||!draft||stale()||!name.value.trim();
      el('#backToAssets').disabled=saving;
      el('#generatedActions').hidden=!draft;
      el('#generateWait').hidden=manual()||!!job||needsRestart();
      el('#artPlaceholder span').textContent=shader?
        (job?(manual()?'Checking the shader…':'Creating your background…'):'Your background will play here'):
        (job?(manual()?'Checking the SVG…':'Drawing your SVG…'):'Your SVG preview will appear here');
      stage.setAttribute('aria-busy',!!job);
      send.className=preview.className=draft&&!stale()?'outline':'accent';
      send.querySelector('span').textContent=draft?'Generate again':'Generate';
    }
    function provider(){
      note('');brief.hidden=true;
      if(pasting){controls();return}
      const info=el('#generateInfo'),n=references.items.length;
      if(needsRestart())info.textContent='Restart the local MoonCut server and refresh this page to use '+(shader?'background generation.':'reference images.');
      else if(manual())info.textContent=n?
        'Copy the prompt, then attach the same images in order in your chat. Paste the reply below.':
        'Copy the prompt into another chat, then paste its reply below.'+
        (serverAvailable?'':needsCodexSetup()?' To enable Codex, open the director menu below the scene.':
          ' For direct generation with Codex, open MoonCut through the local server.');
      else if(source.value==='browser')info.textContent='Your browser creates the '+(shader?'background':'SVG')+' on this device.'+
        (nativeState==='available'?'':' The first use may download a model.');
      else info.textContent=(n?'Only your description and '+n+' reference image'+(n===1?'':'s')+' go to ':
        'Only your description goes to ')+source.selectedOptions[0].textContent+'. Your project stays here.';
      controls();
    }
    function pausePreview(){
      if(stopPreview)previewTime=stopPreview();
      stopPreview=null;
      play.title='Play background preview';play.innerHTML=icon('play',16);
      play.setAttribute('aria-label',play.title);
    }
    function startPreview(){
      if(!draft||!shader)return;
      pausePreview();play.title='Pause background preview';play.innerHTML=icon('pause',16);
      play.setAttribute('aria-label',play.title);
      stopPreview=ShaderArt.animate(canvas,draft.glsl,{from:previewTime,pulse:()=>pulse.getAttribute('aria-pressed')==='true',
        failed:error=>{pausePreview();note(error.message,true)}});
    }
    play.onclick=()=>stopPreview?pausePreview():startPreview();
    pulse.onclick=()=>{
      const on=pulse.getAttribute('aria-pressed')!=='true';
      pulse.setAttribute('aria-pressed',on);
      if(on&&!stopPreview)startPreview();
      else if(!stopPreview)ShaderArt.preview(canvas,draft.glsl,previewTime,on);
    };
    function showResult(result){
      pausePreview();
      draft=result;
      image.hidden=shader||!draft;
      canvas.hidden=el('#shaderPreviewTools').hidden=!shader||!draft;
      if(draft&&shader){
        name.value=draft.name||'Animated background';
        previewTime=1.35;
        ShaderArt.preview(canvas,draft.glsl,previewTime,pulse.getAttribute('aria-pressed')==='true');
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)startPreview();
      }else if(draft){
        image.src=draft.url;image.alt=draft.name;
        name.value=draft.name;
        el('#generateParts').textContent=draft.parts+(draft.parts===1?' part':' parts')+' · SVG';
      }else{image.removeAttribute('src');name.value=''}
      el('#generateParts').hidden=shader||!draft;
      el('#artPlaceholder').hidden=!!draft;
      controls();
    }
    function show(folder,restore,kind){
      pasting=kind==='paste';reviewed='';
      shader=pasting||kind==='shader';
      panel.classList.toggle('shaderGenerator',shader);
      panel.classList.toggle('shaderPaste',pasting);
      el('#generateTitle').textContent=pasting?'Paste shader':shader?'Generate background':'Generate asset';
      el('label[for=assetReply]').textContent=pasting?'Shader code':'Paste the reply';
      el('#pasteHelp').hidden=!pasting;
      el('label[for=assetPrompt]').textContent=shader?'Describe your background':'Describe your drawing';
      prompt.placeholder=shader?'A slow aurora over a dark lake. Make the light ripple when someone speaks.':svgHint;
      reply.placeholder=pasting?'void mainImage(out vec4 fragColor, in vec2 fragCoord) { … }':shader?'Paste the GLSL or JSON here…':'Paste the SVG or JSON here…';
      preview.innerHTML=icon('eye',16)+(pasting?'Preview shader':shader?'Preview background':'Preview SVG');
      contrast.hidden=rigButton.hidden=shader;use.hidden=!shader;
      pulse.setAttribute('aria-pressed','false');
      saveButton.className=shader?'outline':'accent';
      for(const section of background)section.inert=true;
      panel.hidden=false;dialog.setAttribute('aria-labelledby','generateTitle');
      el('#generateFolder').textContent=el('#generateFolder').title=folder;
      const options=[];
      if(serverAvailable&&modelName)options.push(new Option(modelName,'server'));
      if(nativeState!=='unavailable')options.push(new Option('Browser AI','browser'));
      options.push(new Option('Another chat','chat'));
      source.replaceChildren(...options);
      const preferred=restore?.source||(mode==='quick'&&!serverAvailable&&needsCodexSetup()?'chat':mode);
      if(options.some(o=>o.value===preferred))source.value=preferred;
      prompt.value=restore?.prompt||'';reply.value=restore?.reply||'';
      references.reset(restore?.references);
      inputs.scrollTop=el('.generateBody').scrollTop=0;
      contrast.setAttribute('aria-pressed','false');stage.classList.remove('light');
      provider();showResult(restore?.drawing);
      (pasting?reply:prompt).focus({preventScroll:true});
      if(pasting&&reply.value)previewPaste();
    }
    function cancel(){
      if(!job)return;
      const current=job;job=null;current.abort();controls();
      note(references.items.length?'Stopped. Your description and references are still here.':'Stopped. Your description is still here.');
      if(active())(manual()?preview:send).focus({preventScroll:true});
    }
    function back(){
      if(saving)return;
      cancel();pausePreview();references.reset();
      panel.hidden=true;dialog.setAttribute('aria-labelledby','assetTitle');
      for(const section of background)section.inert=false;
      const paste=el('#pasteShader');
      (pasting&&!el('#backgroundTools').hidden?paste:el('#newAsset')).focus({preventScroll:true});
    }
    // Pasting never calls a provider. Keep a working preview on errors,
    // but don't let a different, unreviewed edit silently save the old code.
    function previewPaste(){
      if(!active()||saving||!reply.value.trim())return;
      try{
        const result=ShaderSpec.parse(reply.value);
        const program=ShaderArt.prepare(result.glsl);
        reviewed=reply.value;
        showResult({...result,name:(draft&&name.value.trim())||result.name||'Animated background'});
        note(program.toy?'Shadertoy · Audio changes the animation speed.':'Unit 404 · Background');
        el('.generateOutput').scrollIntoView({block:'end'});
      }catch(error){note(error.message,true)}
    }
    async function request(){
      if(job||saving||references.loading||needsRestart()||!active())return;
      if(pasting)return previewPaste();
      // Check the device before spending a model request on a draft the
      // artist cannot preview or save.
      if(shader){
        try{ShaderArt.init()}catch(error){note(error.message,true);return}
      }
      const handoff=manual(),controller=new AbortController();
      job=controller;controls();stop.focus({preventScroll:true});
      const model=source.selectedOptions[0].textContent,server=source.value==='server';
      const limit=server?serverLimit:AssetSpec.timeoutMs;
      const elapsed=el('#generateElapsed'),start=Date.now();
      let timer,ticker;
      function tick(){
        elapsed.textContent=RequestTime.elapsed(start);
      }
      function clearTimers(){
        clearInterval(ticker);clearTimeout(timer);
      }
      elapsed.hidden=handoff;
      if(!handoff){
        note(model+' has up to '+AssetSpec.duration(limit)+(shader?' to create the background.':' to draw.'));
        tick();ticker=setInterval(tick,1000);
        // Give the server time to deliver its own result or diagnosis. If
        // the connection stalls, release the UI even if abort is ignored.
        timer=setTimeout(()=>{
          if(job!==controller)return;
          cancel();note(AssetSpec.timeoutMessage(model,limit),true);
        },limit+(server?RequestTime.graceMs:0));
        controller.signal.addEventListener('abort',clearTimers,{once:true});
      }
      try{
        const answer=handoff?reply.value:await generate(source.value,description(),controller.signal);
        if(job!==controller||!active())return;
        clearTimers();
        note(shader?'Checking the shader…':'Checking the SVG…');
        const result=shader?ShaderSpec.parse(answer):await inspect(answer);
        if(shader)ShaderArt.prepare(result.glsl);
        if(job!==controller||!active())return;
        showResult(result);note('');
        el('.generateOutput').scrollIntoView({block:'end'});
      }catch(error){
        if(job!==controller||!active())return;
        note(error instanceof TypeError?'Could not reach the model. Check the connection and try again.':
          error.message||'Could not preview this asset.',true);
      }finally{
        clearTimers();
        if(job===controller){
          const onStop=document.activeElement===stop;
          job=null;controls();
          if(onStop&&active())(handoff?preview:send).focus({preventScroll:true});
        }
      }
    }
    send.onclick=preview.onclick=request;
    source.onchange=provider;
    prompt.oninput=()=>{brief.hidden=true;controls()};
    name.oninput=controls;
    reply.oninput=e=>{
      controls();
      if(!pasting)return;
      if(stale())pausePreview();
      note(draft&&stale()?'Preview your changes before saving.':'');
      if(e.inputType==='insertFromPaste')previewPaste();
    };
    reply.onkeydown=e=>{
      if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();preview.click()}
    };
    prompt.onkeydown=e=>{
      if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();(manual()?copy:send).click()}
    };
    copy.onclick=async()=>{
      const text=AssetSpec.brief(description());
      try{
        await navigator.clipboard.writeText(text);
        if(active()){
          note(references.items.length?'Prompt copied. Attach the reference images separately in your chat.':
            'Copied. Paste the prompt into your chat.');
          reply.focus();
        }
      }catch{
        brief.value=text;brief.hidden=false;brief.select();note('Copy the selected prompt into your chat.');
      }
    };
    contrast.onclick=()=>contrast.setAttribute('aria-pressed',stage.classList.toggle('light'));
    stop.onclick=cancel;
    el('#backToAssets').onclick=back;
    saveButton.onclick=rigButton.onclick=use.onclick=async e=>{
      if(job||saving||!draft||stale()||!name.value.trim())return;
      const editing=e.currentTarget===rigButton,apply=e.currentTarget===use;
      saving=true;controls();note(editing?'Opening the rig editor…':'Saving to Assets…');
      try{
        const title=name.value.trim();
        if(editing){
          const drawing=await SvgRig.read(draft.svg,title+'.svg');
          if(active())rig(drawing,new File([draft.svg],title+'.svg',{type:svgType}),
            {drawing:{...draft,name:title},source:source.value,prompt:prompt.value,reply:reply.value,references:references.items});
        }else{
          const result=await save(await (shader?AssetMedia.shader(draft.glsl,title):AssetMedia.svg(draft.svg,title)));
          if(active()){saving=false;back();saved(result,apply)}
        }
      }catch(error){note(error.message,true)}
      finally{saving=false;controls()}
    };
    dialog.addEventListener('close',()=>{cancel();pausePreview();references.reset()},{once:true});
    return {show,active,escape:()=>job?cancel():back()};
  }
  return {attach,inspect};
})();

