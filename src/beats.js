// Find the frames where a recording hits, so a direction such as "flash on
// every beat" can follow the actual music. The director cannot hear audio.
const Beats=(()=>{
  const S=typeof module!=='undefined'?require('./scene.js'):Scene;
  const found=new WeakMap();
  // Hits closer than a fifth of a second read as one flash. The rise is in
  // log loudness, so the floor is the same for a quiet or loud recording.
  const gap=6,floor=.15,bands=[[150,1],[0,.5]];
  // Loudness per 30 fps frame for the bass, where kicks live, and the whole mix.
  function loudness(buffer,cutoff){
    const frames=S.audioFrames(buffer),values=new Float32Array(frames),samples=buffer.sampleRate/S.fps;
    const blend=cutoff?1-Math.exp(-2*Math.PI*cutoff/buffer.sampleRate):1;
    for(let c=0;c<buffer.numberOfChannels;c++){
      const data=buffer.getChannelData(c);
      let held=0;
      for(let f=0;f<frames;f++){
        const lo=Math.floor(f*samples),hi=Math.min(data.length,Math.floor((f+1)*samples));
        let power=0;
        for(let i=lo;i<hi;i++){held+=(data[i]-held)*blend;power+=held*held}
        values[f]+=power/Math.max(1,hi-lo);
      }
    }
    for(let f=0;f<frames;f++)values[f]=Math.sqrt(values[f]/buffer.numberOfChannels);
    return values;
  }
  function strength(buffer){
    const frames=S.audioFrames(buffer),rise=new Float32Array(frames);
    if(!frames||!buffer.numberOfChannels)return rise;
    const whole=loudness(buffer,0),peak=whole.reduce((a,b)=>Math.max(a,b),0);
    if(peak<1e-4)return rise;
    for(const [cutoff,weight] of bands){
      const level=(cutoff?loudness(buffer,cutoff):whole).map(v=>Math.log1p(20*v/peak));
      // Nothing comes before the first frame. Count it when the sound falls
      // away afterwards, which separates a hit from a tone that just starts.
      const after=level.slice(1,gap+1);
      rise[0]+=weight*Math.max(0,level[0]-(after.length?Math.min(...after):level[0]));
      for(let f=1;f<frames;f++)rise[f]+=weight*Math.max(0,level[f]-level[f-1]);
    }
    return rise;
  }
  function onsets(buffer){
    if(found.has(buffer))return found.get(buffer);
    const rise=strength(buffer),frames=rise.length,picks=[],hits=[];
    // Compare each rise with the second of sound around it, so a busy
    // passage needs a clearer hit than a sparse one.
    const sums=new Float64Array(frames+1);
    for(let f=0;f<frames;f++)sums[f+1]=sums[f]+rise[f];
    for(let f=0;f<frames;f++){
      const lo=Math.max(0,f-15),hi=Math.min(frames,f+16);
      if(rise[f]>floor+1.5*(sums[hi]-sums[lo])/(hi-lo)&&rise[f]>=(rise[f-1]||0)&&rise[f]>(rise[f+1]||0))picks.push(f);
    }
    // The strongest hit wins its neighborhood. Ties go to the earlier frame.
    picks.sort((a,b)=>rise[b]-rise[a]||a-b);
    for(const f of picks)if(hits.every(hit=>Math.abs(hit-f)>=gap))hits.push(f);
    hits.sort((a,b)=>a-b);
    found.set(buffer,hits);
    return hits;
  }
  // Timeline frames for one sound layer, following its start, the chosen
  // passage and every cut, gap and move.
  function frames(s,l,buffer){
    if(!buffer)return [];
    const hits=onsets(buffer),out=[];
    for(const part of S.segments(s,l)){
      const shift=part.from-S.audioRange(l,part,buffer).offset;
      for(const hit of hits)if(hit+shift>=part.from&&hit+shift<=part.to)out.push(hit+shift);
    }
    return out.sort((a,b)=>a-b);
  }
  function soundtrack(clip){
    const m=clip?.music;
    if(!m?.volume||m.from>=clip.from+clip.scene.length||m.end<=clip.from)return;
    const M=typeof module!=='undefined'?require('./movie.js'):Movie;
    const hits=new Set(onsets(m.buffer)),beats=[];
    for(let f=0;f<clip.scene.length;f++){
      const at=clip.from+f;
      if(M.musicLevel(m,at)&&hits.has(Math.floor(M.musicPosition(m,at))))beats.push(f);
    }
    return beats;
  }
  return {onsets,frames,strength,soundtrack};
})();
if(typeof module!=='undefined')module.exports=Beats;
