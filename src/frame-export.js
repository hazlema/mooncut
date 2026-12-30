// Encode every composited frame on the movie clock and mix the selected
// audio passages offline, one scene at a time. The preview's mute button
// and playback quality never apply.
const FrameExport=(()=>{
  const videoConfig=({width=1280,height=720}={})=>({codec:'vp8',width,height,framerate:fps,bitrate:5500000,latencyMode:'quality'});
  const audioConfig={codec:'opus',numberOfChannels:2,sampleRate:48000,bitrate:128000,opus:{frameDuration:20000}};
  const samples=audioConfig.sampleRate/fps;
  const micros=f=>Math.round(f*1e6/fps);
  async function supported(sound,screen){
    try{
      if(!window.VideoFrame||!window.VideoEncoder||!(await VideoEncoder.isConfigSupported(videoConfig(screen))).supported)return false;
      return !sound||!!(window.AudioData&&window.OfflineAudioContext&&window.AudioEncoder&&
        (await AudioEncoder.isConfigSupported(audioConfig)).supported);
    }catch{return false}
  }
  // Each block runs from this scene's start to the next start. Its first
  // frames include the tail of the outgoing scene, exactly once.
  async function mixScene(clip,previous,frames){
    const offline=new OfflineAudioContext(2,samples*frames,audioConfig.sampleRate);
    if(clip.fadeIn)scheduleClipSound(previous,previous.scene.length-clip.fadeIn,0,offline);
    scheduleClipSound(clip,0,0,offline);
    scheduleMusic(clip.music,clip.from,clip.from+frames,0,offline);
    return offline.startRendering();
  }
  class LostCanvas extends Error {
    constructor(){super('The graphics device stopped responding. Try exporting again.')}
  }
  async function encode(screen,reel,sound,paint,signal){
    try{return await encodePass(screen,reel,sound,paint,signal)}
    catch(error){
      if(!(error instanceof LostCanvas))throw error;
      // A reset can invalidate frames already queued in the encoder. Discard
      // that pass and retry once from frame zero on a detached surface.
      const ctx=screen.getContext('2d'),deadline=performance.now()+3000;
      while(ctx.isContextLost?.()){
        signal.throwIfAborted();
        if(performance.now()>=deadline)throw error;
        await new Promise(resolve=>setTimeout(resolve,40));
      }
      signal.throwIfAborted();
      Drawings.resetSky();
      const fallback=screen.cloneNode(false);
      fallback.getContext('2d',{willReadFrequently:true});
      return encodePass(fallback,reel,sound,paint,signal);
    }
  }
  async function encodePass(screen,reel,sound,paint,signal){
    const video=[],audio=[];
    const ctx=screen.getContext('2d');
    let lost=false;
    const onLost=()=>{lost=true};
    let failure,opus,colorSpace,pictures,track;
    const error=e=>{failure=e};
    function check(){
      signal.throwIfAborted();
      if(lost||ctx.isContextLost?.())throw new LostCanvas();
      if(failure)throw failure;
    }
    function output(packets){
      let origin;
      return (chunk,metadata)=>{
        origin??=chunk.timestamp;
        if(metadata.decoderConfig?.description&&packets===audio)opus=new Uint8Array(metadata.decoderConfig.description);
        if(metadata.decoderConfig?.colorSpace&&packets===video)colorSpace=metadata.decoderConfig.colorSpace;
        const bytes=new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        // WebKitGTK can stamp two Opus packets with the same input video
        // frame's time and duration. The offline mix is one continuous stream.
        const duration=packets===audio?audioConfig.opus.frameDuration:chunk.duration;
        const time=packets===audio?packets.length*duration:chunk.timestamp-origin;
        packets.push({bytes,time,key:chunk.type==='key',duration});
      };
    }
    screen.addEventListener('contextlost',onLost);
    try{
      pictures=new VideoEncoder({output:output(video),error});
      pictures.configure(videoConfig(screen));
      if(sound){
        track=new AudioEncoder({output:output(audio),error});
        track.configure(audioConfig);
      }
      const stereo=new Float32Array(samples*2);
      function encodeAudio(timestamp){
        const data=new AudioData({format:'f32-planar',timestamp,data:stereo,
          numberOfFrames:samples,numberOfChannels:2,sampleRate:audioConfig.sampleRate});
        try{track.encode(data)}finally{data.close()}
      }
      let yieldAt=performance.now()+45;
      for(const clip of reel.clips){
        check();
        const frames=clip.scene.length-clip.fadeOut;
        const buffer=track?await mixScene(clip,reel.clips[clip.index-1],frames):null;
        for(let local=0;local<frames;local++){
          check();
          const f=clip.from+local,timestamp=micros(f);
          paint(f,screen);
          const image=new VideoFrame(screen,{timestamp,duration:micros(f+1)-timestamp});
          try{pictures.encode(image,{keyFrame:!local||f%(2*fps)===0})}finally{image.close()}
          if(track){
            buffer.copyFromChannel(stereo.subarray(0,samples),0,local*samples);
            buffer.copyFromChannel(stereo.subarray(samples),1,local*samples);
            encodeAudio(timestamp);
          }
          // Bound outstanding surfaces and let the user cancel a slow render.
          if(performance.now()>=yieldAt||pictures.encodeQueueSize>8||track?.encodeQueueSize>16){
            do{
              await new Promise(resolve=>setTimeout(resolve,4));
              check();
            }while(pictures.encodeQueueSize>8||track?.encodeQueueSize>16);
            yieldAt=performance.now()+45;
          }
        }
      }
      if(track){
        // Some encoders drop a partial packet on flush. One extra 30 fps
        // block covers a 20 ms packet plus the Opus encoder delay. Only
        // drain at the end of the movie, never between scenes.
        stereo.fill(0);
        encodeAudio(micros(reel.length));
      }
      await Promise.all([pictures.flush(),track?.flush()]);
      check();
      if(video.length!==reel.length||sound&&!audio.length)throw Error('The browser returned an incomplete movie.');
      return WebM.file({video,audio,opus,colorSpace,width:screen.width,height:screen.height,rate:fps,frames:reel.length});
    }finally{
      screen.removeEventListener('contextlost',onLost);
      if(pictures?.state==='configured')pictures.close();
      if(track?.state==='configured')track.close();
    }
  }
  return {supported,encode};
})();
