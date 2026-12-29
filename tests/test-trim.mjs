import test from 'node:test';
import assert from 'node:assert/strict';
import S from '../src/scene.js';
import Movie from '../src/movie.js';

const part=(s,id,frame)=>S.segmentAt(s,S.get(s,id),frame);
const bounds=(s,id,frame,edge,buffer)=>S.trimBounds(s,S.get(s,id),part(s,id,frame),edge,buffer);
const edit=(s,id,action,frame,to)=>S.apply(s,[{id,segment:{action,frame,to}}]);
const span=(s,id)=>S.segments(s,S.get(s,id)).map(p=>[p.from,p.to]);
const movieCopy=(s,files=new Map())=>Movie.read(JSON.parse(JSON.stringify(Movie.encode(Movie.create(s),files)))).scenes[0].scene;

test('Layer edges resize independently, can meet on one frame, and respect parents and locks',()=>{
  const s=S.apply(S.blank(),[{id:'group',add:'folder'},{id:'title',add:'text',parent:'group',set:{from:14,to:65}}]);
  const one=S.trim(s,'title',45,'from',65);
  assert.deepEqual(span(one,'title'),[[65,65]]);
  assert.deepEqual(bounds(one,'title',65,'from'),[0,65]);
  assert.deepEqual(bounds(one,'title',65,'to'),[65,149]);
  assert.deepEqual(span(S.trim(one,'title',65,'to',120),'title'),[[65,120]]);
  assert.deepEqual(S.trim(one,'title',65,'from',14),s);
  assert.equal(S.trim(s,'title',14,'to',65),s);
  for(const target of [-1,13.5,66,150,NaN])assert.throws(()=>S.trim(s,'title',30,'from',target));
  for(const id of ['title','group'])assert.throws(()=>S.trim(S.toggleLock(s,id),'title',30,'to',40),/locked/);
  assert.throws(()=>S.trim(s,'canvas',10,'to',15),/background/);
  assert.throws(()=>S.trim(s,'title',75,'from',34));
  assert.deepEqual(span(s,'title'),[[14,65]]);
});
test('Trimming a keyed clip hides and reveals the original animation without retiming it',()=>{
  const s=S.apply(S.blank(),[{id:'dot',add:'circle',set:{from:10,to:129,motion:'spin',fade:20},
    keys:{x:[[10,25],[36,490],[129,1000]]}}]);
  const a=S.trim(S.trim(s,'dot',45,'from',24),'dot',45,'to',90);
  const visible=(project,f)=>S.rig.visible(project,S.get(project,'dot'),f);
  assert.equal(visible(a,23),false);
  assert.equal(visible(a,91),false);
  assert.equal(S.timelineFrame(a,S.get(a,'dot'),129),null);
  const tiny=S.trim(a,'dot',25,'to',24);
  assert.deepEqual(span(S.resize(tiny,30),'dot'),[[5,5]]);
  const moved=edit(a,'dot','move',50,47);
  const restored=S.trim(S.trim(moved,'dot',48,'from',33),'dot',98,'to',149);
  assert.deepEqual(S.get(restored,'dot').keys,S.get(s,'dot').keys);
  for(let f=10;f<=126;f++){
    assert.ok(visible(restored,f+23));
    const expected=S.pose(s,S.get(s,'dot'),f),actual=S.pose(restored,S.get(restored,'dot'),f+23);
    for(const key of ['age','x','rotation','opacity'])assert.equal(actual[key],expected[key]);
  }
  assert.deepEqual(movieCopy(restored),restored);
});
test('Moved pieces cannot overlap or consume source frames belonging to a different piece',()=>{
  let s=S.apply(S.blank(),[{id:'star',add:'star',set:{from:20,to:109}}]);
  s=edit(edit(s,'star','cut',40),'star','cut',75);
  s=edit(s,'star','move',90,100);
  assert.deepEqual(bounds(s,'star',60,'to'),[40,74]);
  assert.deepEqual(bounds(s,'star',115,'from'),[100,134]);
  assert.throws(()=>S.trim(s,'star',40,'from',39));
  const a=S.trim(s,'star',60,'to',54);
  assert.deepEqual(bounds(a,'star',110,'from'),[80,134]);
  const b=S.trim(a,'star',110,'from',80);
  assert.deepEqual(span(b,'star'),[[20,39],[40,54],[80,134]]);
  assert.equal(part(b,'star',80).source,55);
  assert.deepEqual(S.trim(b,'star',80,'from',100),a);
});
test('A left trim advances only this recording, a right trim preserves the selected in point',()=>{
  const file={duration:135},s=S.blank(210);
  s.layers.push(S.layer('music','audio','Music',s.length,{asset:'song',audioIn:3840,from:20,to:169}));
  const ranges=s=>S.segments(s,S.get(s,'music')).map(p=>[p.from,p.to,S.audioRange(S.get(s,'music'),p,file).offset,
    S.audioVolume(S.get(s,'music'),p)]);
  const a=S.trim(S.trim(s,'music',95,'from',50,file),'music',95,'to',155,file);
  assert.deepEqual(ranges(a),[[50,155,3870,1]]);
  const b=S.trim(S.trim(a,'music',80,'from',0,file),'music',40,'to',209,file);
  assert.deepEqual(ranges(b),[[0,209,3820,1]]);
  let cut=edit(edit(b,'music','cut',75),'music','cut',120);
  const trimmed=S.trim(cut,'music',100,'from',85,file);
  assert.equal(ranges(S.resize(trimmed,105))[1][2],3905);
  assert.equal(ranges(S.resize(trimmed,315))[1][2],3905);
  cut=S.withAudioIn(cut,'music',75,1800,file);
  cut=S.apply(cut,[{id:'music',segment:{action:'volume',frame:75,volume:.23}}]);
  const c=S.trim(S.trim(cut,'music',80,'from',90,file),'music',110,'to',114,file);
  assert.deepEqual(ranges(c),[[0,74,3820,1],[90,114,1815,.23],[120,209,3940,1]]);
  assert.deepEqual(ranges(movieCopy(c,new Map([['song','source']]))),ranges(c));
  assert.deepEqual(ranges(S.trim(S.trim(c,'music',90,'from',75,file),'music',110,'to',119,file)),ranges(cut));
});
test('A partial last frame remains audible when trimming the beginning of a short source',()=>{
  const s=S.blank(),file={duration:1.54};
  s.layers.push(S.layer('fx','audio','Sound',s.length,{asset:'clip',from:50,to:96}));
  assert.deepEqual(bounds(s,'fx',50,'to',file),[50,96]);
  assert.deepEqual(bounds(s,'fx',50,'from',file),[50,96]);
  const a=S.trim(s,'fx',50,'from',96,file);
  assert.equal(S.audioRange(S.get(a,'fx'),part(a,'fx',96),file).offset,46);
  const b=S.trim(a,'fx',96,'from',50,file);
  assert.equal(S.audioRange(S.get(b,'fx'),part(b,'fx',50),file).offset,0);
  assert.deepEqual(b,s);
});
test('A trim into silence on an old recording can still be pulled back to the first sample',()=>{
  const s=S.blank(),file={duration:1};
  s.layers.push(S.layer('fx','audio','Sound',s.length,{asset:'clip'}));
  const a=S.trim(s,'fx',0,'from',115,file);
  assert.deepEqual(bounds(a,'fx',115,'from',file),[0,149]);
  assert.deepEqual(S.trim(a,'fx',115,'from',0,file),s);
});
test('A folder trim hides every part, keeps the motion clock and moves with the grouped clips',()=>{
  const s=S.apply(S.blank(),[
    {id:'rig',add:'folder',set:{motion:'spin',fade:12},keys:{x:[[10,50],[50,200],[120,500]]}},
    {id:'hand',add:'folder',parent:'rig'},
    {id:'thumb',add:'circle',parent:'hand',set:{from:15,to:59}},
    {id:'arm',add:'rectangle',parent:'rig',set:{from:30,to:109}}
  ]);
  const visible=(s,id,f)=>S.rig.visible(s,S.get(s,id),f);
  const a=S.trim(S.trim(s,'rig',59,'from',45),'rig',60,'to',95);
  assert.deepEqual(span(a,'rig'),[[45,95]]);
  assert.equal(visible(a,'thumb',44),false);
  assert.equal(visible(a,'thumb',45),true);
  assert.equal(visible(a,'arm',95),true);
  assert.equal(visible(a,'arm',96),false);
  assert.equal(S.timelineFrame(a,S.get(a,'rig'),10),null);
  for(const id of ['arm','thumb','hand'])assert.deepEqual(S.get(s,id),S.get(a,id));
  for(let f=45;f<=95;f++)assert.deepEqual(S.pose(a,S.get(a,'arm'),f),S.pose(s,S.get(s,'arm'),f));
  assert.deepEqual(S.moveBounds(a,S.get(a,'rig'),65),[35,74]);
  const b=edit(a,'rig','move',70,52);
  assert.deepEqual(span(b,'rig'),[[52,102]]);
  assert.deepEqual(span(b,'thumb'),[[22,66]]);
  assert.deepEqual(movieCopy(b),b);
  assert.deepEqual(span(S.resize(b,299),'rig'),[[104,204]]);
  assert.deepEqual(S.trim(S.trim(a,'rig',60,'from',10),'rig',60,'to',120),s);
  assert.throws(()=>S.trim(S.toggleLock(s,'thumb'),'rig',60,'from',40),/locked/);
});
test('A trimmed rig can move over its full-length still parts, including through subfolders',()=>{
  const s=S.apply(S.blank(),[
    {id:'rig',add:'folder',keys:{x:[[40,200],[80,900]]}},
    {id:'face',add:'folder',parent:'rig'},
    {id:'nose',add:'circle',parent:'face'},
    {id:'hat',add:'triangle',parent:'rig'}
  ]);
  const a=S.trim(S.trim(s,'rig',40,'from',15),'rig',60,'to',135);
  assert.deepEqual(S.moveBounds(a,S.get(a,'rig'),30),[0,29]);
  const b=edit(a,'rig','move',30,0);
  assert.deepEqual(span(b,'rig'),[[0,120]]);
  assert.equal(S.pose(b,S.get(b,'nose'),50).x,S.pose(s,S.get(s,'nose'),65).x);
  assert.deepEqual(S.get(b,'hat'),S.get(s,'hat'));
  assert.deepEqual(edit(b,'rig','move',15,15),a);
});
test('Resizing a linked cue follows its peak without consuming hidden segments',()=>{
  const follow={id:'pulse',channel:'x',offset:0};
  const s=S.apply(S.blank(),[
    {id:'pulse',add:'star',keys:{x:[[0,10],[30,600]]}},
    {id:'light',add:'circle',set:{follow,from:0,to:59}}
  ]);
  const peak=(s,f)=>S.apply(s,[{id:'pulse',keys:{x:[[0,10],[f,600]]}}]);
  const a=S.trim(s,'light',40,'from',36);
  assert.deepEqual(span(a,'light'),[[36,89]]);
  const b=edit(a,'light','cut',66);
  const c=peak(b,115);
  assert.deepEqual(span(c,'light'),[[121,149]]);
  const d=S.trim(c,'light',130,'to',140);
  assert.deepEqual(span(peak(d,30),'light'),[[36,55],[66,89]]);
  assert.deepEqual(span(peak(d,5),'light'),[[11,30],[41,64]]);
});
