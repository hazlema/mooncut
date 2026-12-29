// Hand-drawn paths in 1280 x 720 scene coordinates. Every pose is a pure
// function of the frame, including the seeded stars and particle positions.
const Drawings = (() => {
  let c;
  const {clamp}=Scene, tau=Math.PI*2, {sin,cos,PI}=Math;
  const smooth=(a,b,f)=>{let p=clamp((f-a)/(b-a),0,1);return p*p*(3-2*p)};
  function random(seed) {
    return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  }
  function stops(g,colors) {
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  const linear=(x,y,X,Y,...colors)=>stops(c.createLinearGradient(x,y,X,Y),colors);
  const radial=(x,y,r,...colors)=>stops(c.createRadialGradient(x,y,0,x,y,r),colors);
  const paths=new Map();
  function path(d,fill,stroke,width=5) {
    if(!paths.has(d)) paths.set(d,new Path2D(d));
    const p=paths.get(d);
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
  }
  function oval(x,y,w,h,fill,line,lw=4,rotation=0) {
    c.beginPath();c.ellipse(x,y,w,h,rotation,0,tau);
    if(fill){c.fillStyle=fill;c.fill()}
    if(line){c.strokeStyle=line;c.lineWidth=lw;c.stroke()}
  }
  function at(x,y,a,sx,sy,fn) {
    c.save(); c.translate(x,y); c.rotate(a); c.scale(sx,sy);fn();c.restore();
  }
  function halo(x,y,r,color,opacity=1) {
    c.save();c.globalAlpha*=opacity;
    oval(x,y,r,r,radial(x,y,r,color+'e0',color+'4a',color+'00'));
    c.restore();
  }
  const glint='M0 -1 Q.09 -.12 .69 0 Q.1 .095 0 1 Q-.1 .095 -.69 0 Q-.09 -.12 0 -1';
  function sparkle(x,y,r,color,a=0) {at(x,y,a,r,r,()=>path(glint,color))}
  const heartD='M0 27 C-7 23 -32 5 -31 -11 C-30 -30 -9 -32 0 -17 C10 -32 31 -30 31 -10 C30 6 8 23 0 27Z';
  const palettes={
    pink:['#ffb5d9','#ff5386','#ed275f','#fff2eb'],
    red:['#ff9c89','#ff4344','#c61938','#ffecab'],
    purple:['#ecbfff','#c175ff','#863be8','#ffeaff'],
    blue:['#c2fafb','#62ccff','#4284fc','#efffff'],
    gold:['#fffbc1','#ffca43','#f37e36','#fffddc']
  };
  function heart(x,y,r,rot,color,shine=true) {
    const p=palettes[color]||palettes.pink;
    halo(x,y,r*2.6,p[1],.57);
    at(x,y,rot,r/31,r/31,()=>{
      path(heartD,linear(-5,-25,6,27,...p.slice(0,3)),p[3],shine?2.7:2);
      if(shine) path('M-23 -9 Q-22 -19 -13 -19',null,'#fff7f0',4);
    });
  }

  const themes={
    twilight:['#0e1237','#20265e','#51489c','#a280d5','#efaecc'],
    midnight:['#050b20','#0e1534','#1c2953','#364384','#6365aa'],
    sunset:['#491e5a','#873a78','#de6f8b','#ffae85','#ffdfa6'],
    aurora:['#031a36','#083964','#0e717d','#58b9b6','#d4d6e4']
  };
  function cloud(x,y,r,color,light,shadow) {
    const d='M-421 205 Q-436 58 -343 56 C-342 -15 -227 -49 -189 12 C-183 -6 -168 -16 -148 -14 C-150 -70 -63 -100 -33 -42 C-7 -60 25 -41 27 -13 C62 -34 97 -12 100 15 Q139 -7 164 29 C196 18 224 29 228 53 Q268 42 286 80 L286 205 Z';
    at(x,y,0,r,r,()=>{
      path(d,linear(0,-68,0,93,light,color,shadow));
      path('M-147 -18 C-144 -72 -62 -97 -33 -42 C-72 -83 -134 -63 -147 -18 M29 -11 Q71 -37 98 11 Q72 -29 29 -11','#fff2ec50');
      path('M-184 69 C-175 33 -120 29 -104 57 C-92 21 -42 22 -35 48 C-6 28 23 45 23 70 C37 56 61 60 69 79 L69 218 L-184 218Z',shadow+'55');
    });
  }
  let backdrop, skyKey, grain;
  function resetSky(){
    backdrop=skyKey=grain=null;
  }
  function sky(s) {
    const colors=themes[s.sky];
    const key=s.sky+'-'+s.stars;
    if(key===skyKey) return backdrop;
    const main=c;backdrop=document.createElement('canvas');
    backdrop.width=1280;backdrop.height=720;
    c=backdrop.getContext('2d');
    const rnd=random(10071);
    c.fillStyle=linear(0,0,0,795,...colors); c.fillRect(0,0,1280,720);
    halo(656,311,600,'#8654ec',.36);
    for(let i=0;i<50;i++) {
      const x=rnd()*1350, y=365-x*.19+rnd()*180-90;
      halo(x,y,rnd()*140+30,i%2?'#66bfff':'#ff9ceb',.035);
    }
    for(let i=0;i<590*s.stars;i++) {
      const x=rnd()*1280,y=rnd()*660,r=rnd()**4*2.5+.45;
      c.globalAlpha=.22+.76*rnd();
      if(r>2.3) halo(x,y,14,'#ffe4a6',.5);
      oval(x,y,r,r,['#ffeebd','#bfcaff','#fff5ef','#ffc2d0'][i%4]);
    }
    c.globalAlpha=1;
    if(s.stars) for(const [x,y,w] of [[155,198,150],[1018,239,179],[1107,330,86],[332,97,74],[820,97,118]]) {
      at(x,y,-.51,w/100,1,()=>{
        path('M0 1.3 Q60 -4 100 -5 Q50 -5 0 -1Z',linear(0,0,102,-2,'#ffe6aeed','#ffd6c84d','#ffd6c800'));
        oval(0,0,2,2,'#ffe5a8');
      });
    }
    const far=[colors[2],colors[3],colors[1]], mid=[colors[2],colors[4],colors[1]];
    cloud(6,438,1.58,...far);
    cloud(1294,419,1.39,...far);
    cloud(389,618,1.15,...mid);
    cloud(973,573,1.12,...mid);
    cloud(103,568,2.06,colors[2],colors[4],colors[2]);
    cloud(1239,538,2.19,colors[2],colors[4],colors[2]);
    cloud(736,714,1.16,colors[1],colors[3],colors[1]);
    cloud(321,704,1.45,colors[2],colors[3],colors[1]);
    cloud(1069,686,1.7,colors[2],colors[3],colors[1]);
    cloud(24,687,1.92,colors[1],colors[3],colors[0]);
    if(!grain) {
      grain=document.createElement('canvas');grain.width=1280;grain.height=720;
      let g=grain.getContext('2d'), texture=g.createImageData(1280,720), a=texture.data;
      for(let i=0;i<a.length;i+=4) {a[i]=a[i+1]=a[i+2]=rnd()>.5?255:0;a[i+3]=rnd()*12}
      g.putImageData(texture,0,0);
    }
    c=main;skyKey=key;
    return backdrop;
  }
  const stars=[[74,89,14],[202,331,24],[308,216,13],[398,79,21],[601,47,10],[908,145,15],[1110,94,26],[1209,211,9],[1008,370,23],[1142,418,11],[956,513,12],[815,626,16],[696,660,11],[389,576,17],[141,472,10],[261,405,7],[83,241,8],[1035,571,9],[1231,392,20],[299,535,12],[982,75,6],[231,134,10]];
  function starfield(f,s) {
    for(let i=0;i<stars.length*s.stars && i<stars.length*3;i++) {
      let [x,y,r]=stars[i%stars.length];
      if(i>=stars.length){x=(x+i*318)%1280;y=(y+i*103)%652;r*=.6}
      const t=sin(f*tau/75+i*921);
      halo(x,y,r*2.6,'#ffd673',.27+t*.1);
      sparkle(x,y,r*(1+t*.23),i%4?'#ffe5a0':'#fff7e7',sin(i)*.14);
    }
  }

  const moonD='M698 89 C684 76 690 61 708 64 C867 87 968 244 925 403 C890 539 751 637 587 608 C466 588 384 496 368 411 C364 390 380 387 393 402 C490 510 663 478 729 358 C780 266 767 159 698 89 Z';
  function moon(light,glow) {
    halo(710,330,430,'#ffc75c',.16+.42*light*glow);
    c.save();
    c.shadowColor='#ffb445';c.shadowBlur=12+light*glow*47;
    path(moonD,linear(552,607,818,125,'#ed8835','#ffc94f','#ffe589','#fff1b4'),'#ffdd86',7);
    c.restore();
    c.save(); c.clip(paths.get(moonD));
    path('M359 406 C456 565 714 673 875 418 C944 300 889 123 712 62 L992 64 L985 647 L302 641Z','#ee8c292f');
    path('M372 406 C511 514 664 496 741 370 C808 257 775 152 701 79 C747 150 790 195 763 328 L609 502 L379 445Z','#fff7ba88');
    for(const [x,y,r] of [[843,431,24],[874,390,10],[777,520,18],[794,166,12],[815,188,7],[692,549,28],[650,573,10],[790,486,6],[870,252,17],[758,117,6],[562,551,15]]) {
      oval(x,y+3,r,r*.94,'#fffec353');
      oval(x,y,r,r*.94,'#df822738');
      oval(x+3,y+3,r*.82,r*.73,'#ffe39533');
    }
    for(let i=0;i<27;i++) {
      const x=617+sin(i*593)*296,y=340+cos(i*1702)*246;
      sparkle(x,y,2+i%7,'#fffbd2');
    }
    c.fillStyle='#fff7bd'; c.globalAlpha*=Math.min(.42,light*glow*.31);c.fillRect(330,59,620,610);
    c.restore();
    path(moonD,null,'#fff6b2',5);
    // Closed eyes and a tiny smile on the lit side.
    at(826,314,.24,1,1,()=>{
      oval(-53,20,27,15,'#ffa0649e');oval(48,20,24,14,'#ffa0649e');
      path('M-58 -6 Q-45 14 -28 -6 M14 -6 Q28 14 41 -6',null,'#754225',6.6);
      path('M-20 17 Q-10 31 2 16',null,'#754225',5);
      for(let x of [-64,-53,-42,36,47,58]) oval(x,20,2,5,'#ffdd96',null,1,.3);
    });
    sparkle(839,231,13,'#ffffe8');sparkle(746,500,12,'#fffde0');
  }

  const ink='#51293a', accent='#8b4130', cream='#ffdfaa';
  function ear(x,y) {
    oval(x,y,50,51,radial(x-14,y-17,70,'#ffc77c','#d97b42','#ab502e'),ink,7);
    oval(x,y+3,30,31,'#964531',accent,3);
    oval(x-1,y+8,25,24,'#f78f70');
    pathEarLight(x,y);
  }
  function pathEarLight(x,y) {
    at(x,y,0,1,1,()=>path('M-37 -14 Q-25 -42 3 -40',null,'#ffe6a7',6));
  }
  function head(hug,f,yawn=0,nap=0,talk) {
    const open=(1-smooth(.25,.86,hug))*(1-Math.max(0,1-Math.abs(f-17)/3))*(1-smooth(0,.63,yawn))*(1-nap);
    ear(-105,-95);ear(100,-91);
    const shape='M-146 0 C-142 -58 -99 -115 -37 -119 Q-31 -131 -15 -134 Q-18 -126 -14 -122 Q2 -140 21 -133 Q12 -128 13 -121 C89 -120 143 -68 145 -5 Q161 13 153 29 Q164 39 148 53 Q150 65 129 71 C85 125 -59 138 -125 79 Q-151 69 -149 53 Q-169 45 -154 27 Q-167 15 -146 0Z';
    path(shape,radial(-28,-67,201,'#ffce83','#ee9b55','#ca653b'),ink,7);
    c.save();c.clip(paths.get(shape));
    path('M-175 35 Q-110 114 3 101 Q133 94 161 4 L163 154 L-161 154Z','#9c493840');
    path('M-120 -57 Q-78 -109 -32 -111 M26 -114 Q115 -104 137 -30 L152 3',null,'#ffe398b0',8);
    c.restore();
    // Little tufts on his cheeks and crown.
    path('M-37 -88 l-8 9 M-29 -85 l-5 7 M-98 0 l-7 7 M115 -12 l7 7 M-89 55 l-8 4',null,'#a359395f',4);
    path('M-65 -37 q9 -9 19 -4 M61 -41 q14 -6 23 4',null,accent,5);
    for(const x of [-80,96]) {
      halo(x,32,40,'#ff6f70',.82);
      oval(x,30,27,14,'#fa8272a3');
      for(let j=-1;j<2;j++) oval(x+10*j,30,2.5,6,'#ffb581',null,1,.33);
    }
    oval(11,42+3*yawn,68,51+8*yawn,radial(4,14,89,'#fff1cb',cream,'#ffbd7f'));
    for(const x of [-55,70]) {
      if(open>.17) {
        oval(x,4,10,15*open,'#351e2a');oval(x-2,0,3.6,4*open,'white');
      } else if(yawn>.26) at(x,4,0,x<0?1:-1,1,()=>path('M-15 -6 L14 3 L-14 12',null,'#431e25',7));
      else at(x,5,0,1,1,()=>path('M-19 -3 Q-2 18 18 -4',null,'#431e25',8));
    }
    path('M-17 16 Q-18 4 9 5 Q37 4 36 17 C33 28 20 36 10 36 Q-5 35 -17 16Z','#47212a');
    oval(-2,13,7,3.7,'#af7670',null,1,-.12);
    if(talk&&talk[0]!=='rest'){
      // Keep the muzzle connected to the nose. M, B and P press the lips
      // together, distinct from the curved smile in a pause.
      if(talk[0]==='closed')path('M10 33V46M-12 48Q0 50 10 46Q21 50 32 48',null,'#4f252a',5);
      else{
        if(talk[0]!=='round')path('M10 33V46',null,'#4f252a',5);
        LipArt.paint(c,10,47,60,talk);
      }
    }else if(yawn>.03) {
      const h=3+24*yawn, w=14+9*yawn;
      oval(10,37+h,w,h,'#642734',ink,4);
      c.save(); c.clip();
      oval(11,37+h*2-4,w*.94,h*.39,'#fa8795');
      c.restore();
    } else path('M10 33 L10 43 M-11 48 Q0 55 10 43 Q24 56 34 44',null,'#4f252a',5);
  }
  function foot(x,y,a,scale) {
    at(x,y,a,scale,scale,()=>{
      oval(0,0,57,68,linear(-38,-41,27,54,'#faba6f','#cd703b','#aa4a34'),ink,7);
      oval(-2,1,44,54,'#ffcb86');
      oval(0,16,24,21,'#b36443');
      for(const [i,j] of [[-23,-12],[-4,-25],[18,-18]]) oval(i,j,9,12,'#b36443',null,1,i*.023);
      path('M-43 -23 Q-35 -49 -14 -56',null,'#ffe09a',5);
    });
  }
  function bear(hug,f,p) {
    const {mouth:yawn,paw,sleep:nap}=p, age=f;
    const breath=sin(f*tau/75)*(1-nap)+sin(age*tau/50)*nap;
    // Small drifting sleep marks use scene time so scrubbing is deterministic.
    for(let i=0;i<3 && nap>0;i++){
      const t=((age+36-i*12)%36)/36;
      c.save();c.globalAlpha=nap*smooth(0,.14,t)*(1-smooth(.72,1,t));
      const size=7+10*t;
      at(403-104*t+6*sin(6*t),228-122*t,-.22+sin(t*5)*.12,size,size,()=>{
        const z='M-.77 -.8 H.77 L-.77 .8 H.77';
        path(z,null,'#63568c',.63);path(z,null,'#fff2cf',.38);
      });
      c.restore();
    }
    const body='M-96 -72 Q-115 -30 -112 14 C-136 126 82 142 108 46 Q119 1 90 -85 C39 -126 -63 -122 -96 -72Z';
    at(520,443,-.12+hug*.13,1,1+breath*(.015+nap*.028)+yawn*.05,()=>{
      oval(-95,31,44,41,'#be6134',ink,7);
      path(body,linear(-46,-80,4,94,'#ad5331','#e28a44','#bf5c31'),ink,7);
      oval(9,15,79,81,linear(0,-49,4,84,'#ffbb73',cream,'#f8ac67'));
    });
    at(542+hug*18-9*yawn+9*nap,266+hug*12+breath*(3+nap*4)-17*yawn+10*nap,
      -.14+hug*.44-.22*yawn+.09*nap+p.tilt*PI/180,1.05,1.03+.032*yawn,()=>head(hug,f,yawn,nap,p.talk));
    foot(451,523,-.61+.11*hug+.05*breath,1.02);
    foot(594,544,.29-.08*hug-.06*breath,.89);
    // Forelegs rotate at the shoulders. The right paw sweeps over the crescent.
    at(435+39*paw,383-8*paw,(.88*(1-hug)-.41*hug)*(1-paw)-2.15*paw,1,1,()=>{
      path('M-20 -16 C-54 -2 -62 47 -35 68 C-9 92 34 74 43 40 C52 16 32 -11 14 -6',linear(-27,-8,14,78,'#e38242','#eb9d54','#bb5b35'),ink,7);
      path('M-30 50 l-5 8 M-19 58 l-5 9',null,accent,4);
      path('M-40 16 q-6 12 -2 23',null,'#ffc171',5);
    });
    at(621,399,.99*(1-hug)-.18*hug,1,1,()=>{
      path('M-16 47 C34 84 112 62 124 16 C135 -25 90 -53 60 -32 Q31 -9 3 -14',linear(64,-34,62,66,'#ffe197','#eb9752','#cd6937'),ink,7);
      path('M71 -32 Q121 -49 122 4',null,'#ffe5a7',6);
      path('M102 -6 l14 -6 M106 9 l14 -4',null,accent,4);
      path('M-8 9 l-6 6 M4 12 l-5 7',null,'#a94d3266',4);
    });
    heart(538,446,26+hug*12+sin(f*.47)*2,-.09,'pink');
  }
  function fireworks(age,s) {
    if(age<0 || age>=50 || !s.hearts) return;
    const rnd=random(352);
    const t=age/50, ease=1-(1-t)**4,fade=1-smooth(.6,1,t);
    const x=538,y=446;
    halo(x,y,172*(.6+ease),'#ff998c',.38*fade*(1-t));
    for(let i=0;i<58;i++) {
      const theta=i*2.4;
      const scale=(.7+rnd()*.65)*s.burstSize;
      const d=(100+rnd()*450)*ease*scale;
      const X=x+cos(theta)*d*1.2,Y=y+sin(theta)*d*.87-t*220;
      if(X>388&&X<906&&Y>150&&Y<590&&d>78)continue;
      c.save();c.globalAlpha=fade;
      if(i%3===0) at(X,Y,theta,1,1,()=>path('M-17 0 L7 0',null,'#ffeaa5',4));
      else sparkle(X,Y,(5+10*rnd())*scale,'#fff7af',t);
      c.restore();
    }
    const spots=[[319,319],[1011,284],[427,102],[950,85],[650,108],[344,498],[949,484],[1097,392],[241,171],[703,645],[495,653],[549,57],[190,468],[1089,163]];
    for(let i=0;i<s.hearts;i++) {
      const [X,Y]=spots[i%spots.length], r=(i<2?35:i<7?25:12+rnd()*8)*s.burstSize;
      const k=i<spots.length?1:1.18+rnd()*.35;
      const a=smooth(-.04,.23,t), u=Math.min(1,a*1.15);
      const theta=(rnd()-.5)*1.45;
      c.save();c.globalAlpha=fade;
      const color=s.hue==='rainbow'?Object.keys(palettes)[i%5]:s.hue;
      heart(x+(X-x)*u*k+sin(theta*7+t*8)*t*50,y+(Y-y)*u*k-165*t*t+20*t,
        Math.max(.5,r*(.12+.9*a)*fade),theta+t*.24,color,i<8);
      c.restore();
    }
  }
  function paint(ctx,p,f) {
    c=ctx;
    const [ox,oy]=Template.parts[p.source].origin;
    c.save();c.translate(-ox,-oy);c.lineCap='round';c.lineJoin='round';
    const bob=sin(f*tau/75)*7;
    const painters={
      sky(){c.drawImage(sky({sky:p.theme,stars:p.stars}),0,0);starfield(f,p);if(grain)c.drawImage(grain,0,0)},
      moon(){
        const enter=smooth(-1,23,p.age),scale=.62+.38*enter;
        c.globalAlpha*=.17+.83*enter;
        at(ox+(1-enter)*200,oy+bob+(1-enter)*72,.2*(1-enter),scale,scale,()=>{
          c.translate(-ox,-oy);moon(p.glow,1);
        });
      },
      bear(){
        c.translate(-132*(1-p.hug),bob+12*(1-p.hug));
        bear(p.hug,f,p);
      },
      burst(){
        c.translate(0,bob);
        fireworks(p.age,{hearts:Math.round(p.count),burstSize:p.spread,hue:p.palette});
      }
    };
    painters[p.source]();c.restore();
  }
  return {paint,resetSky};
})();
