import { buildConnectivity } from './copper.js';
export { buildConnectivity };

export const footprintKinds = [
  {id:'resistor', label:'Resistor', prefix:'R'},
  {id:'capacitor', label:'Capacitor', prefix:'C'},
  {id:'diode', label:'Diode', prefix:'D'},
  {id:'led', label:'LED', prefix:'D'},
  {id:'inductor', label:'Inductor', prefix:'L'},
  {id:'crystal', label:'Crystal', prefix:'Y'},
  {id:'fuse', label:'Fuse', prefix:'F'},
  {id:'transistor', label:'NPN transistor', prefix:'Q'},
  {id:'connector', label:'Pin header', prefix:'J'},
  {id:'ic', label:'Integrated circuit', prefix:'U'}
];
const kinds=new Map(footprintKinds.map(entry=>[entry.id,entry]));

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes=new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for(let i=0;i<16;i++) bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const s=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-');
}
export function makeComponent(kind,x,y,layer='top',ref,value,pinCount) {
  const def=kinds.get(kind);
  if (!def) throw new Error('Unknown footprint: '+kind);
  const count=pinCount ?? (kind==='ic'?8:4);
  if (pinCount!==undefined && (!['ic','connector'].includes(kind) || !Number.isInteger(count) || count<1 || count>128)) {
    throw new Error('Headers and ICs support 1 to 128 pins.');
  }
  let offsets=[[-1.15,0],[1.15,0]], w=1.2,h=1.4;
  if (kind==='transistor') offsets=[[-1,-0.95],[-1,0.95],[1,0]];
  if (kind==='ic') {
    w=1.45; h=0.64;
    const left=Math.ceil(count/2), center=(left-1)/2;
    offsets=Array.from({length:count},(_,i)=>i<left?[-2.7,(i-center)*1.27]:[2.7,(count-1-i-center)*1.27]);
  }
  if (kind==='connector') {
    w=h=1.7;
    offsets=Array.from({length:count},(_,i)=>[(i-(count-1)/2)*2.54,0]);
  }
  const pins=offsets.map(([dx,dy],i)=>({
    number:String(i+1),x:x+dx,y:y+dy,w,h,
    shape:kind==='connector' && i>0?'circle':'rect',
    ...(kind==='connector'?{through:true,drill:0.9}:{})
  }));
  return {id:uuid(),type:'component',kind,x,y,layer,ref:ref||def.prefix+'1',value:value??def.label,pins};
}
const xml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
const qs=s=>'"'+String(s??'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\r\n\t]/g,' ')+'"';
const num=n=>Number(n.toFixed(5));

function symbolFor(comp) {
  let pins=[], lines=[];
  const ordered=[...(comp.pins || [])].sort((a,b)=>String(a.number).localeCompare(String(b.number),'en',{numeric:true}));
  const numbers=ordered.map(p=>String(p.number));
  const add=(...points)=>lines.push(points);
  const kind=comp.kind;
  const passive=['resistor','capacitor','inductor','diode','led','crystal','fuse'].includes(kind) && numbers.length===2;
  const transistor=kind==='transistor' && numbers.length===3;
  function pin(index,x,y,side,length,name='~') {
    pins.push({number:numbers[index],name,x,y,side,length});
  }
  if (passive) {
    const extent=kind==='capacitor'?0.6:kind==='crystal'?1.2:2.54;
    pin(0,-5.08,0,-1,5.08-extent);
    pin(1,5.08,0,1,5.08-extent);
    if (kind==='capacitor') {
      add([-.6,-1.8],[-.6,1.8]); add([.6,-1.8],[.6,1.8]);
    } else if (kind==='crystal') {
      add([-1.2,-1.7],[-1.2,1.7]); add([1.2,-1.7],[1.2,1.7]);
      add([-.55,-1.2],[.55,-1.2],[.55,1.2],[-.55,1.2],[-.55,-1.2]);
    } else if (kind==='resistor' || kind==='fuse') {
      if (kind==='fuse') add([-2.54,0],[2.54,0]);
      add([-2.54,-0.95],[2.54,-0.95],[2.54,0.95],[-2.54,0.95],[-2.54,-0.95]);
    } else if (kind==='inductor') {
      const coil=[];
      for (let i=0;i<=32;i++) coil.push([-2.54 + i*5.08/32,Math.abs(Math.sin(i*Math.PI/8))*1.12]);
      add(...coil);
    } else {
      // Generic diode uses conventional pin 1 = K, pin 2 = A.
      pins[0].name='K'; pins[1].name='A';
      add([-2.54,0],[-1.08,0]); add([1.08,0],[2.54,0]);
      add([1.08,1.25],[-1.08,0],[1.08,-1.25],[1.08,1.25]);
      add([-1.08,-1.25],[-1.08,1.25]);
      if (kind==='led') {
        for (const x of [0,1.4]) {
          add([x,1.4],[x+1.2,2.7],[x+0.58,2.52]);
          add([x+1.2,2.7],[x+1.15,2.02]);
        }
      }
    }
  } else if (transistor) {
    // B, C, E pin ordering is generic and can be edited in the footprint.
    pin(0,-5.08,0,-1,3.81,'B'); pin(1,5.08,2.54,1,2.54,'C'); pin(2,5.08,-2.54,1,2.54,'E');
    add([-1.27,-1.8],[-1.27,1.8]);
    add([-1.27,.45],[2.54,2.54]); add([-1.27,-.45],[2.54,-2.54]);
    add([1.05,-2.21],[2.54,-2.54],[1.66,-1.34]);
  } else {
    const single=kind==='connector', left=single?numbers.length:Math.ceil(numbers.length/2);
    const halfHeight=Math.max(2.54,left*1.27+0.6);
    add([-3.81,-halfHeight],[3.81,-halfHeight],[3.81,halfHeight],[-3.81,halfHeight],[-3.81,-halfHeight]);
    numbers.forEach((n,i)=>{
      const side=i<left?-1:1;
      const row=side<0?i:numbers.length-1-i;
      const y=(Math.floor((left-1)/2)-row)*2.54;
      pin(i,side*6.35,y,side,2.54,ordered[i].name || n);
      if (single) add([-1.0,y-.28],[-.45,y-.28],[-.45,y+.28],[-1,y+.28],[-1,y-.28]);
    });
  }
  let halfHeight=0;
  for (const line of lines) for (const p of line) halfHeight=Math.max(halfHeight,Math.abs(p[1]));
  return {pins,lines,halfHeight,passive,showNames:!passive && !transistor};
}

function layout(project, graph) {
  const parts=project.objects.filter(o=>o.type==='component');
  const nets=new Map(graph.nets.map(n=>[n.id,n]));
  const items=parts.map(comp=>{
    const glyph=symbolFor(comp);
    const connections=glyph.pins.map(pin=>nets.get(graph.byObject[comp.id+':'+pin.number])?.name || '');
    return {comp,glyph,connections};
  });
  const longest=graph.nets.reduce((max,n)=>Math.max(max,n.name.length),10);
  const colWidth=Math.max(60.96,Math.ceil((longest*1.4+25)/2.54)*2.54);
  const cols=Math.max(1,Math.min(3,items.length));
  let y=17.78;
  for (let i=0;i<items.length;i+=cols) {
    const row=items.slice(i,i+cols);
    const height=Math.ceil((Math.max(...row.map(item=>item.glyph.halfHeight))*2+17)/2.54)*2.54;
    row.forEach((item,j)=>{
      item.x=num(12.7+(j+0.5)*colWidth); item.y=num(y+height/2);
    });
    y+=height;
  }
  return {items,width:Math.max(95,25.4+cols*colWidth),height:Math.max(45,y+10.16)};
}

function svgText(x,y,content,size,color,anchor='middle',bold=false) {
  return '<text x="'+num(x)+'" y="'+num(y)+'" text-anchor="'+anchor+'" font-family="Arial, sans-serif" font-size="'+size+'" font-weight="'+(bold?'600':'400')+'" fill="'+color+'">'+xml(content)+'</text>';
}
export function schematicSVG(project,graph=buildConnectivity(project)) {
  const {items,width,height}=layout(project,graph);
  const out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+num(width)+' '+num(height)+'" role="img" aria-label="Reconstructed circuit schematic">'];
  out.push('<rect width="100%" height="100%" fill="#f5f9f7"/>');
  out.push(svgText(5.08,6.35,project.name || 'Circuit schematic',2.65,'#243d38','start',true));
  out.push(svgText(5.08,10.4,items.length+' components · '+graph.nets.length+' copper nets',1.9,'#536c66','start'));
  if (!items.length) out.push(svgText(width/2,height/2+4,'Place a footprint to add its schematic symbol.',2.5,'#536c66'));
  for (const {comp,glyph,connections,x,y} of items) {
    out.push(svgText(x,y-glyph.halfHeight-4.2,comp.ref,2.3,'#243d38','middle',true));
    out.push(svgText(x,y-glyph.halfHeight-1.45,comp.value,1.75,'#657773'));
    for (const line of glyph.lines) {
      const points=line.map(([dx,dy])=>num(x+dx)+','+num(y-dy)).join(' ');
      out.push('<polyline points="'+points+'" fill="none" stroke="#37534b" stroke-width=".32" stroke-linejoin="round"/>');
    }
    glyph.pins.forEach((p,i)=>{
      const px=x+p.x, py=y-p.y, end=px+p.side*3.81;
      out.push('<path d="M'+num(px-p.side*p.length)+' '+num(py)+' H'+num(px)+'" fill="none" stroke="#37534b" stroke-width=".26"/>');
      out.push('<path d="M'+num(px)+' '+num(py)+' H'+num(end)+'" fill="none" stroke="#288a67" stroke-width=".27"/>');
      out.push('<circle cx="'+num(end)+'" cy="'+num(py)+'" r=".34" fill="#288a67"/>');
      out.push(svgText(end+p.side*.75,py+.55,connections[i],1.65,'#186b52',p.side<0?'end':'start'));
      out.push(svgText(px-p.side*0.8,py-.45,p.number,1.1,'#62746e'));
    });
  }
  out.push('</svg>');
  return out.join('\n');
}

