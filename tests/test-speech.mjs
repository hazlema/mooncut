import test from 'node:test';
import assert from 'node:assert/strict';
import S from '../src/scene.js';
import Movie from '../src/movie.js';

const speech=S.speech;
function stage(length=150){
  const s=S.blank(length);
  const svg=part=>({asset:'drawing',part});
  s.layers.push(S.layer('actor','folder','Ava',length,{svg:svg('root')}),
    S.layer('face','image','Face',length,{svg:svg('head'),asset:'portrait',crop:[4,7,100,120],
      parent:'actor',lips:[0,14,27],keys:{rotation:[[2,-1],[25,5]]}}),
    S.layer('lamp','folder','Lamp',length,{svg:{asset:'prop',part:'holder'}}),
    S.layer('room','audio','Room tone',length,{asset:'tone'}));
  return S.validate(s);
}
const take=(n=30)=>({voice:'am_puck',speed:1.2,pitch:-2,text:'A line.',zoom:1.8,
  cues:Array.from({length:n},(_,i)=>[i%2?'round':'wide',i%101])});
const add=(s=stage(),at=8,n=30)=>speech.place(s,'actor',at,'spoken',take(n));
const edit=(s,action,frame,to)=>S.apply(s,[{id:'line1',segment:{action,frame,to}}]);

test('A dialogue fade stays on the voice clock through a retime or a shorter replacement take',()=>{
  const {scene,line}=add();
  const faded=S.apply(scene,[{id:line.id,segment:{action:'fadeIn',frame:8,frames:15}},
    {id:line.id,segment:{action:'fadeOut',frame:8,frames:6}}]);
  const longer=S.resize(faded,300);
  assert.deepEqual(S.get(longer,line.id).fadeIn,{frames:15,elapsed:0});
  assert.deepEqual(S.get(longer,line.id).fadeOut,{frames:6,elapsed:0});
  const next=speech.place(longer,'actor',0,'newtake',take(10),line.id);
  assert.deepEqual(next.line.fadeIn,{frames:9,elapsed:0});
  assert.deepEqual(next.line.fadeOut,{frames:6,elapsed:0});
  assert.deepEqual(next.line.speech.cues,take(10).cues);
});

test('Both voice handles keep lip cues on the recording through a trim, move, scene resize and extension',()=>{
  const {scene,line}=add(stage(180),20,90),file={duration:3},media=new Map([['spoken',file]]);
  const trim=(s,f,edge,target)=>S.trim(s,line.id,f,edge,target,file);
  const cue=(s,f)=>speech.sample(s,S.get(s,line.id),f,media);
  const shorter=trim(trim(scene,50,'from',42),50,'to',76);
  assert.equal(cue(shorter,41),undefined);
  assert.equal(cue(shorter,77),undefined);
  const moved=edit(shorter,'move',50,70);
  const resized=S.resize(moved,120);
  for(let i=0;i<35;i++)assert.deepEqual(cue(resized,70+i),cue(scene,42+i));
  assert.equal(S.dialogueEnd(resized),105);
  const back=trim(trim(edit(resized,'move',75,42),55,'from',20),60,'to',109);
  for(let f=0;f<120;f++)assert.deepEqual(cue(back,f),cue(scene,f));
  assert.throws(()=>trim(back,50,'to',110));
});

test('An actor needs a marked face or a mouth drawing. Selection can be a child of a grouped actor',()=>{
  const s=stage(),actor=S.get(s,'actor'),face=S.get(s,'face');
  assert.equal(speech.actor(s,actor),actor);assert.equal(speech.actor(s,face),actor);
  assert.equal(speech.actor(s,S.get(s,'lamp')),undefined);
  const group=S.apply(s,[{id:'set',add:'folder'},{id:'actor',parent:'set'}]);
  assert.equal(speech.actor(group,S.get(group,'face')).id,'actor');
  assert.equal(speech.actor(group,S.get(group,'set')),undefined);
  assert.throws(()=>speech.place(s,'lamp',0,'audio',take()),/mouth/);
  delete face.lips;
  assert.equal(speech.actor(s,actor),undefined);
  for(const [label,key] of [['Mouth','single'],['mouth-closed','closed'],['MOUTH_FV','fv'],['Mouth D','open'],['mouth-X','rest']]){
    face.lips=speech.shape(label);
    assert.equal(face.lips,key);assert.equal(speech.actor(s,face),actor);
  }
  for(const word of ['Eye','Mouthpiece','Open','Shadow','A','constructor'])assert.equal(speech.shape(word),undefined);
});

