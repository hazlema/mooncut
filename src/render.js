// All visuals share this transform and tint pipeline. Render one isolated layer
// into a reusable transparent surface so a color change cannot affect its neighbors.
const Art=(()=>{
  const layer=document.createElement('canvas');layer.width=1280;layer.height=720;
  const c=layer.getContext('2d',{willReadFrequently:true}),lut=new Map();
  function tint(hex) {
    if(!lut.has(hex)){
      const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
      const table=new Uint8ClampedArray(256*3);
      for(let n=0;n<256;n++)for(let i=0;i<3;i++){
        const v=rgb[i];
        table[3*n+i]=n<180?v*(.22+.78*n/180):v+(255-v)*Math.pow((n-180)/75,2)*.68;
      }
      lut.set(hex,table);
    }
    const table=lut.get(hex),im=c.getImageData(0,0,1280,720),d=im.data;
    for(let i=0;i<d.length;i+=4)if(d[i+3]){
      const j=((d[i]*54+d[i+1]*183+d[i+2]*19)>>8)*3;
      d[i]=table[j];d[i+1]=table[j+1];d[i+2]=table[j+2];
    }
    c.putImageData(im,0,0);
  }
  const paths={
    heart:'M0 46C-12 37 -50 9 -50 -17C-50 -50 -14 -57 0 -30C16 -58 50 -48 50 -17C50 8 16 36 0 46Z',
    star:'M0 -50L13 -15L49 -15L20 7L30 45L0 23L-30 45L-20 7L-49 -15L-13 -15Z',
    triangle:'M0 -50L50 50H-50Z',rectangle:'M-50 -50H50V50H-50Z'
  };
  function imageSize(img) {
    const scale=320/Math.max(img.width,img.height,1);
    return [img.width*scale,img.height*scale];
  }
  function textStyle(ctx,p){
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+p.fontSize+'px "Segoe UI", Arial, sans-serif';
  }
  // Local drawing bounds, before applying the layer and parent transforms.
  function bounds(p,f,assets){
    if(p.type==='image'){
      const img=assets.get(p.asset);if(!img)return;
      const [w,h]=p.crop?p.crop.slice(2):imageSize(img);
      return [-w/2,-h/2,w,h];
    }
    if(Scene.shapes.includes(p.type))return [-p.width/2,-p.height/2,p.width,p.height];
    if(p.type==='path'){
      const path=document.getElementById('measurePath');
      path.setAttribute('d',p.d);
      const {x,y,width,height}=path.getBBox();
      return [x,y,width,height];
    }
    if(p.type==='text'){
      c.save();textStyle(c,p);
      const lines=p.text.split('\n');
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
      lines.forEach((line,i)=>{
        if(!line.trim())return;
        const m=c.measureText(line),stretch=Math.min(1,1160/m.width);
        const y=(i-(lines.length-1)/2)*p.fontSize*1.16;
        left=Math.min(left,-m.actualBoundingBoxLeft*stretch);right=Math.max(right,m.actualBoundingBoxRight*stretch);
        top=Math.min(top,y-m.actualBoundingBoxAscent);bottom=Math.max(bottom,y+m.actualBoundingBoxDescent);
      });
      c.restore();
      if(right>left)return [left,top,right-left,bottom-top];
    }
    if(p.type==='art'){
      // The built-in animated illustrations have no fixed image dimensions.
      paint({...p,x:640,y:360,scale:.5,rotation:0,color:null},f,assets);
      const pixels=c.getImageData(0,0,1280,720).data;
      let left=1280,top=720,right=-1,bottom=-1;
      for(let y=0;y<720;y++)for(let x=0;x<1280;x++)if(pixels[4*(y*1280+x)+3]>8){
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=y;
      }
      if(right>=left)return [2*(left-640),2*(top-360),2*(right-left+1),2*(bottom-top+1)];
    }
  }
  function paint(p,f,assets,dest=null){
    const c=dest||layer.getContext('2d');
    if(!dest){c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,1280,720)}
    c.save(); c.fillStyle=p.color||'#ffffff';
    if(p.type==='background')c.fillRect(0,0,1280,720);
    else {
      c.translate(p.x,p.y);c.rotate(p.rotation*Math.PI/180);c.scale(p.scale,p.scale);
      if(p.type==='art')Drawings.paint(c,p,f);
      else if(p.type==='image'){
        const img=assets.get(p.asset);
        if(img&&p.crop)LipArt.image(c,img,p);
        else if(img){const [w,h]=imageSize(img);c.drawImage(img,-w/2,-h/2,w,h)}
      } else if(p.type==='path')c.fill(new Path2D(p.d));
      else if(p.type==='text'){
        textStyle(c,p);
        c.shadowColor='#00000065';c.shadowBlur=10;c.shadowOffsetY=3;
        const lines=p.text.split('\n');
        lines.forEach((text,i)=>c.fillText(text,0,(i-(lines.length-1)/2)*p.fontSize*1.16,1160));
      } else {
        c.scale(p.width/100,p.height/100);
        if(p.type==='circle'){c.beginPath();c.arc(0,0,50,0,Math.PI*2);c.fill()}
        else c.fill(new Path2D(paths[p.type]));
      }
    }
    c.restore();
    if(!dest&&p.color&&(p.type==='art'||p.type==='image'))tint(p.color);
  }
  const visible=(s,l,f)=>l.type!=='audio'&&Scene.rig.visible(s,l,f);
  // WebKitGTK rasterizes a detailed SVG again on every drawImage. Keep one
  // static backdrop per desktop preview surface. Only a 16:9 image at 4×
  // its default 320px width maps exactly to the full video frame.
  const backdrops=new WeakMap();
  function backdrop(canvas,img){
    if(!img||img.width*9!==img.height*16)return;
    const last=backdrops.get(canvas);
    if(last?.img===img)return last.bitmap;
    const entry={img};
    backdrops.set(canvas,entry);
    const prefix='data:image/svg+xml;base64,';
    if(!img.src?.startsWith(prefix))return;
    const xml=atob(img.src.slice(prefix.length));
    if(/<(?:[\w.-]+:)?(?:animate\w*|set|discard|image|style|foreignObject)\b|animation\s*:/i.test(xml))return;
    const bitmap=document.createElement('canvas');
    bitmap.width=1280;bitmap.height=720;
    bitmap.getContext('2d').drawImage(img,0,0,1280,720);
    entry.bitmap=bitmap;
    return bitmap;
  }
  const views=new WeakMap();
  const view=canvas=>views.get(canvas)||LipArt.full;
  function draw(canvas,s,f,assets,transparent=false,shaderWidth=1280,options={}) {
    const dst=canvas.getContext('2d');
    const {poses,camera}=options.performance||LipArt.performance(s,f,assets,options.take);
    const shot=options.view||camera;
    views.set(canvas,shot);
    let issue;
    if(transparent){
      dst.save();dst.setTransform(1,0,0,1,0,0);dst.clearRect(0,0,canvas.width,canvas.height);dst.restore();
    }
    else {dst.fillStyle='#0b0b16';dst.fillRect(0,0,canvas.width,canvas.height)}
    dst.save();
    dst.translate(shot.x,shot.y);dst.scale(shot.z,shot.z);
    let canCache=window.mooncutDesktop&&options.preview&&shot.z===1;
    for(const l of options.layers||Scene.rig.tree(s,null,true))if(poses.get(l.id)!==false&&visible(s,l,f)){
      const p=Scene.pose(s,l,f);
      p.talk=poses.get(l.id);
      if(Scene.isShader(l)){
        issue=ShaderArt.sceneFrame(dst,s,l,p,f,assets,shaderWidth,options.clip??(s===scene?Scenes.timing():undefined));
        continue;
      }
      if(!p.opacity)continue;
      dst.globalAlpha=p.opacity;
      if(canCache&&p.type==='image'&&!p.crop&&!p.color&&!p.rotation&&p.x===640&&p.y===360&&p.scale===4){
        canCache=false;
        const bitmap=backdrop(canvas,assets.get(p.asset));
        if(bitmap){dst.drawImage(bitmap,0,0);continue}
      }
      if(p.type==='art'||(p.type==='image'&&p.color)){
        paint(p,Scene.sourceFrame(s,l,f),assets);
        dst.drawImage(layer,0,0,canvas.width,canvas.height);
      }else paint(p,f,assets,dst);
    }
    dst.restore();
    return issue;
  }
  function hit(s,f,assets,x,y,accept){
    const {poses}=LipArt.performance(s,f,assets);
    return Scene.rig.tree(s,null,true).findLast(l=>{
      if(accept&&!accept(l)||poses.get(l.id)===false||!visible(s,l,f)||l.type==='background')return false;
      const p=Scene.pose(s,l,f);if(p.opacity<.05)return false;
      p.talk=poses.get(l.id);
      // The rig editor can pan beyond the video frame. Sample a pixel on
      // the scratch surface even when the requested point is off that frame.
      const u=Math.floor(x),v=Math.floor(y);
      const dx=u<0||u>=layer.width?640-u:0,dy=v<0||v>=layer.height?360-v:0;
      p.x+=dx;p.y+=dy;
      paint(p,Scene.sourceFrame(s,l,f),assets);
      return c.getImageData(u+dx,v+dy,1,1).data[3]>100;
    });
  }
  function thumbnail(thumb,s,l,assets){
    const f=Math.floor((Scene.start(s,l)+Scene.finish(s,l))/2);
    const p=Scene.pose(s,l,f);
    if(Scene.isShader(l)){
      ShaderArt.sceneFrame(thumb.getContext('2d'),s,l,p,f,assets,160);
      return;
    }
    Object.assign(p,{x:640,y:360,scale:1,rotation:0});
    if(l.type==='art')p.age=14;
    paint(p,f,assets);
    const size=l.crop?Math.max(l.crop[2],l.crop[3])*1.12:l.type==='image'?330:Scene.shapes.includes(l.type)?Math.max(l.width,l.height)*1.1:760;
    thumb.getContext('2d').drawImage(layer,640-size/2,360-size/2,size,size,0,0,68,68);
  }
  return {draw,hit,thumbnail,imageSize,bounds,view};
})();
