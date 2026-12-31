import './test-motion.mjs';
import './test-rig.mjs';
import './test-stage.mjs';
import './test-command-templates.mjs';
import './test-svg.mjs';
import './test-movie.mjs';
import './test-shader.mjs';
import './test-audio.mjs';
import './test-trim.mjs';
import './test-speech.mjs';
import './test-beats.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import './test-codex.mjs';
import './test-sound.mjs';
import './test-assets.mjs';
import './test-generation.mjs';
import S from '../src/scene.js';
import Template from '../src/template.js';
import Commands from '../src/commands.js';
import Geometry from '../src/canvas-geometry.js';
import {direct} from '../server/server.mjs';
globalThis.Scene=S;globalThis.Template=Template;
const edit=(s,text,id)=>S.apply(s,Commands.plan(text,s,id,90).edits);
const segment=(s,id,action,frame,to)=>S.apply(s,[{id,segment:{action,frame,...(to==null?{}:{to})}}]);
test('whole-video directions and individual cues use separate clocks',()=>{
  for(const [text,length,only] of [
    ['Create a 15 second video using the rigged assets uploaded. Hold up the sign for 2s.',450,false],
    ['A 15-second loop of the rocking chair',450,false],
    ['Make a 10s animation, introduce the character at 3 seconds',300,false],
    ['@Pip shrugs and starts dancing. Please make this segment 10 seconds',300,false],
    ['Please make this section 10 seconds long',300,true],
    ['Make this segment last 10 seconds',300,true],
    ['Hold the sign for 2 seconds in a 10 second scene',300,false],
    ['Make the whole video 12 s long',360,true],['Make it 10 seconds',300,true],
    ['Set duration to 2.5 seconds',75,true],['Change video length to 15s',450,true],
    ['Retiming the sign in a 1-minute movie',1800,false],['450 frames',450,true],
    ['Make it last 8 seconds.',240,true],['video length: 3.5 seconds',105,true]
  ])assert.deepEqual(Commands.timing(text),{length,only},text);
  for(const text of ['Hold the sign for 2 seconds','Hold it for 2 seconds','At 2s turn on the light',
    'Hold this segment for 2 seconds','Make the first section 2 seconds','Fade this segment over 15 frames',
    'Move this segment 15 frames later','Trim this segment to 2 seconds',
    'Make the lamp blink for 2 seconds','Move it 15 frames later','Cut the clip at 5s','Add title 15 second video',
    'Add a caption that says “12 second animation”','Put “15 second video” on the sign',
    '{"edits":[{"id":"x","set":{"text":"15 second loop"}}]}'])
    assert.equal(Commands.timing(text),undefined,text);
  const region={from:30,to:59,frameCount:30};
  assert.equal(Commands.timing('Make this segment 10 seconds',region),undefined);
  assert.deepEqual(Commands.timing('Make this video 10 seconds',region),{length:300,only:true});
});
test('preparing a director request retimes a copy including the last frame and respects locks',()=>{
  const s=S.apply(S.blank(),[{id:'light',add:'circle',keys:{opacity:[[0,0],[149,1]]}}]);
  const {project,at}=Commands.prepare(s,149,450);
  assert.equal(at,449);
  assert.equal(S.get(project,'light').to,449);
  assert.deepEqual(S.get(project,'light').keys.opacity,[[0,0],[449,1]]);
  assert.throws(()=>Commands.applyModel(project,[{id:'light',keys:{x:[[450,50]]}}]),/keyframes/);
  assert.equal(s.length,150);assert.equal(S.get(s,'light').keys.opacity.at(-1)[0],149);
  for(const invalid of [29,1801,300.5,null,'150'])assert.throws(()=>Commands.prepare(s,50,invalid),/seconds/);
  assert.throws(()=>Commands.prepare(S.toggleLock(s,'light'),0,450),/locked/);
  assert.equal(Commands.prepare(s,60).project,s);
});
test('the director can coordinate artwork and titles while respecting locks',()=>{
  const s=S.blank();
  s.layers.push(S.layer('face','image','Grandma',150,{asset:'file1'}),S.layer('seat','image','Chair',150,{asset:'file2'}),
    S.layer('title','text','Title',150));
  const direction='Use the rigged assets I uploaded. Grandma rocks gently by the fire.';
  assert.equal(Commands.allAssets(direction),true);
  const edits=[{id:'seat',set:{x:250}},{id:'face',parent:'seat'},{id:'title',set:{hidden:true}}];
  const next=Commands.applyModel(s,edits);
  assert.equal(S.get(next,'face').parent,'seat');
  assert.equal(S.get(next,'title').hidden,true);
  assert.throws(()=>Commands.applyModel(S.toggleLock(s,'seat'),edits),/locked/);
});
test('a split preserves interpolation, fades and motion on one layer',()=>{
  const base=S.apply(S.blank(),[{id:'dot',add:'circle',set:{from:10,to:109,motion:'spin',fade:15},
    keys:{x:[[10,100],[36,490],[109,1000]]}}]);
  const cut=segment(base,'dot','cut',48);
  assert.equal(cut.layers.length,2);
  const dot=S.get(cut,'dot');
  assert.deepEqual(S.segments(cut,dot),[{from:10,to:47,source:10},{from:48,to:109,source:48}]);
  for(let f=10;f<=109;f++){
    const before=S.pose(base,S.get(base,'dot'),f),after=S.pose(cut,dot,f);
    for(const k of ['age','x','opacity','rotation'])assert.equal(after[k],before[k]);
  }
  const gap=segment(segment(cut,'dot','cut',75),'dot','delete',48);
  const moved=segment(gap,'dot','move',80,55),l=S.get(moved,'dot');
  assert.deepEqual(S.segments(moved,l),[{from:10,to:47,source:10},{from:55,to:89,source:75}]);
  assert.equal(S.segmentAt(moved,l,54),undefined);
  assert.equal(S.pose(moved,l,55).x,S.pose(base,S.get(base,'dot'),75).x);
  assert.equal(S.timelineFrame(moved,l,109),89);
  assert.equal(S.sourceFrame(moved,l,89),109);
  assert.deepEqual(S.validate(JSON.parse(JSON.stringify(moved))),moved);
  assert.doesNotThrow(()=>S.resize(moved,300));
});
test('Trimming built-in art preserves its original drawing age even without any keys',()=>{
  const s=S.blank();
  s.layers.push(S.layer('moon','art','Moon',s.length,{source:'moon',glow:1,from:5}));
  const a=S.trim(s,'moon',10,'from',17);
  assert.equal(S.basePose(a,S.get(a,'moon'),19).age,14);
  assert.deepEqual(S.trim(a,'moon',18,'from',5),s);
});
test('moving intact clips carries keys and linked cues, and split audio retains its offset',()=>{
  const s=Template.demo(),m=segment(s,'moon','move',55,20);
  assert.deepEqual(S.get(m,'moon').keys.glow,[[20,0],[58,1]]);
  assert.equal(S.start(m,S.get(m,'sound')),58);
  const moved=segment(m,'sound','move',60,70);
  assert.equal(S.start(moved,S.get(moved,'sound')),70);
  assert.ok(S.get(moved,'sound').follow);
  const cut=segment(moved,'sound','cut',80);
  const kept=segment(cut,'sound','delete',74);
  const later=segment(kept,'sound','move',80,100),sound=S.get(later,'sound');
  assert.deepEqual(S.segments(later,sound),[{from:100,to:136,source:80}]);
  assert.equal(S.pose(later,sound,100).age,10);
  assert.equal(S.get(s,'moon').from,40);
});
test('Quick volume edits on split music affect the current segment and stop at gaps',()=>{
  const base=S.blank();
  base.layers.push(S.layer('song','audio','Music',base.length,{asset:'track'}));
  const s=segment(segment(base,'song','cut',45),'song','cut',105);
  const next=edit(s,'Set Music volume to 25%','song');
  const song=S.get(next,'song');
  assert.deepEqual(S.segments(next,song).map(p=>S.audioVolume(song,p)),[1,.25,1]);
  const gap=segment(next,'song','delete',90);
  const plan=Commands.plan('Set it to 50% volume',gap,'song',90);
  assert.deepEqual(plan.edits,[]);assert.match(plan.help,/inside a segment/);
});
test('segments leave a gap, respect locks, and reject overlaps and bad boundaries',()=>{
  const base=Template.demo(),s=segment(base,'bear','cut',80);
  for(const [action,at,to] of [['cut',0],['cut',80],['move',80,79],['move',80,81],['delete',150]])
    assert.throws(()=>segment(s,'bear',action,at,to));
  for(const action of ['cut','move','delete'])assert.throws(()=>segment(S.toggleLock(s,'bear'),'bear',action,25,10),/locked/);
  const empty=segment(base,'bear','delete',12);
  assert.deepEqual(S.segments(empty,S.get(empty,'bear')),[]);
  assert.deepEqual(segment(empty,'bear','restore'),base);
  assert.throws(()=>segment(S.toggleLock(base,'sound'),'moon','move',50,25),/locked/);
  assert.throws(()=>segment(S.blank(),'canvas','delete',20));
});
test('linked pieces retain their source time after a cue shift, another cut and detaching',()=>{
  let s=segment(Template.demo(),'sound','cut',88);
  s=segment(s,'moon','move',55,30);
  s=segment(s,'sound','cut',82);
  const parts=[{from:68,to:77,source:78},{from:78,to:81,source:88},{from:82,to:114,source:92}];
  assert.deepEqual(S.segments(s,S.get(s,'sound')),parts);
  s=S.apply(s,[{id:'moon',remove:true}]);
  assert.deepEqual(S.segments(s,S.get(s,'sound')),parts);
  assert.equal(S.pose(s,S.get(s,'sound'),82).age,14);
  const early=Template.demo({offset:-90});
  const moved=segment(early,'sound','move',5,12);
  assert.equal(S.start(moved,S.get(moved,'sound')),12);
  const late=Template.demo({offset:60});
  const back=segment(late,'sound','move',140,120);
  assert.equal(S.finish(back,S.get(back,'sound')),131);
});
test('invalid cuts and circular cue dependencies cannot enter a saved scene',()=>{
  const s=segment(Template.demo(),'moon','cut',58),l=S.get(s,'moon');
  for(const part of [{from:57},{source:50},{to:150},{source:60},{from:58.5}]){
    const invalid=structuredClone(s);
    Object.assign(S.get(invalid,'moon').segments[1],part);
    assert.throws(()=>S.validate(invalid),/segments/);
  }
  l.follow={id:'bear',channel:'hug',offset:0};
  S.get(s,'bear').follow={id:'moon',channel:'glow',offset:0};
  assert.throws(()=>S.validate(s),/follow itself/);
});
test('offline timing directions refer to visible frames after a slide',()=>{
  const cut=segment(Template.demo(),'moon','cut',60);
  const gap=segment(cut,'moon','delete',55);
  const moved=edit(gap,'Move the Moon 10 frames earlier');
  assert.equal(S.start(moved,S.get(moved,'moon')),50);
  const next=edit(moved,'Move the Moon peak to frame 75');
  assert.equal(S.start(next,S.get(next,'sound')),75);
  assert.deepEqual(S.get(next,'moon').keys.glow,[[40,0],[85,1]]);
  assert.equal(Commands.plan('Move the Moon peak to frame 45',next,'moon',90).edits.length,0);
});
test('locks persist and protect every edit path until manually unlocked',()=>{
  const s=Template.demo(),locked=S.toggleLock(s,'moon');
  const saved=JSON.stringify(locked),loaded=S.validate(JSON.parse(saved));
  assert.equal(S.get(loaded,'moon').locked,true);
  assert.ok(!S.get(s,'moon').locked);
  for(const change of [{set:{x:100}},{keys:{glow:[[20,1]]}},{order:'front'},
    {remove:true},{set:{hidden:true}},{set:{locked:false}}]){
    assert.throws(()=>S.apply(loaded,[{id:'bear',set:{x:200}},{id:'moon',...change}]),/Moon.*locked/);
  }
  assert.throws(()=>Commands.applyModel(loaded,[{id:'moon',set:{color:'#ff0000'}}]),/locked/);
  assert.throws(()=>edit(loaded,'Make the Moon blue'),/locked/);
  assert.throws(()=>S.resize(loaded,300),/locked/);
  assert.equal(JSON.stringify(loaded),saved);
  assert.deepEqual(S.toggleLock(loaded,'moon'),s);
  assert.throws(()=>S.apply(s,[{id:'moon',set:{locked:true}}]));
  assert.throws(()=>S.validate({...s,layers:[{...s.layers[0],locked:'no'}]}));
});
test('locks protect linked timing and keep grouped drags atomic',()=>{
  const s=S.toggleLock(Template.demo(),'sound');
  assert.throws(()=>S.apply(s,[{id:'moon',remove:true}]),/Sparkle FX.*locked/);
  assert.throws(()=>S.apply(s,[{id:'moon',keys:{glow:[[40,0],[88,1]]}}]),/Sparkle FX.*locked/);
  assert.doesNotThrow(()=>edit(s,'Make the Moon blue'));
  const pair=S.toggleLock(S.apply(S.blank(),['a','b'].map(id=>({id,add:'circle',set:{group:'Pair'}}))),'a');
  assert.throws(()=>S.translate(pair,'b',30,10),/locked/);
  assert.throws(()=>S.translate(pair,'a',30,10,true),/locked/);
  const moved=S.translate(pair,'b',30,10,true);
  assert.deepEqual(S.get(moved,'a'),S.get(pair,'a'));
  assert.equal(S.get(moved,'b').x,S.get(pair,'b').x+30);
});
test('reordering an unlocked visual across a locked one only changes the stack',()=>{
  const s=S.toggleLock(Template.demo(),'moon');
  const behind=S.apply(s,[{id:'bear',order:{below:'moon'}}]);
  assert.deepEqual(behind.layers.map(l=>l.id),['sky','bear','moon','burst','sound']);
  for(const l of s.layers)assert.deepEqual(S.get(behind,l.id),l);
  assert.deepEqual(S.apply(behind,[{id:'bear',order:{above:'moon'}}]),s);
});
test('the reported direction changes only the named visual',()=>{
  const s=Template.demo();
  const next=edit(s,'Can you make the moon blue','burst');
  assert.equal(S.get(next,'moon').color,'#368bff');
  for(const l of s.layers)if(l.id!=='moon')assert.deepEqual(S.get(next,l.id),l);
  assert.equal(S.get(s,'moon').color,null);
  const hearts=edit(next,'Turn the hearts gold');
  assert.equal(S.get(hearts,'burst').color,'#ffca38');
  assert.equal(S.get(hearts,'moon').color,'#368bff');
});
test('a model can add, animate and place new parts over a named layer in one edit',()=>{
  const s=edit(Template.demo(),'Make the Moon blue');
  const keys={x:[[0,-50],[149,1330]],y:[[0,220],[75,60],[149,220]]};
  const next=Commands.applyModel(s,[
    {id:'body',add:'triangle',set:{group:'Shape'}},
    {id:'body',keys,order:{above:'sky'}},
    {id:'tip',add:'circle',order:{below:'moon'}},
    {id:'tip',set:{group:'Shape'},keys}
  ]);
  assert.deepEqual(next.layers.map(l=>l.id),['sky','body','tip','moon','bear','burst','sound']);
  assert.deepEqual(next.layers.filter(l=>S.get(s,l.id)),s.layers);
  assert.equal(S.pose(next,S.get(next,'body'),75).y,60);
  const moved=Commands.applyModel(next,[{id:'tip',set:{color:'#ff0000'}}]);
  assert.equal(S.get(moved,'tip').color,'#ff0000');
});
test('a model can insert behind the foreground without disturbing its stacking order',()=>{
  const s=Template.demo(),insert={id:'dot',add:'circle'};
  const next=Commands.applyModel(s,[
    insert,...['moon','bear','burst'].map(id=>({id,order:'front'}))
  ]);
  assert.deepEqual(next.layers.filter(l=>l.type!=='audio').map(l=>l.id),['sky','dot','moon','bear','burst']);
  for(const l of s.layers)assert.deepEqual(S.get(next,l.id),l);
});
test('back placement keeps additions visible over artwork and solid backgrounds',()=>{
  for(const base of [Template.demo(),S.blank()]){
    const next=Commands.applyModel(base,[
      {id:'dot',add:'circle'},{id:'dot',order:'back'}
    ]);
    assert.deepEqual(next.layers[0],base.layers[0]);
    assert.equal(next.layers[1].id,'dot');
  }
  assert.throws(()=>S.apply(S.blank(),[{id:'dot',add:'circle',order:{below:'canvas'}}]));
});
test('an addition allows existing layers to change but still rejects invalid references',()=>{
  const s=Template.demo(),saved=structuredClone(s),insert={id:'dot',add:'circle'};
  const next=Commands.applyModel(s,[insert,{id:'bear',order:'front'},{id:'moon',keys:{glow:[[0,0]]}}]);
  assert.deepEqual(S.get(next,'moon').keys.glow,[[0,0]]);
  assert.ok(next.layers.indexOf(S.get(next,'bear'))>next.layers.indexOf(S.get(next,'dot')));
  for(const op of [{id:'missing',set:{x:100}},{id:'dot',order:{above:'missing'}},
    {id:'dot',order:{below:'dot'}},{id:'dot',order:{above:'sky',below:'moon'}},{id:'moon',add:'circle'}]){
    assert.throws(()=>Commands.applyModel(s,[insert,op]));
  }
  assert.deepEqual(s,saved);
});
test('same property on newly named images, captions, shapes and backgrounds',()=>{
  const s=S.blank();
  s.layers.push(S.layer('img','image','Kestrel',150,{asset:'file1'}));
  const t=S.apply(s,[{add:'text',id:'card',set:{name:'Closing credits'}},{add:'triangle',id:'r',set:{name:'Fin'}}]);
  for(const l of t.layers){
    const result=edit(t,'Can you make the '+l.name+' blue?');
    assert.equal(S.get(result,l.id).color,'#368bff');
    assert.deepEqual(t.layers.filter(b=>b.id!==l.id),result.layers.filter(b=>b.id!==l.id));
  }
  assert.equal(S.get(edit(t,'Make it purple','img'),'img').color,'#a262ee');
});
test('unknown targets, unknown actions and ambiguous names leave everything untouched',()=>{
  const s=Template.demo();
  for(const text of ['Make the train blue','Make the bear dance before frame 75','Make it blue','Make the moon and the bear red','Make the moon blue and make the bear walk']){
    assert.deepEqual(edit(s,text),s,text);
  }
  const duplicate=S.apply(s,[{add:'text',id:'extra',set:{name:'Moon'}}]);
  assert.deepEqual(edit(duplicate,'Make the moon purple'),duplicate);
});
test('two colors, two objects, one transaction',()=>{
  const s=edit(Template.demo(),'Make the moon blue and the hearts gold');
  assert.equal(S.get(s,'moon').color,'#368bff');assert.equal(S.get(s,'burst').color,'#ffca38');
});
test('a linked effect and audio follow the highest keyframe',()=>{
  const s=edit(Template.demo(),'Move the moon peak to frame 115');
  for(const id of ['burst','sound'])assert.equal(S.start(s,S.get(s,id)),115);
  const t=edit(s,'Burst 8 frames later');
  assert.equal(S.start(t,S.get(t,'burst')),123);
});
test('saved rig clips compose without changing existing channels',()=>{
  const s=Template.demo(),t=edit(s,'lets add the bear yawning right before he falls asleep around frame 75');
  const tracks=S.get(t,'bear').keys;
  assert.deepEqual(tracks.hug,S.get(s,'bear').keys.hug);
  assert.equal(tracks.sleep.at(-1)[0],75);assert.equal(tracks.mouth[0][0],51);
  assert.equal(tracks.paw.at(-1)[0],75);
});
test('invalid targets, properties and keyframes reject a transaction',()=>{
  const s=Template.demo(),saved=structuredClone(s);
  for(const bad of [{id:'missing',set:{scale:2}},{id:'sound',set:{color:'#ff0000'}},{id:'bear',set:{scale:40}},{id:'moon',keys:{glow:[[50,1],[49,0]]}},{id:'bear',set:{invalid:true}},{id:'invalid',add:'path',set:{d:'<script>'}}]){
    assert.throws(()=>S.apply(s,[{id:'moon',set:{color:'#ff5533'}},bad]));
    assert.deepEqual(s,saved);
  }
});
test('clearing a missing color track preserves the bulb tint, opacity flicker and both rigs',()=>{
  const source=S.apply(S.blank(),[
    {id:'lamp',add:'folder',set:{name:'Lamp'}},
    {id:'shade',add:'triangle',parent:'lamp'},
    {id:'bulb',add:'circle',parent:'shade',set:{name:'Bulb',color:'#ffeda3'}},
    {id:'pip',add:'folder',set:{name:'Pip the Little Mouse'}},
    {id:'paw',add:'circle',parent:'pip'}
  ]);
  const {project}=Commands.prepare(source,0,420);
  const opacity=[[0,0.72],[51,0.72],[54,1],[57,0.85],[61,1],[419,1]];
  const edits=[
    {id:'lamp',keys:{y:[[0,380],[30,248],[43,385]]}},
    {id:'pip',keys:{rotation:[[0,0],[292,-12],[310,0]]}},
    {id:'beam',add:'path',set:{color:'#ffe8a0',d:'M0 0L120 400L-120 400Z'},keys:{opacity:[[51,0],[54,0.4]]}},
    {id:'bulb',keys:{color:null,opacity}}
  ];
  const original=structuredClone(edits);
  const next=Commands.applyModel(project,edits);
  assert.deepEqual(edits,original);
  assert.deepEqual(S.get(next,'bulb').keys,{opacity});
  assert.equal(S.get(next,'bulb').color,'#ffeda3');
  assert.equal(S.pose(next,S.get(next,'bulb'),57).opacity,0.85);
  assert.equal(S.pose(next,S.get(next,'lamp'),30).y,248);
  assert.equal(S.pose(next,S.get(next,'paw'),292).rotation,-12);
  assert.equal(S.get(next,'beam').color,'#ffe8a0');
  assert.deepEqual(S.validate(JSON.parse(JSON.stringify(next))),next);
  assert.deepEqual(S.get(project,'lamp').keys,{});
  assert.throws(()=>Commands.applyModel(S.toggleLock(project,'bulb'),edits),/locked/);
  const reset=S.apply(next,[{id:'bulb',keys:{color:null,opacity:null},set:{color:null}}]);
  assert.equal(S.get(reset,'bulb').color,null);
  assert.deepEqual(S.get(reset,'bulb').keys,{});
});
test('a null color reset never bypasses keyframe or property validation',()=>{
  const s=S.apply(S.blank(),[{id:'light',add:'circle',set:{name:'Bulb'}}]);
  const original=structuredClone(s);
  for(const keys of [{color:null,unknown:null},{color:null,opacity:[[1,1],[0,0]]},
      {color:[[0,'#ffcc88']]},{color:[]},{color:'#ffeeaa'}]){
    assert.throws(()=>S.apply(s,[{id:'light',set:{x:100}},{id:'light',keys}]));
  }
  assert.throws(()=>S.apply(s,[{id:'light',keys:{color:[[0,'#112233']]}}]),/color.*Bulb.*opacity/);
  assert.throws(()=>S.apply(s,[{id:'light',keys:{color:null,glitter:null}}]),/glitter.*keyframes.*Bulb/);
  assert.throws(()=>S.apply(Template.demo(),[{id:'sound',keys:{color:null}}]),/color/);
  assert.deepEqual(s,original);
});
test('new artwork uses the same timing and interpolated property model',()=>{
  const s=S.apply(S.blank(),[{id:'wave',add:'path',set:{d:'M-10 0 L0 10 L10 0 Z',color:'#112233'},keys:{x:[[0,100],[100,900]],opacity:[[0,0],[100,1]]}}]);
  const p=S.pose(s,S.get(s,'wave'),50);assert.equal(p.x,500);assert.equal(p.opacity,.5);
  assert.deepEqual(S.validate(JSON.parse(JSON.stringify(s))),s);
});
test('photo sequence and retiming are independent of sample assets',()=>{
  const s=S.storyboard(['a','b','c'].map(id=>({id,asset:id,name:id,width:320,height:240})));
  assert.equal(s.length,270);assert.equal(S.get(s,'b').from,90);assert.equal(S.get(s,'c').to,269);
  const t=S.resize(s,420);assert.equal(S.get(t,'c').to,419);
  assert.equal(S.get(t,'c').keys.scale.at(-1)[0],419);
});
test('model bridge receives scene context and returns the same edit language',async()=>{
  const data={scene:S.blank(),direction:'Add a caption'},config={base:'http://localhost:8888/v1',model:'demo'};
  const reply=await direct(data,config,async(url,opts)=>{
    assert.equal(url,config.base+'/chat/completions');
    assert.deepEqual(JSON.parse(JSON.parse(opts.body).messages[1].content),data);
    return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({length:450,edits:[{id:'hello',add:'text',set:{text:'Welcome'}}]})}}]})};
  });
  assert.equal(S.apply(data.scene,reply.edits).layers.at(-1).text,'Welcome');
  assert.equal(reply.length,450);
  await assert.rejects(()=>direct(data,config,async()=>({ok:false,status:500})));
});

