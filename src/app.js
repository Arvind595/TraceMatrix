import {createBoard} from './board.js';
import {getDemo,DEMO_LIST} from './demos.js';
import {buildConnectivity,makeComponent,footprintKinds,exportNetlist,exportKiCad,schematicSVG} from './electrical.js';
import {icon,hydrateIcons} from './icons.js';
import {inspector,TOOLS} from './inspector.js';
import {wireFiles} from './file-workflow.js';
import {pinEditor} from './pins.js';
import {serializeProject} from './project-file.js';
import {$,esc,num,uid,field,numeric,selectField,button,choice,modal,showError,toast,blank,lastProject,savedProjects,saveProject,download,downloadName} from './shared.js';

hydrateIcons();
const state={tool:'select',layer:'top',selectedId:null,templateId:null,highlight:null,grid:true,snap:true,gridSize:.25,showSilk:true,showTemplates:true,trackWidth:.4,viaDiameter:1.15,viaDrill:.55,padSize:1.65,tab:'board'};
let project,graph,undoStack=[],redoStack=[],saveOrder=0,saveQueue=Promise.resolve(),anchor=null,netSearch='';
const tabs=[['board','Board view'],['schematic','Schematic'],['netlist','Netlist']];
const board=createBoard($('#board-host'),{
  onSelect(id){state.selectedId=id;state.templateId=null;state.highlight=null;updateOptions();renderInspector()},
  onChange(objects){commit({...project,objects})},
  onPlaceComponent(x,y,layer){if(!project.layers.find(l=>l.id===layer)?.visible){toast('Show the active layer to place a footprint');return}anchor={x,y,layer};componentDialog()},
  onStatus({x,y,zoom}){$('#coordinates').textContent='X '+x.toFixed(2)+'   Y '+y.toFixed(2)+' mm';$('#zoom').textContent=zoom+'%'},
  onCutDone(){state.cutoutId=null;state.tool='select'},
  onMessage:toast
});
const close=()=>$('#modal').close();
function save(){
  const snapshot=project,order=++saveOrder;
  $('#save-status').textContent='Saving…';
  saveQueue=saveQueue.catch(()=>{}).then(()=>saveProject(snapshot)).then(()=>{
    if(order===saveOrder)$('#save-status').textContent='Saved on this device';
  }).catch(()=>{if(order===saveOrder)$('#save-status').textContent='Storage unavailable · export a backup'});
}
function freshDemo(id){const p=getDemo(id);return {...p,demoId:id,version:1}}
function openProject(next,persist=true){
  project=next;
  state.layer=project.layers.find(l=>l.visible!==false)?.id||project.layers[0].id;
  Object.assign(state,{cutoutId:null,selectedId:null,templateId:null,highlight:null,tab:'board',tool:'select',showTemplates:true,showSilk:true});
  netSearch='';undoStack=[];redoStack=[];graph=buildConnectivity(project);
  board.cancel();render(true);if(persist)save();
}
function commit(next,history=true){
  if(history){undoStack.push(project);if(undoStack.length>35)undoStack.shift();redoStack=[]}
  project=next;
  if(!project.objects.some(o=>o.id===state.selectedId))state.selectedId=null;
  if(!project.templates.some(t=>t.id===state.templateId))state.templateId=null;
  if(!project.layers.some(l=>l.id===state.layer))state.layer=project.layers[0].id;
  state.highlight=null;graph=buildConnectivity(project);render();save();
}
function undo(){if(!undoStack.length)return;state.cutoutId=null;board.cancel();redoStack.push(project);commit(undoStack.pop(),false)}
function redo(){if(!redoStack.length)return;state.cutoutId=null;board.cancel();undoStack.push(project);commit(redoStack.pop(),false)}
function highlightIds(){
  const n=graph?.nets.find(n=>n.id===state.highlight);
  return n?[...new Set(n.members.map(m=>m.objectId))]:[];
}
function updateOptions(){
  board.setOptions({...state,visibleLayers:project.layers.filter(l=>l.visible!==false).map(l=>l.id),highlightIds:highlightIds()});
}
function renderLayers(){
  $('#layer-count').textContent=project.layers.length;
  const eye=(visible,action,id,label)=>`<button class="eye" data-action="${action}" data-id="${esc(id)}" aria-label="${visible?'Hide':'Show'} ${esc(label)}" title="${visible?'Hide':'Show'} ${esc(label)}">${icon(visible?'eye':'eye-off')}</button>`;
  $('#layers').innerHTML=project.layers.map(l=>`<div class="layer-row ${state.layer===l.id?'active':''} ${l.visible===false?'invisible':''}"><button data-action="layer" data-id="${l.id}" aria-pressed="${state.layer===l.id}"><span class="layer-swatch" style="background:${esc(l.color)}"></span>${esc(l.name)}</button>${eye(l.visible!==false,'visibility',l.id,l.name)}</div>`).join('')+
    `<div class="layer-divider"></div><div class="layer-row reference ${!state.showSilk?'invisible':''}"><button data-action="silk">${icon('silk')}Silkscreen</button>${eye(state.showSilk,'silk','','silkscreen')}</div>`+
    project.templates.map(t=>`<div class="layer-row reference ${t.id===state.templateId?'active':''} ${t.visible===false?'invisible':''}"><button data-action="template" data-id="${esc(t.id)}" title="Edit ${esc(t.name)}">${icon('image')}<span class="clip">${esc(t.name)}</span></button>${eye(t.visible!==false,'template-visibility',t.id,t.name)}</div>`).join('');
}
function renderTools(){
  $('#tools').innerHTML=TOOLS.map(([id,name,key])=>`<button class="tool-tile ${state.tool===id?'active':''}" title="${name} (${key})" aria-pressed="${state.tool===id}" data-action="tool" data-id="${id}">${icon(id)}${name}</button>`).join('');
  for(const key of ['grid','snap'])$('[data-action=toggle-'+key+']').setAttribute('aria-checked',state[key]);
}
function renderInspector(){$('#inspector').innerHTML=inspector(project,graph,state)}
function netRows(){
  const q=netSearch.trim().toLowerCase();
  return graph.nets.filter(n=>[n.name,...n.pins.map(p=>p.ref+'.'+p.number)].join(' ').toLowerCase().includes(q)).map(n=>`<tr data-action="highlight" data-id="${esc(n.id)}"><td><button class="mono" data-action="highlight" data-id="${esc(n.id)}">${esc(n.name)}</button></td><td>${n.members.length}</td><td>${n.pins.map(p=>esc(p.ref+'.'+p.number)).join(', ')||'—'}</td></tr>`).join('')||'<tr><td colspan="3">No matching nets</td></tr>';
}
function renderView(){
  $('#tabs').innerHTML=tabs.map(([id,label])=>`<button role="tab" aria-selected="${id===state.tab}" data-action="tab" data-id="${id}" class="view-tab ${id===state.tab?'active':''}">${icon(id)}${label}</button>`).join('');
  const alt=$('#alternate-view'),isBoard=state.tab==='board';
  $('#board-host').hidden=!isBoard;$('#board-overlay').hidden=!isBoard;alt.hidden=isBoard;
  $('#tool-hint').textContent=isBoard?(state.cutoutId?'Outline copper to remove · Enter to cut · Esc to cancel':TOOLS.find(t=>t[0]===state.tool)[3]):state.tab==='netlist'?'Select a net to highlight its copper on the board':'Matching net labels connect component pins';
  if(isBoard){alt.replaceChildren();return}
  if(state.tab==='schematic'){alt.innerHTML='<div class="alt-heading"><h2>Reconstructed schematic</h2>'+button('export-kicad','KiCad','export','btn compact')+'</div><div class="schematic-sheet">'+schematicSVG(project,graph)+'</div>';return}
  alt.innerHTML=`<div class="alt-heading"><h2>Netlist</h2><label class="search-box">${icon('search',13)}<input id="net-search" aria-label="Find net or pin" value="${esc(netSearch)}" placeholder="Find net or pin"></label></div>${graph.warnings.length?'<details class="notice net-notes"><summary>'+graph.warnings.length+' connectivity notes</summary><ul class="warning-list">'+graph.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul></details>':''}<table class="net-table"><thead><tr><th>Net name</th><th>Members</th><th>Connected pins</th></tr></thead><tbody id="net-rows">${netRows()}</tbody></table>`;
}
function render(fit=false){
  $('#project-name').textContent=project.name;document.title=project.name+' · TraceMatrix';$('#demo-badge').hidden=!project.demoId;
  renderLayers();renderTools();renderView();renderInspector();
  board.setProject(project,{fit});updateOptions();
  $('[data-action=undo]').disabled=!undoStack.length;$('[data-action=redo]').disabled=!redoStack.length;
}
function setTab(tab){if(!tabs.some(t=>t[0]===tab))return;board.cancel();state.tab=tab;renderView()}
function setTool(tool){
  state.cutoutId=null;state.tool=tool;state.selectedId=null;state.templateId=null;state.highlight=null;setTab('board');
  renderLayers();renderTools();renderInspector();updateOptions();drawers();
}
function drawers(side){$('#left-panel').classList.toggle('open',side==='left');$('#right-panel').classList.toggle('open',side==='right')}
function selectTemplate(id){state.templateId=id;state.selectedId=null;state.highlight=null;renderLayers();renderInspector();updateOptions();if(innerWidth<=940)drawers('right')}
function del(){
  if(!state.selectedId)return;
  commit({...project,objects:project.objects.filter(o=>o.id!==state.selectedId)});
}
function setHighlight(id){
  state.highlight=state.highlight===id?null:id;state.selectedId=null;state.templateId=null;state.tool='select';setTab('board');renderTools();renderInspector();updateOptions();drawers();
}
function library(){
  modal('Demo library',DEMO_LIST.map(d=>choice('load-demo',d.id==='photo-breakout'?'image':'board',d.name,d.description+' · '+d.width+' × '+d.height+' mm',`data-id="${esc(d.id)}"`)).join(''));
}
async function projects(){
  await saveQueue;
  const all=await savedProjects().catch(()=>[project]);
  modal('Local projects',choice('new','plus','New board','Start with an empty two- or four-layer board.')+
    all.map(p=>choice('open-saved','board',p.name,p.layers.length+' layers · '+num(p.width)+' × '+num(p.height)+' mm'+(p.id===project.id?' · Open':''),`data-id="${esc(p.id)}"`)).join('')+
    button('rename','Rename current project',null,'btn compact'));
}
function newBoard(){
  modal('New board',`<form id="new-board">${field('name','Project name','Untitled board','text','required maxlength="100"')}${selectField('layers','Copper layers',[['2','2 layers'],['4','4 layers']],'2')}<div class="field-row">${numeric('width','Width (mm)',80,.01)}${numeric('height','Height (mm)',50,.01)}</div></form>`,button('close','Cancel')+button('create-board','Create board','plus','btn primary'));
}
function componentDialog(){
  modal('Place footprint',`<form id="new-component">${selectField('kind','Generic symbol',footprintKinds.map(k=>[k.id,k.label]),'resistor')}${field('ref','Reference',nextRef('R'),'text','required maxlength="32"')}${field('value','Component value','','text','maxlength="100" placeholder="e.g. 10 kΩ"')}<div id="part-pin-count"></div><p class="subtle">Position ${num(anchor.x)} × ${num(anchor.y)} mm · ${esc(project.layers.find(l=>l.id===anchor.layer)?.name)}</p></form>`,button('close','Cancel')+button('place','Place footprint','component','btn primary'));
}
function nextRef(prefix){let i=1;while(project.objects.some(o=>o.ref===prefix+i))i++;return prefix+i}
function place(){
  const f=$('#new-component');if(!f.reportValidity())return;
  const d=new FormData(f),ref=d.get('ref').trim();if(!ref||project.objects.some(o=>o.ref===ref))throw new Error('Give this footprint a unique reference.');
  const pinCount=d.has('count')?Number(d.get('count')):undefined;
  const c=makeComponent(d.get('kind'),anchor.x,anchor.y,anchor.layer,ref,d.get('value').trim()||undefined,pinCount);
  state.selectedId=c.id;state.tool='select';commit({...project,objects:[...project.objects,c]});close();
}
function exportDialog(){
  modal('Export project',[
    ['project','workspace','TraceMatrix project','Editable board, reference images and annotations · JSON'],
    ['kicad','schematic','KiCad schematic','Editable schematic with embedded generic symbols · KICAD_SCH'],
    ['netlist','netlist','KiCad XML netlist','Component references, pins and named connections · XML'],
    ['svg','file','Schematic drawing','Scalable drawing with net labels · SVG']
  ].map(([id,symbol,title,desc])=>choice('export-'+id,symbol,title,desc)).join(''));
}
async function exportFile(format){
  const files={kicad:['.kicad_sch','text/plain',()=>exportKiCad(project,graph)],netlist:['.xml','application/xml',()=>exportNetlist(project,graph)],svg:['.svg','image/svg+xml',()=>schematicSVG(project,graph)],project:['.tracematrix.json','application/json',()=>serializeProject(project)]};
  const [ext,mime,make]=files[format];download(downloadName(project.name)+ext,await make(),mime);if($('#modal').open)close();toast('Exported '+ext.slice(1)+' file');
}
function guide(){
  modal('Workbench guide',`<ol class="instructions"><li><strong>Import your source.</strong> Assign Gerber copper and plated drills to layers, or import front and back board photos at their physical width. Use a mirrored bottom image for a common top view.</li><li><strong>Trace and clean up.</strong> Select a reference to align it in the inspector. Auto trace estimates copper. Use Select to move objects or drag outline vertices. Choose Cut copper area to separate an accidental bridge. Edit a footprint’s pin layout to align pads with the reference.</li><li><strong>Review the circuit.</strong> Select copper to name its net. Open Netlist to inspect touching copper and review naming conflicts. Through vias connect all copper layers they touch.</li><li><strong>Export your work.</strong> Download a project backup, a KiCad schematic, an XML netlist, or an SVG drawing. Projects autosave in this browser.</li></ol><h3>Keyboard shortcuts</h3><div class="shortcuts">${[...TOOLS.map(t=>[t[2],t[1]]),['F','Fit board'],['Enter','Finish geometry'],['Esc','Cancel drawing'],['Del','Delete selection'],['Ctrl Z','Undo'],['Ctrl Shift Z','Redo']].map(([k,l])=>'<div><kbd>'+k+'</kbd>'+l+'</div>').join('')}</div>`,button('close','Done',null,'btn primary'));
}
const fileActions=wireFiles({project:()=>project,graph:()=>graph,state:()=>state,openProject,commit,close,selectTemplate,showBoard:()=>setTab('board')});
const actions={
  ...fileActions,...pinEditor({selected:()=>project.objects.find(o=>o.id===state.selectedId),apply:part=>commit({...project,objects:project.objects.map(o=>o.id===part.id?part:o)})}),close,help:guide,library,projects,new:newBoard,export:exportDialog,undo,redo,
  workspace:()=>{if($('#modal').open)close();setTab('board')},
  'load-demo':id=>{const p=freshDemo(id);p.id=uid();openProject(p);close();toast('Opened '+p.name+' demo')},
  'open-saved':async id=>{const p=(await savedProjects()).find(p=>p.id===id);if(p){openProject(p);close()}},
  rename:()=>modal('Rename project','<form id="rename-form">'+field('name','Project name',project.name,'text','required maxlength="100"')+'</form>',button('rename-apply','Save name',null,'btn primary')),
  'rename-apply':()=>{const f=$('#rename-form');if(!f.reportValidity())return;const name=f.elements.name.value.trim();if(!name)throw new Error('Enter a project name.');commit({...project,name});close()},
  'create-board':()=>{const f=$('#new-board');if(!f.reportValidity())return;const d=new FormData(f);openProject(blank(d.get('name').trim()||'Untitled board',Number(d.get('layers')),Number(d.get('width')),Number(d.get('height'))));close()},
  layer:id=>{state.layer=id;state.templateId=null;state.selectedId=null;state.highlight=null;const l=project.layers.find(l=>l.id===id);if(l.visible===false){commit({...project,layers:project.layers.map(l=>l.id===id?{...l,visible:true}:l)})}else{updateOptions();renderLayers();renderInspector()}},
  visibility:id=>commit({...project,layers:project.layers.map(l=>l.id===id?{...l,visible:l.visible===false}:l)}),
  silk:()=>{state.showSilk=!state.showSilk;renderLayers();updateOptions()},
  template:selectTemplate,'template-visibility':id=>commit({...project,templates:project.templates.map(t=>t.id===id?{...t,visible:t.visible===false}:t)}),
  'cut-area':()=>{
    const original=project.objects.find(o=>o.id===state.selectedId);
    if(!original)return;
    setTool('pour');state.cutoutId=original.id;state.layer=original.layer;
    renderLayers();renderView();updateOptions();toast('Draw a boundary around the copper to remove');
  },
  'remove-template':()=>commit({...project,templates:project.templates.filter(t=>t.id!==state.templateId)}),
  tool:setTool,tab:setTab,highlight:setHighlight,'clear-highlight':()=>setHighlight(state.highlight),delete:del,place,
  'toggle-grid':()=>{state.grid=!state.grid;renderTools();updateOptions()},'toggle-snap':()=>{state.snap=!state.snap;renderTools();updateOptions()},
  'zoom-in':()=>board.zoomBy(1.25),'zoom-out':()=>board.zoomBy(.8),fit:()=>board.fit(),
  'view-netlist':()=>{if($('#modal').open)close();setTab('netlist');drawers()},
  'open-layers':()=>drawers('left'),'open-inspector':()=>drawers('right'),'close-drawers':()=>drawers()
};
for(const format of ['project','kicad','svg','netlist'])actions['export-'+format]=()=>exportFile(format);
async function invoke(action,id,el){
  const run=actions[action];if(!run)return;
  try{
    const result=run(id);
    if(result instanceof Promise){if(el?.tagName==='BUTTON')el.disabled=true;try{await result}finally{if(el?.isConnected)el.disabled=false}}
  }catch(err){showError(err)}
}
document.addEventListener('click',e=>{const target=e.target.closest('[data-action]');if(target&&!target.disabled)invoke(target.dataset.action,target.dataset.id,target)});
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});
document.addEventListener('input',e=>{if(e.target.id==='net-search'){netSearch=e.target.value;$('#net-rows').innerHTML=netRows()}});
document.addEventListener('change',e=>{
  if(e.target.matches('#new-component [name=kind]')){
    const def=footprintKinds.find(k=>k.id===e.target.value);
    $('#new-component [name=ref]').value=nextRef(def.prefix);
    $('#part-pin-count').innerHTML=['ic','connector'].includes(def.id)?numeric('count','Number of pins',def.id==='ic'?8:4,1,1).replace('required','max="128" required'):'';
  }
});
document.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target,d=new FormData(f);
  try{
    if(f.id==='object-editor'){
      const o=project.objects.find(o=>o.id===state.selectedId);if(!o)return;
      const changed={...o};
      for(const [k,v] of d){
        if(k.startsWith('pin'))continue;
        changed[k]=['width','diameter','drill','w','h','x','y'].includes(k)?Number(v):v.trim();
      }
      if(changed.type==='via'&&changed.drill>changed.diameter)throw new Error('The drill must fit inside the via land.');
      if(changed.type==='component'){
        if(!changed.ref||project.objects.some(other=>other.id!==o.id&&other.ref===changed.ref))throw new Error('Enter a unique component reference.');
        changed.pins=o.pins.map((pin,i)=>({...pin,x:pin.x+changed.x-o.x,y:pin.y+changed.y-o.y,netName:String(d.get('pin'+i)||'').trim()}));
      }
      commit({...project,objects:project.objects.map(obj=>obj.id===o.id?changed:obj)});toast('Object updated');
    }else if(f.id==='template-editor'){
      const t=project.templates.find(t=>t.id===state.templateId),u={...t,opacity:Number(d.get('opacity'))};
      if(t.kind!=='gerber')Object.assign(u,{layer:d.get('layer'),x:Number(d.get('x')),y:Number(d.get('y')),width:Number(d.get('width')),height:t.height*Number(d.get('width'))/t.width,mirrorX:d.has('mirrorX'),rotation:Number(d.get('rotation'))});
      commit({...project,templates:project.templates.map(ref=>ref.id===t.id?u:ref)});toast('Reference updated');
    }else if(f.id==='tool-settings'){
      const newSettings=Object.fromEntries([...d].map(([k,v])=>[k,Number(v)]));
      if(newSettings.viaDrill>newSettings.viaDiameter)throw new Error('The drill must fit inside the via land.');
      Object.assign(state,newSettings);updateOptions();toast('Tool settings updated');
    }else{
      const formActions={'pin-layout-form':'pins-apply','new-board':'create-board','new-component':'place','rename-form':'rename-apply','import-options':'import-apply','trace-options':'trace-run'};
      invoke(formActions[f.id]);
    }
  }catch(err){showError(err)}
});
window.addEventListener('keydown',e=>{
  if($('#modal').open||e.target.closest?.('input,select,textarea,[contenteditable=true]'))return;
  const key=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
    if(key==='z'||key==='y'){e.preventDefault();if(key==='y'||e.shiftKey)redo();else undo()}
    if(key==='s'){e.preventDefault();invoke('export-project')}
    return;
  }
  if(key==='?'){guide();return}
  if(key==='escape'&&state.cutoutId){setTool('select');return}
  if(state.tab!=='board')return;
  const tool=TOOLS.find(t=>t[2].toLowerCase()===key);
  if(tool){e.preventDefault();setTool(tool[0])}else if(key==='f'){board.fit()}else if(key==='delete'||key==='backspace'){e.preventDefault();del()}
});
try{openProject(await lastProject()||freshDemo('sensor-interface'))}catch{openProject(freshDemo('sensor-interface'))}
