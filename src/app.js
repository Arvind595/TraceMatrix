import {createBoard} from './board.js';
import {buildConnectivity, exportKiCad, exportNetlist, schematicSVG} from './electrical.js';
import {DEMO_LIST, getDemo} from './demos.js';
import {componentPicker} from './component-picker.js';
import {defaultGerber, gerberExamples, loadGerberExample, prepareGerberProject} from './gerber-examples.js';
import {rasterFabrication,rasterRoles} from './raster-gerber.js';
import {rasterActions} from './raster-ui.js';
import {wireFiles, warningList} from './file-workflow.js';
import {icon, hydrateIcons} from './icons.js';
import {TOOLS, explorer, explorerRows, layerControls, netTable, properties, sourceControls, toolRail} from './inspector.js';
import {pinEditor} from './pins.js';
import {alignPhoto} from './photo-alignment.js';
import {photoAdjustmentUI} from './photo-adjustment-ui.js';
import {adjustedPhoto,photoSettings as currentPhotoSettings} from './photo-adjustments.js';
import {resetPreferences, savedPreferences, savePreferences, settingsPage} from './workbench-settings.js';
import {serializeProject} from './project-file.js';
import {$, blank, button, choice, clearSavedProjects, download, downloadName, esc, field, lastProject, loadProject, modal,
  num, numeric, savedProjects, saveProject, selectField, showError, toast} from './shared.js';

const views = [['board','PCB','board'],['schematic','Schematic','schematic'],['netlist','Netlist','netlist']];
const panes = [['layers','Layers','layers'],['tools','Tools','settings'],['properties','Properties','sliders'],['parts','Components','component'],['nets','Nets','netlist']];
const state = {
  view:'board', pane:'layers', mode:'gerber', layer:'top', facing:'all', tool:'select',
  selectedId:null, templateId:null, highlight:null, cutoutId:null, alignment:null, artworkFocus:null,
  search:{nets:'',parts:'',report:''}, hiddenTypes:[], mix:45, cycle:false,
  filtersOpen:false, settingsOpen:false, photoEditing:false, showTemplates:true, showSilk:true,
  dockCollapsed:matchMedia('(max-width: 580px)').matches, schematicZoom:100,
  trackWidth:.4, padSize:1.65, viaDiameter:1.15, viaDrill:.55,
  ...savedPreferences(),
};

let project, graph, pendingPart, cycleTimer, resetting=false;
let undoStack = [], redoStack = [], saves = Promise.resolve(), saveOrder = 0;
const pressed = value => `aria-pressed="${Boolean(value)}"`;
const sourceMode = board => board.sourceMode ?? (board.templates.some(t=>t.kind!=='gerber')?'photo':'gerber');
const close = () => $('#modal').close();
const photoSettings=photoAdjustmentUI({
  project:()=>project, templateId:()=>state.templateId, layer:()=>state.layer, gridSize:()=>state.gridSize,
  preview:updatePhotoPreview, finish:finishPhotoAdjustments,
});

hydrateIcons();

const board = createBoard($('#board-host'),{
  onSelect(id){selectObject(id);},
  onChange(objects){commit({...project,objects});},
  onPlaceComponent:placeComponent,
  onMessage:toast,
  onStatus({x,y,zoom}){
    $('#coordinates').textContent=`X ${x.toFixed(2)}  Y ${y.toFixed(2)} mm`;
    $('#zoom').textContent=`${zoom}%`;
  },
  onCutDone(){state.cutoutId=null;state.tool='select';},
  onLandmark:markLandmark,
  onPhotoMove:photoSettings.move,
  onMeasure(points){
    const [a,b]=points;
    $('#tool-hint').textContent=b?`Distance ${Math.hypot(b[0]-a[0],b[1]-a[1]).toFixed(2)} mm · Click to measure again`:
      a?'Click the second measurement point.':toolHint();
  },
});

function save() {
  if(resetting)return;
  const snapshot={...project,savedAt:Date.now()}, order=++saveOrder;
  const status=$('#save-status');
  status.textContent='Saving…';
  delete status.dataset.error;
  saves=saves.catch(()=>{}).then(()=>saveProject(snapshot)).then(()=>{
    if(order===saveOrder)status.textContent='Saved on this device';
  }).catch(()=>{
    if(order!==saveOrder)return;
    status.textContent='Storage unavailable · export a backup';
    status.dataset.error='true';
  });
}

function freshDemo(id) {
  const demo=getDemo(id);
  return {...demo,demoId:id,sourceMode:id==='photo-breakout'?'photo':'gerber'};
}

function openProject(next,{persist=true}={}) {
  pendingPart=null;
  setCycle(false);
  photoSettings.close();
  board.cancel();
  project=next;
  graph=buildConnectivity(project);
  undoStack=[];redoStack=[];
  Object.assign(state,{
    view:'board',pane:'layers',mode:sourceMode(next),layer:next.layers.find(l=>l.visible!==false)?.id??next.layers[0].id,
    tool:'select',facing:'all',selectedId:null,templateId:null,highlight:null,cutoutId:null,alignment:null,artworkFocus:null,
    search:{nets:'',parts:'',report:''},showTemplates:true,showSilk:true,hiddenTypes:[],mix:45,settingsOpen:false,photoEditing:false,schematicZoom:100,
  });
  render(true);
  if(persist)save();
  else $('#save-status').textContent='Local session';
}

