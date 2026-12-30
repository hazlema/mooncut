import assert from 'node:assert/strict';
import test from 'node:test';
import Stage from '../src/stage-projection.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const apply=([a,b,c,d,e,f],x,y)=>[a*x+c*y+e,b*x+d*y+f];

test('isometric stage has three equally foreshortened axes and reversible depth order',()=>{
  for(const angle of [-45,45]){
    const cam=Stage.camera(1280,1024,angle,Stage.iso,460);
    const [x,y]=cam.point(0,0);
    const length=p=>Math.hypot(p[0]-x,p[1]-y);
    close(length(cam.point(100,0)),length(cam.point(0,100)));
    close(length(cam.point(100,0)),length(cam.point(0,0,100)));
    assert.equal(cam.place(800,520).order>cam.place(300,520).order,angle>0);
    assert.ok(cam.place(500,600).order>cam.place(500,520).order);
  }
});

test('wall, floor and upright feet meet at the seam across camera settings',()=>{
  for(const angle of [-65,-45,0,45,65])for(const pitch of [10,Stage.iso,65])for(const fold of [80,460,680]){
    const cam=Stage.camera(1280,1024,angle,pitch,fold);
    for(const x of [0,430,1280]){
      const wall=apply(cam.wall,x,fold),floor=apply(cam.floor,x,0);
      close(wall[0],floor[0]);close(wall[1],floor[1]);
      for(const y of [0,fold,fold+20,720]){
        const p=cam.place(x,y);
        const expected=y<fold?apply(cam.wall,x,y):apply(cam.floor,x,Stage.depth*(y-fold)/(720-fold));
        close(p.left,expected[0]);close(p.top,expected[1]);
        assert.ok(p.left>=0&&p.left<=1280&&p.top>=0&&p.top<=1024);
      }
    }
  }
});
