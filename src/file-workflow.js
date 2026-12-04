import {icon} from './icons.js';
import {$, blank, button, choice, esc, field, modal, numeric, opts, selectField, showError, toast, uid} from './shared.js';
import {estimateImage, gerberTemplate, guessLayer, importGerbers, readBoardImage} from './imports.js';
import {parseProject} from './project-file.js';
import {assignPhotoSides} from './photo-alignment.js';
import {defaultGerber, gerberExamples, loadGerberExample, makeGerberProject, prepareGerberProject} from './gerber-examples.js';

import {artworkLayers} from './gerber-layers.js';
import {guessRasterRole,importRasterGerbers} from './raster-gerber.js';

const layerOptions = [['','Skip file'],['top','Top copper'],['inner1','Inner copper 1'],['inner2','Inner copper 2'],['bottom','Bottom copper'],['drill','Plated through drills'],...Object.entries(artworkLayers).map(([id,layer])=>[id,layer.name])];
const photoOptions = [['top','Front'],['bottom','Back']];
const imageExtension = /\.(png|jpe?g|webp)$/i;
const isPhoto = file => imageExtension.test(file.name) || /^image\/(png|jpeg|webp)$/.test(file.type);
const cancel = button('close','Cancel');

export function warningList(warnings, label='Review notes') {
  return warnings.length ? `<details class="notice"><summary>${label} (${warnings.length})</summary>
    <ul class="warning-list">${warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>` : '';
}

