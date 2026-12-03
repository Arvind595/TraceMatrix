import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseProject,serializeProject} from '../src/project-file.js';
import {getDemo,DEMO_LIST} from '../src/demos.js';
import {gerberTemplate} from '../src/imports.js';

test('round trips workbench source mode, notes and a test point',async()=>{
  const project = getDemo('led-driver');
  project.sourceMode='gerber';
  project.notes='Check the output.\nCompare to the supply.';
  project.objects.push({id:'tp-output',type:'pad',layer:'top',x:10,y:11,w:1,h:1,shape:'circle',testPoint:true,note:'Output probe'});
  const restored = parseProject(await serializeProject(project));
  assert.equal(restored.sourceMode,'gerber');
  assert.equal(restored.notes,project.notes);
  assert.deepEqual(restored.objects.at(-1),project.objects.at(-1));
});

test('photo settings round trip per side and reject invalid adjustments',async()=>{
  const project=getDemo('photo-breakout');
  project.templates[0].adjustments={brightness:142,contrast:118};
  project.templates[1].adjustments={saturation:0,invert:true};
  const image='data:image/png;base64,AA==';
  const restored=parseProject(await serializeProject(project,async()=>image));
  assert.deepEqual(restored.templates.map(t=>t.adjustments),project.templates.map(t=>t.adjustments));
  assert.equal(restored.templates[1].mirrorX,true);
  restored.templates[0].adjustments.brightness=201;
  assert.throws(()=>parseProject(JSON.stringify(restored)),/Brightness must be between 0% and 200%/);
});

const base=()=>({version:1,name:'Board <A>',width:20,height:10,layers:[{id:'top',name:'Top copper',color:'#dfb'},{id:'bottom',name:'Bottom copper',color:'#096344'}],objects:[],holes:[],silk:[],templates:[]});
const copper=()=>({id:'f1',type:'pour',layer:'top',netName:'RX<1>',contours:[[[0,0],[0,3],[3,3]],[[1,1],[1,1.5],[1.5,1.5]]]});
const photo=src=>({id:'picture-1',layer:'top',x:1,y:2,width:12,height:8,src,kind:'image',name:'Front board',opacity:.72,mirrorX:false});
const parse=p=>parseProject(JSON.stringify(p));

test('all built-in projects round trip with reference images, silk, packages and pin geometries',async()=>{
  for(const {id} of DEMO_LIST){
    const board=getDemo(id);
    const readImage=async src=>'data:image/png;base64,'+(await readFile(new URL('../'+src,import.meta.url))).toString('base64');
    const restored=parseProject(await serializeProject(board,readImage));
    const expected={version:1,...structuredClone(board)};
    for(const template of expected.templates) {
      if(!template.src.startsWith('data:')) template.src=await readImage(template.src);
    }
    assert.deepEqual(restored,expected);
    assert.deepEqual(parseProject(await serializeProject(restored)),expected);
  }
});

test('saved Gerber templates retain source geometry, per-template tracing settings and lineage',async()=>{
  const b=base(), o=copper(), t=gerberTemplate([o],'top',20,10);
  Object.assign(t,{threshold:112,invert:true,minPixels:9});
  b.templates=[t];b.objects=[{...o,sourceTemplateId:t.id}];
  assert.deepEqual(parseProject(await serializeProject(b)),b);
});

test('reject broken layer references, conflicting identities and invalid numeric fields',()=>{
  const b=base();
  assert.throws(()=>parse({...b,objects:[{...copper(),layer:'inner2'}]}),/layer/);
  assert.throws(()=>parse({...b,objects:[copper(),copper()]}),/unique/);
  assert.throws(()=>parse({...b,holes:[{x:'12',y:1,diameter:1}]}),/coordinate/);
  assert.throws(()=>parse({...b,objects:[{id:'v',type:'via',x:1,y:2,drill:3,diameter:2,layer:'all'}]}),/drill/);
  assert.throws(()=>parse({...b,version:2}),/version/);
});

test('accept bundled relative raster paths and reject external or active template content',()=>{
  const b=base();
  const image=s=>parse({...b,templates:[photo(s)]});
  assert.equal(image('./assets/demo.png').templates[0].src,'./assets/demo.png');
  for(const src of ['https://example.com/board.png','//example.com/board.png','data:text/html,hello','../other/place.png','blob:opaque'])
    assert.throws(()=>image(src));
  assert.throws(()=>image('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><image href="remote.png"/></svg>')),/static shapes/);
});

test('keep labels as text, allow only hex colors and rebuild objects without unrecognized keys',()=>{
  const b={...base(),_unused:'drop',objects:[{...copper(),onclick:'unused'}]};
  const clean=parse(b);
  assert.equal(clean.name,'Board <A>');
  assert.equal(clean.objects[0].netName,'RX<1>');
  assert.ok(!('onclick' in clean.objects[0]));
  assert.ok(!('_unused' in clean));
  assert.throws(()=>parse({...b,layers:[{id:'top',color:'url(remote.png)'}]}),/hexadecimal/);
  assert.throws(()=>parse({...b,objects:[{...copper(),id:'id" value'}]}),/ID/);
});

test('new two- and four-layer projects retain inspector edits and a custom-count footprint',async()=>{
  const {webcrypto}=await import('node:crypto');
  globalThis.crypto??=webcrypto;
  const {blank}=await import('../src/shared.js');
  const {makeComponent}=await import('../src/electrical.js');
  for(const layerCount of [2,4]){
    const b=blank('Bench fixture',layerCount,84,36);
    const chip=makeComponent('ic',13,7,'bottom','U2','Comparator & latch',14);
    chip.pins[0].netName='SENSE+';
    b.objects.push(chip,{type:'via',id:'hole31',x:1.25,y:-.5,layer:'all',diameter:1,drill:1,netName:'GND'});
    b.layers[0].visible=false;
    b.objects.push({...copper(),layer:layerCount===4?'inner1':'bottom'});
    assert.deepEqual(parseProject(await serializeProject(b)),b);
  }
});
