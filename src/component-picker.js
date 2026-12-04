import {footprintKinds,makeComponent,makeCustomComponent,symbolPreview} from './electrical.js';
import {maxSymbolPins,validateCustomSymbol} from './custom-symbols.js';
import {$,button,esc,field,modal,numeric,opts,uid} from './shared.js';

export function componentPicker(ctx) {
  const cancel=button('close','Cancel');
  const back=button('pick-part','Back to components','back');
  const symbols=()=>ctx.project().customSymbols??[];
  let chosen=null,query='',category='';
  const categories=[...new Set(footprintKinds.map(part=>part.category)),'Custom symbols'];

  function list() {
    chosen=null;
    modal('Choose component',`<div class="component-library">
      <div class="component-library-filters">
        <label class="field">Search<input type="search" id="part-search" placeholder="Search components" value="${esc(query)}"></label>
        <label class="field">Category<select id="part-category">${opts([['','All components'],...categories.map(c=>[c,c])],category)}</select></label>
      </div>
      <div id="part-results" class="component-library-results" aria-live="polite"></div></div>`,
      cancel+button('new-custom-symbol','Create custom symbol','plus','btn primary'));
    renderResults();
  }

  function renderResults() {
    const output=$('#part-results');
    const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches=(part)=>words.every(word=>`${part.label} ${part.id} ${part.asset??''} ${part.category}`.toLowerCase().includes(word));
    const custom=symbols().map(s=>({...s,label:s.name,category:'Custom symbols',detail:`${s.pins.length} pins`,custom:true}));
    const parts=[...footprintKinds,...custom].filter(part=>(!category||category===part.category)&&matches(part));
    const groups=categories.map(label=>{
      const group=parts.filter(part=>part.category===label);
      if(!group.length)return '';
      const tiles=group.map(part=>{
        const preview=symbolPreview(part.custom?part:part.id,ctx.resistorStyle());
        return `<button type="button" class="part-choice" data-action="${part.custom?'choose-custom-part':'choose-part'}" data-id="${esc(part.id)}">${preview}
          <span><strong>${esc(part.label)}</strong>${part.detail?`<small>${esc(part.detail)}</small>`:''}</span></button>`;
      }).join('');
      return `<section class="component-library-group"><h3>${label}</h3><div class="part-choices">${tiles}</div></section>`;
    });
    output.innerHTML=groups.join('')||'<p class="subtle">No components match this search.</p>';
  }

  document.addEventListener('input',event=>{
    if(event.target.id==='part-search'){query=event.target.value;renderResults();}
  });
  document.addEventListener('change',event=>{
    if(event.target.id==='part-category'){category=event.target.value;renderResults();}
  });

  function configure(definition, custom=false) {
    if(!definition)return;
    chosen={definition,custom};
    const {id,prefix}=definition;
    const name=custom?definition.name:definition.label;
    const count=!custom&&['ic','connector'].includes(id)
      ?numeric('count','Number of pins',id==='ic'?8:4,1,1).replace('required','max="128" required'):'';
    modal(name,`<form id="new-component"><div class="part-picker">
      ${field('ref','Reference',ctx.nextRef(prefix),'text','required maxlength="32"')}
      <div class="part-symbol" aria-hidden="true">${symbolPreview(custom?definition:id,ctx.resistorStyle())}</div></div>
      ${field('value','Value or part number',custom?name:'','text','maxlength="100"')}${count}
      ${definition.terminals?`<p class="subtle">Generic footprint with ${definition.terminals.length} ${definition.terminals.length===1?'terminal':'terminals'}. Use Edit pin layout to match the actual package.</p>`:''}</form>`,
      back+button('arm-part','Place on board','component','btn primary'));
  }

  function pinRow(number,side) {
    return `<tr>
      <td><input name="pin-number" aria-label="Pin number" maxlength="16" value="${esc(number)}" required></td>
      <td><input name="pin-name" aria-label="Pin name" maxlength="24"></td>
      <td><select name="pin-side" aria-label="Schematic side">${opts([['left','Left'],['right','Right']],side)}</select></td>
      <td>${button('remove-symbol-pin','Remove',null,'btn compact')}</td>
    </tr>`;
  }

  function newSymbol() {
    modal('Create custom symbol',`<form id="custom-symbol-form">
      ${field('name','Symbol name','','text','required maxlength="60"')}
      ${field('prefix','Reference prefix','U','text','required maxlength="6" pattern="[A-Za-z]{1,6}"')}
      <div class="pin-table-wrap"><table class="pin-table symbol-pins">
        <thead><tr><th>Number</th><th>Pin name</th><th>Schematic side</th><th></th></tr></thead>
        <tbody>${pinRow(1,'left')}${pinRow(2,'right')}</tbody>
      </table></div><div>${button('add-symbol-pin','Add pin','plus','btn compact')}</div>
    </form>`,back+button('save-custom-symbol','Create symbol','check','btn primary'));
  }

  function addPin() {
    const body=$('#custom-symbol-form tbody');
    const numbers=new Set([...body.querySelectorAll('[name="pin-number"]')].map(input=>input.value.trim()));
    if(body.rows.length>=maxSymbolPins)throw new Error('A symbol can contain up to 128 pins.');
    let number=1;
    while(numbers.has(String(number)))number++;
    body.insertAdjacentHTML('beforeend',pinRow(number,'left'));
    body.lastElementChild.querySelector('input').focus();
  }

  function saveCustom() {
    const form=$('#custom-symbol-form');
    if(!form?.reportValidity())return;
    const data=new FormData(form), names=data.getAll('pin-name'), sides=data.getAll('pin-side');
    const definition=validateCustomSymbol({
      id:uid(),name:data.get('name').trim(),prefix:data.get('prefix').trim().toUpperCase(),
      pins:data.getAll('pin-number').map((number,i)=>({number:number.trim(),name:names[i].trim(),side:sides[i]})),
    });
    if(symbols().some(s=>s.name.toLowerCase()===definition.name.toLowerCase()))throw new Error('A custom symbol with that name already exists in this project.');
    ctx.save(definition);
    configure(definition,true);
  }

  function arm() {
    const form=$('#new-component');
    if(!chosen||!form?.reportValidity())return;
    const data=new FormData(form), ref=data.get('ref').trim(), value=data.get('value').trim()||undefined;
    if(!ref||ctx.project().objects.some(o=>o.ref===ref))throw new Error('Enter a unique component reference.');
    const {definition,custom}=chosen;
    const count=data.has('count')?Number(data.get('count')):undefined;
    ctx.arm({
      ref,
      place:(x,y,layer)=>custom?makeCustomComponent(definition,x,y,layer,ref,value):
        makeComponent(definition.id,x,y,layer,ref,value,count),
    });
  }
  return {
    'pick-part':list,
    'choose-part':id=>configure(footprintKinds.find(part=>part.id===id)),
    'choose-custom-part':id=>configure(symbols().find(symbol=>symbol.id===id),true),
    'new-custom-symbol':newSymbol, 'add-symbol-pin':addPin,
    'remove-symbol-pin':(_,control)=>{
      const row=control.closest('tr');
      if(row.parentElement.rows.length===1)throw new Error('Keep at least one pin.');
      row.remove();
    },
    'save-custom-symbol':saveCustom, 'arm-part':arm,
  };
}