function commit(next, remember = true, fit = false) {
  if(remember){
    undoStack.push(project);
    if(undoStack.length>35)undoStack.shift();
    redoStack=[];
  }
  if(project.objects!==next.objects){
    graph=buildConnectivity(next);
    state.highlight=null;
  }
  project=next;
  state.mode=sourceMode(project);
  if(!project.objects.some(o=>o.id===state.selectedId))state.selectedId=null;
  if(!project.templates.some(t=>t.id===state.templateId))state.templateId=null;
  if(!project.layers.some(l=>l.id===state.layer))state.layer=project.layers[0].id;
  render(fit);
  save();
}

function travel(from,to) {
  if(!from.length||state.alignment||state.photoEditing)return;
  state.cutoutId=null;
  board.cancel();
  to.push(project);
  commit(from.pop(),false);
}

function toolHint() {
  if(state.cutoutId)return 'Click a cutout boundary. Press Enter to remove the copper.';
  if(pendingPart&&state.tool==='component')return `Click to place ${pendingPart.ref}. Press Esc to cancel.`;
  return TOOLS.find(([id])=>id===state.tool)?.[3]??'';
}

function alignmentImage() {
  const alignment=state.alignment;
  return alignment ? project.templates.find(t=>t.id===(alignment.points.length<2?alignment.top:alignment.bottom)) : null;
}

function boardOptions() {
  const net=graph.nets.find(n=>n.id===state.highlight);
  const layers=state.artworkFocus?[]:project.layers.filter(l=>l.visible!==false&&(state.facing==='all'||state.facing===l.id));
  const points=state.alignment?.points??[];
  return {
    ...state, visibleLayers:layers.map(l=>l.id), highlightIds:net?.members.map(m=>m.objectId),
    tool:state.photoEditing?'select':state.tool, photoPreview:state.photoEditing?photoSettings.preview():null,
    alignmentTemplate:alignmentImage(), alignmentPoints:points.slice(points.length<2?0:2),
    photoMix:state.mode==='photo'&&state.facing==='all'?state.mix/100:null,
  };
}

function renderDock() {
  const workspace=$('.workspace'), dock=$('#panel-dock');
  workspace.classList.toggle('dock-collapsed',state.dockCollapsed);
  dock.hidden=state.dockCollapsed;
  $('.panels-button').setAttribute('aria-expanded',!state.dockCollapsed);
  const title=state.pane==='layers'&&state.photoEditing?'Transform images':state.pane==='tools'?
    ({board:'PCB tools',schematic:'Schematic tools',netlist:'Netlist tools'})[state.view]:panes.find(([id])=>id===state.pane)[1];
  $('#panel-title').textContent=title;
  $('#dock-tabs').innerHTML=panes.map(([id,label,symbol])=>
    `<button type="button" data-action="inspector" data-id="${id}" ${pressed(id===state.pane)}>${icon(symbol,16)}<span>${id==='layers'&&state.photoEditing?'Images':label}</span></button>`
  ).join('');
  $('#source-panel').hidden=state.pane!=='layers';
  $('#tools-panel').hidden=state.pane!=='tools';
  const target=$('#inspector-content');
  target.hidden=!['properties','parts','nets'].includes(state.pane);
  if(target.hidden)return;
  const scroll=target.dataset.pane===state.pane?target.scrollTop:0;
  target.dataset.pane=state.pane;
  target.innerHTML=state.pane==='properties'?properties(project,graph,state):explorer(project,graph,state,state.pane);
  target.scrollTop=scroll;
}

function renderSource() {
  const source=$('#source-controls'),layers=$('#layer-controls'),photos=$('#photo-controls');
  $('.workspace').classList.toggle('photo-adjusting',state.photoEditing);
  source.hidden=layers.hidden=state.photoEditing;
  photos.hidden=!state.photoEditing;
  if(state.photoEditing)return;
  photos.replaceChildren();
  source.innerHTML=sourceControls(project,state);
  layers.innerHTML=layerControls(project,state);
}

function renderTools() {
  const target=$('#tools'),toolbar=$('#pcb-toolbar');
  toolbar.hidden=state.view!=='board';
  toolbar.innerHTML=toolbar.hidden?'':toolRail(state.tool,Boolean(state.alignment)||state.photoEditing);
  target.classList.toggle('document-tools',state.view!=='board');
  if(state.view==='board'){
    target.replaceChildren();
  }else if(state.view==='schematic'){
    target.innerHTML=`<div class="sheet-zoom">${button('schematic-zoom-out','Zoom out','minus','btn compact')}
      <output>${state.schematicZoom}%</output>${button('schematic-zoom-in','Zoom in','plus','btn compact')}</div>
      ${button('schematic-fit','Fit width','fit','btn compact')}
      ${button('export-kicad','Export KiCad schematic','export','btn compact')}
      ${button('export-svg','Export schematic SVG','export','btn compact')}
      ${button('settings','Schematic settings','settings','btn compact')}`;
  }else target.innerHTML=button('export-netlist','Export KiCad XML','export','btn compact');
}

function zoomSchematic(scale) {
  state.schematicZoom=Math.min(300,Math.max(40,Math.round(scale)));
  const sheet=$('.schematic-paper svg');
  if(sheet)sheet.style.width=`${state.schematicZoom}%`;
  renderTools();
}

