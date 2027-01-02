// Offline SVG asset round trip. Exercise the actual drop surface and downloads.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {exportProject} from './project-export.mjs';

const url=new URL('../MoonCut.html',import.meta.url).href;
const lamp={name:'Lamp.svg',mimeType:'image/svg+xml',buffer:await readFile(new URL('../Examples/Lamp.svg',import.meta.url))};
const browser=await chromium.launch();
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  page.setDefaultTimeout(4500);
  const el=selector=>page.locator(selector);
  const drop=files=>el('#preview').drop({files});
  const button=name=>page.getByRole('button',{name,exact:true});
  const select=async name=>el('#svgParts button').filter({hasText:name}).click();
  const partKey=async name=>el('#svgParts button').filter({hasText:name}).getAttribute('data-svg-part');
  const workspace=()=>page.evaluate(()=>({scene,frame,history:undoStack.length,files:files.size}));
  const blank=async()=>{
    await el('#newProject').click();
    await el('#menu').getByText('Blank video').click();
  };
  const location=async(x,y)=>{
    const r=await el('#rigCanvas').boundingBox();
    // Lamp's non-zero viewBox is centered at (200,230).
    const scale=490/440*1.25;
    return [r.x+r.width*(.5+(x-200)*scale/1280),r.y+r.height*(.5+(y-230)*scale/720)];
  };
  const click=async(x,y)=>page.mouse.click(...await location(x,y));
  const move=async(x,y,u,v)=>{
    await page.mouse.move(...await location(x,y));await page.mouse.down();
    await page.mouse.move(...await location(u,v),{steps:8});await page.mouse.up();
  };
  const download=async fn=>{
    const saved=page.waitForEvent('download');
    await fn();
    const file=await saved;
    return {name:file.suggestedFilename(),buffer:await readFile(await file.path()),mimeType:'image/svg+xml'};
  };
  await page.goto(url);
  const before=await workspace();
  await drop(lamp);
  await el('#rigCanvas').waitFor();
  await select('Upper arm');
  const layout=async(width,height)=>{
    await page.setViewportSize({width,height});
    await page.evaluate(()=>{
      const canvas=$('#rigCanvas').getBoundingClientRect(),save=$('#saveSvgRig').getBoundingClientRect();
      if(dialog.scrollWidth>dialog.clientWidth||canvas.width<280||Math.abs(canvas.width/canvas.height-16/9)>.01||
        save.bottom>dialog.getBoundingClientRect().bottom||save.right>innerWidth)throw Error('Clipped SVG controls at '+innerWidth+' × '+innerHeight);
      const attach=$('#svgPinTarget').getBoundingClientRect();
      if(attach.height&&attach.bottom>$('dialog .foot').getBoundingClientRect().top)throw Error('Pin selector covered by footer at '+innerWidth);
    });
  };
  for(const [width,height] of [[1440,900],[1280,640],[1024,768],[390,844]]){
    await layout(width,height);
    if(process.env.MOONCUT_SHOTS)await page.screenshot({path:'/tmp/mooncut-svg-'+width+'.png'});
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await el('#svgParts button').count(),7);
  assert.equal(await el('#rig-name').inputValue(),'Upper arm');
  assert.deepEqual(await workspace(),before);
  await el('#rigParent').selectOption(await partKey('Lower arm'));
  await button('Place joint').click();await click(329,194);
  assert.ok(Math.abs(329-Number(await el('#svgPivotX').inputValue()))<2);
  assert.ok(Math.abs(194-Number(await el('#svgPivotY').inputValue()))<2);
  await el('#svgPivotX').fill('329');await el('#svgPivotY').fill('194');
  await el('#rig-joint').fill('Elbow');
  await el('#rig-role').fill('Upper support');
  await el('#rig-actions').fill('Reach & tilt');
  await el('#lowTurn').fill('-45');await el('#highTurn').fill('60');
  await el('#testAngle').press('End');
  if(process.env.MOONCUT_SHOTS)await page.screenshot({path:'/tmp/mooncut-svg-bend.png'});
  assert.equal(await el('#testValue').textContent(),'60°',await el('#issue').textContent()||await el('#highTurn').inputValue());
  await select('Shade');
  await button('Pick parent').click();await click(255,139);
  assert.equal(await el('#rigParent').inputValue(),await partKey('Upper arm'));
  await button('Place joint').click();await click(173,95);
  await button('Move').click();await click(88,228);
  assert.equal(await el('#rig-name').inputValue(),'Bulb');
  await el('#rigParent').selectOption(await partKey('Shade'));
  await move(88,228,98,245);
  await el('#svgUndo').click();await el('#svgRedo').click();
  await el('#rig-name').fill('Warm <bulb>');
  await select('Lower arm');
  assert.equal(await el('#rig-name').inputValue(),'Lower arm');
  assert.equal(await el('#rigParent option').count(),3,'Descendants must be excluded');
  await button('Place joint').click();await click(213,334);
  await el('#testAngle').press('ArrowRight');
  const saved=await download(()=>button('Save rig').click());
  assert.equal(saved.name,'Lamp-rigged.svg');
  const xml=saved.buffer.toString();
  const attrs=await page.evaluate(xml=>{
    const doc=new DOMParser().parseFromString(xml,'image/svg+xml');
    return Object.fromEntries(['svg','#upper','#shade','#bulb','#lower'].map(k=>{
      const el=doc.querySelector(k);
      return [k,Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]))];
    }));
  },xml);
  assert.equal(attrs.svg.viewBox,'-40 10 480 440');
  assert.equal(attrs.svg.width,'480');assert.equal(attrs.svg.height,'440');
  assert.equal(attrs.svg['data-mooncut-rig'],'1');
  assert.equal(attrs['#upper']['data-mooncut-parent'],attrs['#lower']['data-mooncut-id']);
  assert.equal(attrs['#upper']['data-role'],'Upper support');
  assert.equal(attrs['#upper']['data-joint'],'Elbow');
  assert.equal(attrs['#upper']['data-actions'],'Reach & tilt');
  assert.equal(attrs['#upper']['data-limits'],'-45 60');
  assert.equal(attrs['#shade']['data-mooncut-parent'],attrs['#upper']['data-mooncut-id']);
  assert.equal(attrs['#bulb']['data-mooncut-parent'],attrs['#shade']['data-mooncut-id']);
  assert.equal(attrs['#bulb']['data-mooncut-name'],'Warm <bulb>');
  const near=(actual,expected,tolerance=2)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' should be near '+expected);
  const pair=(value,x,y)=>{const xy=value.split(' ').map(Number);near(xy[0],x);near(xy[1],y)};
  assert.equal(attrs['#upper']['data-pivot'],'329 194');
  pair(attrs['#lower']['data-pivot'],213,334);
  pair(attrs['#shade']['data-pivot'],173,95);
  pair(attrs['#bulb']['data-mooncut-offset'],10,17);
  assert.match(xml,/linearGradient id="enamel"/);
  assert.doesNotMatch(xml,/Bear &|MoonCut\.html|reaction|keyframes|;base64|<script|data-mooncut-id="part/);
  assert.deepEqual(await workspace(),before,'Saving a drawing must not add it to the scene');
  await button('Cancel').click();
  assert.deepEqual(await workspace(),before);
  await page.reload();await blank();
  await page.evaluate(()=>commit(Scene.resize(scene,270)));
  await drop({...saved,name:'Renamed.svg'});
  await page.waitForFunction(()=>scene.layers.length===8);
  assert.equal(await el('dialog').isVisible(),false);
  const first=await page.evaluate(()=>({scene,actor:focusLayer,snap:snapshot('')}));
  const name=(s,text)=>s.layers.find(l=>l.name===text);
  const shade=name(first.scene,'Shade'),bulb=name(first.scene,'Warm <bulb>'),arm=name(first.scene,'Upper arm');
  assert.equal(name(first.scene,'Lamp').id,first.actor);
  assert.equal(bulb.parent,shade.id);assert.equal(shade.parent,arm.id);
  assert.equal(arm.parent,name(first.scene,'Lower arm').id);
  assert.deepEqual(arm.limits,[-45,60]);assert.equal(arm.actions,'Reach & tilt');
  assert.ok(first.scene.layers.every(l=>l.to===269&&!l.rotation&&!Object.keys(l.keys).length&&!l.reaction));
  assert.ok(first.snap.scene.layers.every(l=>!l.svg&&!l.asset));
  near(arm.x+arm.pivot[0],640+(329-200)*490/440);
  near(arm.y+arm.pivot[1],360+(194-230)*490/440);
  const fresh=await page.evaluate(async xml=>(await SvgRig.read(xml,'Lamp.svg')).draft,lamp.buffer.toString());
  near(bulb.x-name(fresh,'Bulb').x,10*490/440);
  near(bulb.y-name(fresh,'Bulb').y,17*490/440);
  await page.evaluate(({actor,arm,shade})=>{
    commit(Scene.apply(scene,[{id:actor,set:{x:300,scale:.7}},{id:arm,keys:{rotation:[[0,-20],[200,35]]}},
      {id:shade,reaction:{event:'enter',source:actor,delay:3,keys:{rotation:[[0,0],[8,10]]}}}]),64);
  },{actor:first.actor,arm:arm.id,shade:shade.id});
  const animated=await page.evaluate(()=>scene);
  await el('#file').setInputFiles(saved);await page.waitForFunction(()=>scene.layers.length===15);
  const second=await page.evaluate(()=>({layers:Rig.branch(scene,Scene.get(scene,focusLayer)),actor:focusLayer}));
  assert.equal(second.layers.length,7);assert.notEqual(second.actor,first.actor);
  assert.equal(name(second,'Upper arm').rotation,0);
  assert.ok(second.layers.every(l=>!l.reaction&&!Object.keys(l.keys).length&&l.svg.asset!==arm.svg.asset));
  assert.ok(second.layers.every(l=>!l.parent||second.layers.some(p=>p.id===l.parent)));
  await el('#undo').click();assert.deepEqual(await page.evaluate(()=>scene),animated);
  await el('#redo').click();await el('#undo').click();
  await page.evaluate(id=>selectLayer(id),bulb.id);
  const exported=await download(async()=>{
    await el('#export').click();await el('#menu').getByText('Selected rig').click();
  });
  assert.equal(exported.name,'Lamp-rigged.svg');
  assert.doesNotMatch(exported.buffer.toString(),/reaction|rotation|segment|keyframes/);
  assert.equal(await page.evaluate(()=>scene.layers.length),8);
  await el('#studio').click();await el('#menu').getByText('Rig & pivots').click();
  await el('#rigCanvas').waitFor();
  assert.equal(await el('#rig-name').inputValue(),'Warm <bulb>');
  await select('Upper arm');await el('#rig-joint').fill('Hinge');
  await button('Apply to scene').click();
  const applied=await page.evaluate(()=>scene);
  assert.equal(name(applied,'Upper arm').joint,'Hinge');
  assert.deepEqual(name(applied,'Upper arm').keys,name(animated,'Upper arm').keys);
  assert.deepEqual(name(applied,'Shade').reaction,name(animated,'Shade').reaction);
  assert.equal(name(applied,'Lamp').x,300);
  await el('#undo').click();assert.deepEqual(await page.evaluate(()=>scene),animated);
  await el('#redo').click();
  const project=await download(()=>exportProject(page));
  await page.reload();await el('#load').setInputFiles({...project,mimeType:'application/json'});
  await page.waitForFunction(()=>scene.length===270);
  await page.evaluate(()=>selectLayer(scene.layers.find(l=>l.joint==='Hinge').id));
  const reopened=await download(async()=>{
    await el('#export').click();await el('#menu').getByText('Selected rig').click();
  });
  assert.match(reopened.buffer.toString(),/data-joint="Hinge"/);
  assert.doesNotMatch(reopened.buffer.toString(),/reaction|rotation|segment|keyframes/);

  // Open a saved SVG directly for revisions without inserting a copy.
  const existing=await workspace();
  await el('#studio').click();await el('#menu').getByText('Edit SVG file').click();
  await el('#editSvg').setInputFiles(reopened);await el('#rigCanvas').waitFor();
  await select('Upper arm');
  assert.equal(await el('#rig-joint').inputValue(),'Hinge');
  await el('#svgZoomIn').click();await el('#svgFit').click();
  await el('#clearPivot').click();
  await el('#rig-joint').fill('');
  const revised=await download(()=>page.keyboard.press('Control+s'));
  assert.equal(revised.name,'Lamp-rigged.svg');
  assert.doesNotMatch(revised.buffer.toString(),/data-joint="Hinge"/);
  await page.keyboard.press('Escape');assert.deepEqual(await workspace(),existing);

  // Check a mixed drop and the explicit way to keep any drawing flat.
  await blank();await drop([lamp,saved,saved]);
  await page.waitForFunction(()=>scene.layers.length===16);
  const mixed=await page.evaluate(()=>scene.layers);
  assert.equal(mixed.filter(l=>l.type==='image'&&!l.svg).length,1);
  assert.equal(new Set(mixed.filter(l=>l.svg).map(l=>l.svg.asset)).size,2);
  await el('#undo').click();assert.equal(await page.evaluate(()=>scene.layers.length),1);
  await el('#svgImage').setInputFiles(saved);
  await page.waitForFunction(()=>scene.layers.length===2);
  assert.ok(await page.evaluate(()=>scene.layers[1].type==='image'&&!scene.layers[1].svg));
  await el('#undo').click();

  // SVG labels may contain markup. IDs are local to the file, even if two
  // source pieces have the same name or the scene uses the same identifiers.
  const nested='<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">'+
    '<g id="branch" transform="translate(30 15) rotate(10 40 40)">'+
    '<rect x="10" y="12" width="48" height="40" aria-label="Twin" fill="#e74a6b"/>'+
    '<circle cx="80" cy="50" r="18" aria-label="Twin" fill="#fac156"/></g></svg>';
  const fixture=(xml,name='Drawing.svg')=>({name,mimeType:'image/svg+xml',buffer:Buffer.from(xml)});
  await drop(fixture(nested));await el('#rigCanvas').waitFor();
  await select('branch');await el('#centerPivot').click();
  await el('#rig-name').fill('Arm <thing> & other');
  await button('Add to scene').click();
  await page.waitForFunction(()=>scene.layers.length===5);
  const nestedFile=await download(async()=>{
    await el('#export').click();await el('#menu').getByText('Selected rig').click();
  });
  assert.match(nestedFile.buffer.toString(),/transform="translate\(30 15\) rotate\(10 40 40\)"/);
  assert.doesNotMatch(nestedFile.buffer.toString(),/<thing>|viewBox=/);
  const originalPositions=await page.evaluate(()=>scene.layers.filter(l=>l.svg).map(l=>[l.name,l.x,l.y,l.crop]));
  await blank();await drop(nestedFile);await page.waitForFunction(()=>scene.layers.length===5);
  assert.deepEqual(await page.evaluate(()=>scene.layers.filter(l=>l.svg).map(l=>[l.name,l.x,l.y,l.crop])),originalPositions);

  // Invalid links, active content or unknown formats cannot partially import.
  const stable=await workspace();
  const upper=attrs['#upper']['data-mooncut-id'];
  const badParent=(key)=>xml.replace(/(<g id="upper"[^>]*data-mooncut-parent=")[^"]+/,(_,start)=>start+key);
  for(const [bad,reason] of [
    [badParent('canvas'),'missing parent'],
    [badParent(upper),'outside this branch'],
    [xml.replace('id="upper"','id="upper" data-mooncut-pin="unknown"'),'Check the pin'],
    [xml.replace('id="bulb"','id="bulb" data-mooncut-pin="follow"'),'Check the pin'],
    [xml.replace('id="bulb"','id="bulb" data-mooncut-angle="NaN"'),'starting angle'],
    [xml.replace('data-mooncut-rig="1"','data-mooncut-rig="99"'),'unsupported rig version'],
    [xml.replace(/data-pivot="[^"]+"/,'data-pivot="left NaN"'),'two numbers'],
    [nested.replace('</svg>','<script>throw Error()</script></svg>'),'static vector'],
    [nested.replace('fill="#e74a6b"','onclick="alert(1)"'),'internal references'],
    [nested.replace('fill="#e74a6b"','fill="url(https://example.invalid/paint)"'),'internal references']
  ]){
    await page.evaluate(()=>$('#toast').textContent='');
    await drop(fixture(bad));
    await page.waitForFunction(reason=>$('#toast').textContent.includes(reason),reason);
    assert.deepEqual(await workspace(),stable);
  }
  // A full shot can still author and save a reusable drawing.
  await page.evaluate(()=>{
    const s=Scene.blank();
    for(let i=1;i<100;i++)s.layers.push(Scene.layer('p'+i,'circle','Dot',s.length,{hidden:true}));
    commit(s);
  });
  const full=await workspace();
  await drop(lamp);await el('#rigCanvas').waitFor();await el('#centerPivot').click();
  await button('Add to scene').click();
  assert.match(await el('#issue').textContent(),/room for 0/);
  const fromFull=await download(()=>button('Save rig').click());
  assert.match(fromFull.buffer.toString(),/data-pivot/);
  await button('Cancel').click();
  assert.deepEqual(await workspace(),full);

  // Non-SVG groups keep the previous portable project format.
  await blank();
  await page.evaluate(()=>{
    commit(Scene.apply(scene,[{id:'pair',add:'folder'},{id:'dot',add:'circle',parent:'pair'}]));
    selectLayer('dot');
  });
  const legacy=await download(async()=>{
    await el('#export').click();await el('#menu').getByText('Selected rig').click();
  });
  assert.match(legacy.name,/\.rig\.mooncut$/);
  await el('#savedRig').setInputFiles({...legacy,mimeType:'application/json'});
  await page.waitForFunction(()=>scene.layers.length===5);
  assert.ok(await page.evaluate(()=>Rig.branch(scene,Scene.get(scene,focusLayer)).length===2));

  // Place a chain of pins on the unrigged drawing. Supply the target using
  // each of the three paths, including a painted part under the cursor.
  await blank();await drop(lamp);await el('#rigCanvas').waitFor();
  const pinAt=async(name,x,y)=>{
    await select(name);await button('Pin').click();await click(x,y);
    await el('#svgPinTarget').waitFor();
  };
  await pinAt('Base',213,334);
  await button('Save rig').click();
  assert.match(await el('#issue').textContent(),/piece to attach/);
  await page.keyboard.press('Escape');
  assert.ok(await el('#rigCanvas').isVisible());
  assert.ok(await el('#svgPinTarget').isHidden());
  await pinAt('Base',213,334);await select('Lower arm');
  assert.equal(await el('#svgParts .pinned').count(),1);
  await select('Upper arm');await el('#svgPivotX').fill('329');await el('#svgPivotY').fill('194');
  await pinAt('Lower arm',329,194);
  assert.equal(await el('#svgPinTarget option').count(),5,'Never offer the driver or its ancestors');
  for(const [width,height] of [[761,600],[700,700],[390,844],[320,640],[1440,900]]){
    await layout(width,height);
    assert.ok(await el('#svgPinTarget').isVisible());
  }
  if(process.env.MOONCUT_SHOTS)await page.screenshot({path:'/tmp/mooncut-svg-pinning.png'});
  await click(255,139);
  assert.equal(await el('#rig-name').inputValue(),'Lower arm');
  assert.equal(await el('#svgParts .pinned').count(),2);
  await pinAt('Upper arm',173,95);await el('#svgPinTarget').selectOption(await partKey('Shade'));
  await select('Bulb');await el('#rigParent').selectOption(await partKey('Shade'));
  await select('Shade');
  assert.ok(await el('#clearPivot').isDisabled());
  const pivot=await el('#svgPivotX').inputValue();
  await el('#svgPivotX').fill('');await el('#svgPivotY').focus();
  assert.match(await el('#issue').textContent(),/unpin/i);
  assert.equal(await el('#svgPivotX').inputValue(),pivot);
  await el('#keepAngle').check();await button('Unpin').click();
  assert.ok(await el('#keepAngle').isHidden());
  assert.equal(await el('#rigParent').inputValue(),await partKey('Lamp'));
  assert.ok(await el('#svgPivotX').inputValue());
  await el('#svgUndo').click();
  assert.ok(await el('#keepAngle').isChecked());
  await el('#svgRedo').click();
  await el('#rigParent').selectOption(await partKey('Upper arm'));
  await button('Pin to parent').click();await el('#keepAngle').check();
  await select('Lower arm');await move(268,268,298,305);
  assert.ok(+await el('#testAngle').inputValue()>20,'Drag on a pinned arm should preview a turn');
  if(process.env.MOONCUT_SHOTS)await page.screenshot({path:'/tmp/mooncut-svg-pinned.png'});
  const pinned=await download(()=>button('Save rig').click());
  const pinnedXml=pinned.buffer.toString();
  assert.equal(pinnedXml.match(/data-mooncut-pin="follow"/g).length,2);
  assert.equal(pinnedXml.match(/data-mooncut-pin="keep-angle"/g).length,1);
  assert.match(pinnedXml,/data-pivot="329 194"/);
  assert.doesNotMatch(pinnedXml,/data-mooncut-offset|rotation|keyframes/);
  await button('Cancel').click();
  // Move an entire branch away, then snap its existing hinge back onto
  // the elbow. The shade and bulb must make exactly the same trip.
  await el('#editSvg').setInputFiles(pinned);await el('#rigCanvas').waitFor();
  await select('Upper arm');await button('Unpin').click();await move(255,139,305,155);
  const separated=await download(()=>button('Save rig').click());
  await pinAt('Lower arm',329,194);await select('Upper arm');
  const rejoined=await download(()=>button('Save rig').click());
  await button('Cancel').click();
  const readDraft=file=>page.evaluate(async xml=>(await SvgRig.read(xml,'Offset.svg')).draft,file.buffer.toString());
  const original=await readDraft(pinned),apart=await readDraft(separated),together=await readDraft(rejoined);
  for(const part of ['Upper arm','Shade','Bulb']){
    const start=name(original,part),moved=name(apart,part),end=name(together,part);
    near(moved.x-start.x,50*490/440);near(moved.y-start.y,16*490/440);
    near(end.x,start.x);near(end.y,start.y);
    for(const k of ['x','y'])near(end[k]-moved[k],name(together,'Upper arm')[k]-name(apart,'Upper arm')[k],1e-7);
  }
  assert.equal(name(together,'Upper arm').parent,name(together,'Lower arm').id);
  assert.equal(name(together,'Shade').pin.keepAngle,true);
  await page.reload();await blank();await drop({...pinned,name:'New shot.svg'});
  await page.waitForFunction(()=>scene.layers.length===8);
  const verifyPins=()=>page.evaluate(()=>{
    const part=name=>scene.layers.find(l=>l.name===name);
    const lower=part('Lower arm'),upper=part('Upper arm'),shade=part('Shade'),bulb=part('Bulb');
    if(lower.parent!==part('Base').id||upper.parent!==lower.id||shade.parent!==upper.id||!shade.pin.keepAngle)
      throw Error('Pin chain failed to reload');
    const animated=Scene.apply(scene,[
      {id:lower.id,keys:{rotation:[[0,0],[75,35],[149,-35]]}},
      {id:upper.id,keys:{x:[[0,upper.x],[149,upper.x+120]],rotation:[[0,0],[149,-27]]}}
    ]);
    let maxGap=0;
    for(let t=0;t<animated.length;t++){
      const pose=id=>Scene.pose(animated,Scene.get(animated,id),t);
      for(const p of [lower,upper,shade]){
        const [x,y]=Rig.point(Rig.matrix(pose(p.parent)),...p.pin.at);
        const [u,v]=Rig.point(Rig.matrix(pose(p.id)),...p.pivot);
        maxGap=Math.max(maxGap,Math.hypot(x-u,y-v));
      }
      if(Math.abs(pose(bulb.id).rotation)>.00001)throw Error('The shade and bulb should stay aimed down');
    }
    return maxGap;
  });
  assert.ok(await verifyPins()<1e-7);
  const pinnedProject=await download(()=>exportProject(page));
  await page.reload();await el('#load').setInputFiles({...pinnedProject,mimeType:'application/json'});
  await page.waitForFunction(()=>scene.layers.some(l=>l.pin));
  assert.ok(await verifyPins()<1e-7);
  await page.evaluate(()=>draw(60));
  const stage=await el('#preview').boundingBox();
  const screen=(x,y)=>[stage.x+stage.width*(.5+(x-200)*490/440/1280),stage.y+stage.height*(.5+(y-230)*490/440/720)];
  const bend=async()=>{
    await page.mouse.move(...screen(268,268));await page.keyboard.down('Alt');await page.mouse.down();
    await page.mouse.move(...screen(298,305),{steps:8});await page.mouse.up();await page.keyboard.up('Alt');
  };
  const rest=await workspace();
  await bend();
  const turned=await workspace(),lower=name(turned.scene,'Lower arm');
  assert.deepEqual(Object.keys(lower.keys),['rotation']);
  assert.equal(lower.keys.rotation[1][0],60);
  near(lower.keys.rotation[1][1],31);
  assert.equal(turned.history,rest.history+1);
  await page.evaluate(()=>{
    const arm=Scene.get(scene,focusLayer),description=snapshot('').scene.layers.find(l=>l.id===arm.id);
    if(!arm.pin||description.animated.x||description.available.includes('y'))throw Error('Pinned arm offers position controls');
    const shade=scene.layers.find(l=>l.name==='Shade'),pose=Scene.pose(scene,shade,frame);
    if(Math.abs(pose.rotation)>1e-7||Math.hypot(pose.x-shade.x,pose.y-shade.y)<50)throw Error('Shade did not follow the arm');
    if(!Commands.plan('move it left',scene,arm.id,frame).help?.includes('pinned'))throw Error('Missing pin explanation');
  });
  await el('#undo').click();assert.deepEqual((await workspace()).scene,rest.scene);
  await el('#redo').click();assert.deepEqual((await workspace()).scene,turned.scene);
  await el('#advanced').click();
  await el('#partTracks').click();
  await el('[data-edit="'+lower.id+'"]').click();
  assert.match(await el('dialog').textContent(),/Pinned to Base/);
  assert.equal(await el('dialog [name=x],dialog [name=y]').count(),0);
  assert.equal(await el('#channel').inputValue(),'rotation');
  await el('#editRig').click();await el('#rigCanvas').waitFor();
  await select('Shade');await el('#keepAngle').uncheck();
  await button('Apply to scene').click();
  const changed=await workspace();
  assert.deepEqual(name(changed.scene,'Lower arm').keys,lower.keys);
  assert.equal(name(changed.scene,'Shade').pin.keepAngle,false);
  near(await page.evaluate(()=>Scene.pose(scene,scene.layers.find(l=>l.name==='Bulb'),frame).rotation),31);
  const updatedDrawing=await download(async()=>{
    await el('#export').click();await el('#menu').getByText('Selected rig').click();
  });
  assert.equal(updatedDrawing.buffer.toString().match(/data-mooncut-pin="follow"/g).length,3);
  assert.doesNotMatch(updatedDrawing.buffer.toString(),/keep-angle|rotation|keyframes/);
  await el('#undo').click();assert.deepEqual((await workspace()).scene,turned.scene);

  // Test the finished example itself, with three links and independent paint order.
  await blank();
  const example=await readFile(new URL('../Examples/Lamp-rigged.svg',import.meta.url));
  await drop({...lamp,buffer:example});await page.waitForFunction(()=>scene.layers.length===8);
  await page.evaluate(()=>{
    const part=name=>scene.layers.find(l=>l.name===name);
    if(Rig.tree(scene,null,true).slice(1).map(l=>l.name).join(',')!=='Base,Switch,Lower arm,Upper arm,Bulb,Shade')
      throw Error('The shade must still draw in front of the bulb');
    const lower=part('Lower arm'),bulb=part('Bulb'),[x,y]=lower.pivot;
    if(scene.layers.filter(l=>l.pin).length!==3)throw Error('Missing example pins');
    const turned=Scene.apply(scene,[{id:lower.id,set:{rotation:60}}]);
    const after=Scene.pose(turned,Scene.get(turned,bulb.id),0);
    if(after.rotation!==42||Math.hypot(bulb.x-after.x,bulb.y-after.y)<30)
      throw Error('The base hinge did not turn the whole lamp within its limit');
    const joint=Rig.point(Rig.matrix(Scene.pose(turned,Scene.get(turned,lower.id),0)),x,y);
    if(Math.hypot(joint[0]-lower.x-x,joint[1]-lower.y-y)>.001)throw Error('Base hinge moved');
  });
  // Commit a test turn as the neutral angle. Save a displaced bulb and
  // recover it after reopening, without needing to pick it on the canvas.
  const editFile=async file=>{
    await el('#editSvg').setInputFiles(file);await el('#rigCanvas').waitFor();
  };
  const field=async(id,n)=>{
    await el(id).fill(String(n));await el(id).press('Tab');
    assert.equal(await el('#issue').textContent(),'');
  };
  const placement=()=>page.evaluate(()=>['#svgOffsetX','#svgOffsetY','#svgStartAngle'].map(id=>+$(id).value));
  await editFile({...lamp,buffer:example});await select('Lower arm');
  for(const [width,height] of [[1280,640],[761,600],[700,700],[390,844],[320,640],[1440,900]]){
    await layout(width,height);
    await page.evaluate(()=>{
      const foot=$('dialog .foot').getBoundingClientRect();
      for(const id of ['#svgResetPosition','#svgFind','#svgUseTurn']){
        const box=$(id).getBoundingClientRect();
        if(box.bottom>foot.top||box.right>foot.right)throw Error(id+' obscured at '+innerWidth);
      }
    });
  }
  await page.keyboard.down('Alt');await move(268,268,282,281);await page.keyboard.up('Alt');
  const [dx,dy]=await placement();
  near(dx,14);near(dy,13);
  assert.ok(await el('#keepAngle').isVisible(),'Adjusting a start should keep the pin');
  await el('#svgUndo').click();assert.deepEqual(await placement(),[0,0,0]);
  await el('#testAngle').press('End');await button('Set as start').click();
  assert.deepEqual(await placement(),[0,0,42]);
  assert.equal(await el('#testValue').textContent(),'0°');
  await el('#svgUndo').click();assert.deepEqual(await placement(),[0,0,0]);
  await el('#svgRedo').click();assert.deepEqual(await placement(),[0,0,42]);
  await select('Upper arm');await field('#svgStartAngle',-26);
  await select('Lamp');await field('#svgOffsetX',20);await field('#svgOffsetY',-12);
  await select('Bulb');assert.deepEqual(await placement(),[0,0,0]);
  await field('#svgOffsetX',1400);await field('#svgOffsetY',-99);await field('#svgStartAngle',17);
  const lost=await download(()=>button('Save rig').click());
  await button('Cancel').click();await editFile(lost);await select('Bulb');
  assert.deepEqual(await placement(),[1400,-99,17]);
  await button('Find part').click();
  assert.deepEqual(await placement(),[1400,-99,17]);
  const goldPixels=()=>page.evaluate(()=>{
    const rgba=$('#rigCanvas').getContext('2d').getImageData(0,0,1280,720).data;
    let n=0;
    for(let i=0;i<rgba.length;i+=4)if(rgba[i]>245&&rgba[i+1]>195&&rgba[i+2]<220&&rgba[i+3]===255)n++;
    return n;
  });
  assert.ok(await goldPixels()>10000,'Find part should reveal the actual bulb');
  await button('Reset position').click();
  assert.deepEqual(await placement(),[0,0,17]);
  assert.equal(await el('#rigParent').inputValue(),await partKey('Shade'));
  assert.ok(await goldPixels()>500,'Reset should reframe the lamp');
  await el('#svgUndo').click();assert.deepEqual(await placement(),[1400,-99,17]);
  await el('#svgRedo').click();assert.deepEqual(await placement(),[0,0,17]);
  await button('Reset angle').click();assert.deepEqual(await placement(),[0,0,0]);
  await el('#svgUndo').click();assert.deepEqual(await placement(),[0,0,17]);
  await el('#testAngle').press('ArrowRight');
  const recovered=await download(()=>button('Save rig').click());
  await button('Cancel').click();
  const recoveredXml=recovered.buffer.toString();
  assert.match(recoveredXml,/id="bulb"[^>]*data-mooncut-angle="17"/);
  assert.doesNotMatch(recoveredXml,/1400|keyframes/);
  const restored=await readDraft(recovered);
  const restoredBulb=name(restored,'Bulb');
  near(restoredBulb.x-name(fresh,'Bulb').x,20*490/440,1e-7);
  near(restoredBulb.y-name(fresh,'Bulb').y,-12*490/440,1e-7);
  assert.equal(name(restored,'Lower arm').startAngle,42);
  assert.equal(name(restored,'Upper arm').startAngle,-26);
  assert.equal(restored.layers.filter(l=>l.pin).length,3);

  // A scene-only drag can also move the bulb out of reach. Its layer
  // name provides a way back without changing the drawing or the arms.
  await blank();await drop(recovered);await page.waitForFunction(()=>scene.layers.length===8);
  const bulbPose=()=>page.evaluate(()=>{
    const l=scene.layers.find(l=>l.name==='Bulb'),{x,y,rotation}=Scene.pose(scene,l,frame);
    return {id:l.id,x,y,rotation};
  });
  const initial=await bulbPose();
  assert.equal(initial.rotation,33);
  await page.evaluate(id=>commit(Scene.translate(scene,id,1400,0,true,0)),initial.id);
  const outside=await workspace();
  assert.ok((await bulbPose()).x>1280);
  await el('[data-edit="'+initial.id+'"]').click();await button('Reset position').click();
  await el('dialog').waitFor({state:'hidden'});
  const returned=await bulbPose();
  near(returned.x,initial.x,1e-7);near(returned.y,initial.y,1e-7);assert.equal(returned.rotation,33);
  assert.equal((await workspace()).files,outside.files);
  await el('#undo').click();assert.deepEqual((await workspace()).scene,outside.scene);
  await el('#redo').click();
  await page.evaluate(id=>commit(Scene.apply(scene,[{id,keys:{rotation:[[0,0],[60,45],[149,5]]}}]),60),initial.id);
  await el('[data-edit="'+initial.id+'"]').click();await button('Reset angle').click();
  await el('dialog').waitFor({state:'hidden'});
  assert.equal((await bulbPose()).rotation,33);
  assert.deepEqual(name((await workspace()).scene,'Bulb').keys.rotation,[[0,0],[60,0],[149,5]]);
  const savedPose=await download(()=>exportProject(page));
  await page.reload();await el('#load').setInputFiles({...savedPose,mimeType:'application/json'});
  await page.waitForFunction(()=>scene.layers.some(l=>l.startAngle===17));
  const loaded=await bulbPose();
  near(loaded.x,initial.x,1e-7);near(loaded.y,initial.y,1e-7);assert.equal(loaded.rotation,33);
  await el('#advanced').click();
  assert.equal(await el('[data-edit="'+loaded.id+'"]').count(),0);
  await el('#partTracks').click();
  await el('[data-edit="'+loaded.id+'"]').click();await el('#editRig').click();
  await el('#rigCanvas').waitFor();
  await field('#svgStartAngle',-8);await button('Apply to scene').click();
  assert.equal((await bulbPose()).rotation,8);
  assert.deepEqual(name((await workspace()).scene,'Bulb').keys.rotation,[[0,0],[60,0],[149,5]]);
  const appliedSvg=await download(async()=>{
    await el('#export').click();await el('#menu').getByText('Selected rig').click();
  });
  assert.match(appliedSvg.buffer.toString(),/id="bulb"[^>]*data-mooncut-angle="-8"/);
  await el('#undo').click();assert.equal((await bulbPose()).rotation,33);
  assert.deepEqual(errors,[]);
  console.log('SVG layout, starting poses, off-screen recovery, pins, joint motion, fresh scene reuse and project round trip passed.');
}finally{await browser.close()}
