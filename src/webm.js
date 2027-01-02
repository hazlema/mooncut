// A small, seekable WebM writer for the two formats used by FrameExport.
// Element IDs and timestamp units follow the WebM subset of Matroska.
// https://www.webmproject.org/docs/container/  https://www.rfc-editor.org/rfc/rfc9559
const WebM=(()=>{
  function uint(n,width=1){
    while(n>=256**width)width++;
    const bytes=new Uint8Array(width);
    for(let i=width-1;i>=0;i--){bytes[i]=n%256;n=Math.floor(n/256)}
    return bytes;
  }
  function float(n){
    const data=new DataView(new ArrayBuffer(8));data.setFloat64(0,n);return data;
  }
  function size(n){
    let width=1;
    // EBML uses the leading one bit to indicate width. All ones is reserved.
    while(n>=2**(7*width)-1)width++;
    const bytes=uint(n,width);
    bytes[0]|=1<<(8-width);
    return bytes;
  }
  function element(id,...content){
    const body=new Blob(content.map(p=>typeof p==='number'?uint(p):p));
    return new Blob([uint(id),size(body.size),body]);
  }
  const header=()=>element(0x1a45dfa3,element(0x4286,1),element(0x42f7,1),
    element(0x42f2,4),element(0x42f3,8),element(0x4282,'webm'),element(0x4287,4),element(0x4285,2));
  function seekHead(info,tracks,cues){
    const seek=(id,position)=>element(0x4dbb,element(0x53ab,uint(id)),element(0x53ac,uint(position,8)));
    return element(0x114d9b74,seek(0x1549a966,info),seek(0x1654ae6b,tracks),seek(0x1c53bb6b,cues));
  }
  // Without the encoder's Colour metadata, players can expand full-range
  // canvas video a second time, clipping highlights and shadows.
  function colour(space){
    if(!space)return [];
    const matrix={rgb:0,bt709:1,bt470bg:5,smpte170m:6,'bt2020-ncl':9};
    const primaries={bt709:1,bt470bg:5,smpte170m:6,bt2020:9,smpte432:12};
    const transfer={bt709:1,smpte170m:6,linear:8,'iec61966-2-1':13,pq:16,hlg:18};
    return [element(0x55b0,element(0x55b1,matrix[space.matrix]??2),
      element(0x55b9,space.fullRange==null?0:space.fullRange?2:1),
      element(0x55ba,transfer[space.transfer]??2),element(0x55bb,primaries[space.primaries]??2))];
  }
  function file({video,audio,opus,colorSpace,width,height,rate,frames}){
    const duration=frames*1000/rate;
    const info=element(0x1549a966,element(0x2ad7b1,1000000),element(0x4489,float(duration)),
      element(0x4d80,'MoonCut'),element(0x5741,'MoonCut'));
    const track=(id,codec,...data)=>element(0xae,element(0xd7,id),element(0x73c5,id),element(0x83,id),
      element(0x9c,0),element(0x86,codec),...data);
    const entries=[track(1,'V_VP8',element(0x23e383,Math.round(1e9/rate)),
      element(0xe0,element(0xb0,width),element(0xba,height),...colour(colorSpace)))];
    let padding=0;
    if(audio.length){
      if(!opus||opus.length<19)throw Error('Missing Opus audio header.');
      const skip=new DataView(opus.buffer,opus.byteOffset).getUint16(10,true);
      const delay=Math.round(skip*1e9/48000);
      entries.push(track(2,'A_OPUS',element(0x63a2,opus),element(0x56aa,delay),element(0x56bb,80000000),
        element(0xe1,element(0xb5,float(48000)),element(0x9f,2))));
      // Keep enough audio to play the whole mix after the decoder skips
      // its initial delay. DiscardPadding can trim only the final packet.
      const end=Math.round(duration*1e6)+delay;
      while(audio.length>1&&audio.at(-1).time*1000>=end)audio.pop();
      const last=audio.at(-1);
      padding=(last.time+last.duration)*1000-end;
      if(padding<0)throw Error('The browser returned an incomplete soundtrack.');
    }
    const tracks=element(0x1654ae6b,...entries);
    // Positions in the seek index and cues are relative to the Segment payload.
    // Fixed-width SeekPosition fields let us compute the offsets in one pass.
    const start=seekHead(0,0,0).size,clusters=[],cues=[];
    let offset=start+info.size+tracks.size,blocks=[],base=0;
    function flush(){
      if(!blocks.length)return;
      const cluster=element(0x1f43b675,element(0xe7,base),new Blob(blocks));
      clusters.push(cluster);
      cues.push(element(0xbb,element(0xb3,base),element(0xb7,element(0xf7,1),element(0xf1,offset))));
      offset+=cluster.size;
      blocks=[];
    }
    let v=0,a=0;
    while(v<video.length||a<audio.length){
      const picture=a>=audio.length||v<video.length&&video[v].time<=audio[a].time;
      const packet=picture?video[v++]:audio[a++];
      const ms=Math.round(packet.time/1000);
      if(picture&&packet.key){flush();base=ms}
      const delta=ms-base;
      const head=Uint8Array.of(picture?0x81:0x82,delta>>8,delta,packet.key?0x80:0);
      if(!picture&&a===audio.length&&padding){
        head[3]=0;
        blocks.push(element(0xa0,element(0xa1,head,packet.bytes),element(0x75a2,uint(padding,8))));
      }else{
        blocks.push(Uint8Array.of(0xa3),size(packet.bytes.length+4),head,packet.bytes);
      }
    }
    flush();
    const seek=seekHead(start,start+info.size,offset);
    const segment=element(0x18538067,seek,info,tracks,new Blob(clusters),element(0x1c53bb6b,new Blob(cues)));
    return new Blob([header(),segment],{type:'video/webm'});
  }
  return {file};
})();