function renderLayerTabs() {
  const tabs=$('#layer-tabs');
  tabs.hidden=state.view!=='board'||state.photoEditing||Boolean(state.alignment);
  if(tabs.hidden)return;
  const layers=[
    ...project.layers.map(layer=>({...layer,action:'layer',active:!state.artworkFocus&&state.layer===layer.id})),
    ...rasterFabrication(project).map(layer=>({...rasterRoles[layer.id],id:layer.id,visible:layer.visible,action:'artwork-focus',active:state.artworkFocus===layer.id})),
  ];
  tabs.innerHTML=layers.map(({id,name,color,action,active,visible})=>
    `<button type="button" data-action="${action}" data-id="${id}" ${pressed(active)} class="${visible===false?'muted':''}">
      <i class="swatch" style="background:${esc(color)}" aria-hidden="true"></i>${esc(name)}</button>`).join('');
}

function renderCanvasControls() {
  renderLayerTabs();
  const names=[['all','Overlay'],['top','Top'],['bottom','Bottom']];
  $('#canvas-layers').innerHTML=names.map(([id,label])=>
    `<button type="button" data-action="facing" data-id="${id}" ${pressed(id===state.facing)} ${state.alignment||id!=='all'&&!project.layers.some(l=>l.id===id)?'disabled':''}>${label}</button>`
  ).join('');
  $('[data-action="grid"]').setAttribute('aria-pressed',state.grid);
  const layer=project.layers.find(l=>l.id===state.layer);
  const ref=alignmentImage();
  const editing=state.photoEditing?photoSettings.preview():null;
  const reference=ref??editing?.reference;
  const label=state.artworkFocus ? rasterRoles[state.artworkFocus].name : reference ? `${reference.layer==='top'?'Front':'Back'} reference` : `${layer.name} · ${state.facing==='all'?'Overlay':state.facing==='top'?'Top view':'Bottom view'}`;
  $('#canvas-message').textContent=label;
  const instruction=$('#canvas-instruction');
  instruction.hidden=!ref;
  if(ref){
    const count=state.alignment.points.length;
    const point=count%2===0?'A':'B';
    instruction.innerHTML=`<span>Mark <strong>${point}</strong> on the ${ref.layer==='top'?'front':'back'} photo.${count>=2?' Match the point on the front photo.':''}</span>${button('cancel-alignment','Cancel',null,'btn compact')}`;
  }
  $('#tool-hint').textContent=editing?`${editing.hint} Hold Space to pan.`:ref?'Use matching holes or fiducials. Scroll to zoom.':toolHint();
}

function renderReport() {
  const report=$('#report-view'), visible=state.view!=='board';
  $('#board-stage').hidden=visible;
  report.hidden=!visible;
  if(!visible)return;
  if(state.view==='schematic'){
    const selectedNet=graph.nets.find(net=>net.id===state.highlight)?.name;
    report.innerHTML=`<div class="report-header"><div><h1>Schematic</h1><p>${esc(project.name)}</p></div></div>
      <div class="schematic-paper">${schematicSVG(project,graph,{...state,interactive:true,selectedNet})}</div>`;
    $('.schematic-paper svg').style.width=`${state.schematicZoom}%`;
    return;
  }
  report.innerHTML=`<div class="report-header"><div><h1>Netlist</h1><p>${graph.nets.length} detected ${graph.nets.length===1?'net':'nets'}</p></div></div>
    ${warningList(graph.warnings)}<label class="search-field report-search">${icon('search',16)}
    <input type="search" id="report-search" aria-label="Search the netlist" placeholder="Search net or pin" value="${esc(state.search.report)}"></label>
    <div class="table-wrap"><table><thead><tr><th scope="col">Net</th><th scope="col">Copper items</th><th scope="col">Component pins</th></tr></thead>
    <tbody id="net-table-body">${netTable(graph,state.search.report)}</tbody></table></div>`;
}

function render(fit = false) {
  renderPageVisibility();
  $('#project-name').textContent=project.name;
  document.title=`${project.name} · TraceMatrix`;
  $('#project-meta').textContent=`${num(project.width)} × ${num(project.height)} mm · ${project.layers.length} layers`;
  renderTools();
  $('#board-metrics').innerHTML=`<span><strong>${project.objects.length}</strong> Objects</span><span><strong>${project.objects.filter(o=>o.type==='component').length}</strong> Parts</span><span><strong>${graph.nets.length}</strong> Nets</span>`;
  $('#view-tabs').innerHTML=views.map(([id,label,symbol])=>
    `<button type="button" data-action="view" data-id="${id}" ${pressed(state.view===id)}>${icon(symbol,16)}<span>${label}</span></button>`
  ).join('');
  $('[data-action="undo"]').disabled=!undoStack.length||Boolean(state.alignment)||state.photoEditing;
  $('[data-action="redo"]').disabled=!redoStack.length||Boolean(state.alignment)||state.photoEditing;
  renderSource();
  renderDock();
  renderReport();
  renderCanvasControls();
  board.setProject(project,boardOptions(),fit);
}

function renderPageVisibility() {
  $('.workspace').hidden=state.settingsOpen;
  $('#settings-page').hidden=!state.settingsOpen;
  $('[data-action="settings"]').setAttribute('aria-pressed',state.settingsOpen);
}

function showSettings() {
  if(state.alignment)cancelAlignment();
  state.settingsOpen=true;
  if(state.cycle)setCycle(false);
  const page=$('#settings-page');
  page.innerHTML=settingsPage(state);
  renderPageVisibility();
  page.scrollTop=0;
  $('#settings-title',page).focus();
}

function leaveSettings() {
  state.settingsOpen=false;
  render();
  $('[data-action="settings"]').focus();
}

function openBoard({fit=false}={}) {
  if(state.settingsOpen)leaveSettings();
  if(state.view==='board'){if(fit)board.fit();return;}
  switchView('board',fit);
}

