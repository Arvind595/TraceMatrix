import {$,button,esc,modal,numeric,selectField,showError,toast} from './shared.js';
import {analyzeRasterGerbers,imagePixels,loadRasterGerberDemo,rasterRoles} from './raster-gerber.js';
import {magicSelection,packMask,paintMask,rasterSourceId,thresholdMask,unpackMask} from './raster-masks.js';

export function rasterActions(ctx){
  const cancel=button('close','Cancel');
  let editor=null, preview, busy=false;

  async function demo(){
    if(busy)return;
    busy=true;
    modal('Loading Gerber images','<p class="subtle">Registering the nine example layers.</p>',cancel);
    const request=$('#modal .modal-body');
    try{
      const project=await loadRasterGerberDemo();
      if(!request.isConnected||!$('#modal').open)return;
      ctx.openProject(project);ctx.close();toast('Opened the registered image set');
    }finally{busy=false;}
  }

  async function openEditor(id){
    const project=ctx.project(), selected=id??ctx.activeLayer();
    const layer=project.rasterLayers?.find(l=>l.id===selected)??project.rasterLayers?.[0];
    if(!layer)return;
    modal('Edit raster mask','<p class="subtle">Loading image pixels…</p>',cancel);
    const token=$('#modal .modal-body');
    const original=await imagePixels(layer.src,layer.pixelWidth,layer.pixelHeight);
    if(!token.isConnected||!$('#modal').open||ctx.project()!==project)return;
    editor={project,layer,original,mask:unpackMask(layer.mask,layer.pixelWidth*layer.pixelHeight),mode:'wand',
      selection:null,seed:null,stroke:null,threshold:layer.threshold,invert:layer.invert,undo:[],redo:[]};
    modal('Edit raster mask',`<div class="raster-editor">
      <div class="raster-editor-head">
        ${selectField('raster-layer','Layer',project.rasterLayers.map(l=>[l.id,rasterRoles[l.id].name]),layer.id)}
        <div class="toolbar-row" id="raster-tools">
          ${['wand','paint','erase'].map(mode=>`<button type="button" class="btn compact" data-action="raster-tool" data-id="${mode}" aria-pressed="${mode==='wand'}">${{wand:'Magic select',paint:'Paint mask',erase:'Erase brush'}[mode]}</button>`).join('')}
          ${button('raster-undo','Undo','undo','btn compact')}${button('raster-redo','Redo','redo','btn compact')}
        </div>
      </div>
      <div class="raster-editor-body">
        <div class="raster-canvas-host"><canvas id="raster-canvas" width="${layer.pixelWidth}" height="${layer.pixelHeight}" tabindex="0" aria-label="Editable raster copper mask"></canvas></div>
        <div class="raster-tuning">
          <label class="field">Tolerance <output id="raster-tolerance-value">18%</output><input id="raster-tolerance" type="range" min="0" max="100" value="18"></label>
          ${selectField('raster-flood','Flood mode',[['local','Contiguous'],['global','Global']],'local')}
          <div class="toolbar-row">${button('raster-erase-selection','Erase selection','erase','btn compact')}${button('raster-clear-selection','Deselect',null,'btn compact')}</div>
          <label class="field">Brush radius (px)<input id="raster-brush" type="number" min="1" max="64" value="3"></label>
          <div class="field-row">
            ${numeric('raster-threshold','Threshold',layer.threshold,0,1).replace('required','max="255" required')}
            <label class="check-field"><input id="raster-invert" type="checkbox" ${layer.invert?'checked':''}> Light artwork</label>
          </div>
          ${button('raster-threshold','Rebuild mask from threshold','refresh','btn compact')}
          <details><summary>Layer registration (mm)</summary><div class="field-row raster-registration">
            ${numeric('x','X offset',layer.x)}${numeric('y','Y offset',layer.y)}
            ${numeric('width','Width',layer.width,.001)}${numeric('height','Height',layer.height,.001)}
          </div></details>
        </div>
      </div>
      <p class="subtle" id="raster-selection-status">Click a color to select similar pixels. Ctrl adds and Alt subtracts.</p>
    </div>`,cancel+button('raster-save-mask','Apply mask and alignment','check','btn primary'));
    const canvas=$('#raster-canvas');
    canvas.addEventListener('pointerdown',pointerDown);
    canvas.addEventListener('pointermove',pointerMove);
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{if(editor)editor.stroke=null;});
    canvas.addEventListener('keydown',event=>{
      if(event.key==='Delete'){event.preventDefault();eraseSelection();}
      if(event.key==='Escape'&&editor.selection){event.preventDefault();clearSelection();}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){
        event.preventDefault();travel(event.shiftKey);
      }
    });
    repaint();
  }

  function repaint(){
    const canvas=$('#raster-canvas');
    if(!canvas||!editor)return;
    const {mask,original,selection}=editor,context=canvas.getContext('2d');
    const output=context.createImageData(canvas.width,canvas.height);
    const hex=rasterRoles[editor.layer.id].color;
    const color=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
    let count=0;
    for(let i=0,j=0;i<mask.length;i++,j+=4){
      const selected=selection?.[i];
      if(selected)count++;
      for(let c=0;c<3;c++){
        const base=mask[i]?color[c]:Math.round(original.data[j+c]*.19+18);
        output.data[j+c]=selected?base*.4+[54,225,200][c]*.6:base;
      }
      output.data[j+3]=255;
    }
    context.putImageData(output,0,0);
    $('#raster-selection-status').textContent=count?`${count.toLocaleString()} pixels selected. Use Erase selection or Delete.`:
      'Click a color to select similar pixels. Ctrl adds and Alt subtracts.';
    $('[data-action=raster-undo]').disabled=!editor.undo.length;
    $('[data-action=raster-redo]').disabled=!editor.redo.length;
    $('[data-action=raster-erase-selection]').disabled=!count;
  }

  function snapshot(){
    return {mask:editor.mask.slice(),threshold:editor.threshold,invert:editor.invert};
  }
  function remember(){
    editor.undo.push(snapshot());
    if(editor.undo.length>16)editor.undo.shift();
    editor.redo=[];
  }
  function travel(redo){
    if(!editor)return;
    const [from,to]=redo?[editor.redo,editor.undo]:[editor.undo,editor.redo];
    if(!from.length)return;
    to.push(snapshot());
    const value=from.pop();
    Object.assign(editor,value);
    $('[name=raster-threshold]').value=value.threshold;$('#raster-invert').checked=value.invert;
    repaint();
  }
  function point(event){
    const canvas=event.currentTarget,r=canvas.getBoundingClientRect();
    return [Math.min(canvas.width-1,Math.max(0,Math.floor((event.clientX-r.x)*canvas.width/r.width))),
      Math.min(canvas.height-1,Math.max(0,Math.floor((event.clientY-r.y)*canvas.height/r.height)))];
  }
  function selectPixels(){
    const {seed,original,layer}=editor;
    if(!seed)return;
    const selection=magicSelection(original.data,layer.pixelWidth,seed.index,
      Number($('#raster-tolerance').value),$('[name=raster-flood]').value==='global'||seed.global);
    if(seed.base)for(let i=0;i<selection.length;i++){
      selection[i]=seed.subtract?seed.base[i]&&!selection[i]:seed.base[i]||selection[i];
    }
    editor.selection=selection;repaint();
  }
  function pointerDown(event){
    if(event.button!==0)return;
    const pixel=point(event);
    if(editor.mode==='wand'){
      if(event.altKey&&!editor.selection)return;
      editor.seed={index:pixel[1]*editor.layer.pixelWidth+pixel[0],
        base:(event.ctrlKey||event.metaKey||event.altKey)?editor.selection?.slice():null,subtract:event.altKey,global:event.shiftKey};
      selectPixels();
      return;
    }
    remember();editor.stroke=pixel;
    event.currentTarget.setPointerCapture(event.pointerId);
    brush(pixel,pixel);repaint();
  }
  function brush(from,to){
    const {mask,selection,layer,mode}=editor;
    const radius=Math.max(1,Math.min(64,Math.trunc(Number($('#raster-brush').value))||1));
    paintMask(mask,layer.pixelWidth,layer.pixelHeight,from,to,radius,mode==='paint'?1:0,selection);
  }
  function pointerMove(event){
    if(!editor?.stroke)return;
    const pixel=point(event);
    brush(editor.stroke,pixel);editor.stroke=pixel;repaint();
  }
  function clearSelection(){if(editor){editor.selection=null;editor.seed=null;repaint();}}
  function eraseSelection(){
    if(!editor?.selection)return;
    remember();
    for(let i=0;i<editor.mask.length;i++)if(editor.selection[i])editor.mask[i]=0;
    clearSelection();
  }
  function rebuild(){
    const input=$('[name=raster-threshold]');
    if(!editor||!input.reportValidity())return;
    remember();
    editor.threshold=Number(input.value);editor.invert=$('#raster-invert').checked;
    editor.mask=thresholdMask(editor.original.data,editor.threshold,editor.invert);
    clearSelection();
  }

  function saveMask(){
    if(!editor||ctx.project()!==editor.project)return;
    const overlay=$('.raster-editor'),fields=[...overlay.querySelectorAll('.raster-registration input')];
    for(const input of fields)if(!input.reportValidity())return;
    const threshold=$('[name=raster-threshold]');
    if(!threshold.reportValidity())return;
    const location=Object.fromEntries(fields.map(input=>[input.name,Number(input.value)]));
    if(Number(threshold.value)!==editor.threshold||$('#raster-invert').checked!==editor.invert)
      throw new Error('Rebuild the mask to apply the updated threshold, or restore the previous settings.');
    const updated={...editor.layer,...location,mask:packMask(editor.mask),threshold:editor.threshold,invert:editor.invert};
    ctx.commit({...editor.project,rasterDirty:true,rasterLayers:editor.project.rasterLayers.map(layer=>layer.id===updated.id?updated:layer)});
    ctx.close();editor=null;toast('Raster mask saved');
  }

  async function analyze(){
    const project=ctx.project();
    if(!project.rasterLayers?.length)return;
    modal('Analyze Gerber images','<p class="subtle">Extracting regions, pads, traces and drill hits…</p>',cancel);
    const token=$('#modal .modal-body');
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
    if(!token.isConnected||!$('#modal').open||ctx.project()!==project)return;
    const result=analyzeRasterGerbers(project.rasterLayers);
    const next={...project,rasterDirty:false,
      objects:[...project.objects.filter(o=>o.sourceTemplateId!==rasterSourceId),...result.objects],
      holes:[...project.holes.filter(o=>o.sourceTemplateId!==rasterSourceId),...result.holes],
    };
    const graph=ctx.connectivity(next);
    preview={project,next};
    const count=kind=>result.objects.filter(o=>o.type===kind).length;
    const stats=[['Trace segments',count('track')],['Pads',count('pad')],['Through vias',count('via')],['Holes',result.holes.length],
      ['Copper regions',count('pour')],['Nets in resulting board',graph.nets.length]];
    modal('Review raster analysis',`<div class="raster-stats">${stats.map(([label,n])=>`<div><strong>${n}</strong><span>${label}</span></div>`).join('')}</div>
      <p class="subtle">Copper contours retain the sampled connectivity. The fitted tracks, pads and drill hits are estimates. Reanalysis replaces earlier raster results.</p>
      ${result.warnings.length?`<details><summary>Analysis notes (${result.warnings.length})</summary><ul>${result.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}`,
      cancel+button('raster-apply-analysis','Apply analysis','check','btn primary'));
  }

  document.addEventListener('change',async event=>{
    const target=event.target;
    try{
      if(target.matches('.raster-editor [name=raster-layer]')){
        const registrationEdited=[...$('.raster-registration').querySelectorAll('input')].some(input=>
          Math.abs(Number(input.value)-editor.layer[input.name])>1e-6||!input.validity.valid
        );
        if(editor.undo.length||registrationEdited){
          target.value=editor.layer.id;
          toast('Apply the current mask before switching layers.');
        }else await openEditor(target.value);
      }else if(target.matches('.raster-editor [name=raster-flood]'))selectPixels();
    }catch(error){showError(error);}
  });
  document.addEventListener('input',event=>{
    if(event.target.id==='raster-tolerance'){
      $('#raster-tolerance-value').value=event.target.value+'%';
      selectPixels();
    }
  });

  return {
    'raster-demo':demo,'raster-edit':openEditor,'raster-analyze':analyze,
    'raster-tool':mode=>{
      if(!['wand','paint','erase'].includes(mode)||!editor)return;
      editor.mode=mode;
      for(const control of $('#raster-tools').querySelectorAll('[data-action=raster-tool]'))control.setAttribute('aria-pressed',control.dataset.id===mode);
    },
    'raster-undo':()=>travel(false),'raster-redo':()=>travel(true),
    'raster-erase-selection':eraseSelection,'raster-clear-selection':clearSelection,
    'raster-threshold':rebuild,'raster-save-mask':saveMask,
    'raster-apply-analysis':()=>{
      if(!preview||ctx.project()!==preview.project)return;
      ctx.commit(preview.next);preview=null;ctx.close();ctx.showBoard();toast('Raster analysis applied');
    },
  };
}