const effects=(size=1.27,justify='')=>'(effects (font (size '+size+' '+size+'))'+(justify?' (justify '+justify+')':'')+')';
const stroke='(stroke (width 0.254) (type default))';
const wireStroke='(stroke (width 0) (type default))';
function property(key,value,x,y,id) {
  return '(property '+qs(key)+' '+qs(value)+' (id '+id+') (at '+num(x)+' '+num(y)+' 0) '+effects()+')';
}
function librarySymbol(id,comp,glyph) {
  const entry=id.split(':')[1];
  const out=['(symbol '+qs(id),'(pin_names (offset 0.7)'+(glyph.showNames?'':' hide')+')','(in_bom yes) (on_board yes)'];
  out.push(property('Reference',kinds.get(comp.kind)?.prefix||'U',0,glyph.halfHeight+4.3,0));
  out.push(property('Value',entry,0,glyph.halfHeight+1.76,1));
  out.push('(symbol '+qs(entry+'_0_1'));
  for (const line of glyph.lines) {
    out.push('(polyline (pts '+line.map(([x,y])=>'(xy '+num(x)+' '+num(y)+')').join(' ')+') '+stroke+' (fill (type none)))');
  }
  out.push(') (symbol '+qs(entry+'_1_1'));
  for(const p of glyph.pins) out.push('(pin passive line (at '+num(p.x)+' '+num(p.y)+' '+(p.side<0?0:180)+') (length '+num(p.length)+') (name '+qs(p.name)+' '+effects(1)+') (number '+qs(p.number)+' '+effects(1)+'))');
  out.push('))');
  return out.join('\n');
}

