// Build a seekable clock once per scene revision. Sampling the decoded clips
// (rather than a live analyser) also works with preview sound switched off.
const ShaderClock=(()=>{
  const S=typeof module!=='undefined'?require('./scene.js'):Scene;
  const M=typeof module!=='undefined'?require('./movie.js'):Movie;
  const envelopes=new WeakMap(),clocks=new WeakMap();
  const pace=level=>.35+level*1.4;
  function envelope(buffer){
    if(envelopes.has(buffer))return envelopes.get(buffer);
    // A short scene can use a passage anywhere in the recording.
    const frames=S.audioFrames(buffer);
    const values=new Float32Array(frames),samples=buffer.sampleRate/S.fps;
    for(let c=0;c<buffer.numberOfChannels;c++){
      const data=buffer.getChannelData(c);
      for(let f=0;f<frames;f++){
        const lo=Math.floor(f*samples),hi=Math.min(data.length,Math.floor((f+1)*samples));
        let power=0;
        for(let i=lo;i<hi;i++)power+=data[i]*data[i];
        values[f]+=power/Math.max(1,hi-lo);
      }
    }
    for(let i=0;i<frames;i++)values[i]=Math.sqrt(values[i]/buffer.numberOfChannels);
    const peak=Math.max(.01,values.slice().sort()[Math.floor(frames*.96)]);
    for(let i=0;i<frames;i++)values[i]=S.clamp((values[i]-.001)/peak,0,1);
    envelopes.set(buffer,values);
    return values;
  }
  function build(s,bg,resolve,clip){
    const levels=new Float32Array(s.length),times=new Float64Array(s.length);
    let linked=false;
    for(const l of s.layers){
      if(!(bg.audioSource==='*'||bg.audioSource===l.id)||!S.audible(s,l))continue;
      const buffer=resolve(l);
      if(!buffer)continue;
      linked=true;
      const values=envelope(buffer);
      for(const part of S.segments(s,l)){
        const volume=S.audioVolume(l,part);
        if(!volume)continue;
        const {from,to}=part,{offset}=S.audioRange(l,part,buffer);
        for(let f=from;f<=to;f++){
          const v=(values[offset+f-from]||0)*volume*S.audioFadeLevel(part,f);
          levels[f]+=v*v;
        }
      }
    }
    const music=clip?.music;
    if(music?.volume&&(bg.audioSource==='*'||bg.audioSource==='@music')&&
       music.from<clip.from+s.length&&music.end>clip.from){
      linked=true;
      const values=envelope(music.buffer);
      for(let f=0;f<s.length;f++){
        const at=clip.from+f,level=M.musicLevel(music,at);
        if(!level)continue;
        const v=(values[Math.floor(M.musicPosition(music,at))]||0)*level;
        levels[f]+=v*v;
      }
    }
    let phase=0,level=0;
    for(let f=0;f<s.length;f++){
      level+=(Math.min(1,Math.sqrt(levels[f]))-level)*Math.min(1,8/S.fps);
      levels[f]=level;times[f]=phase;
      // Integrate the artist's speed track. Multiplying frame by the
      // current speed instead would jump backwards during a slowdown.
      const speed=bg.keys.speed?S.sample(bg.keys.speed,f):bg.speed;
      phase+=speed*(linked?pace(level):1)/S.fps;
    }
    return {times,levels};
  }
  function at(s,bg,resolve,f,clip){
    let clock=clocks.get(s);
    // Moving a scene changes its music without changing its layer objects.
    if(!clock||clock.music!==clip?.music||clock.from!==clip?.from){
      clock={...build(s,bg,resolve,clip),music:clip?.music,from:clip?.from};
      clocks.set(s,clock);
    }
    const time=clock.times[f],delta=f?time-clock.times[f-1]:clock.times[1]??1/S.fps;
    return {time,level:clock.levels[f],delta};
  }
  return {build,at,pace};
})();
if(typeof module!=='undefined')module.exports=ShaderClock;
