import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCustomSymbol} from '../src/custom-symbols.js';
import {buildConnectivity,exportKiCad,exportNetlist,makeCustomComponent,schematicSVG} from '../src/electrical.js';
import {parseProject,serializeProject} from '../src/project-file.js';
import {blank} from '../src/shared.js';

const definition={id:'regulator-symbol',name:'Custom regulator',prefix:'U',pins:[
  {number:'A1',name:'VIN',side:'left'},
  {number:'A2',name:'Ground',side:'left'},
  {number:'B1',name:'VOUT',side:'right'},
]};

test('custom pin identities and placement survive project backup and appear in each schematic export',async()=>{
  const symbol=validateCustomSymbol(definition);
  const part=makeCustomComponent(symbol,12,7,'top','U1');
  const project=blank('Custom regulator');
  project.customSymbols=[symbol];
  project.objects=[part,{id:'feed',type:'track',layer:'top',points:[[5,part.pins[0].y],[part.pins[0].x,part.pins[0].y]],width:.2,netName:'VIN'}];
  const restored=parseProject(await serializeProject(project));
  assert.deepEqual(restored.customSymbols,[definition]);
  assert.deepEqual(restored.objects[0],part);
  const graph=buildConnectivity(restored);
  assert.equal(graph.byObject['feed'],graph.byObject[part.id+':A1']);
  const kicad=exportKiCad(restored,graph);
  assert.match(kicad,/\(pin passive line \(at -[\d.]+ [\d.-]+ 0\).*\(name "VIN"/);
  assert.match(kicad,/\(pin passive line \(at [\d.]+ [\d.-]+ 180\).*\(name "VOUT"/);
  assert.match(schematicSVG(restored,graph),/>Ground<\/text>/);
  assert.match(exportNetlist(restored,graph),/<node ref="U1" pin="A1"\/>/);
});

test('a custom symbol rejects duplicate pin numbers',()=>{
  assert.throws(()=>validateCustomSymbol({...definition,pins:[definition.pins[0],definition.pins[0]]}),/unique/);
});
