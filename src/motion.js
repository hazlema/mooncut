// Motion tools edit ordinary source-time keys. Keep all editor state out of the movie.
function setupMotion(S){
  const R=S.rig;
  const channels=property=>property==='position'?['x','y']:[property];
  const value=(l,k,t)=>l.keys[k]?S.sample(l.keys[k],t):l[k];
  const times=(l,property)=>[...new Set(channels(property).flatMap(k=>l.keys[k]?.map(p=>p[0])||[]))].sort((a,b)=>a-b);
  // Count distinct visible position keys on each side of the playhead.
  // The current key is extra. Keep unkeyed motion and short paths intact.
  function pathWindow(frames,frame,count){
    const before=frames.filter(f=>f<frame).reverse(),after=frames.filter(f=>f>frame);
    const from=before.length>count?before[count-1]:-Infinity;
    const to=after.length>count?after[count-1]:Infinity;
    const active=f=>f>=from&&f<=to;
    function opacity(f){
      if(active(f))return 1;
      const side=f<from?before:after;
      // Each additional key interval is dimmer, regardless of its duration.
      if(f<from?f>=side[count]:f<=side[count])return .4;
      if(f<from?f>=side[count+1]:f<=side[count+1])return .2;
      return .1;
    }
    return {active,opacity};
  }
  function time(s,l,f){
    if(!R.visible(s,l,f))throw Error('Move the playhead onto a visible clip first.');
    return S.sourceFrame(s,l,f);
  }
  function set(s,l,f,values){
    const t=time(s,l,f),keys={};
    for(const [k,v] of Object.entries(values)){
      if(!Object.hasOwn(R.controls(l),k))throw Error('This joint is pinned. Edit its rotation instead.');
      const track=structuredClone(l.keys[k]||[]);
      const first=S.segmentAt(s,l,f).source;
      if(!track.length&&t>first)track.push([first,l[k]]);
      // A neighboring path point may only have a key on the other axis.
      // Preserve its sampled position before changing this span's curve.
      if((k==='x'||k==='y')&&v!==value(l,k,t)){
        const frames=times(l,'position');
        for(const at of [frames.findLast(key=>key<t),frames.find(key=>key>t)]){
          if(at!=null&&!track.some(p=>p[0]===at))S.putKey(track,at,value(l,k,at),true);
        }
      }
      S.putKey(track,t,v,true);
      keys[k]=track;
    }
    return S.apply(s,[{id:l.id,keys}]);
  }
  function move(s,l,f,dx,dy){
    const t=time(s,l,f);
    const [x,y]=R.vector(R.inverse(R.inherited(s,l,f)),dx,dy);
    return set(s,l,f,{x:value(l,'x',t)+x,y:value(l,'y',t)+y});
  }
  function remove(s,l,f,property){
    const t=time(s,l,f),keys={};
    for(const k of channels(property)){
      const track=l.keys[k]?.filter(p=>p[0]!==t);
      if(track)keys[k]=track.length?track:null;
    }
    return S.apply(s,[{id:l.id,keys}]);
  }
  const pivot=p=>R.point(R.matrix(p),...(p.pivot||[0,0]));
  // Clamp the displayed pivot before converting the drag to parent space.
  // A close-up can show only a small rectangle of the original shot.
  function inFrame([x,y],view,inset=0){
    const left=-view.x/view.z,top=-view.y/view.z;
    return [S.clamp(x,left+inset,left+1280/view.z-inset),
      S.clamp(y,top+inset,top+720/view.z-inset)];
  }
  // Only align the adjacent spans we actually edit. Director paths can have
  // different X and Y times (for instance a single Y key at an arc's apex).
  function neighbors(l,property,t){
    const list=times(l,property),i=list.indexOf(t);
    if(i<0)return {};
    return {prev:list[i-1],next:list[i+1]};
  }
  function editCurve(s,l,f,property,edit){
    const t=time(s,l,f),{prev,next}=neighbors(l,property,t);
    if(prev==null&&next==null)throw Error('Choose a key with an adjacent segment.');
    const keys={};
    for(const k of channels(property)){
      const track=keys[k]=structuredClone(l.keys[k]||[]);
      const key=at=>at==null?null:S.putKey(track,at,value(l,k,at),true);
      const a=key(prev),b=key(t),c=key(next);
      edit(k,a,b,c);
    }
    return S.apply(s,[{id:l.id,keys}]);
  }
  function shape(s,l,f,mode,side,delta){
    return editCurve(s,l,f,'position',(k,a,b,c)=>{
      const h=b[2]??={};
      h.mode=mode;
      if(side){
        h[side]=delta[k==='x'?0:1];
        if(mode==='smooth')h[side==='in'?'out':'in']=-h[side];
        return;
      }
      const tangent=((c||b)[1]-(a||b)[1])/(a&&c?6:3);
      if(a){
        h.in=mode==='smooth'?-tangent:mode==='corner'&&h.in!=null?h.in:(a[1]-b[1])/3;
        if(mode==='straight')(a[2]??={}).out=-h.in;
      }
      if(c){
        h.out=mode==='smooth'?tangent:mode==='corner'&&h.out!=null?h.out:(c[1]-b[1])/3;
        if(mode==='straight')(c[2]??={}).in=-h.out;
      }
    });
  }
  function timing(s,l,f,property,ease){
    return editCurve(s,l,f,property,(k,a,b,c)=>{
      if(!c)throw Error('Choose the start of a segment.');
      const h=b[2]??={};
      delete h.range;
      h.ease=ease;
    });
  }
  function handles(s,l,f){
    const t=S.sourceFrame(s,l,f),{prev,next}=neighbors(l,'position',t);
    const [x,y]=pivot(S.pose(s,l,f)),m=R.inherited(s,l,f);
    const h=['x','y'].map(k=>l.keys[k]?.find(p=>p[0]===t)?.[2]);
    const result=[];
    for(const [side,at] of [['in',prev],['out',next]]){
      if(at==null)continue;
      let d=h.map(c=>c?.[side]||0);
      if(!Math.hypot(...d))d=['x','y'].map(k=>(value(l,k,at)-value(l,k,t))/3);
      const [dx,dy]=R.vector(m,...d);
      result.push({side,x:x+dx,y:y+dy,mode:h[0]?.mode||'corner'});
    }
    return result;
  }
  const presets={bounce:'y',float:'y','slide left':'x','slide right':'x',zoom:'scale',spin:'rotation'};
  // Fit the two cubic controls to the interior frames, holding both endpoints
  // fixed. Split at the largest residual until the result is subpixel.
  function fit(samples,a,b){
    const start=samples[a],end=samples[b];
    let xx=0,xy=0,yy=0,xv=0,yv=0;
    for(let f=a+1;f<b;f++){
      const t=(f-a)/(b-a),u=1-t,x=3*u*u*t,y=3*u*t*t;
      const v=samples[f]-start-(end-start)*t*t*(3-2*t);
      xx+=x*x;xy+=x*y;yy+=y*y;xv+=x*v;yv+=y*v;
    }
    const det=xx*yy-xy*xy;
    const out=det?(xv*yy-yv*xy)/det:xx?xv/(2*xx):(end-start)/3;
    const incoming=det?(yv*xx-xv*xy)/det:out;
    const keys=[[a,start,{out}],[b,end,{in:incoming}]];
    let error=0,split;
    for(let f=a+1;f<b;f++){
      const d=Math.abs(S.sample(keys,f)-samples[f]);
      if(d>error){error=d;split=f}
    }
    return {a,b,out,incoming,error,split};
  }
  function convert(s,l){
    const k=presets[l.motion];
    if(!k)throw Error('Choose a motion preset first.');
    const span=l.type==='folder'?R.span(s,l,true)[0]:l.segments?l:S.segments(s,l)[0];
    if(!span)throw Error('This layer has no motion to convert.');
    const {from,to}=span,values=[];
    const [lo,hi]=S.ranges(l)[k];
    for(let f=from;f<=to;f++){
      const v=S.basePose(s,l,f,f)[k];
      if(v<lo||v>hi)throw Error('The preset goes beyond this property’s keyframe limits.');
      values[f]=v;
    }
    // Include cut-away source frames so restoring a clip also restores motion.
    const existing=l.keys[k]||[],outside=existing.filter(([t])=>t<from||t>to);
    const times=[...new Set([from,...existing.map(p=>p[0]).filter(t=>t>from&&t<to),to])];
    const spans=times.slice(1).map((b,i)=>fit(values,times[i],b));
    const tolerance=k==='scale'?.0001:k==='rotation'?.01:.2;
    while(spans.length){
      const worst=spans.reduce((a,b)=>a.error>=b.error?a:b);
      if(worst.error<tolerance)break;
      if(spans.length+outside.length>=239)throw Error('This motion needs more than 240 keys to convert accurately.');
      const {a,b,split}=worst;
      spans.splice(spans.indexOf(worst),1,fit(values,a,split),fit(values,split,b));
    }
    const track=[[from,values[from],{}]];
    for(const {b,out,incoming} of spans){
      track.at(-1)[2].out=out;
      track.push([b,values[b],{in:incoming}]);
    }
    return S.apply(s,[{id:l.id,set:{motion:'still'},keys:{[k]:[...outside,...track].sort((a,b)=>a[0]-b[0])}}]);
  }
  return {presets,convert,channels,value,times,pathWindow,time,set,move,remove,pivot,inFrame,neighbors,shape,timing,handles};
}
if(typeof module!=='undefined')module.exports=setupMotion(require('./scene.js'));