test('compound objects drag as one while individual parts stay editable',()=>{
  const s=S.apply(S.blank(),[
    {id:'body',add:'rectangle',set:{group:'Plane',x:430.5},keys:{x:[[0,1100],[40,50]],y:[[0,30],[40,80]]}},
    {id:'wing',add:'triangle',set:{group:'Plane',x:480},keys:{x:[[0,1120],[40,70]],y:[[0,40],[40,90]]}},
    {id:'other',add:'circle',set:{name:'Sun'}}
  ]);
  const saved=JSON.stringify(s),moved=S.translate(s,'wing',0,47);
  assert.equal(JSON.stringify(s),saved);
  assert.deepEqual(S.get(moved,'other'),S.get(s,'other'));
  for(const id of ['body','wing'])for(const frame of [0,12,24,40]){
    const a=S.pose(s,S.get(s,id),frame),b=S.pose(moved,S.get(moved,id),frame);
    assert.equal(a.x,b.x);assert.ok(Math.abs(a.y+47-b.y)<.00001);
  }
  const one=S.translate(moved,'wing',30,0,true);
  assert.deepEqual(S.get(moved,'body'),S.get(one,'body'));
  assert.equal(S.get(one,'wing').x,510);
  const detached=S.apply(moved,[{id:'wing',set:{group:null}}]);
  assert.equal(S.members(detached,S.get(detached,'body')).length,1);
  assert.throws(()=>S.apply(moved,[{id:'wing',set:{group:{}}}]));
});
test('resizing a tilted rig by a child scales the whole drawing about a fixed world point',()=>{
  const s=S.blank();
  const chair=S.layer('chair','folder','Chair',150,{
    x:570,y:325,scale:1.5,pivot:[23,180],mount:[190,-50,20,.8],
    keys:{x:[[0,535],[70,740]],rotation:[[0,-9],[70,7]],scale:[[0,1.1],[70,1.8]]}
  });
  const seat=S.layer('seat','rectangle','Seat',150,{parent:'chair',x:25,y:92,rotation:13});
  const back=S.layer('back','rectangle','Back',150,{parent:'seat',x:-54,y:-75});
  s.layers.push(chair,seat,back);
  const old=structuredClone(s),anchor=[324,460],f=35;
  const resized=S.scaleAbout(s,'seat',1.5,anchor,f);
  assert.deepEqual(s,old);
  assert.deepEqual(resized.layers.slice(2),s.layers.slice(2),'do not rewrite child transforms');
  const root=S.get(resized,'chair');
  assert.equal(root.scale,2.25);
  assert.deepEqual(root.keys.rotation,chair.keys.rotation);
  assert.equal(root.keys.x[1][1]-root.keys.x[0][1],205);
  for(const t of [0,f,70]){
    for(const l of [chair,seat,back]){
      const a=S.pose(s,l,t),b=S.pose(resized,S.get(resized,l.id),t);
      assert.ok(Math.abs(b.scale-1.5*a.scale)<1e-8);
      assert.equal(b.rotation,a.rotation);
      if(t===f)for(const [axis,i] of [['x',0],['y',1]])
        assert.ok(Math.abs(b[axis]-anchor[i]-(a[axis]-anchor[i])*1.5)<1e-8);
    }
  }
  assert.throws(()=>S.scaleAbout(S.toggleLock(s,'back'),'seat',.7,anchor,f),/locked/);
});
test('corner resizing preserves relative spacing and keyframe times in a drag group',()=>{
  const s=S.apply(S.blank(),[
    {id:'body',add:'rectangle',set:{group:'Plane',x:520,y:260,scale:2},keys:{x:[[0,320],[80,640]]}},
    {id:'wing',add:'triangle',set:{group:'Plane',x:615,y:292,pivot:[8,9]},keys:{x:[[0,415],[80,735]]}},
    {id:'moon',add:'circle'}
  ]);
  const result=S.scaleAbout(s,'wing',.5,[400,200],40);
  for(const f of [0,20,40,60,80]){
    const a=S.pose(result,S.get(result,'body'),f),b=S.pose(result,S.get(result,'wing'),f);
    assert.equal(b.x-a.x,47.5);assert.equal(b.y-a.y,16);
    assert.equal(a.scale,1);assert.equal(b.scale,.5);
    if(f===40){assert.equal(a.x,440);assert.equal(a.y,230)}
  }
  assert.deepEqual(S.get(result,'wing').keys.x.map(k=>k[0]),[0,80]);
  assert.deepEqual(S.get(result,'moon'),S.get(s,'moon'));
  assert.throws(()=>S.scaleAbout(S.toggleLock(s,'body'),'wing',.5,[400,200],40),/locked/);
  assert.deepEqual(S.scaleAbout(s,'body',1,[400,200]),s);
  assert.throws(()=>S.scaleAbout(s,'body',0,[400,200]),/scale/i);
  const huge=S.scaleAbout(s,'wing',500,[400,200],40);
  assert.equal(S.get(huge,'body').scale,20);
  assert.equal(S.get(huge,'wing').scale,10);
});
test('very large drags stop at the scale limit without losing zero-size keys',()=>{
  const s=S.apply(S.blank(),[{id:'tile',add:'rectangle',set:{scale:.22},
    keys:{scale:[[0,0],[70,.22],[110,.11]]}}]);
  const next=S.scaleAbout(s,'tile',150,[622,344],70);
  const tile=S.get(next,'tile');
  assert.equal(tile.scale,20);
  assert.equal(tile.keys.scale[0][1],0);
  assert.equal(tile.keys.scale[1][1],20);
  assert.ok(Math.abs(tile.keys.scale[2][1]-10)<1e-8);
});
test('moves snap independently to the four video edges, with no targets inside the frame',()=>{
  const b={left:150.5,top:200.25,width:400,height:210};
  assert.deepEqual(Geometry.move(b,-147,-205,8),[-150.5,-200.25]);
  assert.deepEqual(Geometry.move(b,735,304,8),[729.5,309.75]);
  assert.deepEqual(Geometry.move(b,-159,305,8),[-159,309.75]);
  assert.deepEqual(Geometry.move(b,291,53,8),[291,53]);
  assert.deepEqual(Geometry.move(b,-147,-205,0),[-147,-205]);
  assert.deepEqual(Geometry.move({...b,width:1276},-145,10,8),[-146.5,10]);
  assert.deepEqual(Geometry.move({...b,width:1500},-373,10,8),[-370.5,10]);
  assert.deepEqual(Geometry.edges({left:0,top:0,width:1280,height:720}),['left','right','top','bottom']);
  assert.deepEqual(Geometry.edges({left:-50,top:100,width:1380,height:620}),['bottom']);
});
test('corner drags snap to matching edges while retaining a common scale and a fixed corner',()=>{
  for(const dir of ['nw','ne','sw','se']){
    const east=dir.endsWith('e'),south=dir.startsWith('s');
    const b={left:east?0:960,top:south?0:540,width:320,height:180};
    const corner=Geometry.corner(b,dir);
    assert.deepEqual(corner.origin,[east?0:1280,south?0:720]);
    const dx=(east?1:-1)*956,dy=(south?1:-1)*537;
    assert.equal(Geometry.ratio(corner,dx,dy,8),4);
    assert.ok(Geometry.ratio(corner,dx,dy,0)<4);
    assert.equal(Geometry.ratio(corner,0,0,8),1);
  }
  const tall=Geometry.corner({left:80,top:100,width:100,height:200},'se');
  assert.equal(Geometry.ratio(tall,211,422,8),3.1);
  const thin=Geometry.corner({left:1272,top:20,width:1,height:180},'se');
  assert.equal(Geometry.ratio(thin,1,180,8),2,'a narrow edge must not pull the other axis hundreds of pixels');
  assert.ok(Geometry.ratio(tall,-1000,-1000,8)>0);
});
test('cover centers a background without changing its aspect ratio at any rotation',()=>{
  assert.equal(Geometry.cover(320,180),4);
  assert.equal(Geometry.cover(300,300),1280/300);
  assert.equal(Geometry.cover(600,100),7.2);
  for(const angle of [0,30,45,90,136,180,270,-315]){
    const scale=Geometry.cover(320,180,angle),rad=angle*Math.PI/180;
    const c=Math.cos(rad),s=Math.sin(rad);
    const extents=[];
    for(const x of [-640,640])for(const y of [-360,360]){
      extents.push(Math.abs(x*c+y*s)/(scale*160),Math.abs(y*c-x*s)/(scale*90));
    }
    assert.ok(Math.abs(Math.max(...extents)-1)<1e-10);
  }
});
test('turning a moving drawing keeps its pivot and carries every angle key along',()=>{
  const s=S.blank();
  const tile=S.layer('tile','rectangle','Tile',150,{x:280,y:310,pivot:[38,-90],rotation:12,
    mount:[250,48,17,.8],keys:{rotation:[[0,-25],[80,15],[149,60]],x:[[0,275],[149,490]]}});
  s.layers.push(tile);
  const hinge=(scene,t)=>{
    const l=S.get(scene,'tile');
    return S.rig.point(S.rig.matrix(S.pose(scene,l,t)),...l.pivot);
  };
  const next=S.rotateAbout(s,'tile',45,hinge(s,80),80),rotated=S.get(next,'tile');
  assert.equal(rotated.rotation,57);
  assert.deepEqual(rotated.keys.rotation,[[0,20],[80,60],[149,105]]);
  assert.deepEqual(rotated.keys.x,tile.keys.x);assert.equal(tile.rotation,12);
  for(const t of [0,40,80,125,149]){
    const a=hinge(s,t),b=hinge(next,t);
    assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-8);
    assert.equal(S.pose(next,rotated,t).rotation,S.pose(s,tile,t).rotation+45);
  }
  assert.equal(S.rotateAbout(s,'tile',360,hinge(s,80),80),s);
  assert.throws(()=>S.rotateAbout(s,'canvas',60,[640,360]),/visual/);
  assert.throws(()=>S.rotateAbout(s,'tile',Infinity,[640,360]),/angle/);
});
test('turning a named drag group orbits its parts around one center in world space',()=>{
  const s=S.blank();
  s.layers.push(S.layer('one','circle','One',150,{group:'Pair',x:440,y:360,pivot:[100,0]}),
    S.layer('two','star','Two',150,{group:'Pair',mount:[900,160,90,.5],x:400,y:320}),
    S.layer('three','heart','Three',150));
  const next=S.rotateAbout(s,'two',90,[640,360],0);
  for(const id of ['one','two']){
    const a=S.pose(s,S.get(s,id),0),b=S.pose(next,S.get(next,id),0);
    assert.ok(Math.abs(b.x-640+(a.y-360))<1e-8);
    assert.ok(Math.abs(b.y-360-(a.x-640))<1e-8);
    assert.equal(b.rotation,a.rotation+90);
    assert.equal(b.scale,a.scale);
  }
  assert.deepEqual(S.get(next,'three'),S.get(s,'three'));
  assert.throws(()=>S.rotateAbout(S.toggleLock(s,'two'),'one',15,[640,360]),/locked/);
});
