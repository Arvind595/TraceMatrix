import test from 'node:test';
import assert from 'node:assert/strict';
import {guessLayer,importGerbers,gerberTemplate,estimateImage} from '../src/imports.js';
import {parseGerber} from '../src/gerber.js';
import {parseDrill} from '../src/excellon.js';
import {traceMask} from '../src/image-tracing.js';
import {loadGerberExample} from '../src/gerber-examples.js';
import {photoPlacement} from '../src/photo-projection.js';
import {buildConnectivity} from '../src/copper.js';
import {alignPhoto,assignPhotoSides} from '../src/photo-alignment.js';
import {adjustedPhoto,photoFilter,photoLuminance,photoSettings} from '../src/photo-adjustments.js';

const head='%FSLAX24Y24*%\n%MOMM*%\n';
const flash=head+'%ADD10C,2*%\nD10*X120000Y240000D03*M02*';
const drill='M48\nMETRIC\nT1C0.8\n%\nG90\nG05\nT1\nX12.0Y24.0\nM30\n';
const layer='top';
const area=ring=>Math.abs(ring.reduce((area,[x,y],i)=>{
  const [x1,y1]=ring[(i+1)%ring.length];
  return area+x*y1-y*x1;
},0)/2);
const square=(x0,y0,x1,y1)=>`G36*X${x0}.0Y${y0}.0D02*X${x1}.0D01*Y${y1}.0D01*X${x0}.0D01*Y${y0}.0D01*G37*`;

test('aligns all four copper layers and a through drill in a common top-view origin',async()=>{
  const layers=['top','inner1','inner2','bottom'];
  const files=layers.map(layer=>({layer,name:layer+'.gbr',text:flash}));
  files.push({layer:'drill',name:'board-PTH.drl',text:drill});
  const {objects,width,height}=await importGerbers(files);
  assert.deepEqual([width,height],[6,6]);
  assert.equal(objects.length,5);
  for (const o of objects) assert.deepEqual([o.x,o.y],[3,3]);
  assert.deepEqual([objects.at(-1).layer,objects.at(-1).drill],['all',0.8]);
  assert.equal(buildConnectivity({objects}).nets.length,1);
});

test('a clear flash punches a hole and later restored copper stays isolated',()=>{
  const raw=head+'%ADD10C,4*%%ADD11C,1*%%TO.N,GND*%'+square(0,0,10,10)+'%TD*%%LPC*%D10*X5.0Y5.0D03*%LPD*%D11*X5.0Y5.0D03*M02*';
  const objects=parseGerber(raw,layer);
  assert.equal(objects.length,2);
  assert.equal(objects[0].type,'pour');
  assert.equal(objects[0].netName,'GND');
  assert.equal(objects[0].contours.length,2);
  assert.ok(Math.abs(area(objects[0].contours[1])-Math.PI*4)<0.15);
  assert.equal(objects[1].type,'pad');
  const c=buildConnectivity({objects});
  assert.equal(c.nets.length,2);
});

test('a clear slot splits one copper pour into two separately editable islands',()=>{
  const raw=head+'%ADD10R,2X16*%'+square(0,0,10,10)+'%LPC*%D10*X5.0Y5.0D03*M02*';
  const objects=parseGerber(raw,layer);
  assert.deepEqual(objects.map(o=>area(o.contours[0])),[40,40]);
});

test('clear aperture holes leave underlying copper intact',()=>{
  const raw=head+'%ADD10C,4X2*%'+square(0,0,10,10)+'%LPC*%D10*X5.0Y5.0D03*M02*';
  const objects=parseGerber(raw,layer);
  assert.deepEqual(objects.map(o=>o.contours.length).sort(),[1,2]);
});

test('circular strokes, multiline aperture macros, attributes, and aperture rotations',()=>{
  const raw=head+'%AMtest*\n$3=$1x2*\n21,1,$3,$2,0,0,0*%\n%ADD10test,1X4*%%ADD11C,0.2*%'+
    '%LR90*%%TO.N,VCC*%D10*X2.0Y3.0D03*%LR0*%%TD*%D11*X4.0Y0.0D02*G75*G03X0.0Y4.0I-4.0J0.0D01*M02*';
  const [pad,path]=parseGerber(raw,layer);
  assert.ok(Math.abs(area(pad.contours[0])-8)<1e-10);
  assert.equal(pad.netName,'VCC');
  assert.ok(path.points.length>6);
  assert.deepEqual(path.points.at(-1),[0,4]);
});

