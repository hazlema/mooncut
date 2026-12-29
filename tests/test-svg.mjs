import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
import Parts from '../src/svg-parts.js';

function drawing(){
  const make=(id,x,parent)=>S.layer(id,parent?'image':'folder',id,150,{
    x,y:300,...(parent?{parent,asset:id}:{}),svg:{asset:'draft',part:id}
  });
  return Parts.rest({name:'Actor',length:150,layers:[
    make('hand',530,'arm'),make('arm',580,'actor'),make('actor',640)
  ]});
}
const images=new Map([['arm','file1'],['hand','file2']]);
test('new actors start at the playhead for 30 frames, without trimming their parts or other rigs',()=>{
  const draft=drawing(),base=S.blank();
  const ordinary=Parts.insert(base,draft,'prop',images,47);
  assert.deepEqual(S.segments(ordinary.project,ordinary.actor),[{from:0,to:149,source:0}]);
  Object.assign(S.get(draft,'hand'),{lips:'single',crop:[0,0,24,12]});
  for(const [at,end] of [[0,29],[47,76],[120,149],[142,149],[149,149]]){
    const {project,actor}=Parts.insert(base,draft,'cast',images,at);
    assert.deepEqual(S.segments(project,actor),[{from:at,to:end,source:at}]);
    assert.equal(project.length,150);
    const mouth=S.speech.mouths(project,actor)[0];
    assert.deepEqual([at-1,at,end,end+1].map(f=>S.rig.visible(project,mouth,f)),[false,true,true,false]);
    assert.deepEqual([mouth.from,mouth.to],[0,149]);
  }
  const {project,actor}=Parts.insert(base,draft,'cast',images,47);
  const moved=S.apply(project,[{id:actor.id,segment:{action:'move',frame:47,to:82}}]);
  assert.deepEqual(S.get(moved,actor.id).trim,[82,111]);
  const opened=S.trim(S.trim(moved,actor.id,82,'from',0),actor.id,82,'to',149);
  assert.equal(S.get(opened,actor.id).trim,undefined);
  assert.deepEqual(opened,Parts.insert(base,draft,'cast',images).project);
  assert.deepEqual(base,S.blank());
  assert.equal(S.get(draft,'actor').trim,undefined);
});
test('reusable SVG copies bind file-local keys to new layers at the target duration',()=>{
  const draft=drawing(),base=S.apply(S.blank(315),[{id:'part1',add:'star'}]);
  const first=Parts.insert(base,draft,'svg1',images);
  const second=Parts.insert(first.project,draft,'svg2',images);
  assert.equal(base.layers.length,2);
  assert.notEqual(first.actor.id,second.actor.id);
  assert.notEqual(first.actor.name,second.actor.name);
  for(const l of second.project.layers.filter(l=>l.svg)){
    assert.equal(l.to,314);
    if(l.parent)assert.equal(S.get(second.project,l.parent).svg.asset,l.svg.asset);
  }
  const painted=S.rig.tree(second.project,null,true).filter(l=>l.svg);
  assert.deepEqual(painted.map(l=>l.svg.part),['hand','arm','hand','arm']);
  assert.deepEqual(draft,drawing());
});
test('moving a branch updates its rest layout once, with local hinges and independent shot motion',()=>{
  const draft=drawing(),moved=Parts.move(draft,'arm',-10,-20);
  const arm=S.get(moved,'arm');
  arm.pivot=[60,0];arm.limits=[-20,90];arm.role='Left arm';
  assert.equal(S.pose(moved,S.get(moved,'hand'),0).x,520);
  const {project,actor}=Parts.insert(S.blank(),draft,'svg1',images);
  const [handId,armId]=project.layers.slice(1).map(l=>l.id);
  const shot=S.apply(project,[
    {id:actor.id,set:{x:840}},
    {id:armId,keys:{x:[[0,580],[60,650]]}},
    {id:handId,reaction:{source:actor.id,event:'enter',delay:2,keys:{rotation:[[0,0],[12,15]]}}}
  ]);
  const updated=Parts.update(shot,'svg1',draft,moved,'svg2'),hand=S.get(updated,handId);
  assert.deepEqual(S.get(updated,armId).keys.x,[[0,570],[60,640]]);
  assert.deepEqual(hand.reaction,S.get(shot,handId).reaction);
  assert.equal(S.pose(updated,hand,0).x,720);
  assert.equal(S.pose(updated,hand,60).x,790);
  assert.equal(S.pose(updated,hand,60).y,280);
  assert.deepEqual(S.get(updated,armId).pivot,[60,0]);
  assert.equal(S.get(shot,handId).svg.asset,'svg1');
  assert.equal(S.get(updated,handId).svg.asset,'svg2');
  assert.throws(()=>Parts.update(S.toggleLock(shot,handId),'svg1',draft,moved,'svg2'),/Unlock/);
  assert.throws(()=>Parts.update(S.apply(shot,[{id:handId,remove:true}]),'svg1',draft,moved,'svg2'),/removed/);
});
test('draft parents cannot reference a shot layer or create a cycle',()=>{
  const d=drawing();
  S.get(d,'arm').parent='hand';
  assert.throws(()=>Parts.rest(d),/outside this branch/);
  S.get(d,'arm').parent='canvas';
  assert.throws(()=>Parts.rest(d),/missing parent/);
});

