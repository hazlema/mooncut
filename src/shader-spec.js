// The editor and local bridge check the same two background formats. Keep
// the original for saving, even when compilation needs a different header.
const ShaderSpec=(()=>{
  const limit=32768;
  const filename=name=>/\.(?:glsl|frag)$/i.test(name);
  const signature='vec3 bg(vec2 p, float t, float lvl, vec3 a, vec3 b)';
  const instructions=[
    'Design one original animated 16:9 background for a 2D animation. Use the description only as an art brief. Leave visual room for foreground actors.',
    'Return only a JSON object with a short "name" and the complete GLSL source string "glsl". No markdown or explanations.',
    'Write a WebGL 1 GLSL ES 1.00 function with the exact signature '+signature+' returning RGB in [0,1]. Put any private helper functions before bg.',
    'p is centered, +y up, y from -1 to 1, x from -16/9 to 16/9. t is continuous animation time in seconds. lvl is smoothed audio loudness 0..1. Make it look good moving at lvl=0 and visibly respond to lvl with subtle light, shape or motion. The artist can adjust speed and opacity.',
    'a and b are editable dark and bright RGB palette colors, initially deep navy and lavender. Use your own colors when needed. Aim for deliberate composition, depth and smooth motion without flicker.',
    'Available helpers already defined: float hash(vec2 p), mat2 rot(float angle), float line(float value,float width) (repeating stripes). Do not redefine them. Use highp float, already set. Use decimal literals for float math. Avoid reversed smoothstep edges and division by zero.',
    'No main, uniforms, varyings, textures, other files, directives or scripts. Keep it fast at 1280x720. Prefer analytic shapes. Use at most a few short loops of the form for(int i=0;i<6;i++), no nested loops. Keep source under 32 KB.'
  ].join('\n');
  const comments=/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g;
  const image=/\bvoid\s+mainImage\s*\(/;
  const background=/\bvec3\s+bg\s*\(/;
  const looksLikeShader=text=>image.test(text)||background.test(text);
  function loops(code,toy){
    // Common Image passes use a named step count. Only literal bounds
    // and a unit increment are allowed. No evaluation of user expressions.
    const limits=new Map(),max=toy?128:64;
    if(toy)for(const match of code.matchAll(/(?:#\s*define\s+|const\s+(?:int|float)\s+)([A-Za-z_]\w*)(?:\s*=\s*|\s+)(\d+)(?:\.0*)?[ \t]*(?=[;\n]|$)/g))
      limits.set(match[1],Number(match[2]));
    let count=0,inside=false;
    for(const part of code.split(/\bfor\b/).slice(1)){
      if(inside)throw Error('Keep loops separate. Nested loops can make a background too slow to draw.');
      const loop=part.match(/^\s*\(\s*(?:int|float)\s+([A-Za-z_]\w*)\s*=\s*(\d+)(?:\.0*)?\s*;\s*\1\s*(<=?)\s*([A-Za-z_]\w*|\d+)(?:\.0*)?\s*;\s*(?:\1\s*\+\+|\+\+\s*\1|\1\s*\+=\s*1(?:\.0*)?)\s*\)/);
      if(!loop)throw Error('Use fixed loops such as for(int i=0; i<6; i++).');
      const end=limits.get(loop[4])??Number(loop[4]);
      const steps=end-Number(loop[2])+Number(loop[3]==='<=');
      if(!Number.isSafeInteger(steps)||end>1024||steps<0||steps>max||(count+=steps)>max*2)
        throw Error('Use short, fixed loops of up to '+max+' steps each.');
      // The next "for" must come after this block or single statement.
      inside=true;
      const body=part.slice(loop[0].length);
      let depth=0,length=0;
      for(const ch of body){
        length++;
        if(ch==='{')depth++;
        if(ch==='}')depth--;
        if((ch===';'||ch==='}')&&depth<=0){inside=false;break}
      }
      // GLSL ES 3 allows assignments to the counter inside the loop.
      // A reset could make even a short loop run indefinitely.
      if(toy)for(const change of body.slice(0,length).matchAll(/\b(\w+)\s*(?:[+\-*/%]=|=[^=]|\+\+|--)|(?:\+\+|--)\s*(\w+)/g))
        if((change[1]||change[2])===loop[1])throw Error('Change the loop counter only in the for statement.');
    }
  }
  function inspect(text){
    if(typeof text!=='string'||!text.trim())throw Error('Paste a Shadertoy Image pass or a Unit 404 background.');
    if(text.length>limit||new TextEncoder().encode(text).length>limit)throw Error('Use a background shader up to 32 KB.');
    // Keep source line numbers intact for compiler errors.
    let code=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(comments,m=>m.replace(/[^\n]/g,' '));
    const toy=image.test(code);
    let version;
    if(toy){
      const input=code.match(/\bi(?:Channel(?:\d+|Time|Resolution)|Date|SampleRate)\b/);
      if(input)throw Error('This shader uses '+input[0]+'. Choose a single Image pass without textures, buffers or external inputs.');
      code=code.replace(/^[ \t]*#\s*version[ \t]+(300[ \t]+es|100)[ \t]*$/m,(_,v)=>{version=parseInt(v,10);return ''});
      // Accept single-line expression macros. Keep includes, control
      // directives, token pasting and multiline macros out of the wrapper.
      if(code.replace(/^[ \t]*#[ \t]*define[ \t]+[A-Za-z_]\w*[^#{};\\\n]*$/gm,'').includes('#'))
        throw Error('Only simple, single-line #define expressions are supported in a Shadertoy Image pass.');
    }else{
      if(!background.test(code))throw Error('Paste the Image tab with mainImage() or a Unit 404 background with '+signature+'.');
      if(code.includes('#'))throw Error('Use a self-contained bg function without directives.');
    }
    if(/[\\\0]|\b(?:while|do|main|uniform|varying|attribute|sampler\w*|discard|gl_FragColor|gl_FragData)\b/.test(code))
      throw Error('Use a self-contained '+(toy?'mainImage':'bg')+' function without main, extra uniforms, textures or unbounded loops.');
    loops(code,toy);
    return {toy,code,version};
  }
  function check(text){
    inspect(text);
    return text;
  }
  function parse(value){
    if(typeof value==='string'){
      const text=value.trim().replace(/^\x60{3}(?:json|glsl|frag|shadertoy)?\s*|\s*\x60{3}$/gi,'');
      if(text.startsWith('{')){
        try{value=JSON.parse(text)}catch{throw Error('No complete background came back. Try a simpler description.')}
      }else value={glsl:value.trimStart().startsWith('\x60\x60\x60')?text:value};
    }
    const name=typeof value?.name==='string'?value.name.replace(/\s+/g,' ').trim().slice(0,80):'';
    return {name,glsl:check(value?.glsl)};
  }
  return {check,inspect,looksLikeShader,filename,parse,instructions,limit};
})();
if(typeof module!=='undefined')module.exports=ShaderSpec;
