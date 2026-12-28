// An editable example, built by the same importer and scene operations as any project.
function flybyScene(base,actor){
  const at=role=>base.layers.find(l=>l.role===role).id;
  const react=(role,keys,delay=4)=>({id:at(role),reaction:{source:'ship',event:'pass',target:actor.id,delay,keys}});
  const path=(id,name,color,d)=>({id,add:'path',parent:'ship',set:{name,color,d,from:4,to:83}});
  return Scene.apply(base,[
    {id:actor.id,set:{x:821,y:453}},
    {id:'ship',add:'folder',set:{name:'Spaceship',baseType:'Vehicle',facing:'Left'}},
    path('exhaust','Exhaust','#ffc571','M69 -7Q141 -31 214 -23L143 -4L194 7L88 15Z'),
    path('exhaustCore','Comet trail','#ffebae','M73 -4L161 -14L100 8Z'),
    path('dome','Dome','#261d4a','M-79 0C-85 -105 72 -117 72 1Z'),
    path('glass','Glass','#7ce2ee','M-71 1C-71 -96 60 -96 63 0Z'),
    path('highlight','Glint','#ebffff','M-55 -36Q-41 -67 -5 -64Q6 -58 -6 -54Q-33 -48 -43 -29Q-52 -22 -55 -36Z'),
    path('hull','Hull','#251943','M-128 2C-117 -47 122 -45 127 6C114 64 -113 62 -128 2Z'),
    path('saucer','Saucer','#9d74df','M-119 2C-104 -29 98 -45 118 5C103 49 -95 57 -119 2Z'),
    path('rim','Rim','#dfcfff','M-117 1Q-92 -29 35 -22Q95 -18 113 -2Q12 -18 -117 1Z'),
    ...[-77,-25,28,79].map((x,i)=>({id:'port'+i,add:'circle',parent:'ship',set:{from:4,to:83,name:'Light '+(i+1),x:640+x,y:372-Math.abs(x)*.06,width:16,height:13,color:'#ffea88'}})),
    {id:'ship',set:{rotation:-6},keys:{x:[[4,1420],[83,-210]],y:[[4,207],[45,122],[83,218]],rotation:[[4,-4],[44,1],[83,-11]]}},
    react('Head',{rotation:[[0,0],[18,8],[38,-10],[64,-8],[80,0]]},-21),
    react('Pupils',{x:[[0,0],[6,12],[18,9],[34,-13],[69,-13],[76,0]],y:[[0,0],[7,-9],[64,-9],[76,0]]},-20),
    react('Right arm',{rotation:[[0,0],[12,85],[18,77],[43,83],[56,0]]}),
    react('Right hand',{rotation:[[0,0],[11,-24],[16,27],[21,-24],[26,27],[31,-24],[36,27],[41,-24],[47,0]]})
  ]);
}
function openFlyby(){
  return SvgRig.open(new File([bearSvg],'Bear.svg',{type:'image/svg+xml'}),'demo');
}