test('Adding dialogue extends the last pose without stretching keys or other recordings and respects locks',()=>{
  const s=stage(60),{scene,line}=add(s,55,48);
  assert.equal(scene.length,103);assert.equal(s.length,60);
  assert.equal(S.get(scene,'face').to,102);
  assert.deepEqual(S.get(scene,'face').keys,S.get(s,'face').keys);
  assert.deepEqual(S.get(scene,'room'),S.get(s,'room'));
  assert.equal(line.from,55);assert.equal(line.to,102);
  assert.deepEqual(S.get(scene,'actor').voice,{voice:'am_puck',speed:1.2,pitch:-2});
  assert.throws(()=>add(scene,90),/already/);
  assert.equal(add(stage(1800),1770).scene.length,1800);
  assert.throws(()=>add(stage(1800),1771),/60 seconds/);
  assert.throws(()=>add(S.toggleLock(s,'actor')),/Unlock/);
  assert.throws(()=>add(S.toggleLock(s,'face'),50),/Unlock/);
  const change=S.apply(scene,[{id:line.id,set:{volume:.42}}]);
  const next=speech.place(change,'actor',0,'newSound',{...take(20),voice:'recording'},line.id);
  assert.equal(next.line.volume,.42);assert.equal(next.line.from,55);assert.equal(next.line.to,74);
  assert.deepEqual(S.get(next.scene,'actor').voice,S.get(scene,'actor').voice);
  assert.equal(next.scene.layers.length,scene.layers.length);
  assert.throws(()=>speech.place(edit(scene,'cut',65),'actor',0,'sound',take(),line.id),/cut/);
});

