// Exercise the real encoder and muxer, including WebKitGTK's handling of
// timestamps and partial packets. Requires playwright-core, ffprobe and ffmpeg.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';

const browser=await chromium.launch();
try{
  const page=await browser.newPage();
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(new URL('../Mooncut.html',import.meta.url).href);
  await page.evaluate(()=>{
    // WebKitGTK 2.50 gives each packet the time of the input buffer that
    // completed it. It emits only whole packets, even on flush.
    window.nativeEncoder=AudioEncoder;
    window.gtkEncoder=class extends AudioEncoder{
      constructor({output,error}){
        let samples=0,written=0;
        const inputs=[];
        super({error,output(chunk,metadata){
          written+=960;
          if(written>samples)return;
          while(inputs[0].end<written)inputs.shift();
          const data=new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          output(new EncodedAudioChunk({...inputs[0],type:chunk.type,data}),metadata);
        }});
        this.encode=data=>{
          samples+=data.numberOfFrames;
          inputs.push({end:samples,timestamp:data.timestamp,duration:data.duration});
          super.encode(data);
        };
      }
    };
  });
  // Cover all three possible alignments of 30 fps video and 20 ms Opus.
  // The first scene ends partway through a packet. Mark the cut on the
  // left and the final 5 ms on the right, so silence cannot pass.
  for(const engine of ['gtkEncoder','nativeEncoder'])for(const frames of [63,64,65]){
    const download=page.waitForEvent('download');
    await page.evaluate(async({frames,engine})=>{
      window.AudioEncoder=window[engine];
      const movie=Movie.create(Scene.blank(31)),last=Scene.blank(frames-31);
      const sound=new AudioBuffer({length:last.length*1600,sampleRate:48000,numberOfChannels:2});
      const left=sound.getChannelData(0),right=sound.getChannelData(1);
      for(let i=0;i<240;i++)left[i]=.5*Math.sin(i*.14);
      for(let i=right.length-240;i<right.length;i++)right[i]=.5*Math.sin(i*.14);
      assets.set('end',sound);
      last.layers.push(Scene.layer('end','audio','End',last.length,{asset:'end'}));
      movie.scenes.push({scene:last,frame:0,folded:[]});
      const blob=await FrameExport.encode(canvas,Movie.sequence(movie),true,()=>{},new AbortController().signal);
      window.download(blob,'test.webm');
    },{frames,engine});
    const path=await (await download).path();
    const pts=execFileSync('ffprobe',['-v','error','-select_streams','a','-show_entries','packet=pts',
      '-of','json',path],{encoding:'utf8'}).trim();
    const packets=JSON.parse(pts).packets;
    const label=engine+' '+frames+' frames';
    for(let i=1;i<packets.length;i++)assert.equal(packets[i].pts-packets[i-1].pts,20,label+' packet '+i);
    const pcm=execFileSync('ffmpeg',['-v','error','-i',path,'-map','0:a','-f','s16le','-']);
    assert.equal(pcm.length,frames*1600*4,label+' sample count');
    const samples=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2);
    const left=samples.findIndex((x,i)=>i%2===0&&Math.abs(x)>2500);
    const right=samples.findLastIndex((x,i)=>i%2===1&&Math.abs(x)>2500);
    // Allow 1 ms for ringing from the lossy codec.
    assert.ok(Math.abs(left/2-31*1600)<48,label+' shifted the scene cut');
    assert.ok(samples.length-right<96,label+' dropped the last sound');
    console.log(label+' passed');
  }
}finally{await browser.close()}
