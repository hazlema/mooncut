// A line is a regular sound layer. Its mouth cues use the recording's clock,
// so all the existing clip moves, cuts, source offsets and saves apply to both.
function setupSpeech(S){
  const {rig,get,clamp,fps}=S;
  const shapes=['rest','closed','mid','wide','round','open','teeth','fv'];
  const aliases={a:'closed',b:'teeth',c:'wide',d:'open',e:'round',f:'round',g:'fv',h:'mid',x:'rest'};
  function shape(name){
    const key=name?.toLowerCase().replace(/[\s_-]/g,'');
    if(key==='mouth')return 'single';
    if(!key?.startsWith('mouth'))return;
    const suffix=key.slice(5);
    if(shapes.includes(suffix))return suffix;
    if(Object.hasOwn(aliases,suffix))return aliases[suffix];
  }
  const bear=l=>l?.type==='art'&&l.source==='bear';
  function drawing(s,l){
    if(bear(l))return l;
    if(!l?.svg)return;
    return rig.svgRoot(s,l);
  }
  function mouths(s,root){
    if(bear(root))return [root];
    if(!root?.svg)return [];
    return s.layers.filter(p=>p.lips&&p.svg?.asset===root.svg.asset&&drawing(s,p)===root);
  }
  function actor(s,l){
    const root=drawing(s,l);
    if(root&&mouths(s,root).length)return root;
  }
  const defaults={voice:'af_heart',speed:1,pitch:0};
  // Voicecaster stock IDs are distinct from local voices and recordings.
  // A profile travels with actors and presets, a target duration only with a line.
  const isSound=id=>typeof id==='string'&&/^voice_vc_[a-zA-Z0-9_-]{8,100}$/.test(id);
  const validSeconds=n=>typeof n==='number'&&Number.isInteger(n*10)&&n>=1&&n<=60;
  function estimateSeconds(text){
    const words=text.trim().split(/\s+/).filter(Boolean).length;
    const pauses=(text.match(/[.!?…]+\s/g)||[]).length*.32+(text.match(/[,;:]\s/g)||[]).length*.16;
    return Math.max(2,Math.ceil((words/2.35+pauses+.95)*10)/10);
  }
  function profile({voice,speed,pitch,voiceName,direction}){
    return isSound(voice)?{voice,voiceName,direction}:{voice,speed,pitch};
  }
  const validSettings=v=>v&&typeof v.voice==='string'&&(isSound(v.voice)?
    typeof v.voiceName==='string'&&!!v.voiceName.trim()&&v.voiceName.length<=64&&
    typeof v.direction==='string'&&v.direction.length<=500:
    /^(?:[ab][fm]_[a-z]{1,24}|recording)$/.test(v.voice)&&
    Number.isFinite(v.speed)&&v.speed>=.6&&v.speed<=1.5&&Number.isFinite(v.pitch)&&Math.abs(v.pitch)<=8);
  function validate(s,l){
    if(l.voice!==undefined&&(!(l.svg||bear(l))||!validSettings(l.voice)))throw Error('Check the actor’s voice settings.');
    if(l.lipStyle!==undefined&&(!Array.isArray(l.lips)||l.lipStyle!=='original'))throw Error('Invalid mouth style on '+l.name+'.');
    if(l.lips!==undefined){
      const a=l.lips;
      const mark=Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<=4000)&&a[2]>0;
      if(!l.svg||l.type!=='image'||!Array.isArray(l.crop)||l.crop.length!==4||!l.crop.every(Number.isFinite)||
         l.crop[2]<=0||l.crop[3]<=0||!(mark||a==='single'||shapes.includes(a)))throw Error('Invalid mouth on '+l.name+'.');
    }
    if(l.speech===undefined)return;
    const line=l.speech,who=get(s,line?.actor);
    if(l.type!=='audio'||!who||actor(s,who)!==who||!validSettings(line)||typeof line.text!=='string'||line.text.length>2000||
       (isSound(line.voice)&&line.seconds!==undefined&&!validSeconds(line.seconds))||
       !Number.isFinite(line.zoom)||line.zoom<1||line.zoom>3||!Array.isArray(line.cues)||!line.cues.length||line.cues.length>60*fps||
       line.cues.some(c=>!Array.isArray(c)||c.length!==2||!shapes.includes(c[0])||!Number.isInteger(c[1])||c[1]<0||c[1]>100))
      throw Error('Check the dialogue on '+l.name+'.');
  }
  // A longer take holds the last pose. Retiming the existing scene would
  // shift other lines, animation keys and the very frame chosen for this one.
  function place(scene,who,at,asset,speech,replace){
    const s=structuredClone(scene),root=get(s,who),prior=get(s,replace);
    if(!root||actor(s,root)!==root)throw Error('Choose an actor with a mouth.');
    if(rig.locked(s,root)||prior?.locked)throw Error('Unlock the actor and the line first.');
    if(replace&&prior?.speech?.actor!==who)throw Error('Choose a line for this actor.');
    if(prior&&(prior.segments||prior.follow))throw Error('Add a new line to replace a cut or linked recording.');
    const from=prior?.from??at,to=from+speech.cues.length-1;
    if(to>=60*fps)throw Error('This line goes past 60 seconds. Start earlier or shorten the line.');
    if(s.layers.some(l=>l!==prior&&l.speech?.actor===who&&S.segments(s,l).some(p=>p.from<=to&&p.to>=from)))
      throw Error('This actor already has a line here. Edit that line or move the playhead.');
    if(to>=s.length){
      for(const l of s.layers)if(l.type!=='audio'&&!l.segments&&!l.follow&&l.to===s.length-1){
        if(rig.locked(s,l))throw Error('Unlock “'+l.name+'” to extend the scene or shorten this line.');
        l.to=to;
      }
      s.length=to+1;
    }
    const name=(root.name.slice(0,35)+' · '+(speech.text.trim().replace(/\s+/g,' ')||'Dialogue')).slice(0,80);
    const line=S.layer(prior?.id||S.uid(s,'line'),'audio',name,s.length,{asset,from,to,
      volume:prior?.volume??1,hidden:prior?.hidden??false,speech:{...speech,actor:who}});
    if(prior&&to>from)for(const key of S.fadeKeys)if(prior[key])
      line[key]={frames:Math.min(prior[key].frames,to-from),elapsed:0};
    if(prior)s.layers[s.layers.indexOf(prior)]=line;
    else s.layers.push(line);
    if(speech.voice!=='recording')root.voice=profile(speech);
    return {scene:S.validate(s),line};
  }
  function sample(s,l,f,assets){
    if(l.hidden||!l.speech)return;
    const part=S.segmentAt(s,l,f),buffer=assets.get(l.asset);
    if(!part||!buffer)return;
    const i=S.audioRange(l,part,buffer).offset+f-part.from;
    return l.speech.cues[i];
  }
  // Normalize a Unit 404 performance or a microphone/file take to one cue
  // per video frame. Timing stays compact and needs no model on playback.
  function cues(buffer,performance){
    const n=S.audioFrames(buffer);
    if(!n||n>60*fps)throw Error('Choose a recording up to 60 seconds.');
    if(performance!==undefined){
      if(!performance)throw Error('Choose a matching Unit 404 WAV and performance JSON.');
      const {format,version,duration,segments}=performance;
      const fraction=x=>Number.isFinite(x)&&x>=0&&x<=1;
      if(format!=='unit404-performance'||version!==1||!Number.isFinite(duration)||Math.abs(duration-buffer.duration)>.05||
         !Array.isArray(segments)||!segments.length||segments.length>3000||segments.some(p=>!p||!Number.isFinite(p.t0)||!Number.isFinite(p.t1)||
          p.t0<0||p.t1<p.t0||p.t1>duration+.01||!Array.isArray(p.span)||p.span.length!==2||!p.span.every(fraction)||
          !Array.isArray(p.visemes)||p.visemes.length>1024||p.visemes.some(v=>!v||!fraction(v.from)||!fraction(v.to)||v.to<v.from||!shapes.includes(v.viseme))))
        throw Error('Choose a matching Unit 404 WAV and performance JSON.');
    }
    const channels=Array.from({length:buffer.numberOfChannels||1},(_,i)=>buffer.getChannelData(i)),step=buffer.sampleRate/fps;
    const rms=Array.from({length:n},(_,i)=>{
      let power=0;
      for(const samples of channels){
        let sum=0;
        for(let k=Math.floor(i*step);k<Math.min(samples.length,Math.floor((i+1)*step));k++)sum+=samples[k]**2;
        power=Math.max(power,sum);
      }
      return Math.sqrt(power/step);
    });
    const peak=[...rms].sort((a,b)=>b-a)[Math.floor(n*.05)]||Math.max(...rms);
    if(peak<.00001)throw Error('This take is silent. Try another line or recording.');
    return rms.map((power,i)=>{
      const t=(i+.5)/fps,volume=Math.min(1,power/peak);
      if(volume<.06)return ['rest',0];
      let mouth=volume>.65?'open':volume>.3?'mid':'teeth';
      if(performance){
        const p=performance.segments.find(p=>p.t0<=t&&t<p.t1);
        if(!p)return ['rest',0];
        const [a,b]=p.span,f=p.kind==='buzz'?a:a+(b-a)*(t-p.t0)/(p.t1-p.t0);
        // A spoken word may have partial timing. Preserve explicit closed
        // lips and pauses, but let the recording drive any unmarked sounds.
        mouth=p.visemes.find(v=>v.from<=f&&f<v.to)?.viseme||mouth;
      }
      return [mouth,Math.round(volume*100)];
    });
  }
  // The model can mark a word as finished while its last consonant is
  // still sounding. Search up to 100 ms either side of the pause in the
  // unbroken audio. For new takes, also stop at each word's midpoint.
  function pauseOffset(samples,rate,from,to,start=0,end=samples.length){
    const radius=Math.round(.1*rate),edge=Math.round(.005*rate);
    const before=Math.min(radius,from-start,from-edge),after=Math.min(radius,end-to,samples.length-to-edge);
    if(before<edge||after<edge||!edge)return 0;
    const sample=i=>samples[i<0?from+i:to+i];
    // Measure 10 ms at a time. A single zero crossing may be right in
    // the middle of a vowel. Prefer a nearby dip, leaving quiet joins alone.
    const power=offset=>{
      let sum=0;
      for(let i=offset-edge;i<offset+edge;i++)sum+=sample(i)**2;
      return sum/(2*edge);
    };
    const original=power(0);
    if(original<=.0001)return 0; // already below -40 dB
    let offset=0,best=original/2;
    const step=Math.max(1,Math.round(.001*rate));
    for(let d=step;d<=Math.max(before,after);d+=step){
      for(const i of [-d,d]){
        if(i < -before||i>after)continue;
        const score=power(i)*(1+d/radius);
        if(score<best){best=score;offset=i}
      }
    }
    return offset;
  }
  function movePause(samples,rate,from,to,offset){
    // Move the intervening samples across the silence, keeping the exact
    // pause length and every later word on its original clock.
    if(offset>0)samples.copyWithin(from,to,to+offset);
    if(offset<0)samples.copyWithin(to+offset,from+offset,from);
    from+=offset;to+=offset;
    samples.fill(0,from,to);
    const edge=Math.min(Math.round(.005*rate),from,samples.length-to);
    for(let i=0;i<edge;i++){
      const gain=.5-.5*Math.cos(Math.PI*i/edge);
      samples[from-1-i]*=gain;
      samples[to+i]*=gain;
    }
  }
  function alignPause(samples,rate,{from,to,index},words){
    const left=words[index-1],right=words[index];
    if(!left||!right)return;
    const middle=w=>Math.round((w.t0+w.t1)*rate/2);
    const offset=pauseOffset(samples,rate,from,to,middle(left),middle(right));
    movePause(samples,rate,from,to,offset);
    if(!offset)return;
    from+=offset;to+=offset;
    // Hold only the mouth shape at the boundary. Stretching the entire
    // word would move its earlier consonants and vowels out of sync.
    function fit(word,start,end){
      const at=f=>clamp((word.t0+(word.t1-word.t0)*f-start)/(end-start),0,1);
      for(const v of word.visemes){
        if(v.from>0)v.from=at(v.from);
        if(v.to<1)v.to=at(v.to);
      }
      word.t0=start;word.t1=end;
    }
    if(offset>0||left.t1>from/rate)fit(left,left.t0,from/rate);
    if(offset<0||right.t0<to/rate)fit(right,to/rate,right.t1);
  }
  // Unit 404's neural worker returns PCM slices with visemes relative to
  // each spoken word. Only explicit pause tags interrupt the original audio.
  function recording({sampleRate,toks}){
    const segments=[],parts=[],pauses=[];
    let count=0;
    for(const token of toks){
      const length=token.buf?.length||(token.p==='gap'?Math.round(token.sec*sampleRate):0);
      if(!length)continue;
      const from=count;
      count+=length;
      if(count>60*sampleRate)throw Error('Shorten this line to under 60 seconds.');
      if(!token.buf){
        const last=pauses.at(-1);
        if(last?.to===from)last.to=count;
        else pauses.push({from,to:count,index:segments.length});
        continue;
      }
      if(token.w)segments.push({t0:from/sampleRate,t1:count/sampleRate,span:[0,1],
        visemes:(token.vis??[]).map(({a,b,v})=>({from:a,to:b,viseme:v}))});
      parts.push({from,buf:token.buf});
    }
    if(!segments.length)throw Error('Type a line with words the English voice can pronounce.');
    const samples=new Float32Array(count);
    for(const {from,buf} of parts)samples.set(buf,from);
    for(const pause of pauses)alignPause(samples,sampleRate,pause,segments);
    const duration=count/sampleRate;
    const timing=cues({sampleRate,duration,getChannelData:()=>samples},{format:'unit404-performance',version:1,duration,segments});
    return {samples,sampleRate,cues:timing};
  }
  function wav({samples,sampleRate}){
    const bytes=new ArrayBuffer(44+2*samples.length),v=new DataView(bytes);
    const text=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))};
    text(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);text(8,'WAVEfmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,sampleRate,true);v.setUint32(28,2*sampleRate,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,bytes.byteLength-44,true);
    for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(32767*clamp(samples[i],-1,1)),true);
    return bytes;
  }
  // Old takes have the original PCM and per-frame mouth shapes but no
  // word boundaries. Only offer a repair for an exact block of inserted
  // silence in our own 24 kHz WAV. Never alter an imported recording.
  function repairPauses(line,source){
    const prefix='data:audio/wav;base64,',sampleRate=24000;
    if(line.voice==='recording'||isSound(line.voice)||typeof source!=='string'||!source.startsWith(prefix)||
        source.length>prefix.length+4*Math.ceil((44+2*60*sampleRate)/3))return;
    const lengths=new Set();
    let last=0,total=0;
    for(const tag of line.text.matchAll(/<\s*(?:(short|long)[ _-])?pause\s*\/?>/gi)){
      if(line.text.slice(last,tag.index).trim())total=0;
      total+=sampleRate*(tag[1]?.toLowerCase()==='long'?1:.35);
      lengths.add(total);
      last=tag.index+tag[0].length;
    }
    if(!lengths.size)return;
    let raw;
    try{raw=atob(source.slice(prefix.length))}catch{return}
    const count=(raw.length-44)/2;
    if(!Number.isInteger(count)||count<1||Math.ceil(count*fps/sampleRate)!==line.cues.length)return;
    const header=new Uint8Array(wav({samples:[],sampleRate}));
    for(let i=0;i<40;i++)if((i<4||i>=8)&&raw.charCodeAt(i)!==header[i])return;
    const samples=new Float32Array(count),moves=[];
    for(let i=0;i<count;i++){
      const at=44+i*2,n=raw.charCodeAt(at)+256*raw.charCodeAt(at+1);
      samples[i]=(n>=32768?n-65536:n)/32767;
    }
    for(let i=0;i<count;){
      if(samples[i]){i++;continue}
      const from=i;
      while(i<count&&!samples[i])i++;
      // A faded join has extra zero samples at both ends and needs no
      // further work. Leave natural silences and leading/trailing tags alone.
      const length=i-from;
      if(!lengths.has(length))continue;
      const offset=pauseOffset(samples,sampleRate,from,i);
      if(!offset)continue;
      movePause(samples,sampleRate,from,i,offset);
      moves.push({from,to:i,offset});
    }
    if(!moves.length)return;
    const levels=cues({sampleRate,duration:count/sampleRate,getChannelData:()=>samples});
    const updated=line.cues.slice(),frame=n=>Math.round(n*fps/sampleRate);
    for(const {from,to,offset} of moves){
      const a=frame(from+offset),b=frame(to+offset);
      const voiced=c=>c[0]!=='rest';
      const boundary=offset>0?line.cues.slice(frame(to),b).find(voiced):
        line.cues.slice(a,frame(from)).findLast(voiced);
      for(let i=Math.min(a,frame(from));i<Math.max(b,frame(to));i++){
        const [mouth,volume]=levels[i];
        updated[i]=i>=a&&i<b||!volume?['rest',0]:[boundary?.[0]||mouth,volume];
      }
    }
    return {samples,sampleRate,cues:updated};
  }
  return {actor,drawing,mouths,shape,defaults,isSound,validSeconds,estimateSeconds,profile,validSettings,
    validate,place,sample,cues,recording,wav,repairPauses};
}
if(typeof module!=='undefined')module.exports=setupSpeech;
