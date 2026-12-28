// Work in video coordinates. The preview converts the snap distance from
// screen pixels, so both editor layouts have the same feel.
const CanvasGeometry=(()=>{
  function move({left,top,width,height},dx,dy,range){
    if(!range||(!dx&&!dy))return [dx,dy];
    function axis(delta,start,end){
      const nearest=Math.abs(start-delta)<=Math.abs(end-delta)?start:end;
      return Math.abs(nearest-delta)<=range?nearest:delta;
    }
    return [axis(dx,-left,1280-left-width),axis(dy,-top,720-top-height)];
  }
  function corner({left,top,width,height},dir){
    const east=dir.endsWith('e'),south=dir.startsWith('s');
    return {origin:[east?left:left+width,south?top:top+height],
      vx:east?width:-width,vy:south?height:-height};
  }
  function ratio({origin,vx,vy},dx,dy,range=0){
    if(!dx&&!dy)return 1;
    // Project the drag onto the diagonal. Only one scale can be applied
    // without stretching the art, so prefer the closest reachable edge.
    const size=Math.max(Math.abs(vx),Math.abs(vy));
    const min=Math.min(1,12/size);
    const raw=Math.max(min,1+(dx*vx+dy*vy)/(vx*vx+vy*vy));
    if(!range)return raw;
    let best=raw,distance=Infinity;
    for(const [v,start,end] of [[vx,origin[0],1280],[vy,origin[1],720]]){
      const target=((v>0?end:0)-start)/v;
      const diff=Math.abs(target-raw);
      // On very thin artwork, a tiny correction across the short side
      // could move the long side far away from the pointer.
      if(target>=min&&diff*Math.max(Math.abs(v),size/2)<=range&&diff<distance){
        best=target;distance=diff;
      }
    }
    return best;
  }
  function edges({left,top,width,height}){
    const gaps={left,right:1280-left-width,top,bottom:720-top-height};
    return Object.keys(gaps).filter(side=>Math.abs(gaps[side])<1e-6);
  }
  function cover(width,height,rotation=0){
    // Project the frame onto the artwork's axes. This also covers the
    // corners of the video when a background photo has been tilted.
    const rad=rotation*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
    return Math.max((1280*c+720*s)/width,(720*c+1280*s)/height);
  }
  return {move,corner,ratio,edges,cover};
})();
if(typeof module!=='undefined')module.exports=CanvasGeometry;