test('supports XNC fixed formats and rejects unknown spans and unsupported Gerber operations',async()=>{
  const fixed='M48\n;FILE_FORMAT=2:4\nINCH,LZ\nT01C0.01\n%\nT01\nX0075Y014\nM30';
  const {objects}=parseDrill(fixed,'board.drl',2);
  assert.ok(Math.abs(objects[0].x-0.75*25.4)<1e-10);
  assert.ok(Math.abs(objects[0].y-1.4*25.4)<1e-10);
  assert.throws(()=>parseDrill(drill,'board-NPTH.drl',2),/full-through/);
  assert.throws(()=>parseDrill(drill,'board-L1-L2.drl',4),/partial layer/);
  assert.throws(()=>parseDrill(fixed.replace('INCH,LZ','INCH'),'board.drl',2),/Ambiguous/);
  await assert.rejects(importGerbers([{layer,text:head+'%SRX2Y1I10J0*%'+flash}]),/Unsupported/);
  assert.equal(guessLayer('device-F_Cu.gbr'),'top');
  assert.equal(guessLayer('board-In2_Cu.gbr'),'inner2');
  assert.equal(guessLayer('device-NPTH.drl'),'npth');
  assert.equal(guessLayer('PCB-F_Mask.gbr'),'top-mask');
  assert.equal(guessLayer('PCB-B_Silkscreen.gbr'),'bottom-silk');
  assert.equal(guessLayer('Gerber_BoardOutlineLayer.GKO'),'outline');
});

test('checks plated drill spans against the physical stack even when one inner file is omitted',async()=>{
  const copper=['top','inner1','bottom'].map(layer=>({layer,text:flash}));
  const thru={layer:'drill',name:'board-L1-L4.drl',text:'; #@! TF.FileFunction,Plated,1,4,PTH\n'+drill};
  const imported=await importGerbers([...copper,thru]);
  assert.equal(imported.layerCount,4);
  assert.equal(imported.objects.at(-1).layer,'all');

  const partial={...thru,name:'board.drl',text:thru.text.replace('1,4,PTH','1,2,PTH')};
  await assert.rejects(importGerbers([...copper,partial]),/partial layer span/);
  await assert.rejects(importGerbers(copper,{layerCount:2}),/four-layer stack/);
  const outside=await importGerbers([...copper.filter(item=>item.layer!=='inner1'),thru],{layerCount:4});
  assert.equal(outside.layerCount,4);
});

test('assigns named front and back photos independently of their order',()=>{
  const front={name:'demo-front.png'}, back={name:'demo-back.png'}, unknown={name:'IMG_1200.jpg'};
  assert.deepEqual(assignPhotoSides([back,front]),['bottom','top']);
  assert.deepEqual(assignPhotoSides([unknown,front]),['bottom','top']);
  assert.deepEqual(assignPhotoSides([unknown,back]),['top','bottom']);
});

test('photo adjustments apply the display filter order to the tracing luminance',()=>{
  assert.equal(photoFilter(), 'none');
  const settings={brightness:150,contrast:125,saturation:0,invert:true};
  assert.equal(photoFilter(settings),'brightness(150%) contrast(125%) saturate(0%) invert(100%)');
  assert.ok(photoLuminance()(100,100,100)<128);
  assert.ok(photoLuminance({brightness:150})(100,100,100)>128);
  assert.ok(Math.abs(photoLuminance(settings)(100,100,100)-99.375)<1e-8);
});

test('photo placement keeps the aspect ratio and preserves appearance until edited',()=>{
  const photo={x:2,y:3,width:20,height:12,opacity:.7,adjustments:{contrast:110}};
  const settings=photoSettings(photo);
  assert.equal(adjustedPhoto(photo,settings),photo);
  assert.deepEqual(adjustedPhoto(photo,{...settings,x:-2,width:30,rotation:12,mirrorX:true}),
    {...photo,x:-2,width:30,height:18,rotation:12,mirrorX:true,placementOrigin:photoPlacement(photo)});
  const lighter=adjustedPhoto(photo,{...settings,brightness:140});
  assert.equal(lighter.width,photo.width);
  assert.equal(lighter.adjustments.brightness,140);
  assert.equal(lighter.adjustments.contrast,110);
  assert.equal(lighter.placementOrigin,undefined);
});

test('aligns an already mirrored and rotated photo around its drawn center',()=>{
  const template={x:2,y:3,width:10,height:5,rotation:10,mirrorX:true};
  const aligned=alignPhoto(template,[[5,6],[5,10]],[[1,1],[3,1]]);
  assert.equal(aligned.width,20);
  assert.equal(aligned.height,10);
  assert.equal(aligned.rotation,100);
  assert.equal(aligned.mirrorX,true);
  assert.ok(Math.abs(aligned.x+14)<1e-9);
  assert.ok(Math.abs(aligned.y-13)<1e-9);
  assert.throws(()=>alignPhoto(template,[[0,0],[0,0]],[[1,1],[3,1]]),/distinct landmarks/);
});

