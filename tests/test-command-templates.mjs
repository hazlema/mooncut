import assert from 'node:assert/strict';
import test from 'node:test';
import S from '../src/scene.js';
import Movie from '../src/movie.js';
import T from '../src/command-templates.js';

const edit=(scene,action,frame,changes={})=>S.apply(scene,[{id:'star',segment:{action,frame,...changes}}]);
const fade=(s,frames=16)=>edit(s,'fadeIn',42,{frames});
function shot(){
  const scene=S.blank(120);
  scene.layers.push(S.layer('star','star','Étoile',scene.length,{opacity:.8,keys:{opacity:[[10,.8],[50,.6],[80,.9]]}}));
  return edit(edit(scene,'cut',30),'cut',84);
}
const focus=()=>({project:shot(),index:2,at:42,selected:'star',region:{from:8,to:9}});
test('Saved commands retain only valid recipes, with no resolved scene information',()=>{
  assert.deepEqual(T.read({name:'  Closer ',steps:[' Look at %layer% ','Turn'],all:true,layer:'star',local:true}),
    {name:'Closer',steps:['Look at %layer%','Turn'],all:true});
  for(const bad of [null,{}, {name:'a',steps:[]},{name:' ',steps:['a']},{name:'a',steps:['a',' ']},
    {name:'a',steps:['%constructor%']},{name:'a',steps:['%other%']},{name:'a'.repeat(61),steps:['a']}]){
    assert.throws(()=>T.read(bad));
  }
  assert.equal(T.usesSelection('%segmen%'),true);
  assert.equal(T.usesSelection('%region%'),false);
});
test('Macros expand complete tokens once and give the exact selected piece',()=>{
  const ctx=focus();
  assert.deepEqual(T.expand('%scene% · @%LAYER% at %frame% · %segmen% and %region% · 50%',ctx),
    {direction:'Scene 3 · @Étoile at 42 · @Étoile (frames 30–83) and frames 8–9 · 50%',part:{from:30,to:83,source:30}});
  ctx.project.layers[1].name='%frame% & 40%';
  assert.equal(T.expand('%layer% %frame%',ctx).direction,'@%frame% & 40% 42');
  assert.equal(T.expand('%region%',{...ctx,region:{from:7,to:7}}).direction,'frame 7');
  assert.throws(()=>T.expand('%region%',{...ctx,region:null}),/Region/);
  assert.throws(()=>T.expand('%segment%',{...ctx,selected:null}),/Select/);
  assert.throws(()=>T.expand('%segment%',{...ctx,project:edit(ctx.project,'delete',42)}),/playhead/);
  ctx.project.layers.push({id:'take',name:'Étoile · My spoken words',speech:{actor:'star'}});
  assert.equal(T.expand('%layer%',{...ctx,selected:'take'}).direction,'@%frame% & 40% · Dialogue');
});
test('Matching a batch uses the type and name, disambiguating clone IDs and rejecting guesses',()=>{
  const scene=shot(),star=S.get(scene,'star');
  const twin={...star,id:'another'};
  scene.layers.push({...star,type:'text',id:'label'});
  assert.equal(T.target(scene,twin),'star');
  scene.layers.push(twin);
  assert.equal(T.target(scene,twin),'another');
  assert.throws(()=>T.target(scene,{...twin,id:'other'}),/More than one/);
  assert.throws(()=>T.target(scene,{...star,name:'Moon'}),/No matching/);
  assert.throws(()=>T.target(scene,null),/Select/);
});
test('The local fade recipe affects one segment without replacing keyed opacity or the other end',()=>{
  const base=shot();
  const plan=T.fade('Fade in the segment %segmen% over 16 frames.','star',42);
  const s=S.apply(base,plan.edits);
  const opacity=(shot,f)=>S.pose(shot,S.get(shot,'star'),f).opacity;
  for(let f=0;f<120;f++){
    const multiplier=f>=30&&f<46?(f-30)/16:1;
    assert.equal(opacity(s,f),opacity(base,f)*multiplier);
  }
  assert.deepEqual(S.apply(s,T.fade('Remove the fade from %segment%','star',55).edits),base);
  assert.equal(T.fade('Fade in the segment %segment% and move the hat','star',42),undefined);
  assert.equal(T.fade('Fade in %segment%','star',42).edits[0].segment.frames,15);
  assert.throws(()=>fade(S.toggleLock(base,'star')),/locked/);
  for(const frames of [-1,.25,1801])assert.throws(()=>fade(base,frames),/frames/);
  const one=edit(edit(base,'cut',42),'cut',43);
  assert.throws(()=>fade(one),/two frames/);
  assert.deepEqual(S.get(fade(base,999),'star').segments[1].fadeIn,{frames:53,elapsed:0});
});
test('Clip fades follow their source through cuts, a project round trip, and retiming',()=>{
  const cut=edit(fade(shot()),'cut',38);
  const saved=Movie.encode(Movie.create(cut),new Map());
  const loaded=Movie.read(JSON.parse(JSON.stringify(saved))).scenes[0].scene;
  assert.deepEqual(loaded,cut);
  const level=(s,t)=>S.fadeLevel(S.segmentAt(s,S.get(s,'star'),t),t);
  const longer=S.resize(loaded,240);
  for(let t=30;t<84;t++){
    const expected=Math.min(1,(t-30)/16);
    assert.equal(level(loaded,t),expected);
    assert.equal(level(longer,2*t),expected);
  }
  assert.deepEqual(S.get(S.resize(longer,120),'star').segments,S.get(cut,'star').segments);
  assert.ok(!S.segmentAt(cut,S.get(cut,'star'),84).fadeIn);
  assert.throws(()=>S.apply(cut,[{id:'star',set:{fadeIn:{frames:12,elapsed:0}}}]));
});
test('An uncut group can fade its children without rewriting their animation',()=>{
  const s=S.apply(S.blank(120),[{id:'actor',add:'folder'},{id:'star',add:'star',parent:'actor',set:{from:19,to:62}}]);
  const result=S.apply(s,T.fade('Fade in %segment% over 10 frames','actor',23).edits);
  const layer=S.get(result,'star');
  assert.deepEqual(layer,S.get(s,'star'));
  assert.deepEqual([19,24,29,62].map(t=>S.pose(result,layer,t).opacity),[0,.5,1,1]);
  assert.deepEqual(S.get(S.resize(result,240),'actor').fadeIn,{frames:20,elapsed:0});
});
test('Fade out affects just the chosen piece, coexists with a fade in and can be removed independently',()=>{
  const base=fade(shot()),recipe=T.defaults.find(c=>c.name==='Fade out segment');
  assert.equal(recipe.all,false);
  assert.deepEqual(T.fade(recipe.steps[0],'star',42).edits[0].segment,{action:'fadeOut',frame:42,frames:15});
  const plan=T.fade('Fade out the segment %segmen% over 12 frames.','star',42);
  const s=S.apply(base,plan.edits);
  const opacity=(scene,f)=>S.pose(scene,S.get(scene,'star'),f).opacity;
  for(let f=0;f<120;f++){
    const multiplier=f>71&&f<=83?(83-f)/12:1;
    assert.equal(opacity(s,f),opacity(base,f)*multiplier);
  }
  assert.deepEqual(S.apply(s,T.fade('Remove the fade-out from %segment%','star',83).edits),base);
  assert.deepEqual(edit(s,'fadeOut',30,{frames:0}),base);
  assert.equal(T.fade('Fade out %segment% and move it','star',42),undefined);
  assert.throws(()=>S.apply(S.toggleLock(base,'star'),plan.edits),/locked/);
  assert.throws(()=>edit(base,'fadeOut',42,{frames:-1}),/frames/);
  const invalid=structuredClone(s);
  S.get(invalid,'star').segments[1].fadeOut.elapsed=12;
  assert.throws(()=>S.validate(invalid),/clip fade/);
});
test('Cutting through a fade out preserves the ramp, including after a save, move and retime',()=>{
  const faded=edit(shot(),'fadeOut',52,{frames:16});
  const split=edit(edit(faded,'cut',76),'cut',71);
  const encoded=Movie.encode(Movie.create(split),new Map());
  const loaded=Movie.read(JSON.parse(JSON.stringify(encoded))).scenes[0].scene;
  assert.deepEqual(loaded,split);
  const parts=S.get(split,'star').segments;
  assert.deepEqual(parts.map(p=>p.fadeOut?.elapsed),[undefined,13,8,0,undefined]);
  const level=(s,t)=>S.fadeLevel(S.segmentAt(s,S.get(s,'star'),t),t);
  const longer=S.resize(loaded,240);
  for(let f=0;f<120;f++){
    assert.equal(level(split,f),level(faded,f));
    assert.equal(level(longer,2*f+1),level(faded,f));
  }
  assert.deepEqual(S.get(S.resize(longer,120),'star').segments,parts);
  const moved=edit(edit(split,'delete',90),'move',81,{to:103});
  assert.equal(level(moved,110),0);
  assert.equal(level(moved,103),7/16);
});
test('Whole drawings and groups fade from the right edge, including when the two fades overlap',()=>{
  const s=S.apply(S.blank(120),[{id:'actor',add:'folder'},{id:'star',add:'star',parent:'actor',set:{from:19,to:39}}]);
  const result=S.apply(s,T.fade('Fade out %segment% over 10 frames','actor',23).edits);
  assert.deepEqual([19,29,34,39].map(t=>S.pose(result,S.get(result,'star'),t).opacity),[1,1,.5,0]);
  assert.deepEqual(S.get(S.resize(result,240),'actor').fadeOut,{frames:20,elapsed:0});
  const both=edit(edit(s,'fadeOut',39,{frames:16}),'fadeIn',19,{frames:16});
  const level=(scene,t)=>S.pose(scene,S.get(scene,'star'),t).opacity;
  assert.deepEqual([19,23,29,35,39].map(t=>level(both,t)),[0,.25,.625,.25,0]);
  const split=edit(both,'cut',26);
  for(let f=19;f<=39;f++)assert.equal(level(split,f),level(both,f));
});
test('A linked clip that extends past the scene fades at its visible edge without losing hidden cuts',()=>{
  const peak=f=>({id:'pulse',keys:{x:[[0,10],[f,600]]}});
  const cut=frame=>({id:'light',segment:{action:'cut',frame}});
  const base=S.apply(S.blank(),[
    {add:'star',...peak(30)},
    {id:'light',add:'circle',set:{follow:{id:'pulse',channel:'x',offset:0},from:0,to:59}},
    cut(70),peak(130),{id:'light',segment:{action:'fadeOut',frame:133,frames:10}}
  ]);
  const levels=(s,frames)=>frames.map(t=>S.pose(s,S.get(s,'light'),t).opacity);
  assert.deepEqual(levels(base,[139,144,149]),[1,.5,0]);
  const early=S.apply(base,[peak(30)]);
  assert.deepEqual(levels(early,[59,64,69,70,89]),[1,.5,0,1,1]);
  const split=S.apply(early,[cut(65),peak(112)]);
  assert.deepEqual(levels(split,[139,144,146,147,148,149]),[1,.5,.3,.2,.1,0]);
  assert.deepEqual(levels(S.apply(split,[peak(30)]),[59,64,69,70,89]),[1,.5,0,1,1]);
});