export function wireFiles(ctx) {
  let pending = [];
  let traceResult = null;
  let fixtureRequest;

  function pickMode() {
    modal('Import files',
      choice('import-photo','image','Board photos','Align and trace front and back PNG, JPEG or WebP files.')
      +choice('import-raster','layers','Gerber images','Assign raster fabrication images to PCB layers.')
      +choice('import-gerber','layers','Gerber artwork','Map copper layers and add Excellon plated drills.')
      +choice('import-project','folder','TraceMatrix project','Open an editable project backup.'),cancel);
  }

  function picker(kind) {
    pending=[];
    const raster=kind==='raster', photo=kind==='photo', gerber=kind==='gerber';
    const title=raster?'Load Gerber images':photo?'Load board photos':gerber?'Load Gerber files':'Open a project backup';
    const description=raster?'PNG, JPEG or WebP · One image per fabrication layer':photo?'PNG, JPEG or WebP · Select up to two':gerber?'Gerber fabrication layers and Excellon drill files':'TraceMatrix project JSON';
    const note=gerber?'<p class="subtle">Extract archives first. Select the artwork and matching drill files from the same board.</p>':'';
    modal(title,
      `<input hidden id="import-picker" type="file" data-kind="${kind}" ${kind==='project'?'':'multiple'}
        ${(photo||raster)?'accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"':kind==='project'?'accept=".json,application/json"':''}>
      <button type="button" class="dropzone" data-action="pick-files">${icon('import',23)}<strong>Choose files or drop them here</strong><small>${description}</small></button>${note}`,
      cancel+(gerber?button('gerber-example','Open Example Gerber','board'):raster?button('raster-demo','Open image demo','board'):''));
  }

  function chooseFiles(files, kind) {
    const selected=[...files];
    if(!selected.length)return;
    if(kind==='raster'&&selected.some(file=>!isPhoto(file)))throw new Error('Choose PNG, JPEG or WebP Gerber images.');
    if(kind==='photo' && (selected.length>2 || selected.some(file=>!isPhoto(file)))) {
      throw new Error('Select one or two PNG, JPEG or WebP images.');
    }
    if(kind==='gerber'&&selected.some(file=>/\.zip$/i.test(file.name))) {
      throw new Error('Extract the ZIP archive and select the Gerber and drill files together.');
    }
    if(kind==='project'&&(selected.length!==1||!/\.json$/i.test(selected[0].name))) {
      throw new Error('Choose one TraceMatrix project JSON file.');
    }
    if(kind!=='project' && selected.some(file=>file.size>64*1024*1024))throw new Error('Choose files up to 64 MB each.');
    if(kind==='gerber' && selected.some(file=>isPhoto(file)||/\.json$/i.test(file.name)))throw new Error('Choose Gerber artwork or Excellon drill files.');
    pending=selected;
    if(kind==='project'){
      modal('Open project backup',`<p class="subtle">Open <strong>${esc(selected[0].name)}</strong> as a separate project.</p>
        <form id="import-options" data-kind="project"></form>`,cancel+button('import-apply','Open project','folder','btn primary'));
      return;
    }
    const photo=kind==='photo',raster=kind==='raster';
    const inferredSides=photo?assignPhotoSides(selected):[];
    const name=selected[0].name.replace(/\.[^.]+$/,'').replace(/[-_.](F[._-]Cu|top|front|back)$/i,'').replace(/[_-]/g,' ');
    const inputs=selected.map((file,index)=>{
      const assignment=photo?inferredSides[index]:(raster?guessRasterRole(file.name):guessLayer(file.name))??'';
      return `<label class="mapping"><span>${icon('file',14)} ${esc(file.name)}</span><select name="map-${index}">${opts(photo?photoOptions:layerOptions,assignment)}</select></label>`;
    }).join('');
    const settings=raster?
      `${numeric('width','Physical image width (mm)',ctx.project().width,.01)}
      <p class="subtle">Use images exported in the same scale and frame. For cropped images, adjust each layer’s registration in Edit raster mask.</p>`:photo?
      `${numeric('width','Physical image width (mm)',ctx.project().width,.01)}
      ${selectField('destination','Destination',[['new','New photo project'],['current','Add to current project']],'new')}
      <label class="check-field"><input type="checkbox" name="mirror" checked> Mirror the back photo into the front view</label>`:
      `${selectField('stack','Physical board stack',[['auto','Infer from assigned copper'],['2','Two copper layers'],['4','Four copper layers']],'auto')}
      ${selectField('geometry','Import copper as',[['objects','Editable tracks, pads and pours'],['reference','Reference graphics']],'objects')}`;
    modal(photo?'Assign photo sides':'Assign fabrication layers',
      `<form id="import-options" data-kind="${kind}">${field('project-name','Project name',name||'Imported board','text','maxlength="100" required')}
      <h3>${photo?'Board sides':'Artwork and drills'}</h3>${inputs}${settings}</form>`,
      button(raster?'import-raster':photo?'import-photo':'import-gerber','Choose again')+button('import-apply','Open board','import','btn primary'));
  }

  function complete(project,warnings=[]) {
    ctx.openProject(project);
    ctx.close();
    if(warnings.length)modal('Board imported',`<p class="subtle">${esc(project.name)} is open.</p>${warningList(warnings)}`,button('close','Done',null,'btn primary'));
    else toast('Opened '+project.name);
  }

  async function applyImport() {
    const form=$('#import-options');
    if(!form?.reportValidity())return;
    const activeProject=ctx.project().id;
    const data=new FormData(form), kind=form.dataset.kind, files=pending.slice();
    const name=String(data.get('project-name')??'Imported board').trim();
    if(!name)throw new Error('Enter a project name.');
    const isCurrent=()=>form.isConnected&&$('#modal').open;
    if(kind==='project'){
      const project={...await prepareGerberProject(parseProject(await files[0].text())),id:uid()};
      if(isCurrent())complete(project);
      return;
    }
    const entries=files.map((file,index)=>({file,layer:data.get(`map-${index}`)})).filter(entry=>entry.layer);
    if(!entries.length)throw new Error('Assign at least one file to a layer.');
    if(kind==='raster'){
      const project=await importRasterGerbers(entries.map(({file,layer})=>({file,id:layer})),{name,width:Number(data.get('width'))});
      if(isCurrent())complete(project);
      return;
    }
    if(kind==='gerber'){
      const stack=data.get('stack');
      const result=await importGerbers(entries,{layerCount:stack==='auto'?undefined:Number(stack)});
      if(isCurrent())complete(makeGerberProject(name,result,data.get('geometry')==='reference'),result.warnings);
      return;
    }

    if(new Set(entries.map(entry=>entry.layer)).size!==entries.length)throw new Error('Assign the two photos to different sides.');
    const width=Number(data.get('width'));
    const templates=await Promise.all(entries.map(({file,layer})=>readBoardImage(file,{layer,width,mirrorX:layer==='bottom'&&data.has('mirror')})));
    if(!isCurrent())return;
    if(data.get('destination')==='current'){
      const project=ctx.project();
      if(project.id!==activeProject)return;
      ctx.commit({...project,sourceMode:'photo',templates:[...project.templates,...templates]});
      ctx.close();
      ctx.showBoard();
      ctx.selectReference(templates[0].id);
      toast('Board photos added');
      return;
    }
    const project={...blank(name,2,width,Math.max(...templates.map(t=>t.height))),sourceMode:'photo',templates};
    complete(project);
  }

  function exampleDialog(id=defaultGerber) {
    const demo=gerberExamples[id];
    modal(demo.name,`<p class="subtle">${esc(demo.description)}</p>
      <form id="gerber-example-form" data-id="${id}">${selectField('geometry','Open as',
        [['objects','Editable copper and plated drills'],['reference','Reference graphics for tracing']],'objects')}</form>`,cancel+button('open-gerber-example','Open example','board','btn primary'));
  }

  async function openFixture() {
    const form=$('#gerber-example-form');
    if(!form || fixtureRequest===form)return;
    fixtureRequest=form;
    try{
      const {project,warnings}=await loadGerberExample(form.dataset.id,form.elements.geometry.value==='reference');
      if(form.isConnected&&$('#modal').open)complete(project,warnings);
    }finally{
      if(fixtureRequest===form)fixtureRequest=undefined;
    }
  }

  function traceDialog() {
    traceResult=null;
    const mode=ctx.mode();
    const references=ctx.project().templates.filter(t=>mode==='photo'?t.kind!=='gerber':t.kind==='gerber');
    if(!references.length){
      modal('Auto trace','<p class="subtle">Load a board photo to estimate copper from its brightness. You can review and edit the resulting copper before exporting.</p>',
        button('import-photo','Load photos','import','btn primary')+'<button type="button" class="btn" data-action="load-demo" data-id="photo-breakout">Open photo demo</button>');
      return;
    }
    const selected=references.find(ref=>ref.id===ctx.templateId())??references[0];
    const vector=mode==='gerber';
    modal(vector?'Restore Gerber copper':'Auto trace copper',
      `<form id="trace-options">${selectField('template','Reference',references.map(t=>[t.id,t.name]),selected.id)}
      ${vector?'<p class="subtle">Restore the source contours as editable copper.</p>':`<p class="subtle">Choose which pixels count as copper, then review the isolated regions.</p>
      ${numeric('threshold','Brightness threshold',selected.threshold??128,0,1).replace('required','max="255" required')}
      ${numeric('minPixels','Minimum island area (pixels)',selected.minPixels??6,1,1)}
      <label class="check-field"><input type="checkbox" name="invert" ${selected.invert?'checked':''}> Copper is brighter than the background</label>`}</form>`,
      cancel+button('trace-run',vector?'Preview copper':'Preview estimate','wand','btn primary'));
  }

  function loadTraceSettings(form) {
    const template=ctx.project().templates.find(ref=>ref.id===form.elements.template.value);
    if(!template||template.kind==='gerber')return;
    form.elements.threshold.value=template.threshold??128;
    form.elements.minPixels.value=template.minPixels??6;
    form.elements.invert.checked=template.invert??false;
  }

  async function traceRun() {
    const form=$('#trace-options');
    if(!form?.reportValidity())return;
    const project=ctx.project(), data=new FormData(form);
    const template=project.templates.find(ref=>ref.id===data.get('template'));
    if(!template)return;
    const options=template.kind==='gerber'?{}:{threshold:Number(data.get('threshold')),minPixels:Number(data.get('minPixels')),invert:data.has('invert')};
    const result=await estimateImage(template,options);
    if(!form.isConnected||!$('#modal').open||ctx.project()!==project)return;
    traceResult={...result,project,template,options};
    const preview=result.objects.length?gerberTemplate(result.objects,template.layer,project.width,project.height).src:'';
    modal('Review traced copper',
      `<p class="subtle"><strong>${result.objects.length}</strong> editable copper regions on ${esc(template.name)}.</p>
      ${preview?`<div class="trace-preview"><img src="${esc(preview)}" alt="Preview of the traced copper regions"></div>`:''}
      <p class="subtle">Applying the preview replaces the previous estimate from this reference. You can undo the change.</p>${warningList(result.warnings)}`,
      button('trace-photo','Adjust settings')+button('trace-apply','Apply copper','check','btn primary'));
  }

  function traceApply() {
    const result=traceResult, project=ctx.project();
    if(!result||project!==result.project)return;
    const source=result.template.id;
    ctx.commit({...project,
      objects:[...project.objects.filter(o=>o.sourceTemplateId!==source),...result.objects.map(o=>({...o,sourceTemplateId:source}))],
      templates:project.templates.map(ref=>ref.id===source?{...ref,...result.options}:ref),
    });
    traceResult=null;
    ctx.close();
    ctx.showBoard();
    toast(`Applied ${result.objects.length} copper regions`);
  }

  document.addEventListener('change',event=>{
    const target=event.target;
    try{
      if(target.id==='import-picker')chooseFiles(target.files,target.dataset.kind);
      if(target.name==='template'&&target.form?.id==='trace-options')loadTraceSettings(target.form);
    }catch(error){showError(error);}
  });
  document.addEventListener('dragover',event=>{
    const zone=event.target.closest('.dropzone');
    if(!zone)return;
    event.preventDefault();
    zone.classList.add('drag');
  });
  document.addEventListener('dragleave',event=>event.target.closest('.dropzone')?.classList.remove('drag'));
  document.addEventListener('drop',event=>{
    const zone=event.target.closest('.dropzone');
    if(!zone)return;
    event.preventDefault();
    zone.classList.remove('drag');
    try{chooseFiles(event.dataTransfer.files,$('#import-picker').dataset.kind);}catch(error){showError(error);}
  });

  return {
    import:pickMode, 'import-photo':()=>picker('photo'), 'import-raster':()=>picker('raster'), 'import-gerber':()=>picker('gerber'),
    'import-project':()=>picker('project'), 'pick-files':()=>$('#import-picker').click(),
    'import-apply':applyImport, 'gerber-example':exampleDialog,'open-gerber-example':openFixture,
    'trace-photo':traceDialog, 'trace-run':traceRun, 'trace-apply':traceApply,
  };
}
