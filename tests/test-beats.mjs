// Synthetic kicks only. Hits start on 30 fps frame boundaries so the expected
// frames are exact.
import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
import Beats from '../src/beats.js';

const rate=3000;
function track(seconds,hits,{pad=0,channels=1,quiet=1}={}){
  const data=new Float32Array(rate*seconds),silent=new Float32Array(data.length);
  if(pad)for(let i=0;i<data.length;i++)data[i]=pad*Math.sin(2*Math.PI*440*i/rate);
  for(const frame of hits){
    const start=Math.round(frame*rate/S.fps);
    for(let i=0;i<rate*.12&&start+i<data.length;i++)
      data[start+i]+=.8*quiet*Math.exp(-i/(rate*.03))*Math.sin(2*Math.PI*60*i/rate);
  }
  // Like the audio tests, keep the sound off channel 0 when there are two.
  return {numberOfChannels:channels,sampleRate:rate,length:data.length,duration:seconds,
    getChannelData:c=>channels>1&&!c?silent:data};
}
const every=(step,until,from=0)=>Array.from({length:Math.floor((until-from)/step)+1},(_,i)=>from+i*step);
function music(buffer,from=0,to=149,length=150){
  const s=S.blank(length);
  s.layers.push(S.layer('song','audio','Music',length,{asset:'recording',from,to}));
  return S.validate(s);
}
const layer=s=>S.get(s,'song');
const beats=(s,buffer)=>Beats.frames(s,layer(s),buffer);

test('A steady pulse is found on its exact frames, on either channel',()=>{
  const hits=every(15,135);
  assert.deepEqual(Beats.onsets(track(5,hits)),hits);
  assert.deepEqual(Beats.onsets(track(5,hits,{channels:2})),hits);
  assert.deepEqual(Beats.onsets(track(5,every(10,140,5))),every(10,140,5));
});
test('Uneven and sparse hits keep their own timing',()=>{
  const hits=[10,22,40,47,90];
  assert.deepEqual(Beats.onsets(track(5,hits)),hits);
  assert.deepEqual(Beats.onsets(track(30,[450])),[450]);
});
test('Kicks are found under a sustained pad and in a quiet recording',()=>{
  const hits=every(15,135);
  assert.deepEqual(Beats.onsets(track(5,hits,{pad:.3})),hits);
  assert.deepEqual(Beats.onsets(track(5,hits,{quiet:.01})),hits);
});
test('Silence and a steady tone have no beats',()=>{
  assert.deepEqual(Beats.onsets(track(5,[])),[]);
  assert.deepEqual(Beats.onsets(track(5,[],{pad:.5})),[]);
  assert.deepEqual(Beats.onsets({numberOfChannels:1,sampleRate:rate,length:0,duration:0,getChannelData:()=>new Float32Array(0)}),[]);
});
test('Hits closer than a fifth of a second merge into the stronger one',()=>{
  const found=Beats.onsets(track(5,[30,33,60]));
  assert.equal(found.length,2);
  assert.ok(found[0]>=30&&found[0]<=33);
  assert.equal(found[1],60);
});
test('The analysis is reused for the same recording',()=>{
  const buffer=track(5,every(15,135));
  assert.equal(Beats.onsets(buffer),Beats.onsets(buffer));
});
test('Timeline beats follow the clip start, the chosen passage, cuts, gaps and moves',()=>{
  const buffer=track(60,every(15,1799));
  assert.deepEqual(beats(music(buffer),buffer),every(15,149));
  // A clip that starts at frame 40 plays the recording from its beginning.
  assert.deepEqual(beats(music(buffer,40),buffer),every(15,149,40));
  // Start the passage 7 frames into the recording.
  const late=S.withAudioIn(music(buffer),'song',0,7,buffer);
  assert.deepEqual(beats(late,buffer),every(15,149,8));
  // A cut continues the same clock. Deleting the middle leaves a gap.
  const cut=S.apply(S.apply(music(buffer),[{id:'song',segment:{action:'cut',frame:50}}]),[{id:'song',segment:{action:'cut',frame:100}}]);
  assert.deepEqual(beats(cut,buffer),every(15,149));
  const gap=S.apply(cut,[{id:'song',segment:{action:'delete',frame:60}}]);
  assert.deepEqual(beats(gap,buffer),[0,15,30,45,105,120,135]);
  // Moving the last piece four frames earlier carries its beats with it.
  const moved=S.apply(gap,[{id:'song',segment:{action:'move',frame:120,to:96}}]);
  assert.deepEqual(beats(moved,buffer),[0,15,30,45,101,116,131]);
  // A piece can play its own passage.
  const picked=S.withAudioIn(moved,'song',100,900,buffer);
  assert.deepEqual(beats(picked,buffer),[0,15,30,45,96,111,126,141]);
});
test('A short recording stops giving beats where its sound ends',()=>{
  const buffer=track(2,every(15,59));
  assert.deepEqual(beats(music(buffer),buffer),[0,15,30,45]);
  assert.deepEqual(beats(music(buffer),null),[]);
});
