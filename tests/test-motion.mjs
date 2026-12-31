import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
import M from '../src/motion.js';
import Movie from '../src/movie.js';

const layer=s=>S.get(s,'dot');
const pos=(s,f)=>M.pivot(S.pose(s,layer(s),f));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' and '+b);
const arc=()=>S.apply(S.blank(),[{id:'dot',add:'circle',keys:{
  x:[[0,100],[120,1000]],y:[[0,400],[60,140],[120,490]],opacity:[[0,.5],[60,1]]
}}]);
test('Motion Designer edits only source keys on a shifted clip and rejects gaps and locks',()=>{
  let s=S.apply(arc(),[{id:'dot',segment:{action:'cut',frame:60}}]);
  s=S.apply(s,[{id:'dot',segment:{action:'delete',frame:0}},{id:'dot',segment:{action:'move',frame:60,to:10}}]);
  const edited=M.move(s,layer(s),20,30,40);
  assert.ok(layer(edited).keys.x.some(([f])=>f===70));
  assert.deepEqual(layer(edited).keys.opacity,layer(s).keys.opacity);
  pos(edited,20).forEach((v,i)=>close(v,pos(s,20)[i]+[30,40][i]));
  assert.throws(()=>M.move(s,layer(s),4,30,40),/visible/);
  const locked=S.toggleLock(s,'dot');
  assert.throws(()=>M.move(locked,layer(locked),20,1,2),/locked/);
});
test('Inserting a key preserves old asymmetric tracks, cubic handles and segmented easing at every frame',()=>{
  const old=arc();
  const smooth=M.shape(old,layer(old),60,'smooth');
  assert.notDeepEqual(pos(old,30),pos(smooth,30));
  for(const ease of ['linear','in','out','both',null]){
    const s=ease?M.timing(smooth,layer(smooth),0,'position',ease):old;
    let next=s;
    for(const f of [33,16,52])next=M.move(next,layer(next),f,0,0);
    for(let f=0;f<150;f++)pos(s,f).forEach((v,i)=>close(v,pos(next,f)[i]));
  }
});
test('Designer curves persist in movies, scene retiming and normal whole-track drags',()=>{
  const base=arc(),s=M.shape(base,layer(base),60,'corner','out',[100,150]);
  const doc=Movie.encode(Movie.create(s),new Map());
  const copy=Movie.read(JSON.parse(JSON.stringify(doc))).scenes[0].scene;
  assert.deepEqual(layer(copy).keys,layer(s).keys);
  const shifted=S.translate(copy,'dot',12,50),long=S.resize(s,299);
  for(const f of [0,26,60,89,119]){
    pos(s,f).forEach((v,i)=>{
      close(pos(shifted,f)[i],v+[12,50][i]);
      close(pos(long,f*2)[i],v);
    });
  }
  for(const c of [null,42,{in:Infinity},{ease:'bad'},{ease:'in',range:[1,0]},{html:'no'}])
    assert.throws(()=>S.apply(s,[{id:'dot',keys:{x:[[1,5,c]]}}]),/keyframes/);
});
test('All six presets fit long clips within tolerance using ordinary editable keys',()=>{
  for(const [motion,k] of Object.entries(M.presets)){
    const s=S.apply(S.blank(1800),[{id:'dot',add:'circle',set:{motion}}]);
    const next=M.convert(s,layer(s));
    assert.equal(layer(next).motion,'still');
    assert.ok(layer(next).keys[k].length<=240);
    for(let f=0;f<s.length;f++){
      const delta=Math.abs(S.pose(s,layer(s),f)[k]-S.pose(next,layer(next),f)[k]);
      assert.ok(delta<(k==='scale'?.0001:k==='rotation'?.01:.2),motion+' at '+f+' error '+delta);
    }
  }
});
test('Conversion preserves hidden source frames, existing motion and unrelated channels',()=>{
  const base=S.apply(arc(),[{id:'dot',set:{motion:'float'}}]);
  const cut=S.apply(base,[{id:'dot',segment:{action:'cut',frame:65}},
    {id:'dot',segment:{action:'delete',frame:40}},{id:'dot',segment:{action:'move',frame:65,to:14}}]);
  const next=M.convert(cut,layer(cut));
  assert.deepEqual(layer(next).keys.x,layer(base).keys.x);
  assert.deepEqual(layer(next).keys.opacity,layer(base).keys.opacity);
  for(let f=0;f<150;f++)assert.ok(Math.abs(S.sample(layer(next).keys.y,f)-pos(base,f)[1])<.2);
  for(let f=14;f<99;f++)assert.ok(Math.abs(pos(next,f)[1]-pos(cut,f)[1])<.2);
});
test('Position changes use parent space and leave a parent’s animated transform intact',()=>{
  const s=S.apply(arc(),[{id:'actor',add:'folder',keys:{rotation:[[0,0],[60,90]],scale:[[0,1],[60,2]]}},{id:'dot',parent:'actor'}]);
  const next=M.move(s,layer(s),60,20,30);
  assert.deepEqual(S.get(s,'actor'),S.get(next,'actor'));
  pos(s,60).forEach((v,i)=>close(v+[20,30][i],pos(next,60)[i]));
});
test('Straight points align both spans and corner handles can move independently',()=>{
  const s=arc(),straight=M.shape(s,layer(s),60,'straight');
  for(const [start,end] of [[0,60],[60,120]]){
    for(const f of [start+15,start+30,start+45]){
      const ratio=(f-start)/(end-start);
      pos(straight,f).forEach((v,i)=>close(v,pos(s,start)[i]*(1-ratio)+pos(s,end)[i]*ratio));
    }
  }
  const corner=M.shape(straight,layer(straight),60,'corner','out',[10,-100]);
  assert.deepEqual(pos(corner,30),pos(straight,30));
  assert.notDeepEqual(pos(corner,90),pos(straight,90));
});
test('New keys preserve legacy playback until changed and timing choices affect only the selected segment',()=>{
  const s=arc(),at=30,track=layer(s).keys.x;
  const u=at/120;
  assert.equal(S.sample(track,at),100+900*u*u*(3-2*u));
  const linear=M.timing(s,layer(s),0,'opacity','linear');
  const eased=M.timing(s,layer(s),0,'opacity','in');
  close(S.pose(linear,layer(linear),30).opacity,.75);
  close(S.pose(eased,layer(eased),30).opacity,.625);
  assert.deepEqual(pos(s,at),pos(eased,at));
  const split=M.set(eased,layer(eased),22,{opacity:S.pose(eased,layer(eased),22).opacity});
  for(let f=0;f<60;f++)close(S.pose(split,layer(split),f).opacity,S.pose(eased,layer(eased),f).opacity);
});
test('Nearby path keys follow time on either side, including uneven spacing, ends and unkeyed motion',()=>{
  const keys=[0,5,6,7,8,15,80,91,100,103,111,119,125,145];
  const near=M.pathWindow(keys,80,3);
  assert.deepEqual(keys.filter(near.active),[7,8,15,80,91,100,103]);
  assert.deepEqual([0,5,6,7,80,103,111,119,125].map(near.opacity),[.1,.2,.4,1,1,1,.4,.2,.1]);
  assert.deepEqual(keys.filter(M.pathWindow(keys,77,1).active),[15,80]);
  assert.deepEqual(keys.filter(M.pathWindow(keys,0,1).active),[0,5]);
  assert.deepEqual(keys.filter(M.pathWindow(keys,149,1).active),[145]);
  for(const f of [0,5,32,90,149]){
    assert.equal(M.pathWindow(keys,80,Infinity).opacity(f),1);
    assert.equal(M.pathWindow([],32,3).opacity(f),1);
    assert.equal(M.pathWindow([4,45,83],32,3).opacity(f),1);
  }
});
test('Moving an inserted point cannot pull a start or end keyed on just one axis out of frame',()=>{
  const base=S.apply(S.blank(),[{id:'dot',add:'circle',keys:{
    x:[[0,100],[100,1000]],y:[[40,200],[80,500]]
  }}]);
  for(const f of [20,55,90]){
    const inserted=M.move(base,layer(base),f,0,0);
    const moved=M.move(inserted,layer(inserted),f,-120,-600);
    for(const at of [0,40,80,100]){
      pos(base,at).forEach((v,i)=>close(v,pos(moved,at)[i]));
    }
    pos(base,f).forEach((v,i)=>close(v-(i?600:120),pos(moved,f)[i]));
  }
});
test('Point bounds use the camera crop and preserve the world pivot of a rotated child',()=>{
  const view={x:-640,y:-360,z:2};
  assert.deepEqual(M.inFrame([-10,2000],view,5),[325,535]);
  assert.deepEqual(M.inFrame([1500,-40],view,5),[955,185]);
  const base=S.apply(arc(),[{id:'root',add:'folder',keys:{rotation:[[0,0],[60,60]],scale:[[0,1],[60,1.5]]}},
    {id:'dot',parent:'root',set:{pivot:[-32,18],rotation:25}}]);
  const [x,y]=pos(base,60),[u,v]=M.inFrame([2000,-300],view,5);
  const moved=M.move(base,layer(base),60,u-x,v-y);
  close(pos(moved,60)[0],u);close(pos(moved,60)[1],v);
  assert.deepEqual(S.get(base,'root'),S.get(moved,'root'));
});
