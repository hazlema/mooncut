import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
import Movie from '../src/movie.js';

function three(){
  const film=Movie.create({...S.blank(31),name:'An afternoon'});
  Movie.add(film);
  film.scenes[1].scene=S.blank(61);
  Movie.add(film);
  film.scenes[2].scene=S.blank(120);
  return film;
}
test('a new movie has one scene, and a new scene starts empty without changing the first',()=>{
  const first=S.apply(S.blank(),[{id:'mouse',add:'circle'}]);
  const film=Movie.create(first,28);
  assert.equal(film.active,0);assert.equal(film.scenes.length,1);
  Movie.add(film);
  assert.equal(film.active,1);
  assert.equal(film.scenes[0].frame,28);
  assert.equal(film.scenes[0].scene.layers[1].id,'mouse');
  assert.deepEqual(film.scenes[1].scene.layers.map(l=>l.type),['background']);
  assert.equal(film.scenes[1].frame,0);
});
test('duplicate inserts an independent shot and keeps the transitions into its neighbors',()=>{
  const film=three(),original=film.scenes[1],last=film.scenes[2];
  const wipe={type:'wipe',direction:'left',length:8},snow={type:'static',length:1};
  film.transitions=[wipe,snow];
  original.scene.layers.push(S.layer('actor','image','Actor',61,{asset:'picture',keys:{x:[[0,10],[60,380]]}}));
  original.frame=28;original.folded=['actor'];
  original.session={draft:'private',replay:()=>{}};
  const length=Movie.sequence(film).length;
  Movie.duplicate(film,1);
  const copy=film.scenes[2];
  assert.equal(film.active,2);
  assert.equal(film.scenes[3],last);
  assert.deepEqual(film.transitions,[wipe,null,snow]);
  assert.equal(Movie.sequence(film).length,length+61);
  assert.deepEqual(copy,{scene:original.scene,frame:28,folded:['actor']});
  copy.scene.layers[1].keys.x[1][1]=50;
  copy.folded.length=0;
  assert.equal(original.scene.layers[1].keys.x[1][1],380);
  assert.deepEqual(original.folded,['actor']);
  assert.throws(()=>Movie.duplicate(film,-1));
  assert.throws(()=>Movie.duplicate(film,4));
});
test('duplicate works on the only shot and the final shot of a movie',()=>{
  const film=Movie.read({version:2,scene:S.blank(90),frame:42});
  Movie.duplicate(film,0);
  Movie.duplicate(film,1);
  assert.equal(film.active,2);
  assert.equal(Movie.sequence(film).length,270);
  assert.deepEqual(film.transitions,[null,null]);
  assert.deepEqual(Movie.read(Movie.encode(film,new Map())),film);
});
test('the selected scene follows its artwork across moves and deletions',()=>{
  const film=three(),selected=film.scenes[2];
  Movie.move(film,2,0);
  assert.equal(film.active,0);assert.equal(film.scenes[0],selected);
  Movie.move(film,1,0);
  assert.equal(film.active,1);assert.equal(film.scenes[1],selected);
  assert.deepEqual(film.scenes.map(e=>e.scene.length),[31,120,61]);
  Movie.remove(film,0);assert.equal(film.active,0);assert.equal(film.scenes[0],selected);
  Movie.remove(film,0);assert.equal(film.active,0);assert.equal(film.scenes[0].scene.length,61);
  Movie.remove(film,0);assert.equal(film.scenes.length,1);assert.equal(film.active,0);
  assert.equal(film.scenes[0].scene.layers.length,1);assert.equal(film.name,'An afternoon');
  assert.throws(()=>Movie.move(film,0,1));assert.throws(()=>Movie.remove(film,-1));
});
test('exact frame cuts follow the grid order even when the total movie is over 60 seconds',()=>{
  const film=three();
  film.scenes[1].scene=S.blank(1800);
  Movie.move(film,2,0);
  const reel=Movie.sequence(film);
  assert.equal(reel.length,1951);
  for(const [f,index,local] of [[0,0,0],[119,0,119],[120,1,0],[150,1,30],[151,2,0],[1950,2,1799]]){
    const clip=reel.at(f);
    assert.equal(clip.index,index);assert.equal(f-clip.from,local);
    assert.equal(clip.scene,film.scenes[index].scene);
  }
});
test('each transition overlaps two local clocks without trimming the original scenes',()=>{
  const film=Movie.create();Movie.add(film);
  assert.deepEqual(Object.values(Movie.effects).map(e=>e.length),[0,1,60,15]);
  assert.equal(Movie.sequence(film).length,300);
  film.transitions[0]={type:'dissolve',length:30};
  const reel=Movie.sequence(film);
  assert.equal(reel.length,270);
  assert.equal(reel.at(119).index,0);
  assert.equal(reel.at(120).index,1);
  assert.equal(reel.at(269).from,120);
  assert.deepEqual(reel.clips.map(c=>[c.fadeIn,c.fadeOut,c.scene.length]),[[0,30,150],[30,0,150]]);
  assert.equal(reel.clips.reduce((n,c)=>n+c.scene.length-c.fadeOut,0),reel.length);
});
test('effects stay in their gaps across reorders, project reopening, deletion and new scenes',()=>{
  const film=three(),plain=Movie.encode(film,new Map());
  assert.ok(!('transitions' in plain));
  assert.deepEqual(Movie.read(plain).transitions,[null,null]);
  const wipe={type:'wipe',direction:'up',length:15},snow={type:'static',length:2};
  film.transitions=[wipe,snow];
  Movie.move(film,0,2);
  const saved=Movie.encode(film,new Map()),back=Movie.read(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(back.transitions,[wipe,snow]);
  assert.equal(Movie.sequence(back).length,195);
  Movie.remove(back,1);
  assert.deepEqual(back.transitions,[wipe]);
  Movie.add(back);
  assert.deepEqual(back.transitions,[wipe,null]);
  Movie.remove(back,0);
  assert.deepEqual(back.transitions,[null]);
  Movie.remove(back,1);
  assert.equal(Movie.encode(back,new Map()).version,2);
  assert.deepEqual(back.transitions,[]);
});
test('shorter shots limit adjacent transitions and restore their lengths when extended',()=>{
  const film=three();
  film.transitions=[{type:'dissolve',length:60},{type:'wipe',direction:'down',length:45}];
  film.scenes[1].scene=S.blank(30);
  const reel=Movie.sequence(film);
  assert.deepEqual(reel.clips.map(c=>c.fadeIn),[0,28,1]);
  assert.equal(Movie.transitionLimit(reel,0),28);
  assert.equal(Movie.transitionLimit(reel,1),1);
  for(let f=0;f<reel.length;f++){
    const clip=reel.at(f),active=reel.clips.filter(c=>c.from<=f&&f<c.from+c.scene.length);
    assert.equal(active.length,f-clip.from<clip.fadeIn?2:1);
  }
  film.scenes[0].scene=S.blank(150);film.scenes[1].scene=S.blank(150);
  assert.deepEqual(Movie.sequence(film).clips.map(c=>c.fadeIn),[0,60,45]);
});
test('static volume belongs to each gap and older projects play at the original level',()=>{
  const film=three();
  film.transitions=[{type:'static',length:3},{type:'static',length:1,volume:0}];
  const reopen=()=>Movie.read(Movie.encode(film,new Map()));
  const levels=()=>Movie.sequence(reopen()).clips.slice(1).map(c=>c.transition.volume);
  assert.deepEqual(levels(),[.5,0]);
  assert.deepEqual(reopen().transitions,film.transitions);
  film.transitions[0].volume=.23;
  film.transitions[1].volume=1;
  assert.deepEqual(levels(),[.23,1]);
  const doc=Movie.encode(film,new Map());
  for(const volume of [-.1,1.1,Infinity,NaN,null,'0.4',false]){
    doc.transitions[0].volume=volume;
    assert.throws(()=>Movie.read(doc),/volume/);
  }
});
test('invalid effects cannot enter a movie through a project or workspace file',()=>{
  const doc=Movie.encode(three(),new Map());
  for(const transitions of [null,[null],{},[null,null,null],[{type:'dissolve',length:0},null],
    [{type:'static',length:1.5},null],[null,{type:'wipe',direction:'diagonal',length:8}],
    [null,{type:'unknown',length:2}],[null,{type:'constructor',length:1}]]){
    assert.throws(()=>Movie.read({...doc,transitions}),/transition/);
  }
});
test('editable movies keep all scene frames, folded layers and referenced media but no private editing history',()=>{
  const film=three();
  const first=film.scenes[0],last=film.scenes[2];
  first.scene.layers.push(S.layer('hero','image','Chair',31,{asset:'art',svg:{asset:'rig',part:'base'}}));
  last.scene.layers.push(S.layer('hero','audio','Footsteps',120,{asset:'sound'}));
  first.frame=12;first.folded=['hero','removed'];last.frame=64;
  last.session={draft:'private text'};
  const files=new Map([['rig','svg'],['art','image'],['sound','wav'],['unused','private asset']]);
  const library={workspace:'default',episode:'Pilot'};
  const saved=Movie.encode(film,files,library);
  assert.equal(saved.version,3);assert.deepEqual(saved.library,library);
  assert.deepEqual(saved.media,{rig:'svg',art:'image',sound:'wav'});
  assert.doesNotMatch(JSON.stringify(saved),/private/);
  const reopened=Movie.read(JSON.parse(JSON.stringify(saved)));
  assert.equal(reopened.name,'An afternoon');assert.equal(reopened.active,2);
  assert.deepEqual(reopened.scenes.map(e=>e.frame),[12,0,64]);
  assert.deepEqual(reopened.scenes[0].folded,['hero']);
  assert.deepEqual(reopened.scenes.map(e=>e.scene),film.scenes.map(e=>e.scene));
  Movie.remove(reopened,0);
  assert.deepEqual(Movie.encode(reopened,files,library).media,{sound:'wav'});
});
test('existing one-scene documents open as scene one and still save in the portable single-scene format',()=>{
  const doc={version:2,scene:{...S.blank(90),name:'Pilot'},frame:37,folded:[],media:{},rig:false};
  const film=Movie.read(doc);
  assert.equal(film.active,0);assert.equal(film.name,'Pilot');
  assert.deepEqual(Movie.encode(film,new Map()),doc);
  Movie.add(film);Movie.remove(film,0);
  assert.equal(Movie.encode(film,new Map()).scene.name,'Pilot');
});
test('an invalid or empty scene list and a bad inactive scene must fail before replacing a project',()=>{
  const doc=Movie.encode(three(),new Map());
  assert.throws(()=>Movie.read({...doc,scenes:[]}));
  assert.throws(()=>Movie.read({...doc,active:3}));
  assert.throws(()=>Movie.read({...doc,active:1.5}));
  assert.throws(()=>Movie.read({...doc,version:27}));
  doc.scenes[0].scene.length=0;
  assert.throws(()=>Movie.read(doc));
});

test('One soundtrack keeps movie time through overlaps, reordering, duplicate, deletion and edits',()=>{
  const film=three(),asset='music',files=new Map([[asset,'recording']]);
  const track=film.soundtrack=Movie.soundtrack({asset,name:'Score',from:11,audioIn:1900,volume:.7,fadeIn:15,fadeOut:12});
  const assets=new Map([[asset,{duration:120}]]);
  film.transitions=[{type:'dissolve',length:10},{type:'static',length:4}];
  const check=()=>{
    const reel=Movie.sequence(film,assets),m=reel.music;
    assert.equal(m.from,11);assert.equal(m.end,reel.length);
    assert.ok(reel.clips.every(clip=>clip.music===m));
    assert.equal(Movie.musicPosition(m,90),1979);
    assert.equal(Movie.musicLevel(m,10),0);
    assert.equal(Movie.musicLevel(m,18.5),.35);
    assert.equal(Movie.musicLevel(m,90),.7);
    assert.ok(Math.abs(Movie.musicLevel(m,reel.length-6)-.35)<1e-9);
    assert.deepEqual(Movie.read(JSON.parse(JSON.stringify(Movie.encode(film,files)))),film);
  };
  check();Movie.move(film,2,0);check();
  Movie.duplicate(film,1);check();Movie.remove(film,1);check();
  film.scenes[0].scene.length=300;check();
  assert.equal(film.soundtrack,track);
  assert.ok(film.scenes.every(({scene:s})=>!s.layers.some(l=>l.type==='audio')));
});

test('Soundtrack ranges preserve a late start and exact loop length as scenes change',()=>{
  const song=Movie.soundtrack({name:'Track',asset:'song',from:90,audioIn:30,fadeIn:10,fadeOut:20});
  const buffer={duration:1.55};
  assert.equal(Movie.musicRange(song,90,buffer),undefined);
  const tail=Movie.musicRange(song,150,buffer);
  assert.equal(tail.end,106.5);
  assert.equal(tail.fadeIn,5.5);assert.equal(tail.fadeOut,11);
  const loop=Movie.musicRange({...song,loop:true},200,buffer);
  assert.equal(loop.end,200);
  assert.equal(Movie.musicPosition(loop,123),30);
  assert.equal(Movie.musicPosition(loop,125),32);
  assert.equal(Movie.musicRange({...song,length:5},200,buffer).end,95);
  assert.equal(Movie.musicRange({...song,muted:true},200,buffer).volume,0);
});

test('A single scene can carry a movie soundtrack and share the recording with a local clip',()=>{
  const film=Movie.create(),s=film.scenes[0].scene;
  s.layers.push(S.layer('clip','audio','Source',s.length,{asset:'file7',hidden:true}));
  film.soundtrack=Movie.soundtrack({asset:'file7',name:'Theme',from:46,audioIn:1805,length:31,
    fadeIn:18,fadeOut:21,volume:.4,muted:true,loop:true});
  const files=new Map([['file7','recording'],['file9','unused']]);
  const doc=Movie.encode(film,files);
  assert.equal(doc.version,2);
  assert.deepEqual(doc.media,{file7:'recording'});
  assert.deepEqual(Movie.read(doc),film);
  assert.throws(()=>Movie.encode(film,new Map()),/Missing soundtrack/);
  for(const invalid of [{asset:'chime'},{asset:'constructor'},{name:''},{from:-1},{audioIn:.5},
    {length:0},{volume:1.1},{fadeIn:NaN},{fadeOut:-1},{muted:1},{loop:'yes'}])
    assert.throws(()=>Movie.read({...doc,soundtrack:{...film.soundtrack,...invalid}}),/soundtrack/);
  assert.throws(()=>Movie.read({...doc,soundtrack:null}),/soundtrack/);
  Movie.add(film);
  assert.deepEqual(Movie.read(Movie.encode(film,files)),film);
});
