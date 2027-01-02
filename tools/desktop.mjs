// Build the same editor used by npm start, then launch it or stage a portable
// release. Stage only known runtime files, never the developer's workspace.
import '../build.mjs';
import {spawnSync} from 'node:child_process';
import {copyFile,lstat,mkdir,mkdtemp,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {delimiter,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checksum,releaseRuntime} from './release-runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const desktop=join(root,'src-tauri');
const config=JSON.parse(await readFile(join(desktop,'tauri.conf.json'),'utf8'));
const cargoVersion=(await readFile(join(desktop,'Cargo.toml'),'utf8')).match(/^version = "([^"]+)"$/m)?.[1];
if(!/^\d+\.\d+\.\d+$/.test(config.version)||config.version!==cargoVersion)
  throw Error('Match the versions in Cargo.toml and tauri.conf.json before building.');
const mode=process.argv[2],release=mode==='release';
const host={linux:'linux',win32:'windows',darwin:'macos'}[process.platform];
const target=release?(process.argv[3]||host+'-x64'):host+'-'+process.arch;
const os=target.split('-')[0],win=os==='windows',mac=os==='macos';
const systemNode=mode==='build'&&process.argv[3]==='--system-node';
const dist=join(root,'dist');
const macMinimum='13.5'; // Minimum deployment target of the pinned Intel Node runtime.

function run(command,args,options={}){
  const result=spawnSync(command,args,{cwd:root,stdio:'inherit',...options});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(command+' failed ('+(result.signal||result.status)+').');
}

// Publish only the staged files. Preserve optional packs and any other
// user files in an existing folder, without following directory symlinks.
async function install(from,to){
  await mkdir(to,{recursive:true});
  if(!(await lstat(to)).isDirectory())throw Error('Expected a directory at '+to);
  for(const file of await readdir(from,{withFileTypes:true})){
    const move=file.isDirectory()?install:rename;
    await move(join(from,file.name),join(to,file.name));
  }
}

function cargoTarget(){
  if(!release){
    if((mode&&mode!=='build')||process.argv.length>(systemNode?4:3))
      throw Error('Use npm run desktop or npm run desktop:build [-- --system-node].');
    return '';
  }
  if(!['linux-x64','windows-x64','macos-x64'].includes(target)||process.argv.length>4)
    throw Error('Choose linux-x64, windows-x64 or macos-x64.');
  if(mac&&host!=='macos')throw Error('Build macos-x64 on a Mac with Xcode, or use the GitHub Actions Intel runner.');
  if(os==='linux'&&(host!=='linux'||process.arch!=='x64'))throw Error('Build linux-x64 on an x64 Linux host.');
  if(win&&host==='linux')return 'x86_64-pc-windows-gnu';
  if(win&&host!=='windows')throw Error('Build windows-x64 on Windows or cross-compile from Linux with MinGW.');
  if(mac)return 'x86_64-apple-darwin';
  return win?'x86_64-pc-windows-msvc':'';
}

async function editorFiles(resources){
  await mkdir(join(resources,'server'),{recursive:true});
  await mkdir(join(resources,'src'));
  await copyFile(join(root,'MoonCut.html'),join(resources,'MoonCut.html'));
  await writeFile(join(resources,'package.json'),'{"private":true,"type":"commonjs"}\n');
  for(const file of ['server','desktop','library','codex','codex-sound','sound']){
    await copyFile(join(root,'server',file+'.mjs'),join(resources,'server',file+'.mjs'));
  }
  for(const file of ['asset-spec','catalog','contract','curves','movie','request-time','rig','scene','shader-spec','speech','template']){
    await copyFile(join(root,'src',file+'.js'),join(resources,'src',file+'.js'));
  }
}

async function macBundle(folder,resources){
  await copyFile(join(desktop,'icons','icon.icns'),join(resources,'MoonCut.icns'));
  const keys={
    CFBundleDisplayName:'MoonCut',CFBundleName:'MoonCut',CFBundleExecutable:'MoonCut',
    CFBundleIdentifier:config.identifier,CFBundleIconFile:'MoonCut.icns',CFBundlePackageType:'APPL',
    CFBundleShortVersionString:config.version,CFBundleVersion:config.version,
    LSMinimumSystemVersion:macMinimum,NSPrincipalClass:'NSApplication'
  };
  const plist=join(folder,'Contents','Info.plist');
  await writeFile(plist,'<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n'+
    Object.entries(keys).map(([key,value])=>'  <key>'+key+'</key><string>'+value+'</string>').join('\n')+
    '\n  <key>NSHighResolutionCapable</key><true/>\n'+
    '  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>\n</dict></plist>\n');
  run('plutil',['-lint',plist]);
  // Local test signature only. This does not use a Developer ID or notarize.
  run('codesign',['--force','--sign','-',folder]);
  run('codesign',['--verify','--strict','--deep',folder]);
}

