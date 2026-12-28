// A single, lazy WebGL surface feeds the regular 2D compositor. Thumbnails
// use a smaller viewport on the same surface. No WebGL context per asset.
const ShaderArt=(()=>{
  const vertex=`attribute vec2 a;
varying vec2 vUv;
void main(){vUv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
  const header=`precision highp float;
varying vec2 vUv;
uniform float uT, uLvl;
uniform vec2 uRes;
uniform vec3 uA, uB;
float line(float v,float w){float f=abs(fract(v)-.5);return 1.-smoothstep(w*.4,w,f);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
`;
  const main=`
void main(){
  vec2 p=(vUv-.5)*vec2(uRes.x/uRes.y,1.)*2.;
  gl_FragColor=vec4(bg(p,uT,uLvl,uA,uB),1.);
}`;
  // The Shadertoy Image tab owns its helpers (including rot and hash).
  // Render in viewport pixels and leave opacity to the background layer.
  const toyVertex=`#version 300 es
in vec2 a;
void main(){gl_Position=vec4(a,0.,1.);}`;
  const toyHeader=`precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime, iGlobalTime, iTimeDelta, iFrameRate;
uniform int iFrame;
uniform vec4 iMouse;
`;
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const surface=document.createElement('canvas'),programs=new Map();
  surface.width=1280;surface.height=720;
  let gl,vs,vs300,modern,lastError='';
  surface.addEventListener('webglcontextlost',e=>{
    e.preventDefault();programs.clear();vs=vs300=null;
  });
  surface.addEventListener('webglcontextrestored',()=>{lastError='';draw()});
  function compile(type,code,lines=0){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,code);gl.compileShader(shader);
    if(gl.getShaderParameter(shader,gl.COMPILE_STATUS))return shader;
    const error=gl.getShaderInfoLog(shader)||'Could not compile this shader.';
    gl.deleteShader(shader);
    throw Error(error.replace(/ERROR: 0:(\d+)/g,(_,n)=>'Line '+Math.max(1,n-lines)).replaceAll('\0','').trim().slice(0,400));
  }
  function init(){
    if(!gl){
      const options={alpha:false,antialias:false,premultipliedAlpha:false};
      gl=surface.getContext('webgl2',options);
      modern=!!gl;
      if(!gl)gl=surface.getContext('webgl',options);
    }
    if(!gl)throw Error('Animated backgrounds need WebGL. Enable graphics acceleration or try a different browser.');
    if(gl.isContextLost())throw Error('WebGL stopped. Wait for graphics to recover, then try again.');
    if(vs)return;
    vs=compile(gl.VERTEX_SHADER,vertex);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  }
  function link({toy,code,version}){
    let prefix=header,suffix=main,vertexShader=vs;
    if(toy){
      if(version===300&&!modern)throw Error('This Image pass needs WebGL 2. Try enabling graphics acceleration.');
      const es3=modern&&version!==100;
      if(es3){
        vs300??=compile(gl.VERTEX_SHADER,toyVertex);
        vertexShader=vs300;
      }
      const color=es3?'mooncutPixel':'gl_FragColor';
      prefix=es3?'#version 300 es\n'+toyHeader+'out vec4 mooncutPixel;\n':toyHeader;
      suffix='\nvoid main(){mainImage('+color+',gl_FragCoord.xy);'+color+'.a=1.;}';
    }
    const shader=compile(gl.FRAGMENT_SHADER,prefix+code+suffix,prefix.split('\n').length-1);
    const program=gl.createProgram();
    gl.attachShader(program,vertexShader);gl.attachShader(program,shader);
    gl.bindAttribLocation(program,0,'a');
    gl.linkProgram(program);gl.deleteShader(shader);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
      const error=gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw Error(error||'Could not link the background.');
    }
    const u=name=>gl.getUniformLocation(program,name);
    if(toy)return {program,toy,time:u('iTime'),res:u('iResolution'),legacy:u('iGlobalTime'),
      delta:u('iTimeDelta'),frame:u('iFrame'),rate:u('iFrameRate'),mouse:u('iMouse')};
    return {program,toy,time:u('uT'),level:u('uLvl'),res:u('uRes'),a:u('uA'),b:u('uB')};
  }
  function prepare(text){
    let data=programs.get(text);
    if(data)programs.delete(text);
    else{
      const spec=ShaderSpec.inspect(text);init();
      try{data=link(spec)}catch(error){data={error}}
      if(programs.size>=24){
        const oldest=programs.keys().next().value,old=programs.get(oldest);
        if(old.program)gl.deleteProgram(old.program);
        programs.delete(oldest);
      }
    }
    programs.set(text,data);
    if(data.error)throw data.error;
    return data;
  }
  function paint(ctx,text,time,level,width=1280,dark,bright,delta=1/Scene.fps){
    const p=prepare(text);
    const height=width*9/16;
    gl.viewport(0,0,width,height);
    gl.useProgram(p.program);
    gl.uniform1f(p.time,time);
    if(p.toy){
      gl.uniform3f(p.res,width,height,1);
      gl.uniform1f(p.legacy,time);
      gl.uniform1f(p.delta,delta);
      gl.uniform1f(p.rate,Scene.fps);
      gl.uniform1i(p.frame,Math.floor(time*Scene.fps+1e-6));
      gl.uniform4f(p.mouse,width/2,height/2,0,0);
    }else{
      gl.uniform1f(p.level,level);
      gl.uniform2f(p.res,width,height);
      gl.uniform3fv(p.a,rgb(dark||'#1a1a2b'));gl.uniform3fv(p.b,rgb(bright||'#bca6ff'));
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
    ctx.drawImage(surface,0,surface.height-height,width,height,0,0,ctx.canvas.width,ctx.canvas.height);
  }
  function sceneFrame(ctx,s,l,p,f,images,width,clip){
    ctx.save();ctx.globalAlpha=1;
    ctx.fillStyle=p.color||'#1a1a2b';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    try{
      if(!p.opacity)return;
      const {time,level,delta}=ShaderClock.at(s,l,a=>soundBuffer(a,images),f,clip);
      ctx.globalAlpha=p.opacity;
      paint(ctx,images.get(l.asset),time,level,width,p.color,p.accent,delta);
      lastError='';
    }catch(error){
      // A project stays editable even if the device loses graphics support.
      if(lastError!==error.message){lastError=error.message;toast('Showing the solid background. '+lastError)}
      return error;
    }finally{ctx.restore()}
  }
  // Preview animation uses one short, silent test pulse. Neither the
  // catalog nor a generated draft needs to load audio from the movie.
  const pulseLevel=seconds=>.45+.35*Math.sin(seconds*4);
  function preview(canvas,text,seconds=1.35,pulse=true){
    const level=pulse?pulseLevel(seconds):0;
    paint(canvas.getContext('2d'),text,seconds,level,canvas.width);
  }
  function animate(canvas,text,{pulse=()=>true,failed=()=>{},from=1.35}={}){
    const start=performance.now();
    let next=0,raf,seconds=from,last=start;
    function tick(t){
      if(!canvas.isConnected||canvas.hidden)return;
      if(t>=next){
        const linked=pulse(),level=linked?pulseLevel(from+(t-start)/1000):0;
        const pace=linked?ShaderClock.pace(level):1;
        seconds+=Math.max(0,t-last)*pace/1000;last=t;
        try{paint(canvas.getContext('2d'),text,seconds,level,canvas.width,undefined,undefined,pace/Scene.fps)}
        catch(error){failed(error);return}
        next=t+(canvas.width<=320?80:33);
      }
      raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
    return ()=>{cancelAnimationFrame(raf);return seconds};
  }
  return {init,prepare,paint,preview,animate,sceneFrame,playbackWidth:640};
})();