function openPhotoAdjustments() {
  openBoard();
  state.pane='layers';
  state.dockCollapsed=false;
  if(state.photoEditing){renderDock();return;}
  cancelAlignment();
  setCycle(false);
  board.cancel();
  state.photoEditing=true;
  photoSettings.open($('#photo-controls'));
  render();
  $('#source-panel').scrollTop=0;
  $('#photo-controls select, #photo-controls button')?.focus({preventScroll:true});
}

function updatePhotoPreview(preview) {
  openBoard();
  board.setPhotoPreview(preview);
  if(preview){
    $('#canvas-message').textContent=`${preview.reference.layer==='top'?'Front':'Back'} reference`;
    $('#tool-hint').textContent=`${preview.hint} Hold Space to pan.`;
  }
}

function finishPhotoAdjustments(next) {
  state.photoEditing=false;
  photoSettings.close();
  if(next)commit(next);
  else render();
  $('#source-controls [data-action="image-adjustments"]')?.focus({preventScroll:true});
}

function switchView(view, fit = false) {
  if(!views.some(([id])=>id===view)||state.view===view)return;
  state.alignment=null;
  board.cancel();
  state.view=view;
  if(!state.photoEditing&&view!=='board'&&state.pane==='layers')state.pane='tools';
  render(fit);
}

function selectObject(id, reveal = false) {
  const object=project.objects.find(o=>o.id===id);
  if(reveal&&object){
    state.dockCollapsed=false;
    if(state.view!=='schematic'){
      openBoard();
      if(object.layer!=='all'&&state.facing!=='all'&&state.facing!==object.layer)state.facing='all';
    }
  }
  state.selectedId=object?.id??null;
  state.templateId=null;
  state.highlight=null;
  if(object)state.pane='properties';
  render();
}

function selectReference(id) {
  const reference=project.templates.find(t=>t.id===id);
  if(!reference)return;
  openBoard();
  state.selectedId=null;
  state.templateId=id;
  state.pane='properties';
  state.dockCollapsed=false;
  if(state.facing!=='all'&&state.facing!==reference.layer)state.facing='all';
  render();
}

function setTool(tool) {
  if(!TOOLS.some(([id])=>id===tool)||state.alignment||state.photoEditing)return;
  if(tool==='component'){partActions['pick-part']();return;}
  pendingPart=null;
  state.artworkFocus=null;
  openBoard();
  board.cancel();
  Object.assign(state,{tool,selectedId:null,templateId:null,highlight:null,cutoutId:null});
  if(['track','pad','via','testpoint'].includes(tool)&&!state.hiddenTypes.includes(tool)){
    state.pane='properties';
  }
  render();
}

function setLayer(id) {
  const layer=project.layers.find(l=>l.id===id);
  if(!layer||state.alignment)return;
  state.layer=id;
  state.artworkFocus=null;
  if(state.facing!=='all'&&state.facing!==id)state.facing=['top','bottom'].includes(id)?id:'all';
  if(layer.visible===false){
    commit({...project,layers:project.layers.map(l=>l.id===id?{...l,visible:true}:l)});
  }else render();
}

function focusArtwork(id) {
  if(state.alignment||state.photoEditing||!rasterFabrication(project).some(layer=>layer.id===id))return;
  openBoard();
  board.cancel();
  pendingPart=null;
  state.artworkFocus=state.artworkFocus===id?null:id;
  state.selectedId=null;
  state.highlight=null;
  state.tool='select';
  render();
}

function changeFacing(side) {
  if(state.alignment||!['all','top','bottom'].includes(side))return;
  state.artworkFocus=null;
  state.facing=side;
  if(side!=='all'){
    setLayer(side);
    return;
  }
  render();
}

function highlight(id) {
  if(state.alignment||!graph.nets.some(n=>n.id===id))return;
  if(state.view!=='schematic')openBoard();
  board.cancel();
  state.highlight=state.highlight===id?null:id;
  state.selectedId=null;
  state.templateId=null;
  state.pane='nets';
  state.tool='select';
  state.facing='all';
  state.artworkFocus=null;
  render();
}

function updateMix(value) {
  state.mix=value;
  const slider=$('#photo-mix'), readout=$('#mix-value');
  if(slider)slider.value=String(value);
  if(readout)readout.value=`${value}%`;
  if(project&&state.facing==='all'&&state.mode==='photo'&&!state.alignment)board.setPhotoMix(value/100);
}

function setCycle(active) {
  clearInterval(cycleTimer);
  state.cycle=active;
  if(!active)return;
  let phase=Math.asin(state.mix/50-1);
  cycleTimer=setInterval(()=>{
    phase+=.065;
    if(state.view==='board'&&!state.alignment)updateMix(Math.round((Math.sin(phase)+1)*50));
  },70);
}

function alignmentDialog() {
  const refs=project.templates.filter(t=>t.kind!=='gerber');
  const front=refs.filter(t=>t.layer==='top'), back=refs.filter(t=>t.layer==='bottom');
  if(!front.length||!back.length){
    modal('Align photos','<p class="subtle">Load a front photo and a back photo. Two matching holes or fiducials determine the scale, rotation, and position.</p>',
      button('close','Cancel')+button('import-photo','Load photos','image','btn primary'));
    return;
  }
  modal('Align photo landmarks',`<p class="subtle">Mark two landmarks on the front photo and the same two on the back photo in the same order.</p>
    <form id="alignment-form">${selectField('top','Front reference',front.map(t=>[t.id,t.name]),front[0].id)}
    ${selectField('bottom','Back reference',back.map(t=>[t.id,t.name]),back[0].id)}</form>`,
    button('close','Cancel')+button('start-alignment','Mark landmarks','fit','btn primary'));
}