export function exportKiCad(project, graph=buildConnectivity(project)) {
  const {items,width,height}=layout(project,graph);
  const sheet=uuid(), title=project.name || 'TraceMatrix', libs=new Map(), declarations=[];
  const out=['(kicad_sch (version 20230121) (generator tracematrix)','(uuid '+sheet+')',
    width<285 && height<188?'(paper "A4")':'(paper "User" '+Math.ceil(width+15)+' '+Math.ceil(height+25)+')',
    '(title_block (title '+qs(title)+'))','(lib_symbols'];
  for(const item of items) {
    const {comp,glyph}=item;
    const key=JSON.stringify([comp.kind,glyph.pins.map(p=>[p.number,p.name])]);
    if (!libs.has(key)) {
      const base=kinds.has(comp.kind)?comp.kind:'Generic';
      const id='TraceMatrix:'+base+'_'+(libs.size+1);
      libs.set(key,id);
      out.push(librarySymbol(id,comp,glyph));
    }
    declarations.push(libs.get(key));
  }
  out.push(')');
  items.forEach(({comp,glyph,connections,x,y},index)=>{
    out.push('(symbol (lib_id '+qs(declarations[index])+') (at '+num(x)+' '+num(y)+' 0) (unit 1) (in_bom yes) (on_board yes) (uuid '+uuid()+')');
    out.push(property('Reference',comp.ref,x,y-glyph.halfHeight-4.3,0));
    out.push(property('Value',comp.value,x,y-glyph.halfHeight-1.76,1));
    for (const p of glyph.pins) out.push('(pin '+qs(p.number)+' (uuid '+uuid()+'))');
    out.push('(instances (project '+qs(title)+' (path "/'+sheet+'" (reference '+qs(comp.ref)+') (unit 1)))))');
    glyph.pins.forEach((p,i)=>{
      if (!connections[i]) return;
      const px=num(x+p.x), py=num(y-p.y), end=num(px+p.side*3.81);
      out.push('(wire (pts (xy '+px+' '+py+') (xy '+end+' '+py+')) '+wireStroke+' (uuid '+uuid()+'))');
      out.push('(label '+qs(connections[i])+' (at '+end+' '+py+' '+(p.side<0?0:180)+') '+effects(1.0,(p.side<0?'left':'right')+' bottom')+' (uuid '+uuid()+'))');
    });
  });
  out.push('(sheet_instances (path "/" (page "1")))',' )');
  return out.join('\n')+'\n';
}

export function exportNetlist(project,graph=buildConnectivity(project)) {
  const out=['<?xml version="1.0" encoding="UTF-8"?>','<export version="D">','<design><source>'+xml(project.name)+'</source><tool>TraceMatrix</tool></design>','<components>'];
  for (const c of project.objects.filter(o=>o.type==='component')) {
    out.push('  <comp ref="'+xml(c.ref)+'"><value>'+xml(c.value)+'</value><libsource lib="TraceMatrix" part="'+xml(c.kind)+'"/></comp>');
  }
  out.push('</components>','<nets>');
  graph.nets.forEach((net,i)=>{
    out.push('  <net code="'+(i+1)+'" name="'+xml(net.name)+'">');
    for (const p of net.pins) out.push('    <node ref="'+xml(p.ref)+'" pin="'+xml(p.number)+'"/>');
    out.push('  </net>');
  });
  out.push('</nets>','</export>');
  return out.join('\n')+'\n';
}
