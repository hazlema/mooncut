import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import Scene from '../src/scene.js';
import Movie from '../src/movie.js';
import ShaderSpec from '../src/shader-spec.js';
import ShaderClock from '../src/shader-clock.js';
const root=new URL('../Examples/Backgrounds/',import.meta.url);
const sample=readFileSync(new URL('Context-Window.glsl',root),'utf8');
const background=()=>Scene.withShader(Scene.blank(90),'pattern','Context Window');
test('Shadertoy Image passes keep original source, helpers, comments, defines and bounded loops',()=>{
  const image='void mainImage(out vec4 c, in vec2 p){c=vec4(p/iResolution.xy,iTime,1.);}\n';
  const text='#version 300 es\n// iChannel0 and while in a comment\n#define STEPS 99\n'+
    'float field(float v){for(int i=0;i<STEPS;i++){v+=0.1;}return v;}\n'+image;
  assert.ok(ShaderSpec.inspect(text).toy);assert.equal(ShaderSpec.inspect(text).version,300);
  assert.equal(ShaderSpec.parse(text).glsl,text);
  assert.equal(ShaderSpec.parse('\x60\x60\x60glsl\n'+text+'\x60\x60\x60').glsl,text.trim());
  assert.equal(ShaderSpec.inspect(sample).toy,false);
  assert.equal(ShaderSpec.inspect('// void mainImage(\n'+sample).toy,false);
  const bounded=image.replace('c=','for(float k=1.;k<=128.;k+=1.0){if(k==2.)break;}c=');
  assert.equal(ShaderSpec.check(bounded),bounded);
  assert.throws(()=>ShaderSpec.check(bounded.replace('break','k=0.')),/loop counter/);
  assert.throws(()=>ShaderSpec.check(bounded.replace('break','--k')),/loop counter/);
  assert.throws(()=>ShaderSpec.check(bounded.replace('1.;k<=128.','16777216.;k<=16777218.')),/fixed loops/);
  assert.throws(()=>ShaderSpec.check(text.replace('99','4096')),/128 steps/);
  assert.throws(()=>ShaderSpec.check(image.replace('iTime','iChannel0')),/iChannel0/);
  assert.throws(()=>ShaderSpec.check(image+'void main(){}'),/mainImage/);
  assert.throws(()=>ShaderSpec.check('#include "other"\n'+image),/define/);
  assert.throws(()=>ShaderSpec.check(image.replace('c=','while(true)c=')),/unbounded/);
  assert.throws(()=>ShaderSpec.check(image.replace('c=','for(int i=0;i<99;i++){for(int j=0;j<40;j++){} }c=')),/Nested/);
  assert.throws(()=>ShaderSpec.check(sample+'for(int i=0;i<99;i++){}'),/64 steps/);
});
test('Unit 404 snippets round-trip unchanged. Invalid formats stop before WebGL.',()=>{
  for(const file of readdirSync(root).filter(f=>f.endsWith('.glsl'))){
    const glsl=readFileSync(new URL(file,root),'utf8');
    assert.equal(ShaderSpec.check(glsl),glsl);
    assert.deepEqual(ShaderSpec.parse(JSON.stringify({name:'Background',glsl})),{name:'Background',glsl});
  }
  for(const bad of [null,'','// vec3 bg(', 'void main(){}',sample+'\n#define CUSTOM 1',sample+'while(true){}',
    sample+'for(int i=0;i<5000;i++){}',sample+' '.repeat(33000),
    sample+'for(int i=0;i<10;i++){if(i==1){break;}for(int j=0;j<10;j++){} }',
    sample+'for(int i=0;i<6;i++)for(int j=0;j<8;j++){}'])
    assert.throws(()=>ShaderSpec.check(bad));
});
test('Shader fill replacement, settings, removal, locks and portable media',()=>{
  const s=background(),bg=s.layers[0];
  assert.ok(Scene.isShader(bg));assert.equal(bg.id,'canvas');assert.equal(s.layers.length,1);
  const updated=Scene.apply(s,[{id:'canvas',set:{audioSource:null,accent:'#ffa020'},keys:{speed:[[0,1],[32,0]],opacity:[[0,0],[45,1]]}}]);
  const replaced=Scene.withShader(updated,'other','Replacement');
  assert.deepEqual(replaced.layers[0].keys,updated.layers[0].keys);
  assert.equal(Scene.get(s,'canvas').asset,'pattern');
  assert.deepEqual(Scene.apply(replaced,[{id:'canvas',remove:true}]),Scene.blank(90));
  assert.throws(()=>Scene.withShader(Scene.toggleLock(s,'canvas'),'other','Other'),/locked/);
  assert.throws(()=>Scene.apply(s,[{id:'canvas',set:{speed:-1}}]),/speed/);
  assert.throws(()=>Scene.apply(s,[{id:'canvas',set:{asset:'bad'}}]),/Unsupported/);
  assert.throws(()=>Scene.apply(s,[{id:'canvas',set:{audioSource:'canvas'}}]),/sound/);
  assert.throws(()=>Scene.apply(s,[{id:'canvas',order:'front'}]),/back/);
  const movie=Movie.create(updated);Movie.add(movie);
  const doc=Movie.encode(movie,new Map([['pattern',sample],['other','unused']]));
  assert.deepEqual(doc.media,{pattern:sample});assert.deepEqual(Movie.read(doc),movie);
  assert.equal(Scene.resize(replaced,150).layers[0].to,149);
});
test('The clock integrates changes in speed and is independent of seek order',()=>{
  const s=Scene.apply(background(),[{id:'canvas',keys:{speed:[[0,2],[30,0],[60,0],[89,1]]}}]);
  const at=f=>ShaderClock.at(s,s.layers[0],()=>null,f);
  const end=at(89);
  assert.equal(at(0).time,0);
  assert.equal(at(30).time,at(60).time);
  assert.ok(at(30).time>at(20).time&&at(30).time>1);
  assert.deepEqual(at(89),end);
});
test('Sound-reactive artwork follows a segment fade out through a cut',()=>{
  const s=background(),samples=new Float32Array(9000).fill(.5);
  const buffer={numberOfChannels:1,sampleRate:3000,length:samples.length,getChannelData:()=>samples};
  s.layers.push(Scene.layer('song','audio','Song',90,{asset:'audio'}));
  const clock=scene=>ShaderClock.build(scene,scene.layers[0],()=>buffer).levels;
  const faded=Scene.apply(s,[{id:'song',segment:{action:'fadeOut',frame:70,frames:30}}]);
  const cut=Scene.apply(faded,[{id:'song',segment:{action:'cut',frame:75}}]);
  const levels=clock(faded);
  assert.ok(levels[60]>.97&&levels[75]<.65&&levels[89]<.2);
  assert.deepEqual(clock(cut),levels);
});
test('Audio response respects source selection, second channel, cuts, clip offsets, volume and mute',()=>{
  const s=background(),bg=s.layers[0],clip=Scene.layer('voice','audio','Voice',90,{asset:'audio',from:3,to:75});
  s.layers.push(clip);
  const quiet=new Float32Array(90*100),samples=quiet.slice();samples.fill(.4,20*100,40*100);
  const buffer={numberOfChannels:2,sampleRate:3000,length:samples.length,getChannelData:c=>c?samples:quiet};
  const clock=()=>ShaderClock.build(s,bg,()=>buffer);
  assert.equal(clock().levels[22],0);
  assert.ok(clock().levels[35]>.9);
  clip.segments=[{from:5,to:18,source:23}];
  assert.equal(clock().levels[4],0);
  assert.ok(clock().levels[17]>.9&&clock().levels[48]<.01);
  clip.volume=.3;assert.ok(clock().levels[17]<.31);
  clip.hidden=true;assert.equal(clock().levels[17],0);
  clip.hidden=false;bg.audioSource=null;assert.equal(clock().levels[17],0);
  bg.audioSource='voice';assert.ok(clock().levels[17]>.25);
  s.layers.push(Scene.layer('unrelated','audio','Other',90,{asset:'second'}));
  ShaderClock.build(s,bg,l=>{assert.equal(l,clip);return buffer});
  assert.equal(Scene.apply(s,[{id:'voice',remove:true}]).layers[0].audioSource,null);
  assert.throws(()=>Scene.apply(Scene.toggleLock(s,'canvas'),[{id:'voice',remove:true}]),/locked/);
});