function startAlignment() {
  const form=$('#alignment-form');
  if(!form?.reportValidity())return;
  const data=new FormData(form);
  close();
  openBoard();
  board.cancel();
  setCycle(false);
  Object.assign(state,{alignment:{top:data.get('top'),bottom:data.get('bottom'),points:[]},
    tool:'select',selectedId:null,templateId:null,cutoutId:null,highlight:null});
  render(true);
}

function cancelAlignment() {
  if(!state.alignment)return;
  state.alignment=null;
  render(true);
}

function markLandmark(point) {
  const alignment=state.alignment;
  if(!alignment)return;
  const points=alignment.points;
  const prior=points.at(-1);
  if(points.length%2===1&&Math.hypot(point[0]-prior[0],point[1]-prior[1])<.01){
    toast('Choose a second landmark at a different location.');
    return;
  }
  points.push(point);
  if(points.length<4){render(points.length===2);return;}
  const target=project.templates.find(t=>t.id===alignment.bottom);
  try{
    const aligned=alignPhoto(target,points.slice(0,2),points.slice(2));
    state.alignment=null;
    state.facing='all';
    state.mix=50;
    state.showTemplates=true;
    const targets=new Set([alignment.top,alignment.bottom]);
    const templates=project.templates.map(t=>t.id===aligned.id?{...aligned,visible:true}:targets.has(t.id)?{...t,visible:true}:t);
    const layers=project.layers.map(l=>['top','bottom'].includes(l.id)?{...l,visible:true}:l);
    commit({...project,templates,layers},true,true);
    toast('Back photo aligned to the front');
  }catch(error){
    points.pop();
    showError(error);
  }
}

async function projectsDialog() {
  const existing=await savedProjects().catch(()=>[]);
  const recent=existing.sort((a,b)=>(b.savedAt??0)-(a.savedAt??0));
  modal('Projects',`<div class="toolbar-row">${button('new','New board','plus','btn primary')}${button('import-project','Open backup','folder')}</div>
    ${recent.length?`<h3>On this device</h3>${recent.map(p=>choice('load-project','folder',p.name,`${p.layers.length} layers · ${sourceMode(p)==='photo'?'Photo':'Gerber'} mode`,`data-id="${esc(p.id)}"`)).join('')}`:''}
    <h3>Examples</h3>${choice('raster-demo','image','Example Gerber · Images','Registered image layers for copper and drill analysis.')}
    ${Object.entries(gerberExamples).map(([id,info])=>choice('gerber-example','layers',info.name,info.description,`data-id="${id}"`)).join('')}
    ${DEMO_LIST.map(d=>choice('load-demo',d.id==='photo-breakout'?'image':'board',d.name,d.description,`data-id="${d.id}"`)).join('')}
    `,
    button('close','Close'));
}

function boardDialog(create) {
  const label=create?'New board':'Board settings';
  const inputs=field('name','Project name',create?'Untitled board':project.name,'text','required maxlength="100"')
    +`<div class="field-row">${numeric('width','Board width (mm)',create?80:project.width,.01)}${numeric('height','Board height (mm)',create?50:project.height,.01)}</div>`;
  const options=create?selectField('mode','Input mode',[['photo','Board photos'],['gerber','Gerber artwork']],state.mode)
    +selectField('stack','Copper layers',[['2','Two'],['4','Four']],'2'):'';
  modal(label,`<form id="${create?'new-board':'board-settings'}">${inputs}${options}</form>`,
    button('close','Cancel')+button(create?'create-board':'apply-board',create?'Create board':'Apply','check','btn primary'));
}

function boardForm(create) {
  const form=$(create?'#new-board':'#board-settings');
  if(!form?.reportValidity())return;
  const data=new FormData(form), name=String(data.get('name')).trim();
  const width=Number(data.get('width')), height=Number(data.get('height'));
  if(!name)throw new Error('Enter a project name.');
  if(create)openProject({...blank(name,Number(data.get('stack')),width,height),sourceMode:data.get('mode')});
  else commit({...project,name,width,height},true,true);
  close();
}

function nextRef(prefix) {
  let i=1;
  while(project.objects.some(o=>o.ref===prefix+i))i++;
  return prefix+i;
}

const partActions=componentPicker({
  project:()=>project, resistorStyle:()=>state.resistorStyle, nextRef,
  save:definition=>commit({...project,customSymbols:[...(project.customSymbols??[]),definition]}),
  arm(part){
    openBoard();
    board.cancel();
    pendingPart=part;
    Object.assign(state,{artworkFocus:null,tool:'component',selectedId:null,templateId:null,highlight:null,cutoutId:null});
    close();
    render();
    $('#board-host svg').focus({preventScroll:true});
  },
});

function placeComponent(x,y,layer) {
  if(!pendingPart){partActions['pick-part']();return;}
  if(project.objects.some(o=>o.ref===pendingPart.ref)){
    toast('That component reference is already in use.');
    partActions['pick-part']();
    return;
  }
  const object=pendingPart.place(x,y,layer);
  pendingPart=null;
  state.selectedId=object.id;
  state.pane='properties';
  state.tool='select';
  commit({...project,objects:[...project.objects,object]});
}

function resetStorageDialog() {
  modal('Reset local web cache',
    '<p class="subtle">This permanently removes every TraceMatrix project and preference saved in this browser. Export any projects you want to keep before resetting.</p>',
    button('close','Cancel')+button('confirm-reset-storage','Reset local web cache','trash','btn danger'));
}

