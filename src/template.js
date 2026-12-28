// One optional project. Custom controls belong to its drawings. Nothing in
// the editor or the language engines needs to know which drawings exist.
const Template=(()=>{
  const parts={
    sky:{origin:[640,360],controls:{stars:[0,3]}},
    moon:{origin:[650,362],controls:{glow:[0,2]}},
    bear:{origin:[538,360],controls:{hug:[0,1],mouth:[0,1],paw:[0,1],sleep:[0,1],tilt:[-40,40]}},
    burst:{origin:[538,446],controls:{count:[0,50],spread:[.2,2]}}
  };
  function demo(old={}) {
    const s=Scene.blank(),a=old.start??30,b=old.end??90,r=old.rise??40,g=old.peak??78;
    const zoom=old.zoom??1;
    s.name=old.name||'Bear & Moon';s.layers=[];
    const follow={id:'moon',channel:'glow',offset:old.offset??0};
    const art=(id,name,values)=>Scene.layer(id,'art',name,150,{source:id,x:parts[id].origin[0],y:parts[id].origin[1],...values});
    const pose={hug:[[a,0],[b,1]]};
    if(old.yawnAt!=null){
      const from=old.yawnAt,to=old.sleepAt??Math.min(149,from+24);
      if(to-from>1)pose.paw=pose.mouth=[[from,0],[Math.floor((to+from)/2),1],[to,0]];
    }
    if(old.sleepAt!=null)pose.sleep=[[Math.max(0,old.sleepAt-5),0],[old.sleepAt,1]];
    s.layers.push(
      art('sky','Night sky',{tags:['sky','stars','background'],theme:old.sky||'twilight',stars:old.stars??1}),
      art('moon','Moon',{scale:zoom*(old.moonSize??1),from:r,glow:old.glow??1,keys:{glow:[[r,0],[g,old.glow??1]]}}),
      art('bear','Bear',{tags:['teddy'],scale:zoom*(old.bearSize??1),hug:0,mouth:0,paw:0,tilt:0,sleep:0,keys:pose,
        clips:{yawn:{mouth:[[0,0],[10,1],[15,1],[24,0]],paw:[[0,0],[12,1],[16,1],[24,0]]},sleep:{sleep:[[0,0],[5,1]]}}}),
      art('burst','Hearts',{tags:['heart','heart burst','burst'],count:old.hearts??14,spread:old.burstSize??1,scale:zoom,
        palette:old.hue||'pink',from:0,to:49,follow}),
      Scene.layer('sound','audio','Sparkle FX',150,{asset:'chime',tags:['sound','chime'],volume:old.volume??.6,from:0,to:46,follow:{...follow}})
    );
    for(const l of s.layers)l.hidden=!!old.hidden?.includes(l.id);
    return s;
  }
  return {parts,demo};
})();
if(typeof module!=='undefined')module.exports=Template;
