import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('./src/'+name,import.meta.url),'utf8');
const example=name=>readFileSync(new URL('./Examples/'+name+'.svg',import.meta.url),'utf8');
const drawings=['Fireplace','Rocking chair','Grandma'].map(name=>[name+'.svg',example('Fireplace/'+name)]);
const actors=['Unit 404','Channel Zero','Santa 404','Anna','Anna with paper','Frosty','Claude','Hootie','Rex']
  .map(name=>[name,example('Actors/'+name)]);
const folder=new URL('./Examples/Backgrounds/',import.meta.url);
const backgrounds=readdirSync(folder).filter(name=>name.endsWith('.glsl')).sort().map(name=>
  [name.slice(0,-5).replaceAll('-',' '),readFileSync(new URL(name,folder),'utf8')]);
// Keep the examples self-contained, sharing artwork between the two Pip
// projects and between Three Scenes and the individual shots.
const mediaIndex=new Map(),projects={};
for(const name of ['Pip-and-the-Spotlight','Pip-starter','Northern-Lights','Three-Scenes',
  'Postcard','Shooting-Star','Fireside-break','Talking-Bear']){
  const project=JSON.parse(readFileSync(new URL('./Examples/'+name+'.mooncut',import.meta.url),'utf8'));
  delete project.library; // A new copy belongs in the artist's current workspace.
  for(const [id,source] of Object.entries(project.media)){
    if(!mediaIndex.has(source))mediaIndex.set(source,mediaIndex.size);
    project.media[id]=mediaIndex.get(source);
  }
  projects[name]=project;
}
const embed=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const version=JSON.parse(readFileSync(new URL('./src-tauri/tauri.conf.json',import.meta.url),'utf8')).version;
const code='const mooncutVersion='+embed(version)+';\n'+
  'const aboutCow='+embed(read('cow.svg'))+';\n'+
  read('moontools.js').replace('export function mountAbout','function mountAbout')+'\n'+
  'const bearSvg='+embed(example('Bear'))+',lampSvg='+embed(example('Lamp-rigged'))+',exampleDrawings='+embed(drawings)+';\n'+
  'const exampleBackgrounds='+embed(backgrounds)+',exampleActors='+embed(actors)+';\n'+
  'const exampleProjects='+embed(projects)+',exampleMedia='+embed([...mediaIndex.keys()])+';\n'+
  ['curves','rig','flyby','speech','scene','movie','svg-parts','template','commands','command-templates','contract','lip-art','art','shader-spec','shader-clock','beats','shader-art','shader-panel','render','icons','voice-pack','player','updates','audio-panel','timeline','workspace','canvas-geometry','canvas-transform','catalog','asset-store','request-time','director','mentions','studio','svg-rig','svg-editor','asset-media','asset-spec','asset-references','asset-generator','asset-browser','scenes','soundtrack','transitions','scene-grid','workspace-picker','webm','frame-export','movie-player','voice-presets','sound-voices','talk','command-runner','command-panel','stage-projection','stage-preview','motion','motion-designer','editor'].map(name=>read(name+'.js')).join('\n');
const imageUrl=(file,type)=>'data:image/'+type+';base64,'+readFileSync(new URL('./src/'+file,import.meta.url),'base64');
const html=read('layout.html')
  .replace('/*mooncut-favicon*/',imageUrl('mooncut-favicon.png','png'))
  .replace('/*mooncut-icon*/',imageUrl('mooncut-icon.svg','svg+xml'))
  .replace('/*mooncut-wordmark*/',imageUrl('mooncut-wordmark.svg','svg+xml'))
  .replace('/*styles*/',()=>['styles','workspace','assets','backgrounds','audio-panel','scenes','soundtrack','talk','workspace-picker','command-panel','stage-preview','motion-designer','moontools'].map(name=>read(name+'.css')).join('\n')).replace('/*scripts*/',()=>code);
writeFileSync(new URL('./MoonCut.html',import.meta.url),html);