function pack(staging,name,archive){
  const cwd={cwd:staging};
  if(mac)run('ditto',['-c','-k','--keepParent',name,archive],cwd);
  else if(!win)run('tar',['-cJf',archive,name],{...cwd,env:{...process.env,XZ_OPT:'-T2 -6'}});
  else if(process.platform==='win32')run(join(process.env.SystemRoot,'System32','tar.exe'),['-acf',archive,name],cwd);
  else run('zip',['-qr',archive,name],cwd);
}

async function stage(executable,triple){
  const output=release?join(dist,'releases'):dist;
  const name='MoonCut'+(systemNode?'-slim':'')+(mac?'.app':'');
  await mkdir(output,{recursive:true});
  const staging=await mkdtemp(join(dist,'.desktop-'));
  try{
    const folder=join(staging,name);
    const resources=mac?join(folder,'Contents','Resources'):join(folder,'resources');
    const binaries=mac?join(folder,'Contents','MacOS'):folder;
    const app=win?'MoonCut.exe':'MoonCut';
    await editorFiles(resources);
    await mkdir(binaries,{recursive:true});
    await copyFile(executable,join(binaries,app));
    if(release&&!mac)await copyFile(join(root,'doc','desktop-start.txt'),join(folder,'README.txt'));
    // The MSVC build links the loader statically. The GNU build imports it.
    if(triple.endsWith('windows-gnu')){
      await copyFile(join(dirname(executable),'WebView2Loader.dll'),join(folder,'WebView2Loader.dll'));
    }
    if(!systemNode){
      const runtime=release?await releaseRuntime(os,join(dist,'.node'),staging,run):{
        binary:process.execPath,license:process.env.MOONCUT_NODE_LICENSE||resolve(dirname(process.execPath),'../LICENSE')
      };
      await copyFile(runtime.license,join(resources,'NODE-LICENSE.txt')).catch(()=>{
        throw Error('Missing Node license. Set MOONCUT_NODE_LICENSE or use --system-node for a local build.');
      });
      const node=join(mac?binaries:resources,win?'node.exe':'node');
      await copyFile(runtime.binary,node);
      if(os==='linux')run('strip',['--strip-unneeded',node]);
    }
    if(mac)await macBundle(folder,resources);
    const base=release?'MoonCut-v'+config.version:(systemNode?'MoonCut-slim':'MoonCut');
    const archive=base+'-'+target+(os==='linux'?'.tar.xz':'.zip');
    pack(staging,name,archive);
    if(!release){
      await install(folder,join(dist,name));
      console.log('App:',join(dist,name,mac?'':app));
    }
    const path=join(output,archive);
    await rename(join(staging,archive),path);
    if(release)await writeFile(path+'.sha256',await checksum(path)+'  '+archive+'\n');
    console.log('Archive:',path);
  }finally{
    await rm(staging,{recursive:true,force:true,maxRetries:3});
  }
}

const triple=cargoTarget();
const args=['--locked','--release'];
if(triple)args.push('--target',triple);
const env={...process.env};
if(release){
  // Stripping symbols alone leaves absolute build paths in Rust panic messages.
  // Cargo's encoded form also works when a directory contains spaces.
  const flags=env.CARGO_ENCODED_RUSTFLAGS?.split('\x1f')??env.RUSTFLAGS?.split(/\s+/)??[];
  const cargo=resolve(desktop,env.CARGO_HOME||join(homedir(),'.cargo'));
  flags.push('--remap-path-prefix='+cargo+'=/cargo','--remap-path-prefix='+resolve(root)+'=/mooncut');
  // The portable Windows zip has no installer to add the VC++ redistributable.
  if(triple==='x86_64-pc-windows-msvc')flags.push('-Ctarget-feature=+crt-static');
  env.CARGO_ENCODED_RUSTFLAGS=flags.filter(Boolean).join('\x1f');
}
if(mac)env.MACOSX_DEPLOYMENT_TARGET=macMinimum;
if(triple.endsWith('windows-gnu')){
  // Also allow a locally extracted MinGW distribution without a system install.
  env.PATH+=delimiter+join(dist,'.tools','mingw','bin');
}
run('cargo',['build',...args],{cwd:desktop,env});
// Reuse the release target and compiler flags so tests exercise the same
// configuration without rebuilding Tauri. Cross-builds cannot run here.
if(release&&os===host&&process.arch==='x64')run('cargo',['test',...args],{cwd:desktop,env});
const buildDir=resolve(desktop,process.env.CARGO_TARGET_DIR||'target');
const executable=join(buildDir,triple,'release',win?'mooncut.exe':'mooncut');
if(mode)await stage(executable,triple);
else run(executable,[],{env:{...process.env,MOONCUT_NODE:process.execPath,MOONCUT_DESKTOP_ROOT:root}});
