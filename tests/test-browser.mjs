// Optional layout regression. Use the local build and never send a paid request.
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';
import {fileURLToPath} from 'node:url';

const browser=await chromium.launch();
try{
  await checkTimeline(await browser.newPage(),fileURLToPath(new URL('../MoonCut.html',import.meta.url)));
  console.log('Timeline layout, history, preview, additions, locks, draw order, segment edits, playback, rigs and live timing passed.');
}finally{await browser.close()}

async function checkTimeline(page,html){
  const url='http://127.0.0.1:4318/';
  await page.route(url,route=>route.fulfill({path:html,contentType:'text/html'}));
  await page.route(url+'config',route=>route.fulfill({json:{model:'Codex'}}));
  await page.route(url+'direct',route=>route.abort());
  const openDemo=async()=>{
    await page.goto(url);
    await page.waitForFunction(()=>document.querySelector('#engine span').textContent==='Codex');
    await page.locator('#advanced').click();
    await page.locator('#newProject').click();
    await page.locator('#menu').getByText('Bear & Moon demo').click();
  };
  const paste=async edit=>{
    const box=page.locator('#chat textarea');
    await box.fill(JSON.stringify({edits:[edit]}));
    await box.press('Enter');
  };
  for(const [width,height,zoom] of [[1440,900,1],[1440,900,3],[1280,640,3]]){
    await page.setViewportSize({width,height});
    await openDemo();
    const before=await page.evaluate(zoom=>{
      setZoom(zoom);
      const scroll=$('#scroll');
      scroll.scrollTop=24;
      const ruler=$('#ruler').getBoundingClientRect();
      return {layers:scene.layers,frame,left:ruler.left,width:ruler.width,top:scroll.scrollTop,
        row:$('#rows .row').getBoundingClientRect().height,moon:$('[data-id="moon"]').getBoundingClientRect().top};
    },zoom);
    const check=n=>page.evaluate(({before,n})=>{
      const near=(a,b,what)=>{
        if(Math.abs(a-b)>.5)throw Error(what+' at '+n+' layers: '+a+' expected '+b);
      };
      const rect=el=>el.getBoundingClientRect();
      const ruler=rect($('#ruler')),x=f=>ruler.left+f*ruler.width/scene.length;
      if(scene.layers.length!==n || !same(scene.layers.slice(0,5),before.layers))throw Error('Unexpected scene edit');
      near(ruler.left,before.left,'Horizontal scroll');
      near(ruler.width,before.width,'Scale');
      near(frame,before.frame,'Playhead');
      near(rect($('#cursor')).left+1,x(frame),'Cursor position');
      const shift=before.top?0:(n-5)*before.row;
      near(rect($('[data-id="moon"]')).top,before.moon+shift,'Vertical position');
      for(const layer of scene.layers){
        const row=$('[data-id="'+layer.id+'"]'),clip=rect(row.querySelector('.clip'));
        near(rect(row).height,before.row,'Row height');
        near(clip.left,x(Scene.start(scene,layer)),layer.id+' start');
        near(clip.right,x(Scene.finish(scene,layer)+1),layer.id+' end');
        const keys=[...new Set(Object.values(layer.keys).flat().map(([f])=>f))].sort((a,b)=>a-b);
        const markers=row.querySelectorAll('.key');
        near(markers.length,keys.length,'Marker count');
        markers.forEach((el,i)=>near(rect(el).left+rect(el).width/2,x(keys[i]),layer.id+' key '+keys[i]));
      }
    },{before,n});
    await check(5);
    await paste({id:'dot',add:'circle',set:{to:40},keys:{x:[[0,40],[40,500]]}});
    await check(6);
    await paste({id:'end',add:'text',set:{from:149,to:149}});
    await check(7);
    for(const [button,n] of [['undo',6],['undo',5],['redo',6],['redo',7]]){
      await page.locator('#'+button).click();
      await check(n);
    }
    await page.locator('#undo').click();
    await page.getByRole('button',{name:'Show frame 20'}).click();
    await page.evaluate(()=>{
      const x=$('#cursor').getBoundingClientRect().x;
      if(frame!==20 || x<$('#frames').getBoundingClientRect().right || x>$('#scroll').clientWidth)
        throw Error('Requested preview is not visible');
    });
  }
  // Exercise the actual model path with a local response.
  await openDemo();
  const send=async(text,edits)=>{
    await page.route(url+'direct',route=>route.fulfill({json:{edits}}),{times:1});
    const box=page.locator('#chat textarea');
    await box.fill(text);
    await box.press('Enter');
    await page.waitForFunction(()=>!busy);
  };
  await send('Make the Moon blue',[{id:'moon',set:{color:'#408aff'}}]);
  const original=await page.evaluate(()=>scene);
  const ship={id:'ship',add:'path',set:{name:'Ship',d:'M-36 -9 L36 0 L-36 9 L-24 0 Z'}};
  const keys={x:[[0,-40],[149,1320]],y:[[0,220],[75,60],[149,220]]};
  for(const [text,edits] of [
    ['in a new layer add a spaceship flying across the background',[ship,{id:'ship',keys,order:{above:'sky'}}]],
    ['add a layer called ship, add a small spaceship flying across the background in an arch',
      [{...ship,keys},...['moon','bear','burst'].map(id=>({id,order:'front'}))]]
  ]){
    await page.evaluate(()=>selectLayer('moon'));
    await send(text,edits);
    await page.evaluate(original=>{
      const ids=scene.layers.filter(l=>l.type!=='audio').map(l=>l.id);
      if(ids.join(',')!=='sky,ship,moon,bear,burst'||focusLayer!=='ship'||frame!==90)
        throw Error('Layer placement failed. '+$('#messages .agent:last-child p').textContent);
      if(!original.layers.every(l=>same(l,Scene.get(scene,l.id)))||Scene.get(scene,'moon').color!=='#408aff')
        throw Error('Existing layers changed');
      if(Scene.pose(scene,Scene.get(scene,'ship'),75).y!==60)throw Error('Missing animation');
    },original);
    await page.locator('#undo').click();
    if(!await page.evaluate(original=>same(scene,original),original))throw Error('Undo failed');
  }
  // Mentions guide the director. Coordinated edits to unlocked layers are allowed.
  const arrange=[ship,{id:'bear',set:{hidden:true}}];
  const direction='Add a shape over the background and hide the foreground character';
  await send(direction,arrange);
  if(!await page.evaluate(()=>Scene.get(scene,'ship')&&Scene.get(scene,'bear').hidden))
    throw Error('The director could not coordinate unlocked layers');
  await page.locator('#undo').click();
  if(!await page.evaluate(original=>same(scene,original),original))throw Error('Undo failed');
  await page.locator('[data-lock="bear"]').click();
  const protectedScene=await page.evaluate(()=>scene);
  await send(direction,arrange);
  if(!await page.evaluate(before=>same(scene,before)&&promptBox.value.length>0,protectedScene))
    throw Error('Locked-layer edit was not rejected atomically');

  await openDemo();
  await checkStack(page,paste,send);

  await page.setViewportSize({width:1440,height:900});
  await openDemo();
  await checkSegments(page,paste,send);
  await openDemo();
  await checkRig(page,html,paste,send);
  await page.goto(url);
  await page.locator('#advanced').click();
  await checkStar(page,html,send);
}