test('Speech uses the same source frame as the waveform through gaps, moves, cuts and passage changes',()=>{
  const {scene,line}=add(),buffer={duration:1},media=new Map([['spoken',buffer]]);
  const cue=(s,f)=>speech.sample(s,S.get(s,line.id),f,media);
  assert.equal(cue(scene,7),undefined);assert.deepEqual(cue(scene,8),['wide',0]);
  let s=edit(edit(edit(scene,'cut',23),'move',25,65),'delete',8);
  assert.equal(cue(s,8),undefined);assert.equal(cue(s,26),undefined);
  assert.deepEqual(cue(s,65),['round',15]);assert.deepEqual(cue(s,79),['round',29]);
  s=S.withAudioIn(s,line.id,65,3,buffer);
  assert.deepEqual(cue(s,65),['round',3]);assert.deepEqual(cue(s,79),['round',17]);
  assert.equal(cue(S.apply(s,[{id:line.id,set:{hidden:true}}]),65),undefined);
  assert.equal(speech.sample(s,S.get(s,line.id),65,new Map()),undefined);
  const movie=Movie.create(s);
  Movie.duplicate(movie,0);
  const files=new Map([['spoken','take'],['drawing','drawing'],['portrait','face'],['tone','room']]);
  const doc=Movie.encode(movie,files);
  assert.equal(Object.keys(doc.media).length,4);
  const restored=Movie.read(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(cue(restored.scenes[1].scene,79),['round',17]);
  assert.notEqual(restored.scenes[1].scene.layers.at(-1),restored.scenes[0].scene.layers.at(-1));
});

test('Changing scene length keeps two speakers, their edits and their mouth cues on the recording clock',()=>{
  const base=stage(210);
  base.layers.push(S.layer('friend','image','Bo',base.length,{asset:'bo',svg:{asset:'bo',part:'head'},
    lips:'single',crop:[0,0,100,120]}));
  let s=add(base,15,60).scene;
  s=speech.place(s,'friend',100,'reply',{...take(60),voice:'recording'}).scene;
  s=edit(edit(edit(edit(s,'cut',42),'cut',48),'delete',42),'move',48,55);
  const media=new Map([['spoken',{duration:2}],['reply',{duration:2}]]);
  s=S.withAudioIn(s,'line1',55,31,media.get('spoken'));
  const voices=scene=>scene.layers.filter(l=>l.speech);
  const heard=scene=>voices(scene).map(l=>Array.from({length:160},(_,f)=>speech.sample(scene,l,f,media)));
  const expected=heard(s);
  for(const length of [420,180,160,210]){
    const next=S.resize(s,length);
    assert.deepEqual(voices(next),voices(s));
    assert.deepEqual(heard(next),expected);
    assert.equal(S.get(next,'face').to,length-1);
    assert.equal(S.get(next,'room').to,length-1);
    s=next;
  }
  assert.throws(()=>S.resize(s,159),/dialogue.*5\.33/i);
  assert.deepEqual(heard(s),expected);
});

test('A cut or moved line can fit a shorter scene even if its original recording extended past the end',()=>{
  const media=new Map([['spoken',{duration:4}]]);
  let s=add(stage(210),60,120).scene;
  s=edit(edit(edit(edit(edit(s,'cut',105),'cut',150),'delete',60),'delete',150),'move',105,10);
  const heard=scene=>Array.from({length:55},(_,f)=>speech.sample(scene,S.get(scene,'line1'),f,media));
  const expected=heard(s);
  assert.deepEqual(expected[10],['round',45]);
  const small=S.resize(s,55);
  assert.deepEqual(heard(small),expected);
  assert.deepEqual(heard(S.resize(edit(small,'cut',22),240)),expected);
  const empty=S.resize(edit(s,'delete',10),30);
  assert.deepEqual(S.segments(empty,S.get(empty,'line1')),[]);
  const restored=edit(empty,'restore');
  assert.deepEqual(S.segments(restored,S.get(restored,'line1')),[{from:0,to:29,source:0}]);
});

test('A source offset on a partial final audio frame survives a tight trim',()=>{
  const buffer={duration:1.99},media=new Map([['spoken',buffer]]);
  let s=add(stage(),80,60).scene;
  s=S.apply(s,[{id:'line1',set:{to:109}}]);
  s=S.withAudioIn(s,'line1',80,29,buffer);
  s=S.apply(s,[{id:'line1',set:{to:119}}]);
  s=edit(edit(edit(s,'cut',90),'delete',80),'move',90,0);
  const cue=scene=>speech.sample(scene,S.get(scene,'line1'),0,media);
  assert.deepEqual(cue(s),['round',29]);
  assert.deepEqual(cue(S.resize(s,30)),cue(s));
});

test('A linked line keeps its edited passages during a retime, then follows later key edits',()=>{
  let s=add(stage(210),60,45).scene;
  S.get(s,'line1').follow={id:'face',channel:'rotation',offset:24};
  s=edit(s,'cut',66);
  const turn=(scene,t)=>S.apply(scene,[{id:'face',keys:{rotation:[[0,-1],[t,5]]}}]);
  s=turn(s,12);
  const buffer={duration:1.5};
  const parts=scene=>{
    const l=S.get(scene,'line1');
    return S.segments(scene,l).map(p=>[p.from,p.to,S.audioRange(l,p,buffer).offset]);
  };
  const expected=[[36,52,0],[53,80,17]];
  assert.deepEqual(parts(s),expected);
  for(const length of [81,300,90]){
    s=S.resize(s,length);
    assert.deepEqual(parts(s),expected);
    const peak=S.get(s,'face').keys.rotation.at(-1)[0];
    assert.deepEqual(parts(turn(s,peak-3)),[[33,49,0],[50,77,17]]);
  }
});

test('Removing a speaker or the last mouth leaves audio intact, with no dangling dialogue',()=>{
  const {scene,line}=add();
  for(const id of ['actor','face']){
    const next=S.apply(scene,[{id,remove:true,at:0}]),sound=S.get(next,line.id);
    assert.equal(sound.speech,undefined);assert.equal(sound.asset,line.asset);
    assert.throws(()=>S.apply(S.toggleLock(scene,line.id),[{id,remove:true}]),/locked/);
  }
  for(const bad of [{actor:'lamp'},{actor:'face'},{voice:'../local'},{pitch:9},{speed:.1},{zoom:0},{zoom:Infinity},
     {text:5},{cues:[]},{cues:[['open',101]]},{cues:[['other',50]]},{cues:[null]},{cues:take(1801).cues}]){
    const broken=structuredClone(scene);
    Object.assign(S.get(broken,line.id).speech,bad);assert.throws(()=>S.validate(broken),/dialogue/);
  }
  for(const bad of ['upper',[0,0,-1],[0,NaN,4],[0,1,0]]){
    const broken=structuredClone(scene);S.get(broken,'face').lips=bad;
    assert.throws(()=>S.validate(broken),/mouth/);
  }
});

test('Timed words and explicit pauses produce a mono 16-bit WAV with matching per-frame lip shapes',()=>{
  const word={w:'Hi',buf:new Float32Array(2400).fill(.4),vis:[{a:0,b:1,v:'wide'}]};
  const data=speech.recording({sampleRate:24000,toks:[word,{p:'gap',sec:.1},{...word,vis:[{a:0,b:1,v:'teeth'}]}]});
  const wav=Buffer.from(speech.wav(data));
  assert.equal(wav.readUInt32LE(24),24000);assert.equal(wav.readUInt16LE(34),16);
  assert.equal(wav.readUInt32LE(40),14400);
  assert.equal(wav.readInt16LE(44+3200*2),0);
  assert.deepEqual(data.cues.map(c=>c[0]),['wide','wide','wide','rest','rest','rest','teeth','teeth','teeth']);
  const unmarked=speech.recording({sampleRate:24000,toks:[{w:'Hi',buf:word.buf}]});
  assert.deepEqual(unmarked.cues.map(c=>c[0]),['open','open','open']);
  assert.throws(()=>speech.recording({sampleRate:24000,toks:[]}),/words/);
});

test('A late consonant finishes before the pause without retiming the vowel or the following word',()=>{
  // The model called the word "time" finished, but its M continued
  // through both punctuation slices and into the start of "but".
  const sampleRate=24000,ms=n=>Math.round(n*sampleRate/1000);
  const audio=new Float32Array(ms(500)).fill(.2);
  audio.fill(.002,ms(385),ms(395));audio.fill(-.3,ms(395));
  const toks=[
    {w:'time',buf:audio.subarray(0,ms(288)),vis:[{a:0,b:.7,v:'wide'},{a:.7,b:1,v:'closed'}]},
    {p:'short',buf:audio.subarray(ms(288),ms(300))},
    {p:'gap',sec:.35},
    {p:'rest',buf:audio.subarray(ms(300),ms(338))},
    {w:'but',buf:audio.subarray(ms(338)),vis:[{a:0,b:1,v:'open'}]}
  ];
  const original=structuredClone(toks);
  const {samples,cues}=speech.recording({sampleRate,toks});
  assert.equal(samples.length,ms(850));
  assert.deepEqual(samples.subarray(0,ms(385)),audio.subarray(0,ms(385)));
  assert.ok(samples.subarray(ms(390),ms(740)).every(v=>v===0));
  assert.deepEqual(samples.subarray(ms(745)),audio.subarray(ms(395)));
  assert.deepEqual(cues.slice(5,12).map(c=>c[0]),['wide',...Array(6).fill('closed')]);
  assert.ok(cues.slice(12,22).every(([v])=>v==='rest'));
  assert.equal(cues[23][0],'open');
  assert.deepEqual(toks,original,'the voice cache can replay its original slices');
});

test('An early onset stays after stacked pauses and already quiet breaks stay put',()=>{
  const sampleRate=24000,word=(w,buf)=>({w,buf,vis:[{a:0,b:1,v:'teeth'}]});
  const a=new Float32Array(4800).fill(.2),b=new Float32Array(4800).fill(-.25);
  a.fill(.001,3480,3720);a.fill(-.25,3720);
  const gap={p:'gap',sec:.1};
  const {samples}=speech.recording({sampleRate,toks:[word('one',a),gap,gap,word('two',b)]});
  assert.equal(samples.length,14400);
  assert.ok(samples.subarray(3600,8400).every(v=>v===0));
  assert.ok(samples.subarray(8520).every(v=>v===-.25));
  const rest={p:'rest',buf:new Float32Array(600)};
  const quiet=speech.recording({sampleRate,toks:[gap,word('one',a),rest,gap,rest,word('two',b),gap]});
  assert.deepEqual(quiet.samples.subarray(2400,7200),a);
  assert.deepEqual(quiet.samples.subarray(10800,15600),b);
  assert.equal(quiet.samples.length,18000);
  assert.throws(()=>speech.recording({sampleRate,toks:[word('one',a),{p:'gap',sec:61}]}),/60/);
});

test('Repairing a saved pause preserves every other sample and cue and cannot run twice',()=>{
  const sampleRate=24000,ms=n=>n*24;
  const samples=new Float32Array(ms(1000)).fill(.25);
  samples.fill(0,ms(300),ms(650));
  samples.fill(.002,ms(735),ms(745));
  samples.fill(-.34,ms(745));
  const encode=data=>'data:audio/wav;base64,'+Buffer.from(speech.wav(data)).toString('base64');
  const source=encode({sampleRate,samples});
  const saved={...take(),text:'time <short pause> but'};
  saved.cues.fill(['rest',0],9,20);saved.cues[20]=['closed',60];
  const original=structuredClone(saved);
  const fixed=speech.repairPauses(saved,source);
  assert.deepEqual(saved,original);
  assert.equal(fixed.samples.length,samples.length);
  const old=Buffer.from(speech.wav({sampleRate,samples})),fresh=Buffer.from(speech.wav(fixed));
  assert.deepEqual(old.subarray(0,44+2*ms(300)),fresh.subarray(0,44+2*ms(300)));
  assert.deepEqual(old.subarray(44+2*ms(745)),fresh.subarray(44+2*ms(745)));
  assert.equal(fixed.cues[10][0],'closed');
  assert.ok(fixed.cues.slice(12,22).every(([shape])=>shape==='rest'));
  assert.deepEqual(fixed.cues.slice(22),saved.cues.slice(22));
  assert.equal(speech.repairPauses(saved,encode(fixed)),undefined);
  assert.equal(speech.repairPauses({...saved,voice:'recording'},source),undefined);
  assert.equal(speech.repairPauses({...saved,text:'No pause tag'},source),undefined);
  assert.equal(speech.repairPauses({...saved,text:'time <long pause> but'},source),undefined);
  assert.equal(speech.repairPauses(saved,'data:audio/wav;base64,!'),undefined);
  assert.equal(speech.repairPauses(saved,encode({sampleRate:48000,samples})),undefined);
  const twice=new Float32Array(ms(1350));
  twice.set(samples);twice.fill(0,ms(300));twice.set(samples.subarray(ms(650)),ms(1000));
  const longer={...take(41),text:'time <pause> <short pause> but'};
  const stacked=speech.repairPauses(longer,encode({sampleRate,samples:twice}));
  assert.ok(stacked.samples.subarray(ms(390),ms(1090)).every(v=>v===0));
});

test('Recordings accept a matching Unit 404 performance or follow speech energy in either channel',()=>{
  const loud=new Float32Array(2400).fill(.25),blank=new Float32Array(2400);
  const buffer={getChannelData:i=>i?loud:blank,numberOfChannels:2,sampleRate:24000,duration:.1};
  const perf={format:'unit404-performance',version:1,duration:.1,
    segments:[{kind:'word',t0:0,t1:.1,span:[.5,1],visemes:[{from:0,to:.6,viseme:'closed'},{from:.6,to:1,viseme:'fv'}]}]};
  assert.deepEqual(speech.cues(buffer,perf).map(c=>c[0]),['closed','fv','fv']);
  const partial=structuredClone(perf);
  partial.segments[0].visemes.pop();
  assert.deepEqual(speech.cues(buffer,partial).map(c=>c[0]),['closed','open','open']);
  partial.segments[0].visemes=[];
  partial.segments[0].t1=.06;
  assert.deepEqual(speech.cues(buffer,partial).map(c=>c[0]),['open','open','rest']);
  assert.deepEqual(speech.cues(buffer).map(c=>c[0]),['open','open','open']);
  for(const p of [null,{},{...perf,duration:.2},{...perf,segments:[]},{...perf,segments:[{}]}])
    assert.throws(()=>speech.cues(buffer,p),/matching/);
  assert.throws(()=>speech.cues({...buffer,numberOfChannels:1}),/silent/);
  assert.throws(()=>speech.cues({...buffer,duration:61}),/60/);
});
