// Synthetic stereo WAV. Only the right channel carries the signal.
function tones(t){
  const hz=t>=55?880:t>=30&&t<35?440:220;
  const amp=hz===220?.12:.48+.11*Math.cos(t*9);
  return amp*Math.sin(2*Math.PI*t*hz);
}
export function signal(seconds,sample=tones){
  const rate=8000,count=rate*seconds,wav=Buffer.alloc(44+count*4);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);
  wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(count*4,40);
  for(let i=0;i<count;i++){
    wav.writeInt16LE(Math.round(30000*sample(i/rate)),46+4*i);
  }
  return {name:'Test signal.wav',mimeType:'audio/wav',buffer:wav};
}