async function resetLocalStorage() {
  const confirm=$('[data-action="confirm-reset-storage"]');
  if(!confirm||resetting)return;
  resetting=true;
  confirm.disabled=true;
  try {
    await saves.catch(()=>{});
    await clearSavedProjects();
    resetPreferences();
    location.reload();
  } catch(error) {
    resetting=false;
    confirm.disabled=false;
    throw error;
  }
}

function demoGuide() {
  const counts=type=>project.objects.filter(o=>o.type===type).length;
  const summary=project.templates.length
    ? 'Open Restore reference copper to convert each copper layer into editable geometry.'
    : `This two-layer EasyEDA import has ${counts('track')} track objects, ${counts('pad')} pads, ${counts('pour')} pours and ${counts('via')} plated through holes.`;
  modal('Explore Example Gerber',
    `<p class="subtle">${summary}</p>
      <ol class="demo-steps"><li>Switch between <b>Top</b>, <b>Bottom</b>, and <b>Overlay</b> to compare the copper.</li>
      <li>Open <b>Netlist</b> and select a net to highlight the connected geometry.</li>
      <li>Use <b>Part</b> to place a stock or custom symbol. Match its pins to the board pads with <b>Edit pin layout</b>, then open <b>Schematic</b> to review them.</li></ol>
      <p class="subtle">Use the fabrication layer tabs to inspect silkscreen, solder mask openings, the board outline, or non-plated holes. Electrical connectivity comes from copper and plated through holes.</p>`,
    button('gerber-example','Example import options','layers')+button('demo-netlist','View netlist','netlist','btn primary'));
}

function replaceObject(object) {
  commit({...project,objects:project.objects.map(o=>o.id===object.id?object:o)});
}

function updateObject(form) {
  const object=project.objects.find(o=>o.id===state.selectedId);
  if(!object)return;
  const data=new FormData(form), edited={...object};
  for(const [key,value] of data){
    if(key.startsWith('pin-'))continue;
    edited[key]=['width','diameter','drill','w','h','x','y'].includes(key)?Number(value):value.trim();
  }
  if(edited.type==='via'&&edited.drill>edited.diameter)throw new Error('The drill must fit inside the via land.');
  if(edited.type==='pad'&&edited.drill>Math.min(edited.w,edited.h))throw new Error('The drill must fit inside the pad.');
  if(edited.type==='component'){
    if(!edited.ref||project.objects.some(o=>o.id!==edited.id&&o.ref===edited.ref))throw new Error('Enter a unique component reference.');
    edited.pins=object.pins.map((pin,i)=>({...pin,x:pin.x+edited.x-object.x,y:pin.y+edited.y-object.y,
      name:String(data.get(`pin-name-${i}`)??'').trim(),netName:String(data.get(`pin-net-${i}`)??'').trim()}));
  }
  replaceObject(edited);
  toast('Properties updated');
}

function updateReference(form) {
  const reference=project.templates.find(t=>t.id===state.templateId);
  if(!reference)return;
  const data=new FormData(form), opacity=Number(data.get('opacity'));
  const edited=reference.kind==='gerber'?{...reference,opacity}:{...adjustedPhoto(reference,{
    ...currentPhotoSettings(reference),opacity:opacity*100,x:Number(data.get('x')),y:Number(data.get('y')),
    width:Number(data.get('width')),rotation:Number(data.get('rotation')),mirrorX:data.has('mirrorX'),
  }),layer:data.get('layer')};
  commit({...project,templates:project.templates.map(t=>t.id===edited.id?edited:t)});
  toast('Reference updated');
}

function deleteObject() {
  if(!state.selectedId)return;
  commit({...project,objects:project.objects.filter(o=>o.id!==state.selectedId)});
}

function cutArea() {
  const selected=project.objects.find(o=>o.id===state.selectedId);
  if(!selected||!['track','pad','pour'].includes(selected.type)||selected.through)return;
  openBoard();
  state.tool='pour';
  state.cutoutId=selected.id;
  setLayer(selected.layer);
}

function notesDialog() {
  modal('Project notes',`<form id="notes-form"><label class="field"><span>Notes</span><textarea name="notes" rows="8" maxlength="12000">${esc(project.notes??'')}</textarea></label></form>`,
    button('close','Cancel')+button('save-notes','Save notes','check','btn primary'));
}

function saveNotes() {
  const form=$('#notes-form');
  if(!form?.reportValidity())return;
  commit({...project,notes:String(new FormData(form).get('notes'))});
  close();
}

const fileActions=wireFiles({
  project:()=>project, mode:()=>state.mode, templateId:()=>state.templateId,
  openProject, commit, close, showBoard:openBoard, selectReference,
});

const exportOptions = [
  ['project','folder','TraceMatrix project','Editable board and embedded references.'],
  ['kicad','schematic','KiCad schematic','Editable symbols, pins, and net labels.'],
  ['netlist','netlist','KiCad XML netlist','Component references and pin membership.'],
  ['svg','image','Schematic SVG','A scalable schematic drawing.'],
  ['parts','component','Parts list CSV','Component references, values, types, and pin counts.'],
];

function exportDialog() {
  modal('Export',exportOptions.map(([id,symbol,label,description])=>choice('export-'+id,symbol,label,description)).join(''),button('close','Cancel'));
}

