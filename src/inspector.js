import {icon} from './icons.js';
import {rasterFabrication,rasterRoles} from './raster-gerber.js';
import {symbolPreview} from './electrical.js';
import {esc, num, button, field, numeric, selectField} from './shared.js';

export const TOOLS = [
  ['select', 'Select', 'V', 'Click to inspect an object or drag to move it.'],
  ['pan', 'Pan', 'H', 'Drag to pan. Scroll to zoom.'],
  ['track', 'Trace', 'T', 'Click to add trace points. Press Enter to finish.'],
  ['via', 'Via', 'I', 'Click a plated hole to place a through via.'],
  ['pad', 'Pad', 'P', 'Click to place a copper pad.'],
  ['component', 'Part', 'C', 'Click to position a component footprint.'],
  ['pour', 'Pour', 'G', 'Click to add polygon vertices. Press Enter to finish.'],
  ['testpoint', 'Probe', 'B', 'Click to mark a test point on the active layer.'],
  ['measure', 'Measure', 'M', 'Click two points to measure their separation.'],
  ['erase', 'Erase', 'E', 'Click the object you want to remove.'],
];

const toolIcons = {measure:'ruler', testpoint:'via'};
const netColors = ['#168378','#487aab','#905faf','#ad7540','#5c8060','#b55268'];
const typeNames = {track:'Copper trace', pad:'Copper pad', via:'Through via', pour:'Copper pour', component:'Component'};
const typeFilters = [['track','Traces'],['pad','Pads'],['via','Through vias'],['pour','Pours'],['component','Components'],['testpoint','Test points']];

const pressed = value => `aria-pressed="${Boolean(value)}"`;
const checked = value => value ? 'checked' : '';
const swatch = color => `<i class="swatch" style="background:${esc(color)}" aria-hidden="true"></i>`;
const detail = (key, value) => `<div class="property-value"><span>${esc(key)}</span><strong>${esc(value)}</strong></div>`;

export function toolRail(active, disabled) {
  return TOOLS.map(([id, label, shortcut]) =>
    `<button class="rail-button" data-action="use-tool" data-id="${id}" ${pressed(id===active)} ${disabled?'disabled':''} title="${label} (${shortcut})" aria-label="${label} (${shortcut})">${icon(toolIcons[id]??id)}<small>${label}</small></button>`
  ).join('');
}

function visibilityButton(action, item, visible) {
  const label = `${visible?'Hide':'Show'} ${item.name}`;
  return `<button type="button" class="icon-button" data-action="${action}" data-id="${esc(item.id)}" title="${esc(label)}" aria-label="${esc(label)}">${icon(visible?'eye':'eye-off')}</button>`;
}

