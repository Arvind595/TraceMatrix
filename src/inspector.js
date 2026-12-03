import {icon} from './icons.js';
import {esc,num,button,field,numeric,selectField} from './shared.js';

export const TOOLS=[
  ['select','Select','V','Click to select · Drag to move'],['pan','Pan','H','Drag to pan · Scroll to zoom'],
  ['track','Track','T','Click track vertices · Enter or double-click to finish'],['via','Via','I','Click to place a full through via'],
  ['pad','Pad','P','Click to place a copper pad'],['component','Footprint','C','Click to place a component footprint'],
  ['pour','Pour','G','Click polygon corners · Enter or double-click to finish'],['erase','Erase','E','Click an object to erase it']
];
const netColors=['#719c64','#c0a257','#699cbe','#ac82ae','#87a999','#c78b62'];
const section=(title,body)=>`<section class="panel-section"><h2>${title}</h2>${body}</section>`;
const detail=(name,value)=>`<div class="detail-row"><span>${esc(name)}</span><span>${esc(value)}</span></div>`;
export function stackArt(layers){
  const visible=layers.filter(l=>l.visible!==false);
  return `<svg viewBox="0 0 75 56" role="img" aria-label="Board layer stack">${[...visible].reverse().map((l,i)=>{
    const y=31-i*5;
    return `<g transform="translate(0 ${y})"><path d="M4 2 34-11 69 1 38 16z" fill="${esc(l.color)}" stroke="#606f59" stroke-width=".8"/><path d="m4 2 34 14L69 1v2L38 18 4 4z" fill="#72866b" stroke="#54694f" stroke-width=".6"/><path d="m13 1 10-4 4 2 9-4 13 5 7-3m-36 8 8-4 7 2 8-3m-7 8 4-2 6 1 9-4" fill="none" stroke="#4f6655" stroke-width="1.2"/><g fill="#4f6655"><circle cx="14" cy="1" r="1"/><circle cx="36" cy="9" r="1"/><circle cx="56" cy="-3" r="1"/></g></g>`}).join('')}</svg>`;
}
function overview(p){
  return section('Board overview',`<div class="summary-card">${stackArt(p.layers)}<div><strong>${p.layers.length}-layer PCB</strong><small>Through vias</small></div></div>${detail('Dimensions',num(p.width)+' × '+num(p.height)+' mm')}${detail('Active units','Millimeters')}`);
}
function stats(p,g){
  const count=t=>p.objects.filter(o=>o.type===t).length;
  return section('Board statistics','<div class="summary-stats">'+[[count('component'),'Components'],[g.nets.length,'Nets'],[count('track'),'Tracks'],[count('via'),'Vias']].map(([v,k])=>`<div class="stat"><strong>${v}</strong><small>${k}</small></div>`).join('')+'</div>');
}
function nets(g,highlight){
  const named=g.nets.slice().sort((a,b)=>b.pins.length-a.pins.length||a.name.localeCompare(b.name));
  const list=named.slice(0,5).map((n,i)=>`<button data-action="highlight" data-id="${esc(n.id)}" class="net-row ${n.id===highlight?'active':''}" title="Highlight ${esc(n.name)}"><span class="net-dot" style="background:${netColors[i%6]}"></span>${esc(n.name)}<small>${n.pins.length} pins</small></button>`).join('');
  return `<section class="panel-section"><div class="section-title"><h2>Net explorer</h2><button class="text-button" data-action="view-netlist">View all ${icon('chevron-right')}</button></div>${list||'<p class="subtle">Add copper to create a net.</p>'}</section>`;
}
function editObject(p,o,g){
  const layer=p.layers.map(l=>[l.id,l.name]);
  const type={track:'Track',pad:'Pad',via:'Through via',pour:'Copper pour',component:'Footprint'}[o.type];
  let fields='';
  if(o.type==='component'){
    fields+=field('ref','Reference',o.ref,'text','required maxlength="32"')+field('value','Value',o.value,'text','maxlength="100"');
  }
  if(o.layer!=='all')fields+=selectField('layer','Copper layer',layer,o.layer);
  if(o.type==='track')fields+=numeric('width','Track width (mm)',o.width,.001);
  if(o.type==='via')fields+='<div class="field-row">'+numeric('diameter','Land Ø (mm)',o.diameter,.001)+numeric('drill','Drill Ø (mm)',o.drill,.001)+'</div>';
  if(o.type==='pad')fields+='<div class="field-row">'+numeric('w','Width (mm)',o.w,.001)+numeric('h','Height (mm)',o.h,.001)+'</div>'+selectField('shape','Pad shape',[['circle','Round'],['rect','Rectangle'],['obround','Obround']],o.shape);
  if('x' in o)fields+='<div class="field-row">'+numeric('x','X (mm)',o.x)+numeric('y','Y (mm)',o.y)+'</div>';
  if(o.type!=='component'){
    const net=g.nets.find(n=>n.id===g.byObject[o.id]);
    fields+=field('netName','Net label',o.netName||'','text',`maxlength="100" placeholder="${esc(net?.name||'Auto name')}"`);
  }else{
    fields+='<details><summary>Pin labels ('+o.pins.length+')</summary><div class="pin-fields">'+o.pins.map((pin,i)=>field('pin'+i,'Pin '+pin.number,pin.netName||'','text','maxlength="100"')).join('')+'</div></details>';
  }
  const adjust=o.type==='component'?button('pin-layout','Edit pin layout','component','btn compact'):['track','pour','pad'].includes(o.type)&&!o.through?button('cut-area','Cut copper area','pour','btn compact'):'';
  return section(esc(o.type==='component'?o.ref+' · Footprint':type),`<form id="object-editor">${fields}<div class="toolbar-row"><button class="btn primary compact" type="submit">Apply</button>${button('delete','Delete','trash','btn compact danger')}${adjust}</div></form>`);
}
function editTemplate(t,p){
  const locked=t.kind==='gerber';
  let fields='';
  if(!locked)fields+=selectField('layer','Board side',[['top','Top copper'],['bottom','Bottom copper']],t.layer)+'<div class="field-row">'+numeric('x','X offset (mm)',t.x??0)+numeric('y','Y offset (mm)',t.y??0)+'</div>'+numeric('width','Image width (mm)',t.width,.01)+numeric('rotation','Rotation (degrees)',t.rotation??0)+`<label class="check-field"><input type="checkbox" name="mirrorX" ${t.mirrorX?'checked':''}>Mirror horizontally</label>`;
  fields+=numeric('opacity','Opacity (0–1)',t.opacity??.7,0,.05).replace('required','max="1" required');
  return section('Reference properties',`<p class="subtle ref-name">${esc(t.name)}</p><form id="template-editor">${fields}<div class="toolbar-row"><button class="btn primary compact">Apply</button>${button('remove-template','Remove','trash','btn compact')}</div></form>`);
}
export function inspector(p,g,state){
  const obj=p.objects.find(o=>o.id===state.selectedId),ref=p.templates.find(t=>t.id===state.templateId);
  const settings={track:[['trackWidth','Width (mm)']],pad:[['padSize','Pad size (mm)']],via:[['viaDiameter','Land Ø (mm)'],['viaDrill','Drill Ø (mm)']]}[state.tool];
  let head=ref?editTemplate(ref,p):obj?editObject(p,obj,g):'';
  if(!head&&settings)head=section(esc(TOOLS.find(t=>t[0]===state.tool)[1])+' settings',`<form id="tool-settings">${settings.map(([k,l])=>numeric(k,l,state[k],.001)).join('')}<button class="btn compact">Apply</button></form>`);
  if(!head&&state.tool==='component')head=section('Place footprint','<p class="subtle">Click the board to choose a symbol and place its pins.</p>');
  if(!head&&state.highlight){
    const net=g.nets.find(n=>n.id===state.highlight);
    if(net)head=section('Highlighted net',`<strong class="mono">${esc(net.name)}</strong>${detail('Connected pins',net.pins.length)}<p class="subtle">${net.pins.map(p=>esc(p.ref+'.'+p.number)).join(', ')}</p>${button('clear-highlight','Clear highlight','close','btn compact')}`);
  }
  return (head||overview(p))+stats(p,g)+nets(g,state.highlight);
}
