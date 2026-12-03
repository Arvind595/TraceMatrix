import {$, button, esc, numeric, selectField, toast} from './shared.js';
import {adjustedPhoto, neutralPhoto, photoRanges, photoSettings} from './photo-adjustments.js';
import {photoPlacement, photoWarp} from './photo-projection.js';

const sliders={...photoRanges,opacity:{label:'Opacity',min:0,max:100}};
const modes={
  nudge:{label:'Nudge',fields:[['x','X (mm)'],['y','Y (mm)']],hint:'Drag the photo or use the arrow keys to move it.'},
  scale:{label:'Scale',fields:[['width','Width (mm)'],['height','Height (mm)']],hint:'Use the arrow keys to scale by 1%.'},
  rotate:{label:'Rotate',fields:[['rotation','Rotation (°)']],hint:'Use the arrow keys to rotate by 1°.'},
  slant:{label:'Slant',fields:[['slantX',photoWarp.slantX.label],['slantY',photoWarp.slantY.label]],hint:'Use the arrow keys to slant by 1°.'},
  keystone:{label:'Keystone',fields:[['keystoneX',photoWarp.keystoneX.label],['keystoneY',photoWarp.keystoneY.label]],hint:'Use the arrow keys to adjust perspective by 1%.'},
};

function bounded(key,value) {
  const min=photoWarp[key]?.min??(['width','height'].includes(key) ? .01 : -1e9);
  const max=photoWarp[key]?.max??1e9;
  return Number(Math.min(max,Math.max(min,value)).toFixed(6));
}