export function sourceControls(project, state) {
  const photo = state.mode==='photo';
  const references = project.templates.filter(t => photo ? t.kind!=='gerber' : t.kind==='gerber');
  const referenceRows = references.map(t =>
    `<div class="layer-row ${t.id===state.templateId?'active':''} ${t.visible===false?'muted':''}">
      <button type="button" class="layer-select" data-action="reference" data-id="${esc(t.id)}" title="${esc(t.name)}">${icon(photo?'image':'file',15)}<span class="clip">${esc(t.name)}</span></button>
      ${visibilityButton('reference-visible',t,t.visible!==false)}
    </div>`
  ).join('');
  const hasPair = references.some(t=>t.layer==='top') && references.some(t=>t.layer==='bottom');
  const actions = photo&&project.rasterLayers?.length?button('import-photo','Load board photos','image','btn compact'):photo
    ? `${button('import-photo','Load photos','import','btn compact')}${button('align','Align landmarks','fit','btn compact')}${button('image-adjustments','Image adjustments','sliders','btn compact')}${button('trace-photo','Auto trace','wand','btn compact')}`
    : `${button('import-gerber','Load Gerbers','import','btn compact')}${references.length?button('trace-photo','Restore reference copper','layers','btn compact'):''}`;
  const mix = photo && hasPair ? `<section class="panel-block"><h2>Photo overlay</h2>
      <label class="source-options"><span class="mix-line"><span>Back image blend</span><output class="mix-value" for="photo-mix" id="mix-value">${state.mix}%</output></span>
        <input class="mix-slider" type="range" min="0" max="100" value="${state.mix}" id="photo-mix">
        <span class="mix-line"><span>Front</span><span>Back</span></span></label>
      <label class="check-field"><input type="checkbox" id="cycle-photos" ${checked(state.cycle)}> Cycle blend</label></section>` : '';
  const raster=photo?`<section class="panel-block">
      <h2>Gerber images</h2>
      <div class="source-actions">
        ${button('import-raster','Load Gerber images','image','btn compact')}
        ${button('raster-demo','Open image demo','board','btn compact')}
        ${project.rasterLayers?.length?button('raster-edit','Edit raster mask','sliders','btn compact')+
          button('raster-analyze','Analyze images','wand','btn primary compact'):''}
      </div>
      ${project.rasterDirty?'<p class="source-description">Analyze again to update copper from the edited masks.</p>':''}
    </section>`:'';
  return `<section class="panel-block"><h2>Input mode</h2>
    <div class="mode-switch" aria-label="Input mode">
      <button data-action="source-mode" data-id="photo" ${pressed(photo)}>${icon('image',15)} Photos</button>
      <button data-action="source-mode" data-id="gerber" ${pressed(!photo)}>${icon('layers',15)} Gerber</button>
    </div>
    <p class="source-description">${photo?(project.rasterLayers?.length?'Analyze the registered raster layers or edit their masks.':'Align the front and back photos, then trace visible copper.'):'Import copper artwork and plated drills from a fabrication set.'}</p>
    <div class="source-actions">${actions}
      ${!photo&&project.demoId==='example-gerber'?button('demo-guide','Explore example','board','btn compact'):''}</div>
    ${referenceRows?`<div class="reference-list">${referenceRows}</div>`:''}
    </section>${raster}${mix}`;
}

export function layerControls(project, state) {
  const rows = project.layers.map(layer =>
    `<div class="layer-row ${layer.id===state.layer?'active':''} ${layer.visible===false?'muted':''}">
      <button type="button" class="layer-select" data-action="layer" data-id="${layer.id}" ${pressed(layer.id===state.layer)}>${swatch(layer.color)}<span class="clip">${esc(layer.name)}</span></button>
      ${visibilityButton('layer-visible',layer,layer.visible!==false)}
    </div>`
  ).join('');
  const fabrication=rasterFabrication(project).map(layer=>{
    const info=rasterRoles[layer.id];
    return `<div class="layer-row ${state.artworkFocus===layer.id?'active':''} ${layer.visible===false?'muted':''}">
      <button type="button" class="layer-select" data-action="artwork-focus" data-id="${layer.id}" aria-pressed="${state.artworkFocus===layer.id}" title="View only ${info.name}">${swatch(info.color)}<span class="clip">${info.name}</span></button>
      ${visibilityButton('artwork-visible',{...layer,name:info.name},layer.visible!==false)}
    </div>`;
  }).join('');
  const visibility = typeFilters.map(([type,label]) =>
    `<label class="check-field"><input type="checkbox" data-show-type="${type}" ${checked(!state.hiddenTypes.includes(type))}> ${label}</label>`
  ).join('');
  return `<section class="panel-block"><h2>Signal layers</h2>${rows}</section>
    ${fabrication?`<section class="panel-block"><h2>Fabrication layers</h2>${fabrication}</section>`:''}
    <section class="panel-block annotation-filter"><details ${state.filtersOpen?'open':''}><summary>Visibility and snapping</summary>
      <div class="source-options">
        ${visibility}
        <label class="check-field"><input type="checkbox" id="show-refs" ${checked(state.showTemplates)}> Reference images</label>
        <label class="check-field"><input type="checkbox" id="show-silk" ${checked(state.showSilk)}> Silkscreen</label>
        <label class="check-field"><input type="checkbox" id="show-snap" ${checked(state.snap)}> Snap to grid and pads</label>
      </div>
    </details></section>`;
}

function matches(value, query) {
  return String(value??'').toLowerCase().includes(query.trim().toLowerCase());
}

export function filterNets(graph, query) {
  return graph.nets.filter(net=>matches(net.name,query)||net.pins.some(pin=>matches(`${pin.ref}.${pin.number}`,query)))
    .sort((a,b)=>Number(a.name===`Net-${a.id}`)-Number(b.name===`Net-${b.id}`)||b.pins.length-a.pins.length||a.name.localeCompare(b.name));
}