async function checkStack(page,paste,send){
  const dragFrom=async (selector,dx,dy)=>{
    const b=await page.locator(selector).boundingBox();
    const x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:6});
    await page.mouse.up();
  };
  await paste({id:'red',add:'rectangle',set:{name:'Ruby',color:'#ff0000'},keys:{x:[[90,640],[135,800]]}});
  await paste({id:'green',add:'circle',set:{color:'#00ff00'}});
  const before=await page.evaluate(()=>{
    setZoom(3);
    return {left:$('#scroll').scrollLeft,height:$('#rows .row').getBoundingClientRect().height};
  });
  const front=async id=>page.evaluate(({id,before})=>{
    const [r,g]=canvas.getContext('2d').getImageData(640,360,1,1).data;
    const top=$('#rows .row').dataset.id;
    if(top!==id||r!==(id==='red'?255:0)||g!==(id==='green'?255:0))throw Error('Expected '+id+', got '+top+' with pixel '+[r,g]+' at frame '+frame);
    if(frame!==90||$('#scroll').scrollLeft!==before.left)throw Error('Reordering moved the playhead or ruler');
  },{id,before});
  const grip=page.locator('[data-grip="red"]');
  await front('green');
  await dragFrom('[data-grip="red"]',10,-before.height);
  await front('red');
  await page.locator('#undo').click();await front('green');
  await page.locator('#redo').click();await front('red');
  await page.locator('[data-lock="red"]').click();
  const locked=await page.evaluate(()=>scene);
  if(!await grip.isDisabled()||!locked.layers.at(-1).locked)throw Error('Grip still enabled');
  await dragFrom('#preview',45,12);
  await dragFrom('[data-id="red"] [data-key="90"]',74,0);
  await page.locator('[data-edit="red"]').click();
  if(await page.locator('dialog').isVisible())throw Error('Locked inspector opened');
  await paste({id:'red',remove:true});
  await send('Change Ruby to blue',[{id:'red',set:{color:'#0000ff'}}]);
  await page.evaluate(locked=>{
    const layer=snapshot('').scene.layers.find(l=>l.id==='red');
    if(!same(scene,locked)||!layer.locked||layer.available.length||!$('#messages .agent:last-child p').textContent.includes('locked'))
      throw Error('Lock did not protect the layer');
  },locked);
  await page.locator('[data-lock="red"]').click();
  await page.locator('#time').click();
  await page.locator('dialog input').fill('90');await page.locator('dialog input').press('Enter');
  await grip.press('ArrowDown');await front('green');
  await grip.click();await page.locator('#menu').getByText('Move to top').click();await front('red');
}