export function photoAdjustmentUI(ctx) {
  const drafts=new Map();
  let activeId, target, mode, showOthers, lockAspect;
  const form=()=>$('#photo-adjustment-form');
  const refs=()=>ctx.project().templates;
  const photos=()=>refs().filter(ref=>ref.kind!=='gerber');
  const selected=()=>photos().find(ref=>ref.id===activeId);
  const targets=()=>target==='*'?photos():[selected()].filter(Boolean);
  const values=ref=>drafts.get(ref.id)??photoSettings(ref);
  const adjusted=ref=>drafts.has(ref.id)?adjustedPhoto(ref,drafts.get(ref.id)):ref;

  function preview() {
    const reference=selected();
    return reference?{reference:adjusted(reference),templates:refs().map(adjusted),showOthers,mode,hint:modes[mode].hint}:null;
  }

  function refreshFields(skip) {
    const ref=selected(), fields=form()?.elements;
    if(!ref||!fields)return;
    const settings=values(ref);
    for(const [key] of modes[mode].fields){
      if(key!==skip)fields[key].value=settings[key];
    }
    for(const key of [...Object.keys(sliders),'invert','grayscale']){
      const input=fields[key];
      if(input.type==='checkbox')input.checked=settings[key];
      else if(key!==skip)input.value=settings[key];
      if(key in sliders)$(`#photo-${key}-value`).value=`${Number(settings[key].toFixed(1))}%`;
    }
  }

  function setMode(next) {
    if(!Object.hasOwn(modes,next)||!form())return;
    mode=next;
    for(const button of form().querySelectorAll('[data-action="photo-mode"]'))button.setAttribute('aria-pressed',button.dataset.id===mode);
    $('#photo-mode-fields').innerHTML=`<div class="${modes[mode].fields.length>1?'field-row':''}">${modes[mode].fields.map(([key,label])=>{
      const range=photoWarp[key], size=['width','height'].includes(key);
      return numeric(key,label,0,range?.min??(size ? .01 : 'any')).replace('required',`max="${range?.max??1e9}" required`);
    }).join('')}</div>${mode==='scale'?`<label class="check-field"><input type="checkbox" name="lockAspect" ${lockAspect?'checked':''}> Lock aspect ratio</label>`:''}
      ${mode==='nudge'?button('snap-photo','Snap X/Y to grid','grid','btn compact'):''}`;
    $('#photo-mode-hint').textContent=modes[mode].hint;
    refreshFields();
    ctx.preview(preview());
  }

  function open(container) {
    close();
    const available=photos();
    if(!available.length){
      container.innerHTML=`<p class="subtle">Load a front or back photo to adjust it on the board.</p>
        <div class="toolbar-row">${button('import-photo','Load photos','image','btn compact')}${button('cancel-image-adjustments','Back',null,'btn compact')}</div>`;
      return;
    }
    const reference=available.find(photo=>photo.id===ctx.templateId())??available.find(photo=>photo.layer===ctx.layer())??available[0];
    activeId=target=reference.id;
    mode='nudge';
    showOthers=false;
    lockAspect=true;
    const options=available.map(photo=>[photo.id,`${photo.layer==='top'?'Front':'Back'} · ${photo.name}`]);
    if(options.length>1)options.unshift(['*','All photos']);
    const sliderFields=Object.entries(sliders).map(([key,{label,min,max}])=>
      `<label class="field photo-slider" for="photo-${key}"><span>${esc(label)}</span>
        <input type="range" id="photo-${key}" name="${key}" min="${min}" max="${max}" step="any">
        <output id="photo-${key}-value" for="photo-${key}"></output></label>`).join('');
    container.innerHTML=`<form id="photo-adjustment-form">
      ${selectField('reference','Apply to',options,target)}
      ${available.length>1?'<label class="check-field"><input type="checkbox" name="showOthers"> Show other photos</label>':''}
      <fieldset class="photo-fieldset"><legend>Transform</legend>
        <div class="photo-flips">
          ${button('flip-photo-x','Flip horizontal',null,'btn compact')}${button('flip-photo-y','Flip vertical',null,'btn compact')}
        </div>
        <div class="photo-modes" aria-label="Transform mode">${Object.entries(modes).map(([id,{label}])=>
          `<button class="btn compact" type="button" data-action="photo-mode" data-id="${id}" aria-pressed="false">${label}</button>`).join('')}</div>
        <div id="photo-mode-fields" class="photo-mode-fields"></div>
        <p id="photo-mode-hint" class="subtle"></p>
        ${button('reset-photo-transform','Reset transform','refresh','btn compact')}
      </fieldset>
      <fieldset class="photo-fieldset"><legend>Appearance</legend>
        ${sliderFields}
        <label class="check-field"><input type="checkbox" name="grayscale"> Grayscale</label>
        <label class="check-field"><input type="checkbox" name="invert"> Invert colors</label>
        ${button('reset-image-adjustments','Reset appearance','refresh','btn compact')}
      </fieldset>
      <div class="photo-actions">
        <button class="btn primary compact" type="submit">Apply</button>${button('cancel-image-adjustments','Cancel',null,'btn compact')}
      </div></form>`;
    setMode(mode);
  }

  function close() {
    drafts.clear();
    activeId=undefined;
  }

  function update(makePatch,skip) {
    for(const ref of targets()){
      const settings=values(ref);
      drafts.set(ref.id,{...settings,...makePatch(settings,ref),lockAspect:false});
    }
    refreshFields(skip);
    ctx.preview(preview());
  }

  function transform(patch,skip) {
    const ref=selected();
    if(!ref)return;
    const primary=values(ref);
    update(settings=>{
      const change={};
      for(const [key,value] of Object.entries(patch)){
        if(key==='width'||key==='height'){
          const ratio=value/primary[key];
          change[key]=bounded(key,settings[key]*ratio);
          if(lockAspect){
            const other=key==='width'?'height':'width';
            change[other]=bounded(other,settings[other]*ratio);
          }
        }else change[key]=bounded(key,settings[key]+value-primary[key]);
      }
      return change;
    },skip);
  }

  function move(x,y) {
    transform({x,y});
  }

  function flip(axis) {
    update(settings=>({[axis]:!settings[axis]}));
  }

  function snap() {
    const grid=ctx.gridSize();
    update(({x,y})=>({x:bounded('x',Math.round(x/grid)*grid),y:bounded('y',Math.round(y/grid)*grid)}));
  }

  function resetTransform() {
    update((_,ref)=>photoPlacement(ref.placementOrigin??ref));
  }

  function reset() {
    update(()=>({...neutralPhoto,opacity:100}));
  }

  function keydown(event) {
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const direction=arrows[event.key], ref=selected();
    if(!direction||!ref)return;
    const [dx,dy]=direction, settings=values(ref), step=event.shiftKey?10:1;
    if(mode==='nudge'){
      const grid=ctx.gridSize()*step;
      move(settings.x+dx*grid,settings.y+dy*grid);
    }else if(mode==='scale'){
      const key=dx?'width':'height';
      transform({[key]:bounded(key,settings[key]*(1+(dx-dy)*step/100))});
    }else if(mode==='rotate'){
      transform({rotation:settings.rotation+(dx-dy)*step});
    }else{
      const key=`${mode}${dx?'X':'Y'}`;
      transform({[key]:settings[key]+(dx||dy)*step});
    }
    event.preventDefault();
  }

  function apply() {
    if(!form()?.reportValidity())return;
    const project=ctx.project(), templates=refs().map(adjusted);
    const changed=templates.some((ref,index)=>ref!==project.templates[index]);
    ctx.finish(changed?{...project,templates}:null);
    if(changed)toast('Image adjustments applied');
  }

  document.addEventListener('input',event=>{
    const input=event.target;
    if(input.form?.id!=='photo-adjustment-form'||input.name==='reference')return;
    if(input.name==='showOthers'){
      showOthers=input.checked;
      ctx.preview(preview());
      return;
    }
    if(input.name==='lockAspect'){lockAspect=input.checked;return;}
    const value=input.type==='checkbox'?input.checked:input.valueAsNumber;
    if(typeof value==='number'&&(!Number.isFinite(value)||!input.validity.valid))return;
    const patch={[input.name]:value};
    if(modes[mode].fields.some(([key])=>key===input.name))transform(patch,input.name);
    else update(()=>patch,input.name);
  });
  document.addEventListener('change',event=>{
    const {name,value}=event.target;
    if(event.target.form?.id!=='photo-adjustment-form'||name!=='reference')return;
    target=value;
    if(target==='*'){
      showOthers=true;
      form().elements.showOthers.checked=true;
    }else activeId=value;
    refreshFields();
    ctx.preview(preview());
  });

  return {open, close, preview, reset, resetTransform, apply, move, snap, flip, setMode, keydown};
}
