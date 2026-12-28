// An asset stores one original. A scene gets its own IDs and decoded media
// each time it uses that original, including the full contents of SVG rigs.
const AssetMedia=(()=>{
  const svgMime='image/svg+xml';
  const svgUrl=xml=>fileData(new Blob([xml],{type:svgMime}));
  const maxBytes=32*1024*1024;
  const nameOf=file=>file.name.replace(/(?:\.rig)?\.[a-z0-9]+$/i,'').trim().slice(0,80)||'Asset';
  const fileTypes={png:'image/png',gif:'image/gif',jpg:'image/jpeg',jpeg:'image/jpeg',bmp:'image/bmp',
    webp:'image/webp',avif:'image/avif',ico:'image/x-icon',wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4',
    ogg:'audio/ogg',flac:'audio/flac',aac:'audio/aac'};
  function surface(w,h){
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;
  }
  function thumbnail(img,x=0,y=0,w=img.width,h=img.height){
    const ratio=Math.min(320/w,230/h),thumb=surface(w*ratio,h*ratio),ctx=thumb.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,x,y,w,h,0,0,thumb.width,thumb.height);
    return thumb.toDataURL('image/webp',.9);
  }
  function artwork(project,images,at,fallback=at){
    const stage=surface(1280,720),ctx=stage.getContext('2d',{willReadFrequently:true});
    // Crop the drawing after applying all starting angles and pin transforms.
    Art.draw(stage,project,at,images,true);
    const data=ctx.getImageData(0,0,stage.width,stage.height).data;
    let left=stage.width,top=stage.height,right=-1,bottom=-1;
    for(let y=0;y<stage.height;y++)for(let x=0;x<stage.width;x++)if(data[(y*stage.width+x)*4+3]){
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y;
    }
    if(right<0&&fallback!==at)return artwork(project,images,fallback);
    return right<0?thumbnail(stage):thumbnail(stage,left,top,right-left+1,bottom-top+1);
  }
  function waveform(buffer){
    const thumb=surface(320,116),c=thumb.getContext('2d'),samples=buffer.getChannelData(0);
    c.fillStyle='#89dbcc';
    for(let x=0;x<320;x+=5){
      const from=Math.floor(x*samples.length/320),to=Math.floor((x+5)*samples.length/320);
      let peak=.025;
      for(let i=from;i<to;i++)peak=Math.max(peak,Math.abs(samples[i]));
      const h=Math.min(114,peak*114);
      c.fillRect(x,58-h/2,3,h);
    }
    return thumb.toDataURL();
  }
  async function digestOf(fingerprint){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fingerprint));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  async function prepare(kind,name,source,preview,mime='',fingerprint=source){
    if(new Blob([source]).size>45*1024*1024)throw Error('Use a file under 32 MB.');
    return {kind,name,source,preview,mime,digest:await digestOf(fingerprint)};
  }
  async function svg(source,name){
    const root=SvgRig.parse(source);
    if(!root.matches('[data-mooncut-rig],[data-pivot],[data-joint]')&&!root.querySelector('[data-pivot],[data-joint]')&&!SvgRig.hasMouth(root)){
      return prepare('svg',name,source,thumbnail(await decode('image',await svgUrl(source))),svgMime);
    }
    const drawing=await SvgRig.read(source,name+'.svg'),rigged=SvgRig.write(drawing,drawing.draft);
    // Preserve an uploaded rig verbatim. Compare its serialized pose with
    // scene copies so XML formatting differences don't create duplicates.
    const actor=Scene.get(drawing.draft,drawing.actorId);
    return prepare(Scene.speech.actor(drawing.draft,actor)?'actor':'rig',actor.name,
      root.hasAttribute('data-mooncut-rig')?source:rigged,artwork(drawing.draft,drawing.images,0),svgMime,rigged);
  }
  const isShader=file=>ShaderSpec.filename(file.name);
  // Pasting can normalize line endings and trim a final newline. Keep the
  // original bytes but recognize the same background across library copies.
  const shaderText=source=>source.trim().replace(/\r\n?/g,'\n');
  const shaderDigest=source=>digestOf(shaderText(source));
  function shaderPreview(source){
    const thumb=surface(320,180);
    ShaderArt.preview(thumb,source);
    return thumb.toDataURL('image/webp',.9);
  }
  async function shader(source,name){
    return prepare('shader',name,source,shaderPreview(source),'text/plain',shaderText(source));
  }
  function setBackground(base,name,source){
    ShaderArt.prepare(source);
    const key='file'+(++serial);
    const project=Scene.withShader(base,key,name);
    files.set(key,source);assets.set(key,source);
    return {project,actor:project.layers[0]};
  }
  function layerDoc(source){
    const doc=JSON.parse(source);
    if(doc.version!==2||doc.rig!==true)throw Error('Open the project and use New asset → Save selection on a layer.');
    Scene.validate(doc.scene);
    if(doc.scene.layers.filter(l=>!l.parent).length!==1||!doc.scene.layers.every(Rig.visual))
      throw Error('Choose a single visual layer or group.');
    return doc;
  }
  async function layer(source){
    const doc=layerDoc(source),images=new Map();
    await loadMedia(doc.scene.layers,doc.media,new Map(),images);
    const preferred=Number.isInteger(doc.frame)?doc.frame:0;
    const l=doc.scene.layers.find(l=>!l.parent);
    const start=Scene.start(doc.scene,l),end=Scene.finish(doc.scene,l);
    // A title may be completely transparent at the start of a fade.
    return prepare('layer',doc.scene.name,source,artwork(doc.scene,images,clamp(preferred,start,end),Math.round((start+end)/2)));
  }
  async function media(kind,name,source,decoded){
    const mime=source.match(/^data:([^;,]+)/)?.[1];
    AssetCatalog.extension(kind,mime);
    const asset=decoded||await decode(kind,source);
    if(mime===svgMime){
      const xml=new TextDecoder().decode(Uint8Array.from(atob(source.split(',')[1]),c=>c.charCodeAt(0)));
      SvgRig.parse(xml);
      return prepare('svg',name,xml,thumbnail(asset),svgMime);
    }
    return prepare(kind,name,source,kind==='audio'?waveform(asset):thumbnail(asset),mime);
  }
  // File pickers and drops can leave the MIME type empty for an audio file.
  function typedFile(file){
    const mime=fileTypes[file.name.split('.').at(-1).toLowerCase()]||file.type;
    return mime===file.type?file:file.slice(0,file.size,mime);
  }
  async function fromFile(file){
    if(isShader(file)){
      if(file.size>ShaderSpec.limit)throw Error('Use a background shader up to 32 KB.');
      return shader(await file.text(),nameOf(file).replace(/[-_]+/g,' '));
    }
    if(file.size>maxBytes)throw Error('Use a file under 32 MB.');
    if(SvgRig.isSvg(file))return svg(await file.text(),nameOf(file));
    if(/\.mooncut$/i.test(file.name))return layer(await file.text());
    const original=typedFile(file);
    return media(original.type.startsWith('audio/')?'audio':'image',nameOf(file),await fileData(original));
  }
  // Render a bounded, static copy. This discards file metadata, SVG markup
  // and rig data without adding an asset or changing the source drawing.
  async function reference(file){
    if(file.size>maxBytes)throw Error('Choose an image under 32 MB.');
    const size=AssetSpec.referenceSize;
    let blob=file;
    if(SvgRig.isSvg(file)){
      const root=SvgRig.parse(await file.text());
      const box=root.viewBox.baseVal;
      if(box.width>0&&box.height>0){
        const scale=size/Math.max(box.width,box.height);
        root.setAttribute('width',Math.max(1,Math.round(box.width*scale)));
        root.setAttribute('height',Math.max(1,Math.round(box.height*scale)));
      }
      blob=new Blob([new XMLSerializer().serializeToString(root)],{type:svgMime});
    }else if(!(file.type||fileTypes[file.name.split('.').at(-1).toLowerCase()]||'').startsWith('image/')){
      throw Error('Choose an image such as PNG, JPEG, WebP or SVG.');
    }
    const url=URL.createObjectURL(blob),img=new Image();
    try{
      img.src=url;
      await img.decode();
      const {naturalWidth:w,naturalHeight:h}=img;
      if(!w||!h)throw Error();
      const scale=Math.min(1,size/Math.max(w,h)),copy=surface(w*scale,h*scale),ctx=copy.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0,copy.width,copy.height);
      return copy.toDataURL('image/png');
    }catch{throw Error('Couldn’t read this image. Try a PNG, JPEG, WebP or SVG.')}
    finally{URL.revokeObjectURL(url)}
  }
  function fromLayer(project,l){
    if(Scene.isShader(l))return shader(files.get(l.asset),l.name);
    if(l.svg)return svg(SvgRig.source(project,l),l.name);
    if(l.type==='image'||l.type==='audio'){
      if(!files.has(l.asset))throw Error('Select an imported image or sound.');
      return media(l.type,l.name,files.get(l.asset),assets.get(l.asset));
    }
    return layer(JSON.stringify(rigData(Rig.extract(project,l))));
  }
  async function insert(item,source,active){
    function check(count){
      if(!active()||drag||recording)throw Error('Scene changed. Try adding the asset again.');
      if(scene.layers.length+count>100)throw Error('This asset would exceed the 100-layer limit.');
    }
    const name=AssetCatalog.unique(scene.layers.map(l=>l.name),item.name);
    let project,actor;
    if(item.kind==='shader'){
      check(scene.layers.some(l=>l.type==='background')?0:1);
      ({project,actor}=setBackground(scene,item.name,source));
    }else if(item.kind==='rig'||item.kind==='actor'){
      const drawing=await SvgRig.read(source,name+'.svg');
      check(drawing.draft.layers.length);
      ({project,actor}=SvgRig.insert(scene,drawing,drawing.draft));
      actor.name=name;
    }else if(item.kind==='layer'){
      const doc=layerDoc(source);
      check(doc.scene.layers.length);
      await loadMedia(doc.scene.layers,doc.media);
      check(doc.scene.layers.length);
      return insertRig(doc.scene,name);
    }else{
      const type=item.kind==='audio'?'audio':'image';
      const at=frame;
      const data=item.kind==='svg'?await svgUrl(source):source,asset=await decode(type,data);
      check(1);
      const key='file'+(++serial);
      project={...scene,layers:scene.layers.slice()};
      actor=addMedia(project,Scene.uid(project,'item'),type,name,key,asset,at);
      files.set(key,data);assets.set(key,asset);
    }
    Workspace.imported(project,[actor],true);
    return actor;
  }
  return {fromLayer,fromFile,typedFile,svg,isShader,shader,shaderDigest,shaderPreview,setBackground,insert,thumbnail,reference};
})();

