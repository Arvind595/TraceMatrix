import {$,esc,button,modal} from './shared.js';

// Pin positions in the editor are relative to the footprint origin, in millimetres.
export function pinEditor(ctx){
  let original,draft,quarterTurns;
  const numberInput=(key,v,i,min)=>`<input aria-label="Pin ${i+1} ${key}" name="${key}" type="number" step="any" value="${Number(v.toFixed(6))}" ${min?'min="0.000001"':''} required>`;
  function paint(){
    const rows=draft.map((p,i)=>`<tr data-pin="${i}"><td>${esc(p.number)}</td>${['x','y','w','h'].map(k=>'<td>'+numberInput(k,p[k],i,k==='w'||k==='h')+'</td>').join('')}<td><input name="through" type="checkbox" aria-label="Pin ${i+1} through hole" ${p.through?'checked':''}></td></tr>`).join('');
    modal('Pin layout · '+original.ref,`<p class="subtle">Set each pad’s offset from the footprint center and its dimensions in millimeters.</p><div class="toolbar-row">${button('pins-rotate','Rotate 90°','refresh','btn compact')}</div><form id="pin-layout-form"><div class="pin-table-wrap"><table class="pin-table"><thead><tr><th>Pin</th><th>X</th><th>Y</th><th>Width</th><th>Height</th><th>Through</th></tr></thead><tbody>${rows}</tbody></table></div></form>`,button('close','Cancel')+button('pins-apply','Apply layout','check','btn primary'));
  }
  function read(){
    const f=$('#pin-layout-form');
    if(!f||!f.reportValidity())return false;
    draft=[...f.querySelectorAll('tr[data-pin]')].map((row,i)=>{
      const p={...draft[i]};
      for(const key of ['x','y','w','h'])p[key]=Number(row.querySelector('[name='+key+']').value);
      if(row.querySelector('[name=through]').checked){
        p.through=true;if(!(p.drill>0))p.drill=Math.min(p.w,p.h)*.45;
        if(p.drill>Math.min(p.w,p.h))throw new Error('Pin '+p.number+' must be wide enough for its '+p.drill+' mm drill.');
      }else{delete p.through;delete p.drill}
      return p;
    });
    return true;
  }
  return {
    'pin-layout'(){
      original=ctx.selected();if(!original||original.type!=='component')return;
      draft=original.pins.map(p=>({...p,x:p.x-original.x,y:p.y-original.y}));
      quarterTurns=0;paint();
    },
    'pins-rotate'(){
      if(!read())return;
      draft=draft.map(p=>({...p,x:-p.y,y:p.x,w:p.h,h:p.w}));quarterTurns++;paint();
    },
    'pins-apply'(){
      if(!read())return;
      const edited={...original,pins:draft.map(p=>({...p,x:p.x+original.x,y:p.y+original.y}))};
      if(quarterTurns%2&&original.graphic){
        edited.graphic={...original.graphic,w:original.graphic.h,h:original.graphic.w,vertical:!original.graphic.vertical};
      }
      ctx.apply(edited);$('#modal').close();
    }
  };
}