function partsCSV(project) {
  const quote=value=>{
    const raw=String(value);
    const literal=/^\s*[=+@-]/.test(raw)?"'"+raw:raw;
    return '"'+literal.replaceAll('"','""')+'"';
  };
  const rows=project.objects.filter(o=>o.type==='component').sort((a,b)=>a.ref.localeCompare(b.ref,undefined,{numeric:true}));
  return [['Reference','Value','Type','Pins'],...rows.map(o=>[o.ref,o.value,o.kind,o.pins.length])].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}

async function exportFile(format) {
  const snapshot=project, connectivity=graph;
  const settings={resistorStyle:state.resistorStyle};
  const formats={
    project:['tracematrix.json','application/json',()=>serializeProject(snapshot)],
    kicad:['kicad_sch','text/plain',()=>exportKiCad(snapshot,connectivity,settings)],
    netlist:['xml','application/xml',()=>exportNetlist(snapshot,connectivity)],
    svg:['svg','image/svg+xml',()=>schematicSVG(snapshot,connectivity,settings)],
    parts:['csv','text/csv',()=>partsCSV(snapshot)],
  };
  const [extension,type,encode]=formats[format];
  const contents=await encode();
  download(`${downloadName(snapshot.name)}.${extension}`,contents,type);
  if($('#modal').open)close();
}

function help() {
  const pairs=[...TOOLS.map(([,name,key])=>[key,name]),['F','Fit board'],['Enter','Finish a trace or pour'],['Space + drag','Pan'],
    ['Ctrl + Z','Undo'],['Ctrl + Shift + Z','Redo'],['Ctrl + S','Export project backup']];
  modal('Keyboard shortcuts',`<div class="shortcut-list">${pairs.map(([key,label])=>`<kbd>${key}</kbd><span>${label}</span>`).join('')}</div>`,button('close','Close'));
}

const actions = {
  ...fileActions, ...rasterActions({
    project:()=>project,activeLayer:()=>state.artworkFocus??state.layer,openProject,close,commit:next=>commit(next,true,true),
    connectivity:buildConnectivity,showBoard:openBoard,
  }), ...partActions, ...pinEditor({selected:()=>project.objects.find(o=>o.id===state.selectedId),apply:replaceObject}),
  settings:()=>state.settingsOpen?leaveSettings():showSettings(), 'leave-settings':leaveSettings,
  'reset-storage':resetStorageDialog, 'confirm-reset-storage':resetLocalStorage,
  'demo-guide':demoGuide, 'demo-netlist':()=>{close();switchView('netlist');},
  'image-adjustments':openPhotoAdjustments, 'reset-image-adjustments':photoSettings.reset,
  'apply-image-adjustments':photoSettings.apply, 'snap-photo':photoSettings.snap,
  'flip-photo-x':()=>photoSettings.flip('mirrorX'), 'flip-photo-y':()=>photoSettings.flip('mirrorY'),
  'photo-mode':photoSettings.setMode, 'reset-photo-transform':photoSettings.resetTransform,
  'cancel-image-adjustments':()=>finishPhotoAdjustments(null),
  close, projects:projectsDialog, new:()=>boardDialog(true), 'create-board':()=>boardForm(true),
  'board-settings':()=>boardDialog(false), 'apply-board':()=>boardForm(false),
  'load-demo':id=>{if(DEMO_LIST.some(d=>d.id===id)){openProject(freshDemo(id));close();}},
  'load-project':async id=>{const saved=await loadProject(id);if(saved){openProject(await prepareGerberProject(saved));close();}},
  'source-mode':mode=>{
    if(!['photo','gerber'].includes(mode)||mode===state.mode)return;
    cancelAlignment();
    if(mode!=='photo')setCycle(false);
    commit({...project,sourceMode:mode});
  },
  align:alignmentDialog, 'start-alignment':startAlignment, 'cancel-alignment':cancelAlignment,
  undo:()=>travel(undoStack,redoStack), redo:()=>travel(redoStack,undoStack),
  view:switchView, inspector:pane=>{if(panes.some(([id])=>id===pane)){state.pane=pane;renderDock();}},
  'schematic-zoom-in':()=>zoomSchematic(state.schematicZoom*1.2),
  'schematic-zoom-out':()=>zoomSchematic(state.schematicZoom/1.2), 'schematic-fit':()=>zoomSchematic(100),
  'use-tool':setTool, layer:setLayer, facing:changeFacing, reference:selectReference,
  'reference-visible':id=>commit({...project,templates:project.templates.map(t=>t.id===id?{...t,visible:t.visible===false}:t)}),
  'artwork-focus':focusArtwork,
  'artwork-visible':id=>{
    if(state.artworkFocus===id)state.artworkFocus=null;
    const field=project.rasterLayers?.some(layer=>layer.id===id)?'rasterLayers':'artwork';
    commit({...project,[field]:project[field].map(layer=>layer.id===id?{...layer,visible:layer.visible===false}:layer)});
  },
  'layer-visible':id=>commit({...project,layers:project.layers.map(l=>l.id===id?{...l,visible:l.visible===false}:l)}),
  'remove-reference':()=>commit({...project,templates:project.templates.filter(t=>t.id!==state.templateId)}),
  'select-object':id=>selectObject(id,true), highlight, delete:deleteObject, 'cut-area':cutArea,
  review:()=>modal('Connectivity review',warningList(graph.warnings,'Connectivity warnings'),button('close','Close')),
  'zoom-out':()=>board.zoomBy(.82), 'zoom-in':()=>board.zoomBy(1.22), fit:()=>board.fit(),
  grid:()=>{state.grid=!state.grid;savePreferences(state);board.setOptions({grid:state.grid});renderCanvasControls();},
  'toggle-panels':()=>{state.dockCollapsed=!state.dockCollapsed;renderDock();},
  notes:notesDialog, 'save-notes':saveNotes, help, export:exportDialog,
  ...Object.fromEntries(exportOptions.map(([id])=>['export-'+id,()=>exportFile(id)])),
};

