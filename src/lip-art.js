// Resolve the mouth and the camera once for this movie frame. There are no
// wall-clock animations here: seeking and offline encoding sample the same pose.
const LipArt=(()=>{
  const full={x:0,y:0,z:1},rest=['rest',0];
  const nearby={
    rest:['closed','single','teeth','mid'],closed:['rest','single','teeth','mid'],
    // Even a two-pose rig should use its speaking pose for every vowel.
    mid:['wide','open','teeth','round','fv'],open:['mid','wide','round','teeth','fv'],
    wide:['mid','teeth','open','round','fv'],round:['open','mid','wide','teeth','fv'],
    teeth:['fv','wide','mid'],fv:['teeth','mid','closed']
  };
  function target(s,part,f){
    const p=Scene.pose(s,part,f);
    const [x,y]=Array.isArray(p.lips)?p.lips:p.type==='art'?[-118+140*p.hug,-38]:[0,0];
    return Scene.rig.point(Scene.rig.matrix(p),x,y);
  }
  function closeUp(s,part,f,z){
    if(z<=1)return full;
    const [x,y]=target(s,part,f);
    // Aim just above the lips and keep the crop inside the original frame.
    return {x:Scene.clamp(640-z*x,1280*(1-z),0),y:Scene.clamp(435-z*y,720*(1-z),0),z};
  }
  function performance(s,f,assets,take){
    const poses=new Map(),lines=new Map();
    let camera=full;
    for(const l of s.layers)if(l.speech){
      const cue=Scene.speech.sample(s,l,f,assets);
      if(cue)lines.set(l.speech.actor,{cue,zoom:l.speech.zoom});
    }
    if(take){lines.delete(take.actor);lines.set(take.actor,take)}
    const speak=(parts,{cue=rest,zoom=1}={})=>{
      const [shape]=cue;
      const neutral=parts.find(l=>l.lips==='rest')||parts.find(l=>l.lips==='closed')||parts.find(l=>l.lips==='single');
      const anchor=neutral||parts[0];
      if(!anchor)return;
      if(zoom>1&&Scene.rig.visible(s,anchor,f))camera=closeUp(s,anchor,f,zoom);
      // A lone mouth-open (or any other single pose) has nothing to
      // swap with. Give it a real cue, just like a drawing named mouth.
      if(parts.length===1){
        poses.set(anchor.id,cue);
      }else{
        // Some SVGs use "mouth" for the idle pose alongside named poses.
        // Never leave all of those drawings stacked over the moving one.
        const shown=[shape,...nearby[shape]].map(k=>parts.find(l=>l.lips===k)).find(Boolean)||anchor;
        for(const part of parts)if(part!==shown)poses.set(part.id,false);
        if(!neutral||parts.every(l=>['rest','closed','single'].includes(l.lips)))poses.set(shown.id,cue);
      }
    };
    const groups=new Map();
    for(const l of s.layers)if(l.lips){
      const root=Scene.speech.drawing(s,l);
      if(!groups.has(root))groups.set(root,[]);
      groups.get(root).push(l);
    }
    // Swaps also need a resting pose when there's no dialogue in the scene.
    for(const [root,parts] of groups)if(!lines.has(root.id))speak(parts);
    for(const [id,line] of lines){
      const root=Scene.get(s,id);
      if(root)speak(groups.get(root)||(root.type==='art'?[root]:[]),line);
    }
    return {poses,camera};
  }
  const sizes={rest:[1,.1],closed:[1,.12],teeth:[1.04,.3],fv:[.84,.26],mid:[.88,.63],wide:[1.1,.56],round:[.56,.94],open:[.94,1.12]};
  // A separate line drawing can have a transparent center. Pick the
  // smile's own bounds before falling through the gap to the cheek.
  function smilePart(l){
    return l.type==='image'&&l.crop&&l.crop[3]<l.crop[2]*.85&&
      [l.name,l.role].some(n=>/(?:^|[ _-])(?:smile|grin|lips?|mouth)(?:[ _-]\d+)?$/i.test(n)&&
        !/\b(?:head|face|nose|muzzle|cheeks?)\b/i.test(n));
  }
  function findSmile(s,parts,f,x,y){
    return parts.findLast(l=>{
      if(!smilePart(l)||!Scene.rig.visible(s,l,f))return false;
      const p=Scene.pose(s,l,f);
      if(p.scale<=0||!p.opacity)return false;
      const [dx,dy]=Scene.rig.point(Scene.rig.inverse(Scene.rig.matrix(p)),x,y);
      return Math.abs(dx)<=l.crop[2]/2&&Math.abs(dy)<=Math.max(l.crop[3]/2,l.crop[2]*.15);
    });
  }
  function image(c,img,p){
    const [x,y,w,h]=p.crop,draw=()=>c.drawImage(img,x,y,w,h,-w/2,-h/2,w,h);
    const cue=p.talk;
    if(!cue)return draw();
    const [shape,level]=cue;
    if(!Array.isArray(p.lips)){
      // A closed line cannot open by scaling its height. Keep the original
      // at rest and substitute an opening only while the actor speaks.
      if(p.lips==='closed'||p.lips==='rest'||h<.36*w){
        if(shape==='rest'||shape==='closed')return draw();
        return paint(c,0,0,w,cue);
      }
      const [sx,sy]=sizes[shape];
      c.scale(sx,sy*(.72+.0028*level));
      return draw();
    }
    if(shape==='rest'||!level)return draw();
    if(smilePart(p)&&h<.4*w){
      if(shape==='closed')return draw();
      return paint(c,...p.lips,cue);
    }
    if(p.lipStyle==='original'){
      const posed=smile(img,p);
      if(posed)return c.drawImage(posed,-w/2,-h/2,w,h);
      // A blank spot has no old ink to cover. Sampling past the edge of
      // the face for a replacement patch could leave a dark rectangle.
      draw();
      return paint(c,...p.lips,cue);
    }
    draw();
    if(shape!=='closed')paint(c,...p.lips,cue,swatch(img,p));
  }
  // Keep a painted smile's own teeth, outline and shading. The two corners
  // and the upper/lower lip move while the surrounding cheek stays fixed.
  // Work from the original each time so seeking never compounds a pose.
  const textures=new WeakMap();
  function smile(img,p){
    const [sx,sy,w,h]=p.crop,[x,y,width]=p.lips,[shape,level]=p.talk;
    const k=Math.min(2,1600/w,1000/h),key=p.crop.join(',');
    let tex=textures.get(img);
    if(tex?.key!==key){
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(w*k);canvas.height=Math.ceil(h*k);
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,sx,sy,w,h,0,0,canvas.width,canvas.height);
      const base=ctx.getImageData(0,0,canvas.width,canvas.height);
      tex={key,canvas,ctx,base};textures.set(img,tex);
    }
    const pose=[x,y,width,shape,Math.round(level/10)].join(',');
    if(tex.pose===pose)return tex.canvas;
    const {ctx,canvas,base}=tex,W=canvas.width,H=canvas.height;
    const u=(x/w+.5)*W,v=(y/h+.5)*H,d=width*k;
    const left=Math.max(0,Math.floor(u-.8*d)),right=Math.min(W,Math.ceil(u+.8*d));
    const top=Math.max(0,Math.floor(v-.36*d)),bottom=Math.min(H,Math.ceil(v+.5*d));
    if(tex.area)ctx.putImageData(base,0,0,...tex.area);
    tex.area=null;tex.pose=null;
    if(right<=left||bottom<=top||W<2||H<2)return null;
    // Stretching a flat fill is invisible. Detect it once per marker,
    // including in older projects, and use the drawn mouth for that spot.
    const marker=p.lips.join(',');
    if(tex.marker!==marker){
      tex.marker=marker;tex.detail=false;
      for(let i=-4;i<=4&&!tex.detail;i++){
        const column=Math.round(u+i*d*.09);
        if(column<0||column>=W)continue;
        const row=Scene.clamp(Math.round(v),0,H-1);
        const a=4*(row*W+column);
        for(let j=Math.max(top,Math.floor(v-.23*d));j<Math.min(bottom,v+.24*d);j++){
          const b=4*(j*W+column);
          for(let channel=0;channel<4;channel++)if(Math.abs(base.data[a+channel]-base.data[b+channel])>36){
            tex.detail=true;break;
          }
          if(tex.detail)break;
        }
      }
    }
    if(!tex.detail)return null;
    tex.pose=pose;
    tex.area=[left,top,right-left,bottom-top];
    const result=ctx.createImageData(right-left,bottom-top),data=base.data;
    const [a,b]=sizes[shape],height=Math.max(.24,b*(.82+.04*Math.round(level/10)));
    // Inverse of a stretch between the lips, tapering to zero at the edge.
    function axis(pos,radius,edge,scale){
      const t=Math.abs(pos),span=radius*scale;
      return t<span?pos*(1/scale-1):Math.sign(pos)*(radius-span)*Math.max(0,edge-t)/(edge-span);
    }
    let out=0;
    for(let j=top;j<bottom;j++){
      const dy=(j-v)/d,edge=dy<0?.36:.5,radius=dy<0?.15:.26;
      const vertical=axis(dy,radius,edge,height)*d;
      const weight=Scene.clamp((edge-Math.abs(dy))/(edge-radius),0,1);
      for(let i=left;i<right;i++){
        const dx=(i-u)/d;
        const px=Scene.clamp(i+weight*axis(dx,.42,.8,a)*d,0,W-1);
        const py=Scene.clamp(j+vertical*Scene.clamp((.8-Math.abs(dx))/.48,0,1),0,H-1);
        const x0=Math.min(W-2,Math.floor(px)),y0=Math.min(H-2,Math.floor(py)),fx=px-x0,fy=py-y0;
        for(let n=0;n<4;n++){
          const q=4*(y0*W+x0)+n,r=q+4*W;
          result.data[out++]=(1-fy)*((1-fx)*data[q]+fx*data[q+4])+fy*((1-fx)*data[r]+fx*data[r+4]);
        }
      }
    }
    ctx.putImageData(result,left,top);
    return canvas;
  }
  // For a smile baked into the face, sample clean skin just beside the
  // original ink. Cache the small swatch, never read back the movie frame.
  const colors=new WeakMap();
  function swatch(img,p){
    const [dx,dy,width]=p.lips,key=p.lips.join(',');
    const old=colors.get(img);
    if(old?.key===key)return old.fill;
    const [x,y,w,h]=p.crop,at=x+w/2+dx,row=y+h/2+dy;
    const sample=document.createElement('canvas');sample.width=2;sample.height=1;
    const ctx=sample.getContext('2d');
    for(const i of [0,1])ctx.drawImage(img,at+(i-.5)*width*1.26-1,row-1,2,2,i,0,1,1);
    const d=ctx.getImageData(0,0,2,1).data;
    const fill=[0,4].map(i=>'rgb('+d.subarray(i,i+3).join(',')+')');
    colors.set(img,{key,fill});return fill;
  }
  function paint(c,x,y,width,cue,skin){
    const [shape,energy]=cue;
    if(shape==='rest'||shape==='closed')return;
    c.save();c.translate(x,y);c.scale(width/100,width/100);
    if(skin){
      const gradient=c.createLinearGradient(-51,-31,51,31);
      gradient.addColorStop(0,skin[0]);gradient.addColorStop(1,skin[1]);
      c.fillStyle=gradient;c.beginPath();c.roundRect(-60,-23,120,50,11);c.fill();
    }
    // A drawn wide vowel needs room below the tooth line, even at the
    // smaller preview size. Existing painted mouths retain their own scale.
    const [w,h]=sizes[shape],bottom=46*(shape==='wide'?.85:h)*(.62+energy*.0038);
    c.scale(w,1);c.lineCap='round';c.lineJoin='round';
    c.beginPath();c.moveTo(-45,-4);
    c.bezierCurveTo(-26,shape==='round'?-20:0,23,shape==='round'?-20:0,45,-6);
    c.bezierCurveTo(47,bottom*.9,19,bottom,0,bottom);
    c.bezierCurveTo(-21,bottom,-45,bottom*.77,-45,-4);
    c.closePath();c.fillStyle='#521e32';c.fill();
    c.strokeStyle='#411f2b';c.lineWidth=6;c.stroke();
    c.clip();
    if(shape!=='round'){
      c.beginPath();c.moveTo(-41,-13);c.lineTo(41,-13);c.lineTo(38,shape==='fv'?11:4);
      c.quadraticCurveTo(0,shape==='teeth'?16:12,-38,4);c.closePath();c.fillStyle='#fff8e8';c.fill();
    }
    if(shape!=='teeth'){
      c.fillStyle='#f7828b';c.beginPath();c.ellipse(4,bottom+1,34,bottom*.37,0,0,Math.PI*2);c.fill();
    }
    c.restore();
  }
  return {full,performance,findSmile,image,paint};
})();