function pinnedDrawing(){
  const d=drawing();
  S.get(d,'arm').parent='actor';
  S.get(d,'hand').parent='actor';
  S.get(d,'hand').pivot=[10,0];
  const base=Parts.pin(d,'actor','arm',[620,300]);
  return Parts.pin(base,'arm','hand',[550,300]);
}
function checkPin(s,l,t,react=true){
  const parent=S.get(s,l.parent),world=p=>S.rig.matrix(S.rig.pose(s,p,t,react));
  const [x,y]=S.rig.point(world(parent),...l.pin.at);
  const [u,v]=S.rig.point(world(l),...l.pivot);
  assert.ok(Math.hypot(x-u,y-v)<1e-7,'Open pin on '+l.name+' at '+t);
}
test('a pin aligns the follower hinge and keeps both anchors together throughout a shot',()=>{
  const d=pinnedDrawing(),hand=S.get(d,'hand'),arm=S.get(d,'arm');
  assert.equal(hand.x,540);
  assert.equal(hand.parent,arm.id);
  assert.deepEqual(hand.pivot,[10,0]);
  assert.deepEqual(hand.pin.at,[-30,0]);
  assert.deepEqual(arm.pivot,[40,0]);
  assert.deepEqual(arm.pin.at,[-20,0]);
  const animated=S.apply(d,[
    {id:'actor',set:{rotation:28,scale:1.5},keys:{x:[[0,305],[149,887]]}},
    {id:'arm',set:{limits:[-25,35]},keys:{rotation:[[0,-90],[80,90],[149,0]],scale:[[0,1],[149,.6]]}},
    {id:'hand',keys:{rotation:[[0,40],[149,-23]],x:[[0,760],[149,200]]},
      reaction:{event:'enter',source:'actor',delay:0,keys:{y:[[0,30],[149,-35]],rotation:[[0,5],[149,50]]}}}
  ]);
  for(let t=0;t<150;t++)for(const id of ['arm','hand'])for(const react of [true,false])
    checkPin(animated,S.get(animated,id),t,react);
  assert.equal(S.pose(animated,S.get(animated,'arm'),0).rotation,3);
  assert.equal(S.pose(animated,S.get(animated,'arm'),80).rotation,63);
  const free=S.apply(animated,[{id:'hand',parent:null,at:61}]),detached=S.get(free,'hand');
  assert.ok(!detached.pin);
  for(const k of ['x','y','rotation','scale'])assert.ok(Math.abs(
    S.pose(animated,S.get(animated,'hand'),61)[k]-S.pose(free,detached,61)[k])<1e-7);
});
test('resizing from a pinned piece keeps the hinges closed and scales a size reaction',()=>{
  const rig=pinnedDrawing();
  S.get(rig,'hand').pin.keepAngle=true;
  const shot=S.apply(rig,[
    {id:'actor',keys:{rotation:[[0,-10],[149,15]]},
      reaction:{event:'enter',source:'actor',delay:0,keys:{scale:[[0,0],[75,.5],[149,0]]}}},
    {id:'arm',keys:{rotation:[[0,-65],[149,70]]}}
  ]);
  const resized=S.scaleAbout(shot,'hand',1.5,[400,180],75);
  assert.deepEqual(S.get(resized,'actor').reaction.keys.scale,[[0,0],[75,.75],[149,0]]);
  for(const id of ['hand','arm']){
    const l=S.get(resized,id);
    assert.deepEqual(l,S.get(shot,id));
    for(let f=0;f<150;f++){
      checkPin(resized,l,f);
      const original=S.pose(shot,S.get(shot,id),f);
      assert.ok(Math.abs(S.pose(resized,l,f).scale-original.scale*1.5)<1e-8);
    }
  }
});
test('turning a pinned drawing preserves its motion, its joint stops and its saved starting pose',()=>{
  const d=pinnedDrawing();
  S.get(d,'hand').pin.keepAngle=true;
  S.get(d,'actor').startAngle=12;
  const shot=S.apply(d,[
    {id:'actor',set:{limits:[-10,10],pivot:[-20,40]},keys:{rotation:[[0,-10],[80,10],[149,-10]]}},
    {id:'arm',keys:{rotation:[[0,0],[149,40]]}}
  ]);
  const actor=S.get(shot,'actor'),hinge=S.rig.point(S.rig.matrix(S.pose(shot,actor,55)),...actor.pivot);
  const next=S.rotateAbout(shot,'hand',65,hinge,55);
  const turned=S.get(next,'actor');
  assert.deepEqual(turned.limits,actor.limits);assert.deepEqual(turned.keys,actor.keys);
  assert.equal(turned.startAngle,12);
  for(const name of ['arm','hand'])assert.deepEqual(S.get(next,name),S.get(shot,name));
  for(let f=0;f<150;f++){
    for(const l of shot.layers){
      const after=S.get(next,l.id),a=S.pose(shot,l,f),b=S.pose(next,after,f);
      if(after.pin)checkPin(next,after,f);
      assert.ok(Math.abs(b.rotation-a.rotation-65)<1e-7);
      const [x,y]=S.rig.vector([0,0,65,1],a.x-hinge[0],a.y-hinge[1]);
      assert.ok(Math.hypot(b.x-hinge[0]-x,b.y-hinge[1]-y)<1e-7);
    }
  }
  assert.deepEqual(Parts.resetScenePart(next,turned,d,['rotation'],55),shot);
  assert.throws(()=>S.rotateAbout(S.toggleLock(shot,'arm'),'hand',65,hinge,55),/locked/);
});
test('keeping the angle still follows the drawing and allows an independent local turn',()=>{
  const d=pinnedDrawing();
  S.get(d,'hand').pin.keepAngle=true;
  const turned=S.apply(d,[{id:'actor',set:{rotation:15}},{id:'arm',set:{rotation:68}},{id:'hand',set:{rotation:-7}}]);
  assert.equal(S.pose(turned,S.get(turned,'hand'),0).rotation,8);
  checkPin(turned,S.get(turned,'hand'),0);
  const free=Parts.unpin(d,'hand');
  assert.equal(S.get(free,'hand').parent,'actor');
  assert.ok(!S.get(free,'hand').pin);
  assert.deepEqual(S.get(free,'hand').pivot,[10,0]);
  assert.ok(S.get(d,'hand').pin);
});
test('pins reject cycles, missing hinges, invalid coordinates and other copies',()=>{
  const d=pinnedDrawing();
  assert.throws(()=>Parts.pin(d,'hand','arm',[555,300]),/cycle|ancestor|outside|itself/);
  assert.throws(()=>Parts.pin(d,'arm','arm',[565,300]),/itself/);
  assert.throws(()=>Parts.pin(d,'actor','hand',[NaN,0]),/pin/i);
  for(const corrupt of [l=>delete l.pivot,l=>l.pin.at=[2,Infinity],l=>l.pin.keepAngle='yes',l=>l.svg.asset='other']){
    const invalid=structuredClone(d);corrupt(S.get(invalid,'hand'));
    assert.throws(()=>S.validate(invalid),/pin/i);
  }
  const first=Parts.insert(S.blank(),d,'svg1',images),second=Parts.insert(first.project,d,'svg2',images);
  for(const l of second.project.layers)if(l.pin){
    checkPin(second.project,l,0);
    assert.equal(S.get(second.project,l.parent).svg.asset,l.svg.asset);
  }
});
test('a direct turn keys only rotation, respects limits, and uses clip source time',()=>{
  const d=pinnedDrawing();
  const s=S.apply(d,[
    {id:'arm',set:{limits:[-30,45]}},
    {id:'arm',segment:{action:'cut',frame:20}},
    {id:'arm',segment:{action:'delete',frame:0}},
    {id:'arm',segment:{action:'move',frame:25,to:10}}
  ]);
  const arm=S.get(s,'arm'),from=[580,300],to=[620,260];
  assert.throws(()=>S.rig.turn(s,arm,5,from,to),/playhead/);
  const edit=S.rig.turn(s,arm,40,from,to);
  assert.deepEqual(edit,{id:'arm',keys:{rotation:[[0,0],[50,45]]}});
  const turned=S.apply(s,[edit]);
  assert.equal(S.pose(turned,S.get(turned,'hand'),40).rotation,45);
  assert.deepEqual(S.get(turned,'hand'),S.get(s,'hand'));
  checkPin(turned,S.get(turned,'hand'),40);
  const locked=S.toggleLock(s,'hand');
  assert.throws(()=>S.apply(locked,[edit]),/locked/);
});
test('two-link posing reaches the target with either kind of elbow pin',()=>{
  for(const keepAngle of [false,true]){
    const d=pinnedDrawing();
    S.get(d,'hand').pin.keepAngle=keepAngle;
    d.layers.push(S.layer('tip','image','Tip',150,{
      asset:'tip',x:550,y:260,parent:'hand',svg:{asset:'draft',part:'tip'}
    }));
    const s=S.apply(Parts.rest(d),[{id:'actor',set:{rotation:31,scale:.9}}]);
    const tip=S.get(s,'tip'),initial=S.pose(s,tip,45);
    const posed=S.apply(s,S.rig.aim(s,tip,45,20,-15)),after=S.pose(posed,S.get(posed,'tip'),45);
    assert.ok(Math.hypot(after.x-initial.x-20,after.y-initial.y+15)<1e-7);
    for(const id of ['arm','hand'])checkPin(posed,S.get(posed,id),45);
  }
});
test('applying pins to an animated copy preserves paths, other copies and later release',()=>{
  const draft=drawing(),hand=S.get(draft,'hand');
  hand.parent='actor';hand.pivot=[10,0];Parts.rest(draft);
  const first=Parts.insert(S.blank(),draft,'first',images);
  const second=Parts.insert(first.project,draft,'second',images);
  const layer=(s,file,key)=>s.layers.find(l=>l.svg?.asset===file&&l.svg.part===key);
  const shot=S.apply(second.project,[
    {id:first.actor.id,set:{x:100,y:410,scale:.6}},
    {id:layer(first.project,'first','arm').id,keys:{rotation:[[0,10],[70,65]]}},
    {id:layer(first.project,'first','hand').id,keys:{x:[[0,530],[70,650]]}}
  ]);
  const pinned=pinnedDrawing(),updated=Parts.update(shot,'first',draft,pinned,'revision');
  const finger=layer(updated,'revision','hand');
  assert.equal(finger.parent,layer(updated,'revision','arm').id);
  assert.deepEqual(finger.keys.x,[[0,540],[70,660]]);
  for(let t=0;t<150;t++)checkPin(updated,finger,t);
  assert.deepEqual(layer(updated,'second','hand'),layer(shot,'second','hand'));
  assert.ok(!layer(shot,'first','hand').pin);
  const released=Parts.update(updated,'revision',pinned,Parts.unpin(pinned,'hand'),'free');
  const free=layer(released,'free','hand');
  assert.ok(!free.pin);
  assert.deepEqual(free.keys.x,finger.keys.x);
  assert.ok(Math.abs(S.pose(released,free,70).x-S.pose(released,free,0).x-72)<1e-7);
});

