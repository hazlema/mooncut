import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
const rig=S.rig,pose=(s,id,f)=>S.pose(s,S.get(s,id),f);
test('Scene tracks keep whole drawings nested across joints and skip the internal parts',()=>{
  const s=S.blank();
  const add=(id,type,parent,asset)=>{
    const l=S.layer(id,type,id,150,{parent});
    if(asset)l.svg={asset,part:id};
    if(type==='image')l.asset='image'+id;
    s.layers.push(l);
  };
  add('chair','folder',null,'chairSvg');
  add('seat','folder','chair','chairSvg');
  add('cushion','image','seat','chairSvg');
  add('grandma','folder','seat','grandmaSvg');
  add('head','folder','grandma','grandmaSvg');
  add('mouth','image','head','grandmaSvg');
  add('bag','folder','head');
  add('buckle','circle','bag');
  add('title','text');
  s.layers.push(S.layer('line','audio','Line',150,{asset:'line1'}));
  S.validate(s);
  const rows=(parts,folds=[])=>rig.tracks(s,parts,new Set(folds)).map(r=>[r.layer.id,r.depth,r.expandable]);
  assert.deepEqual(rows(false),[
    ['title',0,false],['chair',0,true],['grandma',1,true],['bag',2,false],['canvas',0,false],['line',0,false]
  ]);
  assert.deepEqual(rows(false,['chair']).map(r=>r[0]),['title','chair','canvas','line']);
  assert.equal(rows(true).length,s.layers.length);
  assert.ok(rows(true).some(([id,depth])=>id==='mouth'&&depth===4));
  assert.equal(rig.sceneTrack(s,S.get(s,'mouth')).id,'grandma');
  assert.equal(rig.sceneTrack(s,S.get(s,'buckle')).id,'bag');
  assert.equal(S.get(s,'grandma').parent,'seat');
});
function sampleScene(){
  return S.apply(S.blank(),[
    {id:'actor',add:'folder',set:{x:400,y:400,baseType:'Humanoid'}},
    {id:'arm',add:'rectangle',parent:'actor',set:{x:400,y:350,pivot:[0,50],limits:[-90,90]}},
    {id:'palm',add:'circle',parent:'arm',set:{x:400,y:300,role:'Right hand',joint:'Wrist',actions:'Wave'}},
    {id:'prop',add:'circle',set:{from:10,to:90,x:0,y:400},keys:{x:[[10,0],[90,800]]}},
    {id:'arm',reaction:{event:'pass',source:'prop',target:'actor',delay:4,keys:{rotation:[[0,0],[10,120],[20,0]]}}}
  ]);
}
test('nested pivots move a child, clamp a joint and preserve its rest pose on detach',()=>{
  const s=sampleScene();
  assert.equal(pose(s,'palm',54).x,400);
  assert.equal(pose(s,'arm',64).rotation,90);
  assert.equal(pose(s,'palm',64).x,500);
  assert.equal(pose(s,'palm',64).y,400);
  const solo=S.translate(s,'palm',-10,2,true,64);
  assert.equal(pose(solo,'palm',64).x,490);
  assert.equal(pose(solo,'arm',64).x,450);
  const free=S.apply(s,[{id:'palm',parent:null,at:64}]);
  assert.equal(pose(free,'palm',80).x,500);
  assert.equal(pose(free,'palm',80).rotation,90);
  const all=S.translate(s,'palm',10,20,false,0);
  assert.equal(pose(all,'palm',0).y,320);
  assert.deepEqual(S.validate(JSON.parse(JSON.stringify(s))),s);
});
test('flyby reaction follows a dragged clip, becomes pending when it misses and respects locks',()=>{
  const s=sampleScene(),rx=S.get(s,'arm').reaction;
  assert.equal(rig.start(s,rx),54);
  const slide={id:'prop',segment:{action:'move',frame:20,to:40}};
  const later=S.apply(s,[slide]);
  assert.equal(rig.start(later,rx),84);
  assert.equal(pose(later,'palm',94).x,500);
  assert.deepEqual(S.get(later,'arm'),S.get(s,'arm'));
  const miss=S.translate(s,'actor',600,0);
  assert.equal(rig.start(miss,rx),null);
  assert.equal(pose(miss,'arm',64).rotation,0);
  const locked=S.toggleLock(s,'actor');
  assert.throws(()=>S.apply(locked,[slide]),/locked/);
  assert.throws(()=>S.apply(locked,[{id:'arm',set:{rotation:5}}]),/locked/);
  assert.throws(()=>S.apply(s,[{id:'actor',parent:'palm'}]),/children/);
  assert.throws(()=>S.apply(s,[{id:'arm',reaction:{...rx,source:'gone'}}]),/event/);
  assert.throws(()=>S.apply(s,[{id:'arm',reaction:{...rx,keys:{rotation:[[3,1],[1,0]]}}}]),/relative/);
});
test('other scene events use the world path and skip removed spans',()=>{
  const s=S.apply(sampleScene(),[{id:'prop',keys:{x:[[10,-40],[50,640],[90,1320]]}}]);
  const when=(event,rest)=>rig.trigger(s,{source:'prop',event,...rest});
  assert.ok(when('enter')>10&&when('enter')<50);
  assert.ok(when('exit')>50&&when('exit')<90);
  assert.equal(when('reach',{axis:'x',value:640}),50);
  assert.ok(when('contact',{target:'actor',value:40})<50);
  assert.equal(when('finish'),90);
  const gap=S.apply(s,[35,65,40].map((frame,i)=>({id:'prop',segment:{action:i===2?'delete':'cut',frame}})));
  assert.equal(rig.trigger(gap,{event:'reach',source:'prop',value:640}),null);
});
test('a folder moves its child clips and keys together, then ungroup keeps the placement',()=>{
  const s=S.apply(S.blank(),[{id:'f',add:'folder'},{id:'a',add:'star',parent:'f',set:{from:5,to:34},keys:{x:[[5,300],[32,360]]}},
    {id:'b',add:'circle',parent:'f',set:{from:20,to:55}},{id:'f',set:{x:800}}]);
  const moved=S.apply(s,[{id:'f',segment:{action:'move',frame:25,to:15}}]);
  assert.equal(S.get(moved,'a').keys.x[1][0],42);
  assert.equal(S.get(moved,'b').from,30);
  const free=S.apply(moved,[{id:'f',remove:true,at:42}]);
  assert.equal(pose(free,'a',42).x,520);
  assert.ok(!S.get(free,'b').parent);
  assert.throws(()=>S.apply(S.toggleLock(s,'b'),[{id:'f',set:{x:500}}]),/locked/);
});
test('two connected pivots can reach a dragged endpoint and save the pose as editable keys',()=>{
  const s=S.apply(S.blank(),[
    {id:'base',add:'folder',set:{x:200,y:200,pivot:[0,0]}},
    {id:'elbow',add:'folder',parent:'base',set:{x:300,y:200,pivot:[0,0]}},
    {id:'tip',add:'circle',parent:'elbow',set:{x:400,y:200}}
  ]);
  const after=S.apply(s,rig.aim(s,S.get(s,'tip'),30,-100,100));
  assert.equal(pose(after,'tip',0).x,400);
  assert.equal(pose(after,'tip',30).x,300);
  assert.equal(pose(after,'tip',30).y,300);
  assert.equal(S.get(after,'elbow').keys.rotation[1][0],30);
});
test('a portable rig excludes the background and removes outside event references',()=>{
  const s=sampleScene(),actor=rig.extract(s,S.get(s,'palm'));
  assert.equal(S.validate(actor).layers.length,3);
  assert.ok(!S.get(actor,'prop')&&!S.get(actor,'arm').reaction);
  assert.equal(S.get(actor,'palm').parent,'arm');
  assert.ok(S.get(s,'arm').reaction);
});
