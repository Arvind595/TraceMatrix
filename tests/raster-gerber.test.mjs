import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeRasterGerbers,guessRasterRole} from '../src/raster-gerber.js';
import {magicSelection,packMask,paintMask,unpackMask} from '../src/raster-masks.js';
import {buildConnectivity} from '../src/copper.js';
import {blank} from '../src/shared.js';
import {parseProject,serializeProject} from '../src/project-file.js';

test('magic selection supports contiguous and global color matches and bounds erasing to the selection',()=>{
  const rgba=Uint8ClampedArray.from([0,4,255,4,250].flatMap(c=>[c,c,c,255]));
  const local=magicSelection(rgba,5,0,3,false);
  assert.deepEqual([...local],[1,1,0,0,0]);
  assert.deepEqual([...magicSelection(rgba,5,0,3,true)],[1,1,0,1,0]);
  const mask=new Uint8Array([1,1,1,1,1]);
  paintMask(mask,5,1,[0,0],[4,0],1,0,local);
  assert.deepEqual([...unpackMask(packMask(mask),5)],[0,0,1,1,1]);
});

const width=60,height=36;
const makeLayer=(id,include)=>({
  id,name:id,src:'data:image/png;base64,eA==',x:0,y:0,width,height,pixelWidth:width,pixelHeight:height,
  threshold:190,invert:false,visible:true,
  mask:packMask(Uint8Array.from({length:width*height},(_,i)=>include(i%width,Math.floor(i/width))?1:0)),
});
const disk=(x,y,cx,cy,r)=>(x-cx)**2+(y-cy)**2<=r*r;
const track=(x,y)=>x>=9&&x<38&&y>=17&&y<=20;
const top=makeLayer('top',(x,y)=>track(x,y)||disk(x,y,9,18,7)||disk(x,y,53,27,4));
const bottom=makeLayer('bottom',(x,y)=>disk(x,y,9,18,6));
const drills=makeLayer('drill',(x,y)=>disk(x,y,9,18,2)||disk(x,y,51,6,2));
const nonPlated=makeLayer('npth',(x,y)=>disk(x,y,51,18,3));

test('extracts trace geometry and matching vias while keeping an isolated pad and unmatched drills separate',()=>{
  for(const [name,role] of [['Gerber_TopLayer.jpg','top'],['Gerber_BottomSilkscreenLayer.jpg','bottom-silk'],['Drill_NPTH_Through.jpg','npth']])
    assert.equal(guessRasterRole(name),role);
  const result=analyzeRasterGerbers([top,bottom,drills,nonPlated]);
  assert.equal(result.objects.filter(o=>o.type==='via').length,1);
  assert.ok(result.objects.some(o=>o.type==='track'));
  assert.ok(result.objects.some(o=>o.type==='pad'));
  assert.equal(result.holes.length,2);
  assert.equal(buildConnectivity(result).nets.length,2);
  assert.equal(analyzeRasterGerbers([top,drills]).objects.filter(o=>o.type==='via').length,0);
});

test('raster masks, registration and generated holes survive project backups',async()=>{
  const board={...blank('Raster fixture'),rasterLayers:[top,bottom,drills,nonPlated],rasterDirty:true,
    holes:[{x:5,y:8,diameter:1,sourceTemplateId:'raster-gerber'}]};
  const saved=await serializeProject(board), restored=parseProject(saved);
  assert.deepEqual(restored.rasterLayers,board.rasterLayers);
  assert.deepEqual(restored.holes,board.holes);
  assert.equal(restored.rasterDirty,true);
  assert.throws(()=>parseProject(JSON.stringify({...board,rasterLayers:[{...top,mask:'bad'}]})),/raster mask/);
});
