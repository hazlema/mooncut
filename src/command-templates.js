// Saved directions contain no scene IDs or resolved values. Expand each
// step against its own shot and the result of any preceding step.
const CommandTemplates=(()=>{
  const S=typeof module!=='undefined'?require('./scene.js'):Scene;
  const defaults=[
    {name:'Smooth & enhance',all:true,polish:true,steps:[
      'Smooth and enhance this scene. Refine the motion and easing between beats. Preserve the staging, cuts, dialogue timing, intentional pauses and scene length. Keep the existing artwork and sound.'
    ]},
    {name:'Fade in segment',all:false,fade:'fadeIn',steps:['Fade in the segment %segment%']},
    {name:'Fade out segment',all:false,fade:'fadeOut',steps:['Fade out the segment %segment%']}
  ];
  const macros={segment:'Selected clip and frame range',layer:'Selected layer',region:'Marked frame range',
    scene:'Scene number',frame:'Playhead frame'};
  const token=/%([a-z][a-z0-9_]*)%/gi;
  const usesSelection=text=>/%(?:layer|segment?)%/i.test(text);
  function macro(name){
    const key=name.toLowerCase()==='segmen'?'segment':name.toLowerCase();
    if(!Object.hasOwn(macros,key))throw Error('Unknown macro %'+name+'%. Choose a macro from the command editor.');
    return key;
  }
  function read({name,steps,all}){
    if(typeof name!=='string'||!name.trim()||name.length>60)throw Error('Give the command a name up to 60 characters long.');
    if(!Array.isArray(steps)||!steps.length||steps.some(s=>typeof s!=='string'||!s.trim()||s.length>100000))
      throw Error('Enter a direction for each step.');
    for(const text of steps)for(const m of text.matchAll(token))macro(m[1]);
    return {name:name.trim(),steps:steps.map(s=>s.trim()),all:all===true};
  }
  function label(s,l){
    // The default voice layer name contains the entire spoken line.
    return l.speech?S.get(s,l.speech.actor).name+' · Dialogue':l.name;
  }
  const range=({from,to})=>from===to?'frame '+from:'frames '+from+'–'+to;
  function expand(text,{project,index,at,selected,region}){
    const l=S.get(project,selected);
    let part;
    const direction=text.replace(token,(_,name,i)=>{
      const key=macro(name);
      if(key==='scene')return 'Scene '+(index+1);
      if(key==='frame')return String(at);
      if(key==='region'){
        if(!region)throw Error('Use Start Region and End Region on the timeline first.');
        return range(region);
      }
      if(!l)throw Error(key==='layer'?'Select a layer first.':'Select a segment on the timeline first.');
      const target=(text[i-1]==='@'?'':'@')+label(project,l);
      if(key==='layer')return target;
      part=S.segmentAt(project,l,at);
      if(!part)throw Error('Move the playhead onto a segment of '+l.name+'.');
      return target+' ('+range(part)+')';
    });
    if(direction.length>100000)throw Error('Shorten the direction before running it.');
    return {direction,part};
  }
  // The exact fade recipe works locally in a preset, saved step or chat.
  function fade(text,selected,frame){
    const m=text.trim().match(/^(?:please )?(fade (?:in|out)|remove (?:the )?fade(?:[ -](?:in|out))? (?:from|on)) (?:the )?(?:segment )?%segment?%(?: over (\d+) frames?)?[.!]?$/i);
    if(!m)return;
    const action=/fade[ -]out/i.test(m[1])?'fadeOut':'fadeIn';
    const frames=/^remove/i.test(m[1])?0:Number(m[2]??15);
    return {edits:[{id:selected,segment:{action,frame,frames}}]};
  }
  // Selection-based batches target the same named drawing in each shot.
  // Duplicated scenes can disambiguate repeated names with their shared IDs.
  function target(project,source){
    if(!source)throw Error('Select a layer in the current scene first.');
    const matches=project.layers.filter(l=>l.type===source.type&&l.name===source.name);
    if(matches.length===1)return matches[0].id;
    if(matches.some(l=>l.id===source.id))return source.id;
    throw Error(matches.length?'More than one layer is named “'+source.name+'”.':'No matching layer for “'+source.name+'”.');
  }
  return {defaults,macros,read,expand,target,label,fade,usesSelection};
})();
if(typeof module!=='undefined')module.exports=CommandTemplates;
