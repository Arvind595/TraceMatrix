import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {componentCatalog} from '../src/component-catalog.js';
import {componentIconFiles,componentIconURL} from '../src/component-icons.js';
import {catalogSchematic} from '../src/catalog-schematic.js';
import {buildConnectivity,exportKiCad,exportNetlist,makeComponent,schematicSVG} from '../src/electrical.js';
import {parseProject,serializeProject} from '../src/project-file.js';
import {blank} from '../src/shared.js';

test('every supplied SVG has one placeable entry and both standard icons are packaged',async()=>{
  const root=new URL('../deskely-electrical-symbols-svg/',import.meta.url);
  const files=componentCatalog.map(part=>part.asset+'.svg').sort();
  assert.equal(new Set(componentCatalog.map(part=>part.id)).size,componentCatalog.length);
  for(const standard of ['ansi','iec']){
    assert.deepEqual((await readdir(new URL(standard+'/',root))).filter(name=>name.endsWith('.svg')).sort(),files);
    for(const {id,asset} of componentCatalog){
      assert.match(componentIconURL(id,standard),new RegExp(`/${standard}/${asset}\\.svg$`));
      assert.ok(componentIconFiles.includes(`${standard}/${asset}.svg`));
    }
  }
});

test('all catalog entries place distinct PCB pins, survive a backup and export an embedded KiCad symbol',async()=>{
  const board=blank('Catalog verification');
  board.objects=componentCatalog.map((def,i)=>makeComponent(def.id,10+(i%8)*14,10+Math.floor(i/8)*12,'top',def.prefix+(i+1)));
  for(const [i,part] of board.objects.entries()){
    const def=componentCatalog[i];
    assert.equal(part.pins.length,def.terminals.length,def.id);
    assert.equal(new Set(part.pins.map(p=>`${p.x},${p.y}`)).size,part.pins.length,def.id);
    assert.ok(part.pins.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.w>0&&p.h>0),def.id);
  }
  const restored=parseProject(await serializeProject(board));
  assert.deepEqual(restored.objects,board.objects);
  const graph=buildConnectivity(restored), pinCount=restored.objects.reduce((sum,c)=>sum+c.pins.length,0);
  assert.equal(graph.nets.length,pinCount);
  assert.equal((exportNetlist(restored,graph).match(/<node /g)??[]).length,pinCount);
  for(const standard of ['ansi','iec']){
    const native=exportKiCad(restored,graph,{resistorStyle:standard});
    assert.equal((native.match(/\(pin passive line /g)??[]).length,pinCount);
    assert.match(native,/\(at 0 [\d.]+ 270\)/);
    assert.match(native,/\(at 0 -[\d.]+ 90\)/);
    assert.equal((schematicSVG(restored,graph,{resistorStyle:standard,interactive:true}).match(/class="schematic-item/g)??[]).length,componentCatalog.length);
  }
});

test('catalog artwork respects electrical polarity and the available IEC terminal layouts',()=>{
  const diode=makeComponent('zener-diode',0,0);
  assert.deepEqual(catalogSchematic(diode.kind,diode.pins,'ansi').pins.map(p=>[p.number,p.name,p.direction]),[['1','K','right'],['2','A','left']]);
  const amplifier=makeComponent('op-amp',0,0);
  assert.deepEqual(catalogSchematic(amplifier.kind,amplifier.pins,'ansi').pins.map(p=>p.direction),['left','left','right','up','down']);
  const transformer=makeComponent('transformer',0,0);
  assert.equal(catalogSchematic(transformer.kind,transformer.pins,'iec').pins.length,4);
  const gate=makeComponent('and-gate',0,0);
  assert.notDeepEqual(catalogSchematic(gate.kind,gate.pins,'ansi').lines,catalogSchematic(gate.kind,gate.pins,'iec').lines);
});