function pinLinks(pins) {
  return pins.map(pin=>`<button class="pin-link" data-action="select-object" data-id="${esc(pin.objectId)}" title="Inspect ${esc(pin.ref)}">${esc(`${pin.ref}.${pin.number}`)}</button>`).join('');
}

export function explorerRows(project, graph, state, pane) {
  if(pane==='parts'){
    const parts = project.objects.filter(o=>o.type==='component'&&matches(`${o.ref} ${o.value} ${o.kind}`,state.search.parts))
      .sort((a,b)=>a.ref.localeCompare(b.ref,undefined,{numeric:true}));
    return parts.length ? parts.map(part=>`<button class="explorer-row part-row" data-action="select-object" data-id="${esc(part.id)}">
      ${symbolPreview(part,state.resistorStyle)}<span class="part-name"><strong>${esc(part.ref)}</strong><small class="clip">${esc(part.value)}</small></span><small>${part.pins.length} pins</small></button>`).join('')
      : '<p class="subtle">No matching components.</p>';
  }
  const rows = filterNets(graph,state.search.nets);
  return rows.length ? rows.map((net,index)=>{
    const active = state.highlight===net.id;
    const count = net.pins.length ? `${net.pins.length} ${net.pins.length===1?'pin':'pins'}` : `${net.members.length} ${net.members.length===1?'item':'items'}`;
    return `<button class="explorer-row" data-action="highlight" data-id="${net.id}" ${pressed(active)}>
      <i class="net-dot" style="background:${netColors[index%netColors.length]}" aria-hidden="true"></i><strong class="clip" title="${esc(net.name)}">${esc(net.name)}</strong><small>${count}</small>
      </button>${active&&net.pins.length?`<div class="pin-links">${pinLinks(net.pins)}</div>`:''}`;
  }).join('') : '<p class="subtle">No matching nets.</p>';
}

export function explorer(project, graph, state, pane) {
  const parts = pane==='parts';
  const searchLabel = parts?'Find a reference or value':'Find a net or pin';
  const count = parts?project.objects.filter(o=>o.type==='component').length:graph.nets.length;
  return `<div class="explorer"><label class="search-field">${icon('search',16)}
    <input type="search" id="inspector-search" aria-label="${searchLabel}" placeholder="${searchLabel}" value="${esc(state.search[pane])}"></label>
    <div class="explorer-summary"><span>${count} ${parts?'component':'detected net'}${count===1?'':'s'}</span>
    ${!parts&&graph.warnings.length?`<button type="button" class="text-button" data-action="review">${graph.warnings.length} warnings</button>`:''}</div>
    <div class="explorer-list" id="inspector-rows">${explorerRows(project,graph,state,pane)}</div></div>`;
}

export function netTable(graph, query) {
  const rows = filterNets(graph,query);
  if(!rows.length)return '<tr><td colspan="3">No matching nets.</td></tr>';
  return rows.map(net=>`<tr><td><button type="button" class="text-button mono" data-action="highlight" data-id="${net.id}">${esc(net.name)}</button></td>
    <td>${net.members.length}</td><td>${net.pins.length?`<div class="pin-links">${pinLinks(net.pins)}</div>`:'—'}</td></tr>`).join('');
}

