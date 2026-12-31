// The outline belongs to the editor. The preview canvas itself is also
// the source for PNG and video exports and only contains the artwork.
const CanvasTransform=(()=>{
  const box=$('#resizeBox'),surface=$('#surface');
  const handle=$('#rotateHandle'),ray=$('#turnRay'),readout=$('#turnAngle');
  let bounds,turn;
  function project(x,y){
    const view=Art.view(canvas);
    return [view.x+x*view.z,view.y+y*view.z];
  }
  function placeHandle(){
    if(!bounds||box.hidden||drag?.rotate||drag?.resize)return;
    const r=canvas.getBoundingClientRect(),b=box.getBoundingClientRect();
    const reach=parseFloat(getComputedStyle(handle).getPropertyValue('--reach'));
    const half=handle.offsetWidth/2,x=b.left+b.width/2,y=b.top+b.height/2;
    const [u,v]=project(...turn.origin);
    const px=r.left+u*r.width/1280,py=r.top+v*r.height/720;
    // Prefer an outside edge. For full-frame art turn the stem inward.
    // Leave both the pivot and the middle of a small drawing easy to grab.
    const spots=[
      [x,b.top-reach,0],[x,b.bottom+reach,180],[b.right+reach,y,90],[b.left-reach,y,-90],
      [x,b.top+reach,180],[x,b.bottom-reach,0],[b.right-reach,y,-90],[b.left+reach,y,90]
    ];
    const fits=([a,d])=>a-half>=r.left&&a+half<=r.right&&d-half>=r.top&&d+half<=r.bottom;
    const clear=([a,d])=>Math.min(Math.hypot(a-px,d-py),Math.hypot(a-x,d-y))>half+10;
    const [left,top,stem]=spots.find(p=>fits(p)&&clear(p))||spots.find(fits)||spots[4];
    handle.style.setProperty('--grip-x',left-b.left+'px');
    handle.style.setProperty('--grip-y',top-b.top+'px');
    handle.style.setProperty('--stem',stem+'deg');
  }
  new ResizeObserver(placeHandle).observe(surface);
  function update(){
    if(surface.dataset.snap)delete surface.dataset.snap;
    box.classList.toggle('turning',!!drag?.rotate);
    if(drag?.rotate){showTurn(drag.rotate);return}
    bounds=null;
    const l=Scene.get(scene,focusLayer);
    MotionDesigner.update();
    if(MotionDesigner.active||playing||recording||picked.size>1||!Rig.visual(l)||!Rig.visible(scene,l,frame)){
      box.hidden=true;return;
    }
    const parts=Scene.members(scene,l);
    if(parts.some(part=>part.locked)){box.hidden=true;return}
    bounds=Workspace.bounds(scene,l,frame,{parts,skipTransparent:true});
    if(!bounds){box.hidden=true;return}
    const {left,top,width,height}=bounds;
    const [x0,y0]=project(left,top),[right,bottom]=project(left+width,top+height);
    const x1=Math.max(x0,0),y1=Math.max(y0,0),x2=Math.min(1280,right),y2=Math.min(720,bottom);
    if(x2<=x1||y2<=y1){box.hidden=true;return}
    if(drag?.snap){
      const sides=CanvasGeometry.edges(bounds);
      if(sides.length)surface.dataset.snap=sides.join(' ');
    }
    box.style.setProperty('--cx',(x1+x2)/25.6+'%');
    box.style.setProperty('--cy',(y1+y2)/14.4+'%');
    box.style.setProperty('--half-width',(x2-x1)/25.6+'%');
    box.style.setProperty('--half-height',(y2-y1)/14.4+'%');
    const root=Rig.root(scene,l);
    turn=rotation(root,parts);
    const name=root.group||root.name;
    box.setAttribute('aria-label','Resize '+name);
    handle.setAttribute('aria-label','Rotate '+name);
    box.title='Drag to resize '+name+' proportionally. Use arrow keys for small adjustments.';
    if(drag?.resize){
      box.classList.toggle('inside',top*canvas.clientHeight/720<40);
      box.dataset.size=Math.round(width)+' × '+Math.round(height);
    }else delete box.dataset.size;
    box.hidden=false;
    placeHandle();
  }
  function rotation(root,parts){
    const p=Scene.pose(scene,root,frame);
    const group=parts.length>1&&!Rig.children(scene,root).length;
    if(root.pivot&&!group)return {origin:Rig.point(Rig.matrix(p),...root.pivot),start:p.rotation};
    // Measure a compound drawing along its own axes. Reusing the center
    // of its screen-aligned box after every turn would walk it sideways.
    const axis=parts.length===1?0:group?Scene.pose(scene,parts[0],frame).rotation:p.rotation;
    const aligned=axis?Workspace.bounds(scene,root,frame,{parts,skipTransparent:true,axis}):bounds;
    const origin=Rig.vector([0,0,axis,1],aligned.left+aligned.width/2,aligned.top+aligned.height/2);
    return {origin,start:p.rotation};
  }
  function showTurn({origin,hand,start,delta}){
    const [cx,cy]=project(...origin),[x,y]=project(...hand);
    const scale=canvas.clientWidth/1280;
    box.style.setProperty('--hand-x',x/12.8+'%');
    box.style.setProperty('--hand-y',y/7.2+'%');
    box.style.setProperty('--lift',y*scale<64?'-45px':'45px');
    ray.style.left=cx/12.8+'%';ray.style.top=cy/7.2+'%';
    ray.style.width=Math.hypot(x-cx,y-cy)*scale+'px';
    ray.style.transform='rotate('+Math.atan2(y-cy,x-cx)+'rad)';
    readout.textContent=Math.round(((start+delta)%360)*10)/10+'°';
  }
  function rotate(d,x,y,snap){
    const turn=d.rotate,[cx,cy]=turn.origin;
    if(Math.hypot(x-cx,y-cy)*canvas.clientWidth/1280<5)return scene;
    // Accumulate incremental turns across the ±180° seam, but always
    // transform the original drawing so its pivots never drift.
    turn.raw+=Rig.turnDelta(turn.origin,turn.hand,[x,y]);
    turn.hand=[x,y];
    const delta=snap?Math.round((turn.start+turn.raw)/15)*15-turn.start:Math.round(turn.raw*10)/10;
    const next=Scene.rotateAbout(d.base,d.l.id,delta,turn.origin,frame);
    turn.delta=delta;
    return next;
  }
  function resize(base,id,corner,dx,dy,range){
    const ratio=CanvasGeometry.ratio(corner,dx,dy,range);
    return Scene.scaleAbout(base,id,ratio,corner.origin,frame);
  }
  function fill(){
    const l=Scene.get(scene,focusLayer);
    if(!bounds||!l||drag||recording)return;
    const {left,top,width,height}=bounds;
    let factor=CanvasGeometry.cover(width,height);
    if((l.type==='image'||l.type==='rectangle')&&Scene.members(scene,l).length===1){
      const p=Scene.pose(scene,l,frame),[,,w,h]=Art.bounds(p,frame,assets);
      factor=CanvasGeometry.cover(w*p.scale,h*p.scale,p.rotation);
    }
    const dx=640-left-width/2,dy=360-top-height/2;
    if(Math.abs(factor-1)<1e-9&&Math.abs(dx)+Math.abs(dy)<1e-6)return;
    try{
      const centered=Scene.translate(scene,l.id,dx,dy,false,frame);
      const filled=Scene.scaleAbout(centered,l.id,factor,[640,360],frame);
      const part=Scene.get(filled,l.id);
      const result=Workspace.bounds(filled,part,frame,{parts:Scene.members(filled,part),skipTransparent:true});
      if(!result||result.width+1e-6<width*factor||result.height+1e-6<height*factor){
        toast('This drawing reaches its scale or position limit before it can fill the canvas.');return;
      }
      commit(filled);
    }catch(error){toast(error.message)}
  }
  box.onpointerdown=e=>{
    const dir=e.target.dataset.corner,rotating=e.target===handle;
    if((!dir&&!rotating)||drag||e.button!==0||playing||recording)return;
    e.preventDefault();
    e.target.focus({preventScroll:true});
    drag={base:scene,l:Scene.get(scene,focusLayer),pos:point(e),pointer:e.pointerId};
    if(rotating){
      drag.rotate={...turn,hand:drag.pos,raw:0,delta:0};
      canvas.style.cursor='grabbing';update();
    }else{
      drag.resize=CanvasGeometry.corner(bounds,dir);
      canvas.style.cursor=dir==='nw'||dir==='se'?'nwse-resize':'nesw-resize';
    }
    canvas.setPointerCapture(e.pointerId);
  };
  box.onkeydown=e=>{
    const dir=e.target.dataset.corner,rotating=e.target===handle;
    if((!dir&&!rotating)||drag||playing||recording||e.altKey||e.ctrlKey||e.metaKey)return;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!Object.hasOwn(arrows,e.key))return;
    e.preventDefault();e.stopPropagation();
    const [dx,dy]=arrows[e.key],step=e.shiftKey?10:1;
    try{
      if(rotating){
        commit(Scene.rotateAbout(scene,focusLayer,(dx-dy)*(e.shiftKey?15:1),turn.origin,frame));
      }else commit(resize(scene,focusLayer,CanvasGeometry.corner(bounds,dir),dx*step,dy*step));
    }
    catch(error){toast(error.message)}
  };
  return {update,resize,rotate,fill,get bounds(){return bounds}};
})();
