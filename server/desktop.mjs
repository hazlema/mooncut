// Tauri owns this child. Only the parent gets the private launch URL on stdout.
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {access,mkdir} from 'node:fs/promises';
import http from 'node:http';
import {delimiter,dirname,join,resolve,sep} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {makeLibrary} from './library.mjs';
import {makeHandler} from './server.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const home=process.env.MOONCUT_HOME;
const port=process.env.MOONCUT_DESKTOP_PORT??'4319';
const prefix='/'+randomUUID()+'/';
let handle;
const server=http.createServer((req,res)=>{
  if(!req.url.startsWith(prefix)){
    res.writeHead(404);return res.end();
  }
  req.url=req.url.slice(prefix.length-1);
  res.setHeader('Referrer-Policy','strict-origin');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  return handle(req,res);
});

function stop(){
  process.stdin.pause();
  server.close();
  // Abort any ongoing director or speech requests when the window closes.
  server.closeAllConnections();
}

async function start(){
  if(!home)throw Error('Missing desktop data directory.');
  if(!/^\d{1,5}$/.test(port)||Number(port)>65535)throw Error('Invalid desktop port.');
  await access(join(root,'MoonCut.html'));
  await mkdir(home,{recursive:true});
  const backgrounds=join(home,'Backgrounds');
  await mkdir(backgrounds,{recursive:true});
  const legacy=join(home,'Workspaces');
  const library=makeLibrary(existsSync(legacy)?legacy:join(home,'workspaces'),backgrounds);
  const pack=process.env.MOONCUT_VOICES_DIR||
    (existsSync(join(home,'Voices','kokoro.js'))?join(home,'Voices'):join(root,'Voices'));
  const voices=pathToFileURL(resolve(pack)+sep);
  // A file manager may not inherit the user's interactive shell PATH.
  const extra=process.platform==='darwin'?['/usr/local/bin','/opt/homebrew/bin']:[];
  process.env.PATH=[dirname(process.execPath),process.env.PATH,join(homedir(),'.local','bin'),...extra]
    .filter(Boolean).join(delimiter);
  server.once('error',error=>{
    process.stdout.write(error.code==='EADDRINUSE'?'IN_USE\n':'FAILED\n');
    process.exitCode=1;
  });
  // A stable origin keeps Quick Commands and voice presets across restarts.
  // Binding first also prevents a different server from supplying the UI.
  server.listen(Number(port),'127.0.0.1',()=>{
    const {port}=server.address();
    handle=makeHandler({port,library,voices});
    process.once('SIGTERM',stop);
    process.once('SIGINT',stop);
    process.stdin.once('end',stop).resume();
    process.stdout.write('http://127.0.0.1:'+port+prefix+'\n');
  });
}
start().catch(error=>{
  console.error('MoonCut desktop:',error.message);
  process.stdout.write('FAILED\n');
  process.exitCode=1;
});