const positions=d=>new Map(d.layers.map(l=>[l.id,{x:l.x,y:l.y}]));
const pose=(d,id,t=0)=>S.pose(d,S.get(d,id),t);
function nearPose(a,b){
  for(const k of ['x','y','rotation'])assert.ok(Math.abs(a[k]-b[k])<1e-7,k+' differed by '+(a[k]-b[k]));
}
test('resetting a displaced piece uses its parent’s current position and angle, leaving its own turn intact',()=>{
  const original=drawing(),nodes=positions(original);
  const arm=Parts.place(original,'arm',{nodes,offset:[137,-41],angle:90});
  const start=Parts.place(arm,'hand',{angle:25});
  nearPose(pose(start,'hand'),{x:717,y:209,rotation:115});
  const lost=Parts.move(start,'hand',1350,100);
  nearPose(pose(lost,'hand'),{x:2067,y:309,rotation:115});
  const [x,y]=Parts.offset(lost,S.get(lost,'hand'),nodes);
  assert.ok(Math.abs(x-100)<1e-7&&Math.abs(y+1350)<1e-7);
  const back=Parts.place(lost,'hand',{nodes,offset:[0,0]});
  nearPose(pose(back,'hand'),pose(start,'hand'));
  nearPose(pose(back,'arm'),pose(arm,'arm'));
  assert.equal(S.get(back,'hand').parent,'arm');
  assert.equal(S.get(back,'hand').startAngle,25);
  assert.ok(!S.get(Parts.place(back,'hand',{angle:0}),'hand').startAngle);
  assert.deepEqual(original,drawing());
});
test('starting angles define the neutral pose for pinned joints and survive edits to animated copies',()=>{
  const d=pinnedDrawing(),nodes=positions(d);
  const posed=Parts.place(Parts.place(d,'arm',{angle:90}),'hand',{angle:-15});
  nearPose(pose(posed,'hand'),{x:620-10*Math.cos(75*Math.PI/180),y:230-10*Math.sin(75*Math.PI/180),rotation:75});
  const shifted=Parts.place(posed,'hand',{nodes,offset:[20,45]});
  checkPin(shifted,S.get(shifted,'hand'),0);
  const reset=Parts.place(shifted,'hand',{nodes,offset:[0,0]});
  nearPose(pose(reset,'hand'),pose(posed,'hand'));
  const {project}=Parts.insert(S.blank(),d,'lamp',images);
  const arm=project.layers.find(l=>l.svg?.part==='arm');
  const shot=S.apply(project,[{id:arm.id,set:{limits:[-25,35]},keys:{rotation:[[0,0],[100,52]]}}]);
  const next=Parts.update(shot,'lamp',d,posed,'revision');
  assert.deepEqual(S.get(next,arm.id).keys,S.get(shot,arm.id).keys);
  assert.equal(pose(next,arm.id).rotation,90);
  assert.equal(pose(next,arm.id,100).rotation,125);
  for(const l of next.layers.filter(l=>l.pin))for(let t=0;t<150;t++)checkPin(next,l,t);
  assert.throws(()=>Parts.place(d,'arm',{angle:Infinity}),/angle/i);
});
test('placing a pivot, linking and unpinning do not displace artwork already turned into place',()=>{
  const d=pinnedDrawing();
  const posed=Parts.place(Parts.place(d,'arm',{angle:67}),'hand',{angle:-42});
  const changed=Parts.place(posed,'arm',{pivot:[602,311]});
  for(const id of ['hand','arm'])nearPose(pose(changed,id),pose(posed,id));
  const [x,y]=Parts.hinge(changed,S.get(changed,'arm'));
  assert.ok(Math.hypot(x-602,y-311)<1e-7);
  const free=Parts.unpin(changed,'hand');
  nearPose(pose(free,'hand'),pose(changed,'hand'));
  const connected=Parts.pin(free,'arm','hand',Parts.hinge(free,S.get(free,'hand')));
  nearPose(pose(connected,'hand'),pose(free,'hand'));
  checkPin(connected,S.get(connected,'hand'),0);
  const kept=Parts.place(connected,'hand',{keepAngle:true});
  nearPose(pose(kept,'hand'),pose(connected,'hand'));
  const bent=Parts.place(kept,'arm',{angle:-36});
  assert.equal(pose(bent,'hand').rotation,pose(kept,'hand').rotation);
  checkPin(bent,S.get(bent,'hand'),0);
  const reparented=Parts.reparent(Parts.unpin(bent,'hand'),'hand','arm');
  nearPose(pose(reparented,'hand'),pose(bent,'hand'));
});
test('scene resets recover the authored location, preserve dragged paths and isolate a keyed turn',()=>{
  const d=drawing(),nodes=positions(d);
  const start=Parts.place(d,'hand',{nodes,offset:[20,-12],angle:39});
  const {project,actor}=Parts.insert(S.blank(),start,'svg1',images);
  const id=project.layers.find(l=>l.name==='hand').id;
  const animated=S.apply(project,[
    {id:actor.id,set:{x:820,y:150,rotation:32}},
    {id,keys:{x:[[0,550],[90,696]],rotation:[[0,7],[50,-21],[120,15]]}}
  ]);
  const lost=S.translate(animated,id,1200,300,true,50);
  const reset=Parts.resetScenePart(lost,S.get(lost,id),start,['x','y'],50);
  for(const t of [0,50,90])nearPose(pose(reset,id,t),pose(animated,id,t));
  assert.deepEqual(S.get(reset,actor.id),S.get(animated,actor.id));
  const turned=Parts.resetScenePart(reset,S.get(reset,id),start,['rotation'],50);
  assert.equal(pose(turned,id,50).rotation,71);
  assert.deepEqual(S.get(turned,id).keys.rotation,[[0,7],[50,0],[120,15]]);
  assert.equal(S.get(turned,id).startAngle,39);
  assert.throws(()=>Parts.resetScenePart(S.toggleLock(reset,id),S.get(reset,id),start,['x','y'],50),/locked/);
});