async function checkSegments(page,paste,send){
  const point=async f=>{
    const r=await page.locator('#ruler').boundingBox();
    const b=await page.locator('[data-id="tile"] .track').boundingBox();
    return [r.x+f*r.width/150,b.y+b.height/2];
  };
  const click=async f=>page.mouse.click(...await point(f));
  const slide=async (from,to,cancel=false)=>{
    await page.mouse.move(...await point(from));
    await page.mouse.down();
    await page.mouse.move(...await point(to),{steps:5});
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  const check=async (starts,keys)=>page.evaluate(({starts,keys})=>{
    const row=$('[data-id="tile"]'),r=$('#ruler').getBoundingClientRect();
    const pieces=Scene.segments(scene,Scene.get(scene,'tile'));
    const clips=[...row.querySelectorAll('.clip')],marks=[...row.querySelectorAll('.key')];
    if(!same(pieces.map(p=>p.from),starts)||clips.length!==pieces.length||
      !same(marks.map(k=>Number(k.dataset.key)),keys))throw Error('Segment or marker mismatch '+JSON.stringify(pieces));
    const at=(x,f)=>{if(Math.abs(x-r.left-r.width*f/duration)>.5)throw Error('Misaligned at '+f)};
    clips.forEach((clip,i)=>{
      const b=clip.getBoundingClientRect();
      at(b.left,pieces[i].from);at(b.right,pieces[i].to+1);
    });
    marks.forEach((mark,i)=>{
      const b=mark.getBoundingClientRect();at(b.left+b.width/2,keys[i]);
    });
    at($('#cursor').getBoundingClientRect().left+1,frame);
  },{starts,keys});
  await paste({id:'tile',add:'rectangle',set:{name:'Tile',from:30,to:129,color:'#ff0000'},
    keys:{rotation:[[30,0],[64,90],[90,100],[129,180]]}});
  await click(55);await page.locator('#cutSegment').click();
  await click(78);await page.keyboard.press('s');
  await check([30,55,78],[30,64,90,129]);
  await click(69);await page.locator('#deleteSegment').click();
  await check([30,78],[30,90,129]);
  await page.evaluate(()=>{
    if(frame!==69||!$('#deleteSegment').disabled||Art.hit(scene,frame,assets,640,360)?.id==='tile'||
      canvas.getContext('2d').getImageData(640,360,1,1).data[0]===255)throw Error('Deleted segment still drawn or interactive');
    seek(108);setZoom(3);
  });
  await slide(108,98,true);
  await check([30,78],[30,90,129]);
  await slide(108,98);
  await check([30,68],[30,80,119]);
  await page.evaluate(()=>{
    const snap=snapshot('');
    if(frame!==98||snap.selected!=='tile'||snap.selectedSegment.source!==78||
      snap.selectedSegment.from!==68||$('#segmentRange').textContent!=='68–119')throw Error('Lost selection');
  });
  await page.locator('#undo').click();await check([30,78],[30,90,129]);
  await page.locator('#redo').click();await check([30,68],[30,80,119]);
  await page.keyboard.press('Alt+ArrowRight');await check([30,69],[30,81,120]);
  await page.evaluate(()=>{seek(90);setZoom(3)});
  await slide(81,84);await check([30,69],[30,84,120]);
  if(!await page.evaluate(()=>Scene.get(scene,'tile').keys.rotation[2][0]===93))throw Error('Retimed the wrong source key');
  await page.locator('#undo').click();await check([30,69],[30,81,120]);
  await page.locator('[data-lock="tile"]').click();
  if(!await page.locator('#cutSegment').isDisabled()||!await page.locator('#deleteLayer').isDisabled())
    throw Error('Locked tools enabled');
  await slide(106,100);await page.keyboard.press('Delete');await check([30,69],[30,81,120]);
  await page.locator('[data-lock="tile"]').click();
  await send('Cut the Tile at frame 97',[{id:'tile',segment:{action:'cut',frame:97}}]);
  await check([30,69,97],[30,81,120]);
  await send('Change the Tile to green',[{id:'tile',set:{color:'#00ff00'}}]);
  await page.evaluate(()=>{
    const [r,g]=canvas.getContext('2d').getImageData(640,360,1,1).data;
    if(r!==0||g!==255)throw Error('Agent edit did not paint the moved segment');
  });
  const before=await page.evaluate(()=>({scene,frame}));
  const waiting=page.waitForEvent('download');
  await page.locator('#export').click();
  await page.locator('#menu').getByText('Project Export').click();
  const file=await (await waiting).path();
  await page.reload();
  await page.locator('#advanced').click();
  await page.locator('#load').setInputFiles(file);
  await page.waitForFunction(()=>!!Scene.get(scene,'tile'));
  if(!await page.evaluate(b=>same(b.scene,scene)&&b.frame===frame,before))throw Error('Project save or reopen lost edits');
  await check([30,69,97],[30,81,120]);
  for(const f of [100,88,40]){await click(f);await page.keyboard.press('Delete')}
  await check([],[]);
  await page.locator('#restoreSegment').click();await check([30],[30,64,90,129]);
  await page.locator('#deleteLayer').click();
  if(await page.locator('[data-id="tile"]').count())throw Error('Delete layer left a row');
  await page.locator('#undo').click();await check([30],[30,64,90,129]);

  // Capture the exact Web Audio scheduling parameters without playing a sound.
  await page.evaluate(()=>{
    const cut=(action,frame,to)=>({id:'sound',segment:{action,frame,to}});
    commit(Scene.apply(scene,[cut('cut',88),cut('move',90,100)]),80);
    const starts=[];
    context={currentTime:0,createGain:()=>({gain:{},connect(){}}),
      createBufferSource:()=>({connect(){},stop(){},start(...args){starts.push(args.map(n=>Math.round(n*fps)))}})};
    sparkleBuffer={duration:1.54};
    playing=true;syncSound();draw(104);syncSound();pause();
    if(!same(starts,[[0,2,8],[20,10,37],[0,14,33]]))throw Error('Incorrect audio scheduling '+JSON.stringify(starts));
  });
}

async function checkRig(page,html,paste,send){
  const studio=async name=>{
    await page.locator('#studio').click();
    await page.locator('#menu').getByText(name).click();
  };
  await studio('Group layers');
  await page.locator('#folderName').fill('Pals');
  for(const id of ['moon','bear'])await page.locator('#folderList [value="'+id+'"]').check();
  await page.locator('dialog .accent').click();
  const folder=await page.evaluate(()=>focusLayer);
  if(!await page.evaluate(()=>Scene.get(scene,'bear').parent===focusLayer&&Scene.get(scene,'moon').parent===focusLayer))
    throw Error('Could not group selected layers');
  const fold=page.locator('[data-fold="'+folder+'"]');
  await fold.click();
  if(await page.locator('[data-edit="bear"]').count())throw Error('Fold failed');
  await fold.click();
  const grip=await page.locator('[data-grip="burst"]').boundingBox();
  const drop=await fold.boundingBox();
  await page.mouse.move(grip.x+8,grip.y+10);await page.mouse.down();
  await page.mouse.move(drop.x+6,drop.y+drop.height/2,{steps:6});await page.mouse.up();
  if(!await page.evaluate(id=>Scene.get(scene,'burst').parent===id,folder))throw Error('Drag into group failed');
  const childGrip=await page.locator('[data-grip="burst"]').boundingBox();
  await page.mouse.move(childGrip.x+8,childGrip.y+10);await page.mouse.down();
  const outer=await fold.boundingBox();
  await page.mouse.move(outer.x+6,outer.y+outer.height/2-16,{steps:6});await page.mouse.up();
  if(await page.evaluate(()=>!!Scene.get(scene,'burst').parent))throw Error('Move out failed');
  await page.locator('[data-lock="'+folder+'"]').click();
  if(!await page.locator('[data-grip="moon"]').isDisabled())throw Error('Folder lock not inherited');
  await page.locator('[data-lock="'+folder+'"]').click();

  const groupAction=async label=>{
    await page.locator('[data-grip="'+folder+'"]').click();
    await page.locator('#menu').getByText(label,{exact:true}).click();
  };
  await page.locator('[data-lock="moon"]').click();
  const locked=await page.evaluate(()=>({scene,undo:undoStack.length}));
  await groupAction('Delete group');
  if(!await page.evaluate(({scene:before,undo})=>same(scene,before)&&undoStack.length===undo,locked))
    throw Error('A locked child must protect the whole group');
  await page.locator('[data-lock="moon"]').click();
  await groupAction('Ungroup');
  if(!await page.evaluate(id=>!Scene.get(scene,id)&&['moon','bear'].every(key=>Scene.get(scene,key).parent==null),folder))
    throw Error('Ungroup must keep both drawings');
  await page.locator('#undo').click();
  await groupAction('Delete group');
  if(!await page.evaluate(id=>[id,'moon','bear'].every(key=>!Scene.get(scene,key))&&
    ['burst','sound'].every(key=>Scene.get(scene,key).follow===null),folder))
    throw Error('Group deletion should remove the contents and release external cues');

  await page.locator('#newProject').click();
  await page.locator('#menu').getByText('Blank video').click();
  // The orb passes on frame 40. Insert Bear in time for both wave timings.
  await page.evaluate(()=>seek(32));
  const importFromPlus=async(button,label,file)=>{
    await page.locator(button).click();
    const picker=page.waitForEvent('filechooser');
    await page.locator('#menu').getByText(label,{exact:true}).click();
    await (await picker).setFiles(file);
    await page.locator('#placementWarning [value=continue]').click();
  };
  await importFromPlus('#attach','Import SVG rig…',html.replace(/MoonCut\.html$/,'Examples/Bear.svg'));
  await page.waitForFunction(()=>scene.layers.some(l=>l.baseType==='Humanoid'),null,{timeout:5000});
  const hand=await page.evaluate(()=>{
    const bear=Scene.get(scene,focusLayer);
    if(frame!==32||Scene.start(scene,bear)!==32||Scene.finish(scene,bear)!==61)
      throw Error('The imported actor should start at the playhead for 30 frames');
    const hand=scene.layers.find(l=>l.role==='Right hand');
    if(Scene.get(scene,hand.parent).role!=='Right arm'||hand.limits[0]!==-45||!hand.crop)
      throw Error('SVG semantics lost');
    return hand.id;
  });
  await studio('Rig & pivots');
  await page.locator('#svgParts button').filter({hasText:'Right hand'}).click();
  await page.locator('#rig-actions').fill('Point, wave');
  await page.locator('[data-tool="joint"]').click();
  await page.locator('#rigCanvas').click({position:{x:266,y:267}});
  await page.locator('#testAngle').press('ArrowRight');
  await page.locator('dialog .accent').click();
  await page.evaluate(hand=>{
    const l=Scene.get(scene,hand);
    if(l.actions!=='Point, wave'||!l.pivot.every(Number.isInteger)||l.rotation!==0)throw Error('Rig edits did not persist correctly');
  },hand);
  await page.locator('#undo').click();
  await paste({id:'orb',add:'circle',set:{name:'Orb',from:0,to:80},keys:{x:[[0,0],[80,1280]]}});
  const before=await page.evaluate(()=>snapshot('Give the bear a wave after the orb passes'));
  const bear=before.scene.layers.find(l=>l.baseType==='Humanoid');
  if(!bear.world||!before.scene.layers.find(l=>l.id===hand).parent||before.scene.layers.some(l=>'asset' in l))
    throw Error('Missing rig context or raw media in snapshot');
  await send('Make the bear wave after the orb passes',[{id:hand,reaction:{source:'orb',target:bear.id,event:'pass',delay:4,keys:{rotation:[[0,0],[6,40],[12,0]]}}}]);
  if(!await page.evaluate(hand=>Rig.start(scene,Scene.get(scene,hand).reaction)===44&&Scene.pose(scene,Scene.get(scene,hand),50).rotation===40,hand))
    throw Error('Agent-linked wave failed');
  await page.locator('#partTracks').click();
  await page.locator('[data-reaction="'+hand+'"]').click();
  await page.locator('#rxDelay').fill('9');
  await page.locator('dialog .accent').click();
  if(!await page.evaluate(hand=>Rig.start(scene,Scene.get(scene,hand).reaction)===49,hand))throw Error('Reaction delay edit failed');
  await page.locator('#sceneTracks').click();

  await page.locator('#newProject').click();await page.locator('#menu').getByText('Wave goodbye').click();
  await page.waitForFunction(()=>scene.name==='Wave goodbye',null,{timeout:5000});
  const original=await page.evaluate(()=>{
    const hand=scene.layers.find(l=>l.role==='Right hand');
    return {pose:Scene.pose(scene,hand,57),reaction:hand.reaction,start:Rig.start(scene,hand.reaction)};
  });
  const box=await page.locator('[data-clip="ship"]').boundingBox(),r=await page.locator('#ruler').boundingBox();
  await page.mouse.move(box.x+110,box.y+16);await page.mouse.down();
  await page.mouse.move(box.x+110+r.width/5,box.y+16,{steps:6});await page.mouse.up();
  const verify=async delta=>page.evaluate(({original,delta})=>{
    const l=scene.layers.find(l=>l.role==='Right hand'),p=Scene.pose(scene,l,57+delta);
    if(Rig.start(scene,l.reaction)!==original.start+delta||!same(l.reaction,original.reaction)||
      ['x','y','rotation'].some(k=>Math.abs(p[k]-original.pose[k])>.001))throw Error('Reactions lost sync');
  },{original,delta});
  await verify(30);await page.locator('#undo').click();await verify(0);
  await page.locator('#redo').click();await verify(30);
  const save=page.waitForEvent('download');await exportProject(page);
  const file=await (await save).path();
  await page.reload();await page.locator('#advanced').click();await page.locator('#load').setInputFiles(file);
  await page.waitForFunction(()=>scene.name==='Wave goodbye',null,{timeout:5000});
  await verify(30);
  if(await page.locator('#rows .row').count()!==3)throw Error('Lost collapsed state');
  const actorId=await page.evaluate(()=>scene.layers.find(l=>l.baseType==='Humanoid').id);
  const parts=await page.evaluate(id=>Rig.branch(scene,Scene.get(scene,id)).map(l=>[l.svg.part,l.lips||null]),actorId);
  await page.locator('[data-clip="'+actorId+'"]').click({position:{x:75,y:10}});
  const exporting=page.waitForEvent('download');
  await page.locator('#export').click();await page.locator('#menu').getByText('Selected rig').click();
  const exported=await exporting;
  if(!exported.suggestedFilename().endsWith('.svg'))throw Error('Expected the reusable SVG');
  const rigFile=await exported.path();
  const count=await page.evaluate(()=>scene.layers.length);
  await importFromPlus('#add','Import saved rig…',rigFile);
  await page.waitForFunction(n=>scene.layers.length>n,count,{timeout:5000});
  const point=await page.evaluate(parts=>{
    const actor=Scene.get(scene,focusLayer),nodes=Rig.branch(scene,actor);
    if(!same(parts,nodes.map(l=>[l.svg.part,l.lips||null]))||nodes.some(l=>l.reaction)||actor.baseType!=='Humanoid')
      throw Error('Incomplete or linked copy');
    const hand=nodes.find(l=>l.role==='Right hand'),p=Scene.pose(scene,hand,frame);
    const b=canvas.getBoundingClientRect();
    return {id:hand.id,x:b.x+p.x*b.width/1280,y:b.y+p.y*b.height/720};
  },parts);
  await page.mouse.move(point.x,point.y);await page.keyboard.down('Shift');await page.mouse.down();
  await page.mouse.move(point.x-15,point.y-15,{steps:4});await page.mouse.up();await page.keyboard.up('Shift');
  await page.evaluate(id=>{
    const hand=Scene.get(scene,id);
    if(!hand.keys.rotation||!Scene.get(scene,hand.parent).keys.rotation)throw Error('Missing joint poses');
  },point.id);
  await page.locator('#undo').click();await page.locator('#undo').click();
  await verify(30);
}

async function checkStar(page,html,send){
  await page.locator('#load').setInputFiles(html.replace(/MoonCut\.html$/,'Examples/Shooting-Star.mooncut'));
  await page.waitForFunction(()=>frame===17&&!!Scene.get(scene,'starFace'));
  const members=()=>page.evaluate(()=>Scene.members(scene,Scene.get(scene,'starFace')));
  async function move(dx,dy,single){
    const [x,y]=await page.evaluate(()=>{
      const r=canvas.getBoundingClientRect(),p=Scene.pose(scene,Scene.get(scene,'starFace'),frame);
      return [r.left+p.x*r.width/1280,r.top+p.y*r.height/720];
    });
    const before=await members();
    if(single)await page.keyboard.down('Alt');
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
    if(single)await page.keyboard.up('Alt');
    const after=await members();
    if(after.length!==14)throw Error('Incomplete shooting star');
    for(const axis of ['x','y']){
      const delta=after.at(-1)[axis]-before.at(-1)[axis];
      if(!delta)throw Error('Star did not move');
      for(const [i,l] of after.entries()){
        const expected=single&&l.id!=='starFace'?0:delta;
        if(l[axis]-before[i][axis]!==expected||l.keys[axis].some(([f,v],j)=>{
          const [old,base]=before[i].keys[axis][j];
          return old!==f||Math.abs(v-base-expected)>.0001;
        }))throw Error('Path failed to follow '+l.id);
      }
    }
  }
  await move(24,52,false);await move(-10,3,true);
  const placed=await members();
  const edits=placed.filter(l=>l.id.startsWith('trail')).map(l=>({id:l.id,set:{color:'#ffca38'}}));
  await send('Make the shooting star trail gold and keep its flight path',edits);
  for(const [i,l] of (await members()).entries()){
    const expected=placed[i];
    if(l.id.startsWith('trail'))expected.color='#ffca38';
    if(JSON.stringify(l)!==JSON.stringify(expected))throw Error('Lost manual placement or recolor');
  }
}