async function invoke(name,id,control) {
  if(!project||resetting)return;
  try{await actions[name]?.(id,control);}catch(error){showError(error);}
}

document.addEventListener('click',event=>{
  const action=event.target.closest('[data-action]');
  if(action&&!action.disabled)invoke(action.dataset.action,action.dataset.id,action);
});

document.addEventListener('input',event=>{
  const target=event.target;
  if(target.id==='inspector-search'){
    state.search[state.pane]=target.value;
    $('#inspector-rows').innerHTML=explorerRows(project,graph,state,state.pane);
  }else if(target.id==='report-search'){
    state.search.report=target.value;
    $('#net-table-body').innerHTML=netTable(graph,target.value);
  }else if(target.id==='photo-mix'){
    if(state.cycle){setCycle(false);$('#cycle-photos').checked=false;}
    if(state.facing!=='all'){
      state.facing='all';
      renderCanvasControls();
      board.setOptions(boardOptions());
    }
    updateMix(Number(target.value));
  }
});

document.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='cycle-photos'){
    if(target.checked&&state.facing!=='all')changeFacing('all');
    setCycle(target.checked);
    if($('#cycle-photos'))$('#cycle-photos').checked=state.cycle;
  }else if(target.dataset.showType){
    state.hiddenTypes=target.checked?state.hiddenTypes.filter(type=>type!==target.dataset.showType):[...state.hiddenTypes,target.dataset.showType];
    board.setOptions({hiddenTypes:state.hiddenTypes});
  }else if(['show-refs','show-silk','show-snap'].includes(target.id)){
    const option={'show-refs':'showTemplates','show-silk':'showSilk','show-snap':'snap'}[target.id];
    state[option]=target.checked;
    if(option==='snap')savePreferences(state);
    board.setOptions({[option]:target.checked});
  }else if(target.form?.id==='editor-settings-form'){
    if(!target.reportValidity())return;
    state[target.name]=target.type==='checkbox'?target.checked:target.valueAsNumber;
    savePreferences(state);
    board.setOptions({[target.name]:state[target.name]});
  }else if(target.name==='resistorStyle' && target.closest('#symbol-settings')){
    state.resistorStyle=target.value;
    savePreferences(state);
  }
});

document.addEventListener('toggle',event=>{
  if(event.target.matches('.annotation-filter details')&&event.target.isConnected)state.filtersOpen=event.target.open;
},true);

document.addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.target;
  try{
    if(form.id==='object-editor')updateObject(form);
    else if(form.id==='reference-editor')updateReference(form);
    else if(form.id==='tool-settings'){
      const edited=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));
      if(edited.viaDrill>edited.viaDiameter)throw new Error('The drill must fit inside the via land.');
      Object.assign(state,edited);
      board.setOptions(edited);
      toast('Tool settings updated');
    }else{
      const action={'notes-form':'save-notes','alignment-form':'start-alignment','pin-layout-form':'pins-apply',
        'photo-adjustment-form':'apply-image-adjustments',
        'new-board':'create-board','board-settings':'apply-board','new-component':'arm-part',
        'custom-symbol-form':'save-custom-symbol','gerber-example-form':'open-gerber-example',
        'import-options':'import-apply','trace-options':'trace-run'}[form.id];
      if(action)invoke(action);
    }
  }catch(error){showError(error);}
});

$('#modal').addEventListener('cancel',event=>{
  if(resetting)event.preventDefault();
});

window.addEventListener('keydown',event=>{
  if(!project||resetting||$('#modal').open)return;
  const key=event.key.toLowerCase();
  if(key==='escape'&&state.photoEditing&&!state.settingsOpen){finishPhotoAdjustments(null);return;}
  if(event.target.closest?.('input, select, textarea, [contenteditable]'))return;
  if(event.ctrlKey||event.metaKey){
    if(key==='z'||key==='y'){
      event.preventDefault();
      invoke(key==='y'||event.shiftKey?'redo':'undo');
    }else if(key==='s'){event.preventDefault();invoke('export-project');}
    return;
  }
  if(key==='escape'){
    if(state.settingsOpen)leaveSettings();
    else if(state.alignment)cancelAlignment();
    else if(state.cutoutId||pendingPart||state.artworkFocus)setTool('select');
    return;
  }
  if(key==='?'){help();return;}
  if(state.settingsOpen)return;
  if(event.target.closest?.('.schematic-item')&&['enter',' '].includes(key)){
    event.preventDefault();
    selectObject(event.target.closest('.schematic-item').dataset.id,true);
    return;
  }
  if(state.view!=='board')return;
  if(state.photoEditing)photoSettings.keydown(event);
  const tool=TOOLS.find(([, ,shortcut])=>shortcut.toLowerCase()===key);
  if(tool){event.preventDefault();setTool(tool[0]);}
  else if(key==='f'){event.preventDefault();board.fit();}
  else if(['delete','backspace'].includes(key)&&!state.photoEditing){event.preventDefault();deleteObject();}
});

const restored=await lastProject().catch(()=>null);
if(restored)openProject(await prepareGerberProject(restored));
else {
  try{
    const example=await loadGerberExample();
    openProject(example.project,{persist:false});
  }catch(error){
    openProject(freshDemo('sensor-interface'),{persist:false});
    toast(`Example Gerber could not load. ${error.message}`);
  }
}
