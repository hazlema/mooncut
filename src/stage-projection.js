// Orthographic camera. x runs along the wall, d towards the audience and
// h up. In the isometric preset the three unit axes have equal screen length.
const StageProjection=(()=>{
  const iso=Math.asin(1/Math.sqrt(3))*180/Math.PI;
  const depth=720;
  function camera(width,height,yaw,pitch,fold){
    const a=yaw*Math.PI/180,b=pitch*Math.PI/180;
    const c=Math.cos(a),s=Math.sin(a),v=Math.sin(b),u=Math.cos(b);
    const w=1280*c+depth*Math.abs(s);
    const h=(1280*Math.abs(s)+depth*c)*v+fold*u;
    const k=Math.min(width/(w+130),height/(h+120));
    const ox=(width-w*k)/2+Math.max(0,s)*depth*k;
    const oy=(height-h*k)/2+(fold*u-Math.min(0,s)*1280*v)*k;
    const point=(x,d,z=0)=>[ox+k*(c*x-s*d),oy+k*(v*(s*x+c*d)-u*z)];
    // Both surfaces meet on the same row of the original artwork.
    const wall=[k*c,k*s*v,0,k*u,...point(0,0,fold)];
    const floor=[k*c,k*s*v,-k*s,k*c*v,...point(0,0)];
    function place(x,foot){
      const d=Math.max(0,(foot-fold)*depth/(720-fold));
      const [left,top]=point(x,d,Math.max(0,fold-foot));
      return {left,top,order:s*x+c*d,d};
    }
    return {point,wall,floor,place,k};
  }
  return {camera,depth,iso};
})();
if(typeof module!=='undefined')module.exports=StageProjection;