test('image threshold mask preserves holes, separate islands, scale, translation and horizontal mirroring',()=>{
  const matrix=['11111000','10001000','10001011','10001011','11111000','00000001'];
  const mask=Uint8Array.from(matrix.join(''),Number);
  const t={x:2,y:3,width:16,height:12,layer:'bottom',mirrorX:true};
  const {objects,warnings}=traceMask(mask,8,6,t,{minPixels:2});
  assert.equal(objects.length,2);
  assert.equal(objects[0].contours.length,2);
  assert.deepEqual(objects[0].contours.map(area).sort((a,b)=>b-a),[100,36]);
  assert.deepEqual(objects[0].contours[0][0],[18,3]);
  assert.equal(objects[1].layer,'bottom');
  assert.match(warnings[0],/1 island/);
});

test('Gerber templates restore original geometry and use independent IDs',async()=>{
  const {objects,width,height}=await importGerbers([{layer,text:flash}]);
  const t=gerberTemplate(objects,layer,width,height);
  assert.match(t.src,/^data:image\/svg\+xml/);
  const {objects:[p]}=await estimateImage(t);
  assert.deepEqual([p.x,p.y,p.w],[3,3,2]);
  assert.notEqual(p.id,objects[0].id);
  const shifted=await estimateImage({...t,x:4,y:2,width:12,height:12,mirrorX:true});
  assert.deepEqual([shifted.objects[0].x,shifted.objects[0].y,shifted.objects[0].w],[10,8,4]);
});

test('the bundled KiCad fabrication example imports as one named GND net',async()=>{
  const {readFile,readdir}=await import('node:fs/promises');
  const dir=new URL('../examples/gerber/',import.meta.url), files=[];
  for (const name of await readdir(dir)) {
    const layer=guessLayer(name);
    if (layer) files.push({layer,name,text:await readFile(new URL(name,dir),'utf8')});
  }
  const project=await importGerbers(files);
  assert.equal(files.length,5);
  assert.equal(project.objects.length,12);
  assert.deepEqual(buildConnectivity(project).nets.map(n=>n.name),['GND']);
});

test('a manual copper cut splits a bridge, preserves existing clearances and produces independent nets',async()=>{
  const {subtractCopper}=await import('../src/import-geometry.js');
  const square=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const pour={id:'copper',type:'pour',layer:'top',contours:[square(0,0,20,10),square(2,3,2,2)],sourceTemplateId:'photo'};
  const pieces=subtractCopper(pour,square(9,-1,2,12));
  assert.equal(pieces.length,2);
  assert.equal(new Set(pieces.map(o=>o.id)).size,2);
  assert.equal(buildConnectivity({objects:pieces}).nets.length,2);
  assert.ok(pieces.some(o=>o.contours.length===2));
  assert.ok(pieces.every(o=>o.sourceTemplateId==='photo'));
  assert.equal(subtractCopper(pour,square(30,30,1,1)),null);
});

test('the threshold mask follows a rotated reference around its physical center',()=>{
  const result=traceMask(Uint8Array.from([1,0]),2,1,{layer:'top',width:4,height:2,x:10,y:20,rotation:90},{minPixels:1});
  const corners=result.objects[0].contours[0].map(pt=>pt.map(Math.round));
  assert.deepEqual(corners,[[13,19],[13,21],[11,21],[11,19]]);
});

test('the default EasyEDA example loads copper and plated drills, with an empty companion drill file',async()=>{
  const {readFile}=await import('node:fs/promises');
  const read=url=>readFile(url,'utf8');
  const {project,warnings}=await loadGerberExample(undefined,false,read);
  assert.equal(project.name,'Example Gerber');
  assert.equal(project.layers.length,2);
  assert.equal(project.objects.length,400);
  assert.deepEqual(project.layers.map(l=>l.color),['#FF0000','#0000FF']);
  assert.deepEqual(Object.fromEntries(project.artwork.map(layer=>[layer.id,layer.objects.length])),
    {'top-silk':844,'bottom-silk':443,'top-mask':85,'bottom-mask':85,outline:4,npth:4});
  const npth=project.artwork.find(l=>l.id==='npth').objects[0];
  assert.ok(Math.abs(npth.x-4.53492)<1e-6);
  assert.ok(Math.abs(npth.y-4.53492)<1e-6);
  const {parseProject,serializeProject}=await import('../src/project-file.js');
  assert.deepEqual(parseProject(await serializeProject(project)).artwork,project.artwork);
  assert.equal(project.objects.filter(o=>o.type==='via').length,51);
  assert.equal(buildConnectivity(project).nets.length,65);
  assert.ok(warnings.some(w=>w.includes('Empty plated drill file skipped')));
  const reference=await loadGerberExample(undefined,true,read);
  assert.deepEqual(reference.project.templates.map(t=>t.layer),['top','bottom']);
  assert.match(decodeURIComponent(reference.project.templates[0].src),/#FF0000/);
  assert.equal(reference.project.artwork.length,6);
  assert.equal(reference.project.objects.length,51);
  const restored=await Promise.all(reference.project.templates.map(template=>estimateImage(template)));
  assert.equal(restored.flatMap(r=>r.objects).length,349);
});
