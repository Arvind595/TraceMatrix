import test from 'node:test';
import assert from 'node:assert/strict';
import {buildConnectivity, makeComponent, exportKiCad, exportNetlist, schematicSVG} from '../src/electrical.js';

const project=(...objects)=>({name:'Test board',objects});
const track=(id,layer,a,b,width=.2)=>({id,type:'track',layer,points:[a,b],width});
const via=(id,x,y,diameter=1,drill=.4)=>({id,type:'via',x,y,diameter,drill,layer:'all'});
const pad=(id,x,y,w=.4,h=w,layer='top',shape='circle')=>({id,type:'pad',layer,x,y,w,h,shape});
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const has=(result,first,second)=>result.byObject[first]===result.byObject[second];

test('crossing, tangent and near-miss copper are classified by physical width',()=>{
  const result=buildConnectivity(project(
    track('a','top',[0,0],[5,0]),track('b','top',[2,-2],[2,2]),
    track('c','top',[0,.2],[1,.2]), track('d','top',[0,-.201],[1,-.201]),
    track('e','bottom',[0,0],[5,0]),pad('f',3,0.3,0.8,.4,'top','obround')
  ));
  assert.ok(has(result,'a','b'));
  assert.ok(has(result,'a','c'));
  assert.ok(has(result,'a','f'));
  assert.ok(!has(result,'a','d'));
  assert.ok(!has(result,'a','e'));
});

test('full-through vias join overlapping copper on all four layers, excluding the drill void',()=>{
  const result=buildConnectivity(project(via('v',1,1),pad('inside',1,1,.1,.1,'bottom'),
    ...['top','inner1','inner2','bottom'].map((layer,i)=>track('t'+i,layer,[.1,1],[.6,1]))));
  assert.equal(result.nets.length,2);
  assert.ok(!has(result,'inside','v'));
  for(let i=0;i<4;i++) assert.ok(has(result,'v','t'+i));
});

test('a cutout and a copper island inside it stay apart; distinct outer pours remain independent',()=>{
  const result=buildConnectivity(project(
    {id:'plane',type:'pour',layer:'inner1',contours:[rect(0,0,10,10),rect(2,2,6,6),rect(4,4,2,2),rect(20,20,4,4)]},
    via('field',1,1),via('cutout',3,3),via('island',5,5),via('separate',22,22),
    track('edge','inner1',[.1,8],[2,8])
  ));
  assert.ok(has(result,'field','edge'));
  assert.equal(new Set(['field','cutout','island','separate'].map(id=>result.byObject[id])).size,4);
  assert.equal(result.nets.length,4);
});

test('through footprint pins bridge copper, each component pin has independent membership',()=>{
  const part=makeComponent('resistor',0,0,'top','R7','2k2');
  const [first,second]=part.pins;
  first.through=true;
  const result=buildConnectivity(project(part,track('back','bottom',[first.x,first.y],[first.x,2]),
    track('below','bottom',[second.x,second.y],[second.x,2])));
  assert.ok(has(result,'back',part.id+':1'));
  assert.ok(!has(result,'below',part.id+':2'));
  assert.ok(!has(result,part.id+':1',part.id+':2'));
});

test('physical shorts and duplicate disconnected labels generate warnings and unique export names',()=>{
  const result=buildConnectivity(project(
    {...pad('a',0,0),netName:'VCC'},{...pad('b',0,0),netName:'GND'},
    {...pad('c',5,0),netName:'VCC'},{...pad('d',6,0),netName:'VCC_2'},
    {...pad('e',7,0),netName:'VCC'}));
  assert.deepEqual(result.nets.map(n=>n.name),['VCC','VCC_3','VCC_2','VCC_4']);
  assert.equal(result.warnings.length,3);
});

test('exporters preserve editable symbols, standalone library definitions, pin identities and escaping',()=>{
  const part=makeComponent('resistor',10,10,'top','R1','2.2k & "trim"');
  part.pins[0].netName='Input<1>';
  const b=project(part), n=exportNetlist(b), sch=exportKiCad(b), svg=schematicSVG(b);
  assert.match(n,/<net code="1" name="Input&lt;1&gt;">\s*<node ref="R1" pin="1"/);
  assert.match(sch,/\(lib_symbols/);
  assert.match(sch,/\(symbol \(lib_id "TraceMatrix:resistor_1"/);
  assert.match(sch,/\(label "Input<1>"/);
  assert.equal((sch.match(/\(wire \(pts/g)||[]).length,2);
  assert.match(svg,/Input&lt;1&gt;/);
  assert.ok(!svg.includes('<1>') && !svg.includes('undefined'));
});

test('shared pour edge, fully contained rectangle, overlap and etched hole use even-odd fill',()=>{
  const result=buildConnectivity(project(
    {id:'p1',type:'pour',layer:'top',contours:[rect(0,0,8,8),rect(1,1,5,5)]},
    {id:'p2',type:'pour',layer:'top',contours:[rect(8,5,2,2)]},
    pad('hole',3,3,1,1,'top','rect'),pad('fill',7,3,.5,.5,'top','rect')));
  assert.ok(has(result,'p1','p2'));
  assert.ok(has(result,'p1','fill'));
  assert.ok(!has(result,'p1','hole'));
});

test('custom footprints center 1–128 header pins or arrange two IC rows in counterclockwise order',()=>{
  const h=makeComponent('connector',0,4,'bottom','J2','6 pin',6);
  assert.equal(h.pins.length,6);
  assert.equal(h.pins[0].x,-h.pins.at(-1).x);
  assert.equal(h.pins[0].shape,'rect');
  assert.ok(h.pins.every(p=>p.y===4 && p.through));
  const ic=makeComponent('ic',0,0,'top','U9','9 pin',9);
  assert.equal(ic.pins.length,9);
  assert.ok(ic.pins.slice(0,5).every(p=>p.x<0));
  assert.ok(ic.pins.slice(5).every(p=>p.x>0));
  assert.ok(ic.pins[0].y<ic.pins[4].y && ic.pins[5].y>ic.pins[8].y);
  assert.equal(makeComponent('ic',0,0,'top',undefined,undefined,128).pins.length,128);
  assert.equal(makeComponent('connector',1,2,'top',undefined,undefined,1).pins[0].x,1);
  for (const n of [0,129,2.25]) assert.throws(()=>makeComponent('ic',0,0,'top',undefined,undefined,n));
});

test('diode pin numbers preserve conventional cathode identity with reordered footprint records',()=>{
  const d=makeComponent('diode',0,0);
  d.pins.reverse();
  assert.match(exportKiCad(project(d)),/\(name "K" [^\n]+\(number "1"/);
});

test('standard symbol geometry follows the resistor preference in SVG and KiCad',()=>{
  const resistor=project(makeComponent('resistor',0,0));
  assert.match(schematicSVG(resistor),/-1\.77,-0\.89/);
  assert.match(schematicSVG(resistor,undefined,{resistorStyle:'iec'}),/-2\.54,0\.95 2\.54,0\.95/);
  assert.match(exportKiCad(resistor),/\(xy -1\.77 0\.89\)/);
  assert.match(exportKiCad(resistor,undefined,{resistorStyle:'iec'}),/\(xy -2\.54 -0\.95\) \(xy 2\.54 -0\.95\)/);
  const parts=project(makeComponent('inductor',3,0),makeComponent('transistor',8,0));
  assert.match(schematicSVG(parts),/A0\.635 0\.635/);
  assert.match(schematicSVG(parts),/r="2\.35"/);
  assert.equal((exportKiCad(parts).match(/\(arc \(start /g)??[]).length,4);
});
