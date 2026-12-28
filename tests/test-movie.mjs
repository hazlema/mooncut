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
