import {icon} from './icons.js';
import {$,button,esc,field,numeric,opts,selectField,modal,showError,toast,blank,uid} from './shared.js';
import {guessLayer,importGerbers,gerberTemplate,readBoardImage,estimateImage} from './imports.js';
import {parseProject} from './project-file.js';

const layerOptions=[['','Skip file'],['top','Top copper'],['inner1','Inner 1'],['inner2','Inner 2'],['bottom','Bottom copper'],['drill','Through drills']];
const images=/\.(png|jpe?g|webp)$/i;
const isImage=f=>images.test(f.name)||/^image\/(png|jpeg|webp)$/.test(f.type);
const warnList=warnings=>warnings.length?'<details class="notice"><summary>Review notes ('+warnings.length+')</summary><ul class="warning-list">'+warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul></details>':'';
export function wireFiles(ctx){
  const cancel=button('close','Cancel');
  let pending=[],traceResult=null;
  function importDialog(){
    pending=[];
    modal('Import files',`<p class="subtle">Choose copper artwork, board images, or a saved TraceMatrix project.</p><input type="file" id="import-picker" multiple hidden><button class="dropzone" data-action="pick-files">${icon('import',23)}<strong>Choose files or drop them here</strong><small>Gerber, Excellon, PNG, JPEG, WebP or project JSON</small></button><p class="subtle">For a Gerber set, extract the archive and select the copper and plated drill files together.</p>`,cancel);
  }
  function chooseFiles(input){
    pending=[...input];
    if(!pending.length)return;
    if(pending.some(f=>!(/\.json$/i.test(f.name))&&f.size>64*1024*1024))throw new Error('Select files smaller than 64 MB each.');
    if(pending.some(f=>/\.zip$/i.test(f.name)))throw new Error('Extract the ZIP archive first, then select its copper and drill files together.');
    const json=pending.some(f=>/\.json$/i.test(f.name)),photo=pending.some(isImage),name=pending[0].name.replace(/\.[^.]+$/,'').replace(/[-_.](F[._-]Cu|top|front)$/i,'').replace(/[_-]/g,' ');
    if(json&&pending.length!==1||photo&&pending.some(f=>!isImage(f)))throw new Error('Import one project, one Gerber set, or a pair of board images at a time.');
    if(photo&&pending.length>2)throw new Error('Choose up to two board images, one per side.');
    const kind=json?'project':photo?'image':'gerber';
    const map=pending.map((f,i)=>`<label class="mapping"><span>${icon('file',13)} ${esc(f.name)}</span><select name="map-${i}">${opts(photo?[['top','Top copper'],['bottom','Bottom copper']]:layerOptions,photo?(/bottom|back/i.test(f.name)||i===1?'bottom':'top'):(guessLayer(f.name)||''))}</select></label>`).join('');
    const details=json?'<p class="subtle">Open '+esc(pending[0].name)+' as a separate local project.</p>':
      field('project-name','Project name',name||'Imported board','text','maxlength="100" required')+
      (photo?selectField('destination','Destination',[['new','New two-layer project'],['current','Add references to current board']],'new'):'')+
      '<h3>Layer assignment</h3>'+map+
      (photo?numeric('width','Physical width of images (mm)',ctx.project().width||80,.01)+
        '<label class="check-field"><input name="mirror" type="checkbox" checked>Mirror the bottom photo into top view</label>':
        selectField('mode','Import copper as',[['objects','Editable tracks, pads and pours'],['templates','Reference graphics for manual tracing']],'objects'));
    modal(json?'Open saved project':photo?'Import board images':'Import Gerber set',`<form id="import-options" data-kind="${kind}">${details}</form>`,button('import','Choose again')+button('import-apply','Import','import','btn primary'));
  }
  async function applyImport(){
    const form=$('#import-options');
    if(!form||!form.reportValidity())return;
    const data=new FormData(form),kind=form.dataset.kind,files=pending.slice();
    const name=String(data.get('project-name')||'Imported board').trim()||'Imported board';
    let p,warnings=[];
    if(kind==='project'){
      p=parseProject(await files[0].text());p.id=uid();
    }else{
      const entries=files.map((file,i)=>({file,layer:String(data.get('map-'+i)||'')})).filter(f=>f.layer);
      if(!entries.length)throw new Error('Assign at least one file to a layer.');
      if(kind==='image'){
        if(new Set(entries.map(f=>f.layer)).size!==entries.length)throw new Error('Assign the front and back images to different layers.');
        const width=Number(data.get('width'));
        const templates=await Promise.all(entries.map(({file,layer})=>readBoardImage(file,{width,layer,mirrorX:layer==='bottom'&&data.has('mirror')})));
        if(data.get('destination')==='current'){
          const prev=ctx.project();
          p={...prev,templates:[...prev.templates,...templates]};
          if(!form.isConnected)return;
          ctx.commit(p);ctx.close();ctx.selectTemplate(templates[0].id);ctx.showBoard();toast('Reference images added');return;
        }
        p=blank(name,2,width,Math.max(...templates.map(t=>t.height)));p.templates=templates;
      }else{
        const result=await importGerbers(entries);
        p=blank(name,entries.some(f=>f.layer.startsWith('inner'))?4:2,result.width,result.height);
        warnings=result.warnings;
        if(data.get('mode')==='templates'){
          p.templates=p.layers.filter(l=>result.objects.some(o=>o.layer===l.id)).map(l=>gerberTemplate(result.objects,l.id,p.width,p.height));
          p.objects=result.objects.filter(o=>o.type==='via');
        }else p.objects=result.objects;
      }
    }
    if(!form.isConnected)return;
    ctx.openProject(p);ctx.close();
    if(warnings.length)modal('Import complete','<p class="subtle">Opened '+esc(p.name)+'.</p>'+warnList(warnings),button('close','Done',null,'btn primary'));
    else toast('Opened '+p.name);
  }
  function traceDialog(){
    const p=ctx.project(),g=ctx.graph(),refs=p.templates||[];traceResult=null;
    if(!refs.length){
      modal('Auto trace',`<p class="subtle">This board already contains editable copper. Connectivity is calculated from touching tracks, pads, pours and through vias.</p><div class="summary-stats"><div class="stat"><strong>${g.nets.length}</strong><small>Detected nets</small></div><div class="stat"><strong>${p.objects.filter(o=>o.type==='component').length}</strong><small>Footprints</small></div></div>${warnList(g.warnings)}<h3>Trace from an image</h3><p class="subtle">Import front and back board images, or try the photo breakout example.</p>`,button('import','Import files','import')+button('view-netlist','Inspect nets','netlist','btn primary'));
      return;
    }
    modal('Auto trace',`<form id="trace-options"><p class="subtle">Estimate copper islands from a reference, then refine their outlines on the board.</p>${selectField('template','Source layer',refs.map(t=>[t.id,t.name+' · '+t.layer]),ctx.state().templateId||refs[0].id)}<div id="photo-trace-settings">${numeric('threshold','Brightness threshold (0–255)',128,0,1).replace('required','max="255" required')}${numeric('minPixels','Minimum island area (pixels)',6,1,1)}<label class="check-field"><input name="invert" type="checkbox">Copper is lighter than the background</label></div><p id="vector-note" class="subtle" hidden>Restore the original Gerber copper contours from this reference.</p></form>`,cancel+button('trace-run','Estimate copper','wand','btn primary'));
    syncTraceKind();
  }
  function syncTraceKind(){
    const sel=$('#trace-options [name=template]');if(!sel)return;
    const t=ctx.project().templates.find(t=>t.id===sel.value),vector=t.kind==='gerber';
    $('#photo-trace-settings').hidden=vector;$('#vector-note').hidden=!vector;
    if(!vector){
      const form=$('#trace-options');
      form.elements.invert.checked=t.invert??false;
      form.elements.threshold.value=t.threshold??128;
      form.elements.minPixels.value=t.minPixels??6;
    }
  }
  async function traceRun(){
    const form=$('#trace-options');if(!form||!form.reportValidity())return;
    const data=new FormData(form),p=ctx.project(),t=p.templates.find(t=>t.id===data.get('template'));
    const options={threshold:Number(data.get('threshold')),minPixels:Number(data.get('minPixels')),invert:data.has('invert')};
    const result=await estimateImage(t,options);
    if(!form.isConnected)return;
    traceResult={...result,template:t,options,projectId:p.id};
    const objects=result.objects;
    const graphic=objects.length?gerberTemplate(objects,t.layer,p.width,p.height).src:null;
    modal('Review estimated copper',`<p class="subtle"><b>${objects.length}</b> editable copper objects detected on ${esc(t.name)}.</p>${graphic?'<div class="trace-preview"><img src="'+esc(graphic)+'" alt="Estimated copper geometry"></div>':''}<p class="subtle">Applying this estimate replaces the previous estimate for this reference. Manual objects are preserved. Undo restores the previous geometry.</p>${warnList(result.warnings)}`,button('estimate','Adjust settings')+button('trace-apply','Apply estimate','check','btn primary'));
  }
  function traceApply(){
    const r=traceResult,p=ctx.project();if(!r||p.id!==r.projectId)return;
    const t=r.template,objects=p.objects.filter(o=>o.sourceTemplateId!==t.id);
    ctx.commit({...p,objects:[...objects,...r.objects.map(o=>({...o,sourceTemplateId:t.id}))],templates:p.templates.map(ref=>ref.id===t.id?{...ref,...r.options}:ref)});
    ctx.close();ctx.showBoard();toast('Applied '+r.objects.length+' copper objects');traceResult=null;
  }
  const actions={'import':importDialog,'pick-files':()=>$('#import-picker').click(),'import-apply':applyImport,estimate:traceDialog,'trace-run':traceRun,'trace-apply':traceApply};
  document.addEventListener('change',e=>{
    try{if(e.target.id==='import-picker')chooseFiles(e.target.files);else if(e.target.closest('#trace-options')&&e.target.name==='template')syncTraceKind()}catch(err){showError(err)}
  });
  document.addEventListener('dragover',e=>{if(e.target.closest('.dropzone')){e.preventDefault();e.target.closest('.dropzone').classList.add('drag')}});
  document.addEventListener('dragleave',e=>e.target.closest('.dropzone')?.classList.remove('drag'));
  document.addEventListener('drop',e=>{if(!e.target.closest('.dropzone'))return;e.preventDefault();try{chooseFiles(e.dataTransfer.files)}catch(err){showError(err)}});
  return actions;
}
