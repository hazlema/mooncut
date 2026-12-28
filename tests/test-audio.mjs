import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
import Movie from '../src/movie.js';
import ShaderClock from '../src/shader-clock.js';

const minute={duration:60};
function music(from=0,to=149){
  const s=S.blank(150);
  s.layers.push(S.layer('song','audio','Music',150,{asset:'recording',from,to}));
  return S.validate(s);
}
const choose=(s,at,offset,buffer=minute)=>S.withAudioIn(s,'song',at,offset,buffer);
const edit=(s,action,frame,to)=>S.apply(s,[{id:'song',segment:{action,frame,to}}]);
const layer=s=>S.get(s,'song');
const ranges=(s,buffer=minute)=>S.segments(s,layer(s)).map(p=>S.audioRange(layer(s),p,buffer));
const windows=(s,buffer)=>ranges(s,buffer).map(({offset,length})=>[offset,length]);

test('The picker fits the selected clip, including a late start and a single frame',()=>{
  const original=music();
  assert.deepEqual(ranges(original),[{offset:0,length:150,limit:1650,total:1800}]);
  const s=choose(original,98,1650);
  assert.deepEqual(windows(s),[[1650,150]]);
  assert.deepEqual(windows(original),[[0,150]]);
  assert.deepEqual(choose(s,87,0),original);
  assert.deepEqual(windows(choose(music(60),90,1710)),[[1710,90]]);
  assert.deepEqual(windows(choose(music(149),149,1799)),[[1799,1]]);
  assert.equal(S.audioFrames({duration:1.54}),47);
  assert.deepEqual(ranges(original,{duration:1.54}),[{offset:0,length:150,limit:0,total:47}]);
  for(const n of [-1,1.5,NaN,Infinity,1651])assert.throws(()=>choose(s,112,n));
  assert.throws(()=>choose(S.toggleLock(s,'song'),100,0),/locked/);
  assert.throws(()=>choose(music(60),1,300),/segment/);
  assert.throws(()=>S.withAudioIn(original,'canvas',1,2,minute),/sound/);
  assert.throws(()=>S.validate({...s,layers:[{...s.layers[0],audioIn:5}]}),/audio start/);
});
test('Partial frames and short recordings never repeat at a cut or shorten a full selection',()=>{
  const buffer={duration:2},s=music(),silence=edit(s,'cut',90);
  assert.deepEqual(windows(silence,buffer),[[0,90],[60,60]]);
  assert.deepEqual(windows(choose(silence,90,0,buffer),buffer),[[0,90],[0,60]]);
  assert.deepEqual(windows(edit(s,'cut',30),buffer),[[0,30],[30,120]]);
  assert.equal(ranges(s,{duration:60.01})[0].limit,1650);
  assert.equal(ranges(s,{duration:59.999})[0].limit,1649);
});
test('Each cut can play an independent passage, including another cut, a gap and a move',()=>{
  const s=choose(music(),0,1200);
  let split=edit(s,'cut',60);
  assert.deepEqual(windows(split),[[1200,60],[1260,90]]);
  split=choose(split,90,150);
  assert.deepEqual(windows(split),[[1200,60],[150,90]]);
  split=edit(split,'cut',90);
  assert.deepEqual(windows(split),[[1200,60],[150,30],[180,60]]);
  split=choose(split,110,1740);
  assert.deepEqual(windows(split),[[1200,60],[150,30],[1740,60]]);
  const moved=edit(edit(split,'delete',65),'move',110,80);
  assert.deepEqual(windows(moved),[[1200,60],[1740,60]]);
  assert.deepEqual(S.segments(moved,layer(moved)).map(p=>p.from),[0,80]);
  assert.equal(S.sourceFrame(moved,layer(moved),80),90);
  assert.throws(()=>choose(moved,70,5),/segment/);
  const bad=structuredClone(moved);
  layer(bad).segments[1].audioIn=-1;
  assert.throws(()=>S.validate(bad),/audio start/);
  const restored=edit(edit(edit(moved,'delete',85),'delete',0),'restore',0);
  assert.deepEqual(restored,s);
  const movie=Movie.create(moved,84),files=new Map([['recording','source']]);
  assert.deepEqual(Movie.read(Movie.encode(movie,files)),movie);
  Movie.add(movie);
  assert.deepEqual(Movie.read(Movie.encode(movie,files)),movie);
});
test('Scene retiming refits the passage to the available recording and saves explicit piece choices',()=>{
  const s=choose(music(),0,1650);
  const longer=S.resize(s,300);
  assert.deepEqual(windows(longer),[[1500,300]]);
  const cut=edit(longer,'cut',150);
  assert.deepEqual(windows(cut),[[1500,150],[1650,150]]);
  assert.deepEqual(windows(S.resize(choose(cut,165,300),150)),[[1650,75],[300,75]]);
  assert.deepEqual(windows(S.resize(s,90)),[[1650,90]]);
  assert.deepEqual(windows(edit(S.resize(s,90),'move',20,0)),[[1650,90]]);
  const fitted=S.resize(choose(edit(music(),'cut',60),61,1710),300);
  assert.deepEqual(windows(fitted),[[0,120],[1620,180]]);
  assert.deepEqual(windows(edit(fitted,'cut',210)),[[0,120],[1620,90],[1710,90]]);
});
test('Cued audio uses its visible span, retains the chosen source and advances when clipped on the left',()=>{
  const s=music(0,89);
  s.layers.push(S.layer('cue','circle','Cue',150,{width:80,height:80,keys:{x:[[60,1]]}}));
  layer(s).follow={id:'cue',channel:'x',offset:0};
  const base=edit(s,'cut',110);
  const moved=S.apply(base,[{id:'song',segment:{action:'move',frame:65,to:10}}]);
  const selected=choose(moved,20,900);
  const earlier=S.apply(selected,[{id:'cue',keys:{x:[[42,1]]}}]);
  assert.deepEqual(windows(earlier),[[908,42],[50,40]]);
  assert.deepEqual(windows(edit(earlier,'cut',21)),[[908,21],[929,21],[50,40]]);
  const final=S.apply(s,[{id:'cue',keys:{x:[[140,1]]}}]);
  assert.deepEqual(windows(choose(final,149,1790)),[[1790,10]]);
});
test('The sound-reactive shader reads the chosen section beyond one minute on either channel',()=>{
  const sampleRate=3000,samples=new Float32Array(sampleRate*80),silent=samples.slice();
  samples.fill(.5,65*sampleRate,66*sampleRate);
  const buffer={numberOfChannels:2,sampleRate,length:samples.length,getChannelData:i=>i?samples:silent};
  const initial=S.withShader(music(),'effect','Meter');
  const levels=s=>ShaderClock.build(s,s.layers[0],()=>buffer).levels;
  assert.equal(Math.max(...levels(initial)),0);
  const picked=choose(initial,0,65*30,buffer);
  assert.ok(levels(picked)[20]>.9);
  assert.ok(levels(picked)[80]<.01);
  const split=choose(edit(picked,'cut',90),91,65*30,buffer);
  assert.ok(levels(split)[110]>.9);
  assert.deepEqual(levels(initial),new Float32Array(150));
});
