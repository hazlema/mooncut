// Optional third key item. Handles are offsets from the key, in layer units.
// Plain [frame, value] pairs retain Mooncut's original smoothstep exactly.
const Curves=(()=>{
  const easing={linear:t=>t,in:t=>t*t,out:t=>t*(2-t),both:t=>t*t*(3-2*t)};
  const mix=(a,b,t)=>a+(b-a)*t;
  function valid(c){
    if(!c||typeof c!=='object'||Array.isArray(c))return false;
    return Object.entries(c).every(([k,v])=>{
      if(k==='ease')return typeof v==='string'&&Object.hasOwn(easing,v);
      if(k==='mode')return ['smooth','corner','straight'].includes(v);
      if(k==='range')return c.ease&&Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&0<=v[0]&&v[0]<v[1]&&v[1]<=1;
      return (k==='in'||k==='out')&&Number.isFinite(v)&&Math.abs(v)<=50000;
    });
  }
  function parameter(c,t){
    if(!c?.ease)return t;
    const fn=easing[c.ease];
    if(!c.range)return fn(t);
    const [a,b]=c.range,span=fn(b)-fn(a);
    return span>1e-12?(fn(mix(a,b,t))-fn(a))/span:t;
  }
  function sample(left,right,t){
    const [,a,c]=left,[,b,d]=right;
    if(t===1)return b;
    const u=parameter(c,t);
    if(c?.out==null&&d?.in==null)return c?.ease?mix(a,b,u):a+(b-a)*u*u*(3-2*u);
    const v=1-u;
    return a+3*v*v*u*(c?.out||0)+3*v*u*u*((b-a)+(d?.in||0))+u*u*u*(b-a);
  }
  // de Casteljau subdivision. Splitting an eased segment also subdivides
  // its time function so every existing frame stays in the same place.
  function split(left,right,f){
    const t=(f-left[0])/(right[0]-left[0]),a=left[1],b=right[1];
    const c=left[2]??={},d=right[2]??={},mid={};
    const u=parameter(c,t);
    const linear=c.ease&&c.out==null&&d.in==null;
    const p=mix(a,a+(c.out??(linear?(b-a)/3:0)),u);
    const q=mix(a+(c.out??(linear?(b-a)/3:0)),b+(d.in??(linear?(a-b)/3:0)),u);
    const r=mix(b+(d.in??(linear?(a-b)/3:0)),b,u);
    const s=mix(p,q,u),v=mix(q,r,u),n=mix(s,v,u);
    c.out=p-a;d.in=r-b;mid.in=s-n;mid.out=v-n;
    if(c.ease){
      mid.ease=c.ease;
      if(c.ease!=='linear'){
        const [lo,hi]=c.range||[0,1],cut=mix(lo,hi,t);
        c.range=[lo,cut];mid.range=[cut,hi];
      }
    }
    return [f,n,mid];
  }
  function put(track,f,n,preserve=false){
    const i=track.findIndex(p=>p[0]>=f);
    if(i<0){track.push([f,n]);return track.at(-1)}
    if(track[i][0]===f){track[i][1]=n;return track[i]}
    const key=preserve&&i>0?split(track[i-1],track[i],f):[f,n];
    key[1]=n;track.splice(i,0,key);
    return key;
  }
  return {sample,valid,put};
})();
if(typeof module!=='undefined')module.exports=Curves;