function objectFields(project, object, graph) {
  let fields = '';
  if(object.type==='component'){
    fields += field('ref','Reference',object.ref,'text','required maxlength="32"');
    fields += field('value','Value',object.value,'text','maxlength="100"');
  }
  if(object.layer!=='all') fields += selectField('layer','Copper layer',project.layers.map(l=>[l.id,l.name]),object.layer);
  if(object.type==='track') fields += numeric('width','Trace width (mm)',object.width,.001);
  if(object.type==='via') fields += `<div class="field-row">${numeric('diameter','Land Ø (mm)',object.diameter,.001)}${numeric('drill','Drill Ø (mm)',object.drill,.001)}</div>`;
  if(object.type==='pad'){
    fields += `<div class="field-row">${numeric('w','Width (mm)',object.w,.001)}${numeric('h','Height (mm)',object.h,.001)}</div>`;
    fields += selectField('shape','Shape',[['circle','Round'],['rect','Rectangle'],['obround','Obround']],object.shape);
  }
  if('x' in object) fields += `<div class="field-row">${numeric('x','X (mm)',object.x)}${numeric('y','Y (mm)',object.y)}</div>`;
  if(object.type==='component'){
    fields += `<details><summary>Pin names and net labels (${object.pins.length})</summary><div class="pin-fields">${
      object.pins.map((pin,i)=>`<div class="field-row">${field(`pin-name-${i}`,`Pin ${pin.number} name`,pin.name??'','text','maxlength="100"')}${field(`pin-net-${i}`,`Net label`,pin.netName??'','text','maxlength="100"')}</div>`).join('')
    }</div></details>`;
  }else{
    const net=graph.nets.find(n=>n.id===graph.byObject[object.id]);
    fields += field('netName','Net label',object.netName??'','text',`maxlength="100" placeholder="${esc(net?.name??'Automatic')}"`);
  }
  fields += field('note','Note',object.note??'','text','maxlength="200"');
  return fields;
}

export function properties(project, graph, state) {
  const obj = project.objects.find(o=>o.id===state.selectedId);
  const template = project.templates.find(t=>t.id===state.templateId);
  if(obj){
    const title = obj.type==='component'?obj.ref+' · Component':obj.testPoint?'Test point':typeNames[obj.type];
    const extras = obj.type==='component'?button('pin-layout','Edit pin layout','component','btn compact'):
      ['track','pour','pad'].includes(obj.type)&&!obj.through?button('cut-area','Cut copper','pour','btn compact'):'';
    const heading=`<h2>${esc(title)}</h2>`;
    const titleContent=obj.type==='component'?`<div class="object-title">${symbolPreview(obj,state.resistorStyle)}${heading}</div>`:heading;
    return `<div class="properties">${titleContent}<form id="object-editor">${objectFields(project,obj,graph)}
      <div class="toolbar-row"><button class="btn primary compact" type="submit">Apply</button>${extras}${button('delete','Delete','trash','btn compact danger')}</div></form></div>`;
  }
  if(template){
    const photo = template.kind!=='gerber';
    const fields = photo ? selectField('layer','Side',[['top','Front'],['bottom','Back']],template.layer)
      +`<div class="field-row">${numeric('x','X offset (mm)',template.x)}${numeric('y','Y offset (mm)',template.y)}</div>`
      +numeric('width','Image width (mm)',template.width,.01)+numeric('rotation','Rotation (°)',template.rotation??0)
      +`<label class="check-field"><input type="checkbox" name="mirrorX" ${checked(template.mirrorX)}> Mirror horizontally</label>` : '';
    return `<div class="properties"><h2>${esc(template.name)}</h2><form id="reference-editor">${fields}
      ${numeric('opacity','Opacity (0–1)',template.opacity??.7,0).replace('required','max="1" required')}
      <div class="toolbar-row"><button class="btn primary compact" type="submit">Apply</button>${photo?button('image-adjustments','Image adjustments','sliders','btn compact'):''}${button('remove-reference','Remove','trash','btn compact danger')}</div></form></div>`;
  }

  const sizeFields = {track:[['trackWidth','Trace width (mm)']],pad:[['padSize','Pad diameter (mm)']],
    testpoint:[['padSize','Test point diameter (mm)']],via:[['viaDiameter','Land Ø (mm)'],['viaDrill','Drill Ø (mm)']]}[state.tool];
  if(sizeFields){
    const label = TOOLS.find(tool=>tool[0]===state.tool)[1];
    return `<div class="properties"><h2>${label} settings</h2><form id="tool-settings">${
      sizeFields.map(([key,name])=>numeric(key,name,state[key],.001)).join('')}<button class="btn compact" type="submit">Apply</button></form></div>`;
  }
  return `<div class="properties"><h2>Board properties</h2>
    ${detail('Dimensions',`${num(project.width)} × ${num(project.height)} mm`)}${detail('Copper layers',project.layers.length)}
    ${detail('Objects',project.objects.length)}${detail('Detected nets',graph.nets.length)}
    <p class="source-description">Select an object or a reference image to edit its properties.</p>
    ${button('board-settings','Board settings','settings','btn compact')}</div>`;
}
