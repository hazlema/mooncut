// Make an optional, local-only voice pack from a trusted Unit 404 installation.
// Only the stock Kokoro engine, stock styles and English phonemizer are needed.
// Never copy the other engine's model, speaker list or personal pronunciations.
import {access,readFile,writeFile,mkdir,readdir,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const project=process.argv[2]||fileURLToPath(new URL('../../../t3/unit-404/',import.meta.url));
await access(join(project,'voice/kokoro/config.json')).catch(()=>{
  throw Error('Use npm run voices -- /path/to/unit-404 after setting up its Kokoro voices.');
});
const source=resolve(project),out=fileURLToPath(new URL('../Voices/',import.meta.url));
const read=path=>readFile(join(source,'voice',path));
const code=path=>readFile(join(source,'src',path),'utf8');
const config=JSON.parse(await read('kokoro/config.json'));
const {vocab}=JSON.parse(await read('assets/config.json'));
const stock='af_alloy af_aoede af_bella af_heart af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa'.split(' ');
const voices=stock.filter(name=>config.voices?.includes(name));
if(!voices.length||!vocab||!config.vocab||config.sample_rate!==24000||!config.hop||!config.model?.max_tokens||
   !voices.every(name=>Number.isFinite(config.gains?.[name])))throw Error('Expected Unit 404’s stock, timed Kokoro export.');
const {sample_rate,hop,model}=config;
const gains=Object.fromEntries(voices.map(name=>[name,config.gains[name]]));
const numpy=(await readdir(join(source,'voice/pyodide'))).find(n=>/^numpy-[\w.\-]+\.whl$/.test(n));
if(!numpy)throw Error('Set up Unit 404’s phonemizer first.');
const scripts={};
for(const name of ['voice-worker','neural','inflect','kokoro'])scripts[name]=await code(name+'.js');
// Blob URLs don't have a directory. Adapt only the relative module and
// worker locations, preserving Unit 404's inference, prosody and timing.
scripts['voice-worker']=scripts['voice-worker'].replace(/'\.\/(neural|inflect|kokoro)\.js'/g,'self.modules.$1')
  .replace("dir + 'ort/';",'self.runtimePaths;');
scripts.neural=scripts.neural.replace(/new Worker\(new URL\(`\.\/voice-worker\.js[^`]*`, import\.meta\.url\)\)/,'createWorker()');
if(!scripts.neural.includes('createWorker()')||!scripts['voice-worker'].includes('self.runtimePaths')||
   !scripts['voice-worker'].includes('self.modules.kokoro'))
  throw Error('Check the Unit 404 version. This installer needs its Kokoro voice worker.');
scripts.neural+='\nlet createWorker; export function connect(fn){createWorker=fn}';
const paths=[
  'kokoro/model.onnx','kokoro/ort/ort.wasm.min.js','kokoro/ort/ort-wasm-simd-threaded.wasm',
  'kokoro/ort/ort-wasm-simd-threaded.mjs',...voices.map(v=>'kokoro/voices/'+v+'.bin'),
  ...['pyodide.js','pyodide.asm.js','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json',numpy].map(n=>'pyodide/'+n),
  'assets/dizione.zip',...['lexicon.tsv','align.json','g2p.json','g2p.npz','homographs.json'].map(n=>'assets/phonemizer/'+n)
];
// A local file can load a sibling script but browsers block fetch(file:).
// Split large weights so neither the HTML nor one JS string holds the model.
await mkdir(out,{recursive:true});
let count=0;
const files={},pending=[];
async function save(name,payload){
  const dest=join(out,name+'.js');
  await writeFile(dest+'.tmp','document.currentScript.provide('+JSON.stringify(payload)+');\n');
  pending.push(dest);
}
for(const path of paths){
  const bytes=await read(path),size=6*1024*1024;
  if(!bytes.length)throw Error('Empty voice file '+path);
  files[path]=[];
  for(let i=0;i<bytes.length;i+=size){
    const part='data-'+(++count);
    await save(part,bytes.subarray(i,i+size).toString('base64'));
    files[path].push(part);
  }
}
await save('kokoro',{scripts,files,config:{voices,sample_rate,hop,vocab:config.vocab,model,gains},vocab});
// Leave the working pack alone if an input file is missing or incomplete.
// Publish its catalog last, after every chunk has been written.
for(const dest of pending)await rename(dest+'.tmp',dest);
console.log('Installed '+voices.length+' local Kokoro voices in '+out);
