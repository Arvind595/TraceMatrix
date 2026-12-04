import { buildConnectivity } from './copper.js';
import {componentIconURL} from './component-icons.js';
import {componentCatalog,catalogByKind} from './component-catalog.js';
import {catalogSchematic,pinVector} from './catalog-schematic.js';
export { buildConnectivity };

export const footprintKinds = [
  ...componentCatalog,
  {id:'connector',label:'Pin header',prefix:'J',category:'Connections'},
  {id:'ic',label:'Integrated circuit',prefix:'U',category:'Logic & ICs'},
];
const kinds=new Map(footprintKinds.map(entry=>[entry.id,entry]));
const legacyKinds=new Set(['resistor','capacitor','diode','led','inductor','crystal','fuse','transistor','connector','ic']);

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
  const def=kinds.get(kind)??catalogByKind.get(kind);
  if (!def) throw new Error('Unknown footprint: '+kind);
  kind=def.id;
  const count=pinCount ?? (kind==='ic'?8:4);
  if (pinCount!==undefined && (!['ic','connector'].includes(kind) || !Number.isInteger(count) || count<1 || count>128)) {
    throw new Error('Headers and ICs support 1 to 128 pins.');
  }
  if(!legacyKinds.has(kind)){
    const single=def.terminals.length===1;
    const pins=def.terminals.map(([name,px,py],index)=>({
      number:String(index+1),name,
      x:x+(single?0:(px-48)*.055),y:y+(single?0:(py-32)*.085),
      w:single?1.4:1.05,h:single?1.4:.72,shape:single?'circle':'rect',
    }));
    return {id:uuid(),type:'component',kind,x,y,layer,ref:ref||def.prefix+'1',value:value??def.label,pins,
      ...(single?{graphic:{style:'marker'}}:{})};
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
export function makeCustomComponent(symbol,x,y,layer,ref,value=symbol.name) {
  const part=makeComponent('ic',x,y,layer,ref,value,symbol.pins.length);
  part.kind='custom';
  part.pins=part.pins.map((pin,i)=>({...pin,number:symbol.pins[i].number,name:symbol.pins[i].name,symbolSide:symbol.pins[i].side}));
  return part;
}
const xml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
const qs=s=>'"'+String(s??'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\r\n\t]/g,' ')+'"';
const num=n=>Number(n.toFixed(5));

function symbolFor(comp, resistorStyle) {
  const pins=[], lines=[], arcs=[], circles=[];
  const ordered=[...(comp.pins || [])];
  if(comp.kind!=='custom')ordered.sort((a,b)=>String(a.number).localeCompare(String(b.number),'en',{numeric:true}));
  const catalog=catalogSchematic(comp.kind,ordered,resistorStyle);
  if(catalog)return catalog;
  const numbers=ordered.map(p=>String(p.number));
  const add=(...points)=>lines.push(points);
  const kind=comp.kind==='npn-transistor'?'transistor':comp.kind;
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
      if (kind==='resistor' && resistorStyle!=='iec') {
        add([-2.54,0],[-2.12,0],[-1.77,.89],[-1.06,-.89],[-.35,.89],[.35,-.89],[1.06,.89],[1.77,-.89],[2.12,0],[2.54,0]);
      } else add([-2.54,-.95],[2.54,-.95],[2.54,.95],[-2.54,.95],[-2.54,-.95]);
    } else if (kind==='inductor') {
      for(let i=0;i<4;i++){
        const x=-2.54+i*1.27;
        arcs.push([[x,0],[x+.635,.635],[x+1.27,0]]);
      }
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
    add([.55,-2.1],[1.7,-2.08],[1.07,-1.16]);
    circles.push([.05,0,2.35]);
  } else if(kind==='custom') {
    const sides=[ordered.filter(pin=>pin.symbolSide!=='right'),ordered.filter(pin=>pin.symbolSide==='right')];
    const height=Math.max(2.54,(Math.max(...sides.map(side=>side.length))-1)*1.27+2);
    const longestName=Math.max(0,...ordered.map(pin=>(pin.name||'').length));
    const edge=Math.max(5.08,Math.ceil((longestName*.65+1)/1.27)*1.27);
    add([-edge,-height],[edge,-height],[edge,height],[-edge,height],[-edge,-height]);
    for(const [index,group] of sides.entries()){
      const side=index===0?-1:1;
      for(const [row,p] of group.entries()){
        const y=(Math.floor((group.length-1)/2)-row)*2.54;
        pins.push({number:String(p.number),name:p.name||'~',x:side*(edge+2.54),y,side,length:2.54});
      }
    }
  } else {
    const single=kind==='connector', left=single?numbers.length:Math.ceil(numbers.length/2);
    const halfHeight=Math.max(2.54,left*1.27+0.6);
    const edge=single?1.6:3.81;
    add([-edge,-halfHeight],[edge,-halfHeight],[edge,halfHeight],[-edge,halfHeight],[-edge,-halfHeight]);
    numbers.forEach((n,i)=>{
      const side=i<left?-1:1;
      const row=side<0?i:numbers.length-1-i;
      const y=(Math.floor((left-1)/2)-row)*2.54;
      pin(i,side*6.35,y,side,single?5.45:2.54,ordered[i].name || '~');
      if (single) add([-.9,y-.28],[.9,y-.28],[.9,y+.28],[-.9,y+.28],[-.9,y-.28]);
    });
  }
  const halfHeight=Math.max(0,...lines.concat(arcs).flat().map(([,y])=>Math.abs(y)),...circles.map(([,y,r])=>Math.abs(y)+r),...pins.map(p=>Math.abs(p.y)));
  return {pins,lines,arcs,circles,halfHeight,hideNumbers:passive,showNames:!passive && !transistor && kind!=='connector'};
}

function layout(project, graph, resistorStyle) {
  const parts=project.objects.filter(o=>o.type==='component');
  const nets=new Map(graph.nets.map(n=>[n.id,n]));
  const items=parts.map(comp=>{
    const glyph=symbolFor(comp,resistorStyle);
    const connections=glyph.pins.map(pin=>nets.get(graph.byObject[comp.id+':'+pin.number])?.name || '');
    return {comp,glyph,connections};
  });
  const longest=graph.nets.reduce((max,n)=>Math.max(max,n.name.length),10);
  const reach=items.reduce((max,item)=>Math.max(max,...item.glyph.pins.map(p=>Math.abs(p.x)+3.81)),10.16);
  const colWidth=Math.max(60.96,Math.ceil((longest*1.4+2*reach+4.68)/2.54)*2.54);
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
function symbolArtwork(glyph) {
  const lines=glyph.lines.map(line=>`<polyline points="${line.map(([x,y])=>`${num(x)},${num(-y)}`).join(' ')}"/>`);
  const arcs=glyph.arcs.map(([[x,y],,[endX,endY]])=>{
    const r=num((endX-x)/2);
    return `<path d="M${num(x)} ${num(-y)} A${r} ${r} 0 0 1 ${num(endX)} ${num(-endY)}"/>`;
  });
  const circles=glyph.circles.map(([x,y,r,filled])=>`<circle cx="${x}" cy="${-y}" r="${r}"${filled?' fill="currentColor"':''}/>`);
  const fills=(glyph.fills??[]).map(line=>`<polygon fill="currentColor" points="${line.map(([x,y])=>`${num(x)},${num(-y)}`).join(' ')}"/>`);
  const marks=(glyph.marks??[]).map(([x,y,size,value])=>`<text x="${x}" y="${-y}" font-family="Arial, sans-serif"
    font-size="${size}" text-anchor="middle" dominant-baseline="central" stroke="none" fill="currentColor">${xml(value)}</text>`);
  return [...lines,...arcs,...circles,...fills,...marks].join('');
}

export function symbolPreview(symbol, resistorStyle) {
  const kind=typeof symbol==='string'?symbol:symbol.kind??'custom';
  const asset=componentIconURL(kind,resistorStyle);
  if(asset)return `<img class="symbol-preview" src="${xml(asset)}" width="96" height="64" alt="" aria-hidden="true">`;

  const custom=kind==='custom'&&typeof symbol==='object';
  const count=kind==='transistor'?3:kind==='ic'?4:2;
  const pins=custom?symbol.pins.map(p=>({...p,symbolSide:p.symbolSide??p.side})):
    Array.from({length:count},(_,i)=>({number:String(i+1)}));
  const glyph=symbolFor({kind,pins},resistorStyle);
  const height=custom?Math.max(5,glyph.halfHeight+1):5;
  const width=custom?Math.max(7,...glyph.pins.map(p=>Math.abs(p.x)+1)):7;
  const leads=glyph.pins.map(p=>`<path d="M${p.x} ${-p.y} H${num(p.x-p.side*p.length)}"/>`).join('');
  return `<svg class="symbol-preview" viewBox="${-width} ${-height} ${width*2} ${height*2}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".4" stroke-linejoin="round">${symbolArtwork(glyph)}${leads}</svg>`;
}

export function schematicSVG(project,graph=buildConnectivity(project),{resistorStyle='ansi',interactive=false,selectedId,selectedNet}={}) {
  const {items,width,height}=layout(project,graph,resistorStyle);
  const out=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(height)}" role="${interactive?'group':'img'}" aria-label="Reconstructed circuit schematic">`];
  const ink='#17212d', annotation='#35485d', wire='#245945';
  out.push('<rect width="100%" height="100%" fill="white"/>');
  out.push(svgText(5.08,6.35,project.name || 'Circuit schematic',2.65,ink,'start',true));
  if (!items.length) out.push(svgText(width/2,height/2+4,'Place a footprint to add its schematic symbol.',2.5,annotation));
  for (const {comp,glyph,connections,x,y} of items) {
    if(interactive){
      out.push(`<g class="schematic-item${selectedId===comp.id?' active':''}" data-action="select-object" data-id="${xml(comp.id)}" tabindex="0" role="button" aria-label="Inspect ${xml(comp.ref)}">
        <rect class="schematic-hit" x="${x-8}" y="${y-glyph.halfHeight-6}" width="16" height="${2*glyph.halfHeight+8}" rx=".6" fill="transparent"/>`);
    }
    out.push(svgText(x,y-glyph.halfHeight-4.2,comp.ref,2.3,ink,'middle',true));
    out.push(svgText(x,y-glyph.halfHeight-1.45,comp.value,1.75,annotation));
    out.push(`<g transform="translate(${x} ${y})" fill="none" color="${ink}" stroke="${ink}" stroke-width=".254" stroke-linejoin="round">${symbolArtwork(glyph)}</g>`);
    glyph.pins.forEach((p,i)=>{
      const px=x+p.x, py=y-p.y;
      const [dx,up]=pinVector(p),dy=-up;
      const ex=px+dx*3.81,ey=py+dy*3.81,ix=px-dx*p.length,iy=py-dy*p.length;
      out.push(`<path d="M${num(ix)} ${num(iy)} L${num(px)} ${num(py)}" fill="none" stroke="${ink}" stroke-width=".254"/>`);
      if(connections[i]){
        const selected=connections[i]===selectedNet, netColor=selected?'#075fba':wire;
        out.push(`<path d="M${num(px)} ${num(py)} L${num(ex)} ${num(ey)}" fill="none" stroke="${netColor}" stroke-width="${selected?.45:.254}"/>`);
        out.push(svgText(ex+(dx||1)*.45,ey-.48,connections[i],1.65,netColor,dx<0?'end':'start',selected));
      }
      if(!glyph.hideNumbers)out.push(svgText((px+ix)/2,py-.38,p.number,1.05,annotation));
      if(glyph.showNames && p.name!=='~')out.push(svgText(ix-dx*.4,py+.37,p.name,1.0,ink,dx<0?'start':'end'));
    });
    if(interactive)out.push('</g>');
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
  if(glyph.hideNumbers)out.push('(pin_numbers hide)');
  out.push(property('Reference',kinds.get(comp.kind)?.prefix||'U',0,glyph.halfHeight+4.3,0));
  out.push(property('Value',entry,0,glyph.halfHeight+1.76,1));
  out.push('(symbol '+qs(entry+'_0_1'));
  for (const line of glyph.lines) {
    out.push('(polyline (pts '+line.map(([x,y])=>'(xy '+num(x)+' '+num(y)+')').join(' ')+') '+stroke+' (fill (type none)))');
  }
  for (const [[x,y],[mx,my],[ex,ey]] of glyph.arcs) {
    out.push(`(arc (start ${num(x)} ${num(y)}) (mid ${num(mx)} ${num(my)}) (end ${num(ex)} ${num(ey)}) ${stroke} (fill (type none)))`);
  }
  for (const [x,y,r,filled] of glyph.circles) {
    out.push(`(circle (center ${x} ${y}) (radius ${r}) ${stroke} (fill (type ${filled?'outline':'none'})))`);
  }
  for(const line of glyph.fills??[]){
    const pts=line.map(([x,y])=>`(xy ${num(x)} ${num(y)})`).join(' ');
    out.push(`(polyline (pts ${pts}) ${stroke} (fill (type outline)))`);
  }
  for(const [x,y,size,value] of glyph.marks??[]){
    out.push(`(text ${qs(value)} (at ${num(x)} ${num(y)} 0) ${effects(size)})`);
  }
  out.push(') (symbol '+qs(entry+'_1_1'));
  for(const p of glyph.pins) out.push('(pin passive line (at '+num(p.x)+' '+num(p.y)+' '+pinVector(p)[2]+') (length '+num(p.length)+') (name '+qs(p.name)+' '+effects(1)+') (number '+qs(p.number)+' '+effects(1)+'))');
  out.push('))');
  return out.join('\n');
}

export function exportKiCad(project, graph=buildConnectivity(project), {resistorStyle='ansi'}={}) {
  const {items,width,height}=layout(project,graph,resistorStyle);
  const sheet=uuid(), title=project.name || 'TraceMatrix', libs=new Map(), declarations=[];
  const out=['(kicad_sch (version 20230121) (generator tracematrix)','(uuid '+sheet+')',
    width<285 && height<188?'(paper "A4")':'(paper "User" '+Math.ceil(width+15)+' '+Math.ceil(height+25)+')',
    '(title_block (title '+qs(title)+'))','(lib_symbols'];
  for(const item of items) {
    const {comp,glyph}=item;
    const key=JSON.stringify([comp.kind,glyph.pins.map(p=>[p.number,p.name,p.side,p.direction])]);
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
      const px=num(x+p.x),py=num(y-p.y);
      const [dx,up,rotation]=pinVector(p),ex=num(px+dx*3.81),ey=num(py-up*3.81);
      out.push('(wire (pts (xy '+px+' '+py+') (xy '+ex+' '+ey+')) '+wireStroke+' (uuid '+uuid()+'))');
      out.push('(label '+qs(connections[i])+' (at '+ex+' '+ey+' '+rotation+') '+effects(1.0,(dx>0||up<0?'right':'left')+' bottom')+' (uuid '+uuid()+'))');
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
