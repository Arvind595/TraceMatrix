import {artworkLayers,copperColors} from './gerber-layers.js';
import {rasterMaskURL,rasterRoles} from './raster-gerber.js';
import {rasterSourceId} from './raster-masks.js';
import {boundsOf,subtractCopper} from './import-geometry.js';
import {photoFilter} from './photo-adjustments.js';
import {photoProjection} from './photo-projection.js';
// Interactive board renderer. All project geometry stays in millimetres.
// The viewport and rulers share one affine transform so zoom never changes geometry.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (n,fallback=0) => Number.isFinite(Number(n)) ? Number(n) : fallback;
const xy = p => p.map(n => +num(n).toFixed(4)).join(',');
const path = pts => pts.map((p,i) => (i?'L':'M')+xy(p)).join('');
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
const id = prefix => prefix+'-'+(globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2));
const silkColor='#c9d3ad';
const fallbackColors={top:'#d4be74',bottom:'#62afa2',inner1:'#9a88cc',inner2:'#75a2cb'};
const stopKeys = e => e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName);

function circle(x,y,r,attributes='') {
  return '<circle cx="'+num(x)+'" cy="'+num(y)+'" r="'+Math.max(0,num(r))+'" '+attributes+'/>';
}
function rect(x,y,w,h,attrs='') {
  return '<rect x="'+num(x)+'" y="'+num(y)+'" width="'+Math.max(0,num(w))+'" height="'+Math.max(0,num(h))+'" '+attrs+'/>';
}
function textAt(x,y,text,size,attrs=''){
  return '<text x="'+num(x)+'" y="'+num(y)+'" font-size="'+num(size)+'" '+attrs+'>'+esc(text)+'</text>';
}
function land(p,fill,attributes=''){
  const h=num(p.h,1.3),w=num(p.w,h),x=num(p.x),y=num(p.y);
  if(p.shape==='circle' && Math.abs(w-h)<.001) return circle(x,y,w/2,'fill="'+fill+'" '+attributes);
  const r=p.shape==='rect' ? Math.min(w,h)*.05 : Math.min(w,h)/2;
  return rect(x-w/2,y-h/2,w,h,'fill="'+fill+'" rx="'+r+'" '+attributes);
}
function platedPad(p){
  const size=Math.min(num(p.w,1.35),num(p.h,1.35)), attrs='stroke="#a49663" stroke-width=".1"';
  return land(p,'#cebd85',attrs)+circle(p.x,p.y,num(p.drill,size*.43)/2,'fill="#152824" stroke="#86794e" stroke-width=".12"');
}
function drawComponent(c,silk,onlyThrough){
  const all=c.pins||[], pins=onlyThrough?all.filter(p=>p.through):all;
  const pads=pins.map(p=>p.through?platedPad(p):land(p,'#c1af77','stroke="#776f4f" stroke-width=".1"')).join('');
  if(onlyThrough||!all.length) return pads;
  const g=c.graphic||{}, x=num(c.x),y=num(c.y), bbox={x1:Math.min(...all.map(p=>p.x)),x2:Math.max(...all.map(p=>p.x)),y1:Math.min(...all.map(p=>p.y)),y2:Math.max(...all.map(p=>p.y))};
  const style=g.style || (all.length>2?'ic':(c.kind||'resistor'));
  if(style==='marker')return pads+(silk?textAt(x,y-1,c.ref,1.05,
    'fill="'+silkColor+'" text-anchor="middle"'):'');
  const wide=bbox.x2-bbox.x1,high=bbox.y2-bbox.y1;
  const w=num(g.w,Math.max(1,all.length>2?wide-1.1:wide*.8)),h=num(g.h,Math.max(1,all.length>2?high-.3:high*.8));
  const l=x-w/2,t=y-h/2,r=x+w/2,b=y+h/2, cream=silkColor;
  const silkAttrs=' fill="none" stroke="'+cream+'" stroke-width=".15"';
  let legend='',body='';
  if(style==='header'||style==='connector'){
    legend='<path d="M'+(l+.65)+' '+t+'H'+r+'V'+b+'H'+l+'V'+(t+.65)+'Z"'+silkAttrs+'/>';
    const f=all[0];legend+=circle(f.x-1.43,f.y-1.2,.21,'fill="'+cream+'"');
    // Black insulating rim with open plated through-holes.
    body='<path d="M'+(l+.55)+' '+(t+.26)+'H'+(r-.23)+'V'+(b-.24)+'H'+(l+.24)+'V'+(t+.57)+'Z" fill="#19332b" stroke="#324939" stroke-width=".18"/>';
    for(const p of all){
      body+=rect(p.x-1.13,p.y-1.13,2.26,2.26,'rx=".21" fill="#243b2e" stroke="#39503c" stroke-width=".13"');
    }
    return body+pads+(silk?legend:'');
  }
  if(['qfp','soic','ic','regulator','opamp','transistor'].includes(style)||all.length>2){
    const corner=Math.min(.85,w*.15,h*.15), pkg='M'+(l+corner)+','+t+'H'+(r-.27)+'L'+r+','+(t+.27)+'V'+(b-.27)+'L'+(r-.27)+','+b+'H'+(l+.27)+'L'+l+','+(b-.27)+'V'+(t+corner)+'Z';
    // Silkscreen assembly corners stop short of package leads.
    const d=.5,v=Math.min(1.35,w*.22);
    legend='<path d="M'+(l-d)+','+(t+v)+'V'+(t-d)+'H'+(l+v)+' M'+(r-v)+','+(t-d)+'H'+(r+d)+'V'+(t+v)+' M'+(r+d)+','+(b-v)+'V'+(b+d)+'H'+(r-v)+' M'+(l+v)+','+(b+d)+'H'+(l-d)+'V'+(b-v)+'"'+silkAttrs+'/>';
    for(const p of all){
      const px=num(p.x),py=num(p.y);
      if(px<l||px>r){
        const edge=px<l?l:r;
        body+=rect(Math.min(edge,px),py-num(p.h)*.34,Math.abs(edge-px)+.025,num(p.h)*.68,'fill="#b5b5a0" stroke="#6c796b" stroke-width=".07"');
      } else if(py<t||py>b){
        const edge=py<t?t:b;
        body+=rect(px-num(p.w)*.34,Math.min(edge,py),num(p.w)*.68,Math.abs(edge-py)+.025,'fill="#b5b5a0" stroke="#6c796b" stroke-width=".07"');
      }
    }
    body+='<path d="'+pkg+'" fill="#273331" stroke="#0d231e" stroke-width=".29"/>';
    body+=rect(l+.35,t+.35,Math.max(.1,w-.7),Math.max(.1,h-.7),'rx=".16" fill="none" stroke="#404944" stroke-width=".12"');
    body+=circle(l+Math.min(1,w*.2),t+Math.min(1,h*.2),Math.min(.32,w*.075),'fill="#121e1b" stroke="#586057" stroke-width=".09"');
    const attrs='fill="#aeb6a3" text-anchor="middle" font-family="Board Mono, monospace"';
    if(g.brand){
      body+=textAt(l+w*.34,t+h*.39,g.brand,2.0,'fill="#98a398" font-family="Geist, sans-serif" font-weight="bold" font-style="italic" text-anchor="middle"');
      body+=textAt(x,y+h*.06,g.mark||c.value,Math.min(1.04,w/8.3),attrs);
      body+=textAt(x,y+h*.20,g.sub||'',.85,attrs);
    } else {
      body+=textAt(x,y+(g.sub?-.05:.35),String(g.mark||c.ref).slice(0,12),Math.min(1.09,w*.23),attrs);
      if(g.sub) body+=textAt(x,y+1.1,g.sub,.87,attrs);
    }
  }else if(style==='crystal'){
    body=rect(l,t,w,h,'rx=".7" fill="#aeb4a0" stroke="#566556" stroke-width=".2"')+rect(l+.27,t+.22,w-.54,h-.44,'rx=".54" fill="#909b88" stroke="#d8d8bd" stroke-width=".11"')+textAt(x,y+.3,'8.000',.9,'fill="#45564c" text-anchor="middle"');
  }else{
    const fills={resistor:'#586158',capacitor:'#ac916d',led:'#a9b95d',diode:'#899665',fuse:'#9a9e83'};
    body=rect(l,t,w,h,'rx=".12" fill="'+(fills[style]||'#798575')+'" stroke="#5a6559" stroke-width=".13"');
    if(g.vertical){
      body+=rect(l,t,w,.23,'fill="#bcc0ac"')+rect(l,b-.23,w,.23,'fill="#bcc0ac"');
    }else{
      body+=rect(l,t,.23,h,'fill="#bcc0ac"')+rect(r-.23,t,.23,h,'fill="#bcc0ac"');
    }
    if(style==='led'||style==='diode') body+=rect(l+.38,t+.1,.27,h-.2,'fill="#59694a"');
  }
  if(silk&&!c.graphic) legend+=textAt(x,y-h/2-.72,c.ref,1.05,'fill="'+cream+'" text-anchor="middle"');
  return pads+body+(silk?legend:'');
}
function translateObject(o,dx,dy){
  const shifted={...o};
  if(Number.isFinite(o.x))shifted.x=o.x+dx;
  if(Number.isFinite(o.y))shifted.y=o.y+dy;
  const move=([x,y])=>[x+dx,y+dy];
  if(o.points) shifted.points=o.points.map(move);
  if(o.contours) shifted.contours=o.contours.map(poly=>poly.map(move));
  if(o.pins) shifted.pins=o.pins.map(p=>({...p,x:p.x+dx,y:p.y+dy}));
  return shifted;
}
function withVertex(o,ring,i,p){
  if(o.type==='track')return {...o,points:o.points.map((old,k)=>k===i?p:old)};
  return {...o,contours:o.contours.map((poly,j)=>j===ring?poly.map((old,k)=>k===i?p:old):poly)};
}
function artwork(o,color,showSilk,onlyThrough,solid=false){
  switch(o.type){
    case 'track': {
      const d=path(o.points||[]), w=Math.max(.03,num(o.width,.4));
      const line='<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
      return solid?line:line+'<path d="'+d+'" fill="none" stroke="transparent" stroke-width="'+Math.max(w,1)+'" stroke-linecap="round" pointer-events="stroke"/>';
    }
    case 'pad':
      if(o.testPoint) return land(o,'#f0bb70','stroke="#523723" stroke-width=".12"')+circle(o.x,o.y,Math.min(o.w,o.h)*.2,'fill="#432b26" pointer-events="none"');
      return o.through?platedPad(o):land(o,color);
    case 'pour':return '<path d="'+(o.contours||[]).map(c=>path(c)+'Z').join(' ')+'" fill="'+color+'" fill-rule="evenodd" fill-opacity="'+(solid?'1':o.demoTint?'.047':'.59')+'" stroke="'+color+'" stroke-opacity="'+(o.demoTint?'.18':'.65')+'" stroke-width=".075"/>';
    case 'via':{
      const r=Math.max(.05,num(o.diameter,1)/2);
      return circle(o.x,o.y,r,'fill="'+color+'" stroke="#5c5b58" stroke-width=".095"')+circle(o.x,o.y,num(o.drill,r*.85)/2,'fill="#10151d"');
    }
    case 'component':return drawComponent(o,showSilk,onlyThrough);
    default:return '';
  }
}
function silkscreen(elements){
  return '<g fill="'+silkColor+'" pointer-events="none" font-family="Board Mono, monospace">'+elements.map(s=>{
    if(s.shape==='logo'){
      const k=num(s.size,4)/5;
      return '<g transform="translate('+num(s.x)+' '+num(s.y)+') scale('+k+')" fill="none" stroke="'+silkColor+'" stroke-width=".43"><path d="M.2 4.7V1.5L1.6.2H4.8M1.55 4.7V2.15L2.2 1.5H4.8M2.85 4.7V2.88H4.8"/></g>';
    }
    const a=['text-anchor="'+(['start','middle','end'].includes(s.anchor)?s.anchor:'start')+'"',s.bold?'font-weight="bold"':'','letter-spacing="'+num(s.spacing)+'"'];
    if(s.rotate)a.push('transform="rotate('+num(s.rotate)+' '+num(s.x)+' '+num(s.y)+')"');
    return textAt(s.x,s.y,s.text,s.size,a.join(' '));
  }).join('')+'</g>';
}
function mountingHoles(holes,showSilk){
  return holes.map(({x,y,diameter,ring})=>{
    const r=num(ring,diameter)/2;
    let out=circle(x,y,r,'fill="#8d9364" stroke="#4a684b" stroke-width=".14"')+circle(x,y,diameter/2,'fill="#181e1d" stroke="#707959" stroke-width=".16"');
    if(showSilk){
      out+=circle(x,y,r+.46,'fill="none" stroke="#a6b296" stroke-width=".14"');
      for(const a of [0,90,180,270])out+='<path transform="translate('+num(x)+' '+num(y)+') rotate('+a+')" d="M'+(r+.23)+' 0h.63" stroke="#abb69b" stroke-width=".16"/>';
    }
    return out;
  }).join('');
}

export function createBoard(host,callbacks={}){
  let project={width:84,height:54,layers:[],objects:[],templates:[],silk:[]};
  let opt={tool:'select',layer:'top',grid:true,snap:true,gridSize:.25,trackWidth:.4,viaDiameter:1.15,viaDrill:.55,padSize:1.65,showSilk:true,showTemplates:true,selectedId:null};
  const ns='http://www.w3.org/2000/svg',scope=id('tm');
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('aria-label','Interactive PCB layout editor');svg.setAttribute('role','application');svg.setAttribute('tabindex','0');
  svg.classList.add('board-canvas');
  host.append(svg);
  svg.innerHTML=`<defs>
    <pattern id="${scope}-dot" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#515d59"/></pattern>
    <pattern id="${scope}-cross" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M0 3V0h3M-3 0H0V-3" fill="none" stroke="#56625b" stroke-width=".7"/></pattern>
    <pattern id="${scope}-laminate" width=".53" height=".53" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0V.53" stroke="#89aa73" opacity=".11" stroke-width=".075"/></pattern>
    <pattern id="${scope}-photo-grid" patternUnits="userSpaceOnUse"><path fill="none" stroke="#11232e" stroke-width="1.8" opacity=".32"/><path fill="none" stroke="#e7fff8" stroke-width=".65" opacity=".62"/></pattern>
    </defs><g data-grid></g><g data-view><g data-base></g><g data-references></g><g data-raster-copper pointer-events="none"></g><g data-board></g><g data-fabrication pointer-events="none"></g><g data-selection></g><g data-preview></g></g>
    <rect data-photo-grid width="100%" height="100%" fill="url(#${scope}-photo-grid)" pointer-events="none" style="display:none"/>
    <g data-rulers pointer-events="none"></g>`;
  const group=key=>svg.querySelector('[data-'+key+']');
  const view=group('view'),drawing=group('board'),sel=group('selection'),preview=group('preview'),rulers=group('rulers'),gridEl=group('grid');
  const baseLayer=group('base'),photoLayer=group('references'),photoGrid=group('photo-grid'),fabrication=group('fabrication'),rasterCopper=group('raster-copper');
  const photoGridPattern=svg.querySelector('#'+scope+'-photo-grid');
  const dot=svg.querySelector('#'+scope+'-dot'),cross=svg.querySelector('#'+scope+'-cross');
  gridEl.innerHTML=rect(0,0,1,1,'fill="url(#'+scope+'-dot)"')+rect(0,0,1,1,'fill="url(#'+scope+'-cross)"');
  [...gridEl.children].forEach(e=>{e.setAttribute('width','100%');e.setAttribute('height','100%')});
  let width=1,height=1,scale=1,fitScale=1,tx=0,ty=0,hasFit=false,drag=null,draft=[],pointer=null,spacePan=false,measure=[];
  const visible=l=>opt.visibleLayers?Array.from(opt.visibleLayers).includes(l):project.layers.some(k=>k.id===l && k.visible!==false);
  const color=l=>esc(project.layers.find(k=>k.id===l)?.color||fallbackColors[l]||fallbackColors.top);
  const local=e=>{const b=svg.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
  const toWorld=([x,y])=>[(x-tx)/scale,(y-ty)/scale];
  const snap=([x,y])=>{const g=Math.max(.005,num(opt.gridSize,.25));return opt.snap?[Math.round(x/g)*g,Math.round(y/g)*g]:[x,y];};
  const notify=()=>callbacks.onStatus?.({x:pointer?.[0]??0,y:pointer?.[1]??0,zoom:Math.round(scale/fitScale*100)});
  const marks=(span,base,horizontal)=>{
    let step=1;
    while(step*scale<6) step*=2;
    while(step*scale>21)step/=2;
    const first=Math.ceil((19-base)/scale/step);
    let result='';
    for(let i=first; ;i++){
      const z=i*step,px=z*scale+base;
      if(px>span)break;
      const major=i%5===0,len=major?6:3;
      if(horizontal){
        result+='<path d="M'+px+' '+(19-len)+'v'+len+'"/>';
        if(major)result+=textAt(px+2,10,Number(z.toFixed(2)),8,'stroke="none"');
      }else{
        result+='<path d="M'+(21-len)+' '+px+'h'+len+'"/>';
        if(major)result+=textAt(9,px-2,Number(z.toFixed(2)),8,'stroke="none" transform="rotate(-90 9 '+(px-2)+')"');
      }
    }return result;
  };
  function viewport(){
    view.setAttribute('transform','translate('+tx+' '+ty+') scale('+scale+')');
    const spacing=clamp(scale*2,10,30);
    dot.setAttribute('width',spacing);dot.setAttribute('height',spacing);dot.setAttribute('x',tx);dot.setAttribute('y',ty);
    cross.setAttribute('width',spacing*5);cross.setAttribute('height',spacing*5);cross.setAttribute('x',tx+1);cross.setAttribute('y',ty+1);
    gridEl.style.display=opt.grid?'':'none';
    updatePhotoGrid();
    rulers.innerHTML=rect(0,0,width,19,'fill="#172231"')+rect(0,0,21,height,'fill="#172231"')+'<g stroke="#354256" fill="none"><path d="M0 19H'+width+'M21 0V'+height+'"/></g><g font-family="Board Mono, monospace" fill="#8c9db3" stroke="#66798d" stroke-width=".7">'+marks(width,tx,true)+marks(height,ty,false)+'</g>'+rect(0,0,21,19,'fill="#172231" stroke="#354256" stroke-width=".7"')+textAt(10.5,12.3,'mm',7.7,'fill="#a2b4cb" text-anchor="middle" font-family="Board Mono, monospace"');
    showSelection();drawPreview();notify();
  }
  function fit(){
    width=Math.max(1,host.clientWidth);height=Math.max(1,host.clientHeight);
    if(width<=1||height<=1)return;
    let bw=Math.max(1,num(project.width,84)),bh=Math.max(1,num(project.height,54)),cx=bw/2,cy=bh/2;
    if(project.artwork?.length||project.rasterLayers?.length){
      let left=0,top=0,right=bw,bottom=bh;
      for(const layer of project.artwork??[])for(const object of layer.objects){
        const [x0,y0,x1,y1]=boundsOf(object);
        left=Math.min(left,x0);top=Math.min(top,y0);right=Math.max(right,x1);bottom=Math.max(bottom,y1);
      }
      for(const layer of project.rasterLayers??[]){
        left=Math.min(left,layer.x);top=Math.min(top,layer.y);
        right=Math.max(right,layer.x+layer.width);bottom=Math.max(bottom,layer.y+layer.height);
      }
      bw=right-left;bh=bottom-top;cx=(left+right)/2;cy=(top+bottom)/2;
    }
    const ref=opt.alignmentTemplate;
    if(ref){
      const {point}=photoProjection(ref);
      const corners=[point(0,0),point(1,0),point(1,1),point(0,1)];
      const xs=corners.map(([x])=>x),ys=corners.map(([,y])=>y);
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
      cx=(left+right)/2;cy=(top+bottom)/2;
      bw=right-left;bh=bottom-top;
    }
    const safeX=width<420?14:Math.min(58,width*.065),safeY=height<240?16:Math.min(48,height*.105);
    fitScale=Math.max(.02,Math.min((width-21-safeX*2)/bw,(height-19-safeY*2)/bh));
    scale=fitScale;tx=(width+21)/2-cx*scale;ty=(height+19)/2-cy*scale;
    hasFit=true;viewport();
  }
  function zoomBy(factor,anchor=[(width+21)/2,(height+19)/2]){
    const w=toWorld(anchor);
    scale=clamp(scale*num(factor,1),fitScale*.15,fitScale*32);
    tx=anchor[0]-scale*w[0];ty=anchor[1]-scale*w[1];viewport();
  }
  function photoOpacity(layer, opacity, mix) {
    if(mix==null)return opacity;
    return opacity*(layer==='top'?1-mix:mix);
  }
  function updatePhotoGrid(){
    const show=opt.grid&&opt.photoPreview;
    photoGrid.style.display=show?'':'none';
    if(!show)return;
    const step=Math.max(.005,num(opt.gridSize,.25))*scale;
    // At low zoom, display a multiple of the snap spacing.
    const spacing=step*2**Math.max(0,Math.ceil(Math.log2(16/step)));
    photoGridPattern.setAttribute('x',tx);
    photoGridPattern.setAttribute('y',ty);
    photoGridPattern.setAttribute('width',spacing);
    photoGridPattern.setAttribute('height',spacing);
    for(const line of photoGridPattern.children)line.setAttribute('d',`M0 ${spacing}V0H${spacing}`);
  }

  function paintReferences(){
    const edit=opt.photoPreview;
    let references=[];
    if(opt.alignmentTemplate)references=[opt.alignmentTemplate];
    else if(edit){
      if(edit.showOthers)references=edit.templates.filter(t=>t.id!==edit.reference.id&&t.kind!=='gerber'&&t.visible!==false);
      references.push(edit.reference);
    }else if(opt.showTemplates){
      references=project.templates.filter(t=>visible(t.layer)&&t.visible!==false)
        .sort((a,b)=>Number(a.layer==='top')-Number(b.layer==='top'));
    }
    const hasPair=references.some(t=>t.layer==='top'&&t.kind!=='gerber')&&references.some(t=>t.layer==='bottom'&&t.kind!=='gerber');
    const previous=new Map([...photoLayer.children].map(image=>[image.dataset.referenceId,image]));
    let index=0;
    for(const t of references){
      if(!/^(?:data:image\/|blob:)/.test(t.src)&&!/^(?:\.\/)?(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:png|jpe?g|webp)$/i.test(t.src))continue;
      const image=previous.get(t.id)??document.createElementNS(ns,'image');
      previous.delete(t.id);
      image.dataset.referenceId=t.id;
      if(image.getAttribute('href')!==t.src)image.setAttribute('href',t.src);
      image.setAttribute('preserveAspectRatio','none');
      const w=num(t.width),h=num(t.height),raster=t.kind!=='gerber';
      const x=raster?-w/2:num(t.x), y=raster?-h/2:num(t.y);
      for(const [attribute,value] of [['x',x],['y',y],['width',w],['height',h]])image.setAttribute(attribute,value);
      if(raster){
        const {affine,perspective}=photoProjection(t);
        image.setAttribute('transform',`matrix(${affine.join(' ')})`);
        image.style.transform=perspective?`matrix3d(${perspective.join(',')})`:'';
        image.style.transformOrigin=perspective?'0 0':'';
      }else{
        image.setAttribute('transform',t.mirrorX?`translate(${x*2+w} 0) scale(-1 1)`:'');
        image.style.transform='';
      }
      const opacity=clamp(num(t.opacity,1),0,1);
      const paired=!edit&&!opt.alignmentTemplate&&hasPair&&t.kind!=='gerber';
      if(paired){
        image.dataset.photo=t.layer;
        image.dataset.opacity=opacity;
      }else{
        delete image.dataset.photo;
        delete image.dataset.opacity;
      }
      image.setAttribute('opacity',opt.alignmentTemplate?1:photoOpacity(t.layer,opacity,paired?opt.photoMix:null));
      image.style.filter=t.kind==='gerber'?'':photoFilter(t.adjustments);
      const current=photoLayer.children[index++];
      if(current!==image)photoLayer.insertBefore(image,current??null);
    }
    for(const image of previous.values())image.remove();
  }

  function paint(){
    const bw=Math.max(1,num(project.width,84)),bh=Math.max(1,num(project.height,54)),radius=Math.min(1.75,bw/8,bh/8);
    const shape='rx="'+radius+'"';
    const base=rect(.4,.65,bw,bh,shape+' fill="#0b1220"')+rect(0,0,bw,bh,shape+' fill="#18504b" stroke="#79a99a" stroke-width=".24"')+rect(.17,.17,bw-.34,bh-.34,shape+' fill="url(#'+scope+'-laminate)"')+rect(.54,.54,bw-1.08,bh-1.08,'rx="'+Math.max(.05,radius-.4)+'" fill="none" stroke="#66a69d" stroke-width=".10"');
    paintReferences();
    baseLayer.innerHTML=opt.alignmentTemplate||opt.artworkFocus||project.rasterLayers?.some(l=>l.id==='outline')||project.artwork?.some(l=>l.id==='outline')?'':base;
    paintFabrication();
    if(opt.alignmentTemplate){
      drawing.innerHTML='';showSelection();drawPreview();return;
    }
    const objs=project.objects||[];
    const layers=['inner2','inner1','bottom','top'].filter(layer=>layer!==opt.layer);
    layers.push(opt.layer);
    const highlighted=new Set(opt.highlightIds||[]);
    let art='';
    const add=(o,c,onlyThrough=false)=>{
      if(opt.hiddenTypes?.includes(o.testPoint?'testpoint':o.type))return;
      const dim=highlighted.size && !highlighted.has(o.id) ? ' opacity=".19"' : '';
      const noSilk=opt.showSilk===false;
      art+='<g data-id="'+esc(o.id)+'"'+dim+'>'+artwork(o,c,!noSilk,onlyThrough)+'</g>';
    };
    for(const l of layers){
      if(!visible(l))continue;
      for(const type of ['pour','track','pad']){
        for(const o of objs){
          if(o.layer===l && o.type===type) add(o,color(l));
        }
      }
    }
    if(layers.some(visible)){
      for(const o of objs){
        if(o.type==='via'||(o.type==='pad'&&o.layer==='all'))add(o,(project.artwork||project.rasterLayers)?'#C0C0C0':'#cdbd87');
      }
      for(const o of objs)if(o.type==='component'){
        const show=visible(o.layer)||o.layer==='all';
        if(show||o.pins?.some(p=>p.through))add(o,color(o.layer),!show);
      }
    }
    drawing.innerHTML=art+(opt.artworkFocus?'':mountingHoles(project.holes||[],opt.showSilk))+(opt.showSilk&&visible('top')?silkscreen(project.silk||[]): '');
    showSelection();drawPreview();
  }
  function paintFabrication(){
    if(opt.alignmentTemplate||opt.photoPreview){fabrication.replaceChildren();rasterCopper.replaceChildren();return;}
    const raster=(project.rasterLayers??[]).filter(layer=>{
      if(opt.artworkFocus)return layer.id===opt.artworkFocus;
      const {side}=rasterRoles[layer.id];
      if(Object.hasOwn(copperColors,layer.id))return visible(layer.id)&&opt.showTemplates&&!(opt.highlightIds?.length);
      return layer.visible!==false&&(!side||opt.facing==='all'||side===opt.facing)&&
        (!layer.id.endsWith('-silk')||opt.showSilk!==false);
    });
    const image=(layer,opacity)=>`<image data-raster-layer="${layer.id}" x="${layer.x}" y="${layer.y}" width="${layer.width}" height="${layer.height}"
      opacity="${opacity}" preserveAspectRatio="none" href="${rasterMaskURL(layer)}"/>`;
    rasterCopper.innerHTML=raster.filter(l=>Object.hasOwn(copperColors,l.id))
      .sort((a,b)=>Number(a.id===opt.layer)-Number(b.id===opt.layer))
      .map(l=>image(l,project.objects.some(o=>o.sourceTemplateId===rasterSourceId) ? .27 : opt.facing==='all' ? .8 : 1)).join('');
    const layers=(project.artwork??[]).filter(layer=>{
      if(opt.artworkFocus)return layer.id===opt.artworkFocus;
      const {side}=artworkLayers[layer.id];
      const showSilk=!layer.id.endsWith('-silk')||opt.showSilk!==false;
      return showSilk&&layer.visible!==false&&(!side||opt.facing==='all'||side===opt.facing);
    });
    const [back,front]=opt.layer==='bottom'?['top','bottom']:['bottom','top'];
    const order=[back+'-mask',front+'-mask',back+'-paste',front+'-paste',back+'-silk',front+'-silk','outline','mechanical','npth'];
    fabrication.innerHTML=layers.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)).map(layer=>{
      const {color}=artworkLayers[layer.id];
      const opacity=!opt.artworkFocus&&layer.id.endsWith('-mask') ? .48 : 1;
      const shapes=layer.objects.map(o=>layer.id==='npth'?
        circle(o.x,o.y,o.w/2,`fill="#10151d" stroke="${color}" stroke-width=".12"`):
        artwork(o,color,false,false,true)).join('');
      return `<g data-artwork-layer="${layer.id}" opacity="${opacity}">${shapes}</g>`;
    }).join('')+raster.filter(l=>!Object.hasOwn(copperColors,l.id)).map(l=>image(l,l.id.endsWith('-mask')&&!opt.artworkFocus ? .48 : 1)).join('');
  }
  function objectGroup(objectId){return [...drawing.querySelectorAll('[data-id]')].find(el=>el.dataset.id===objectId);}
  function showSelection(){
    const o=(project.objects||[]).find(o=>o.id===opt.selectedId),g=o&&objectGroup(o.id);
    if(!g){sel.innerHTML='';return;}
    const b=g.getBBox(),margin=Math.max(.22,3/scale),stroke=1.3/scale,edge='#e4edab',m=margin;
    let out=rect(b.x-m,b.y-m,b.width+2*m,b.height+2*m,'rx=".15" fill="none" pointer-events="none" stroke="'+edge+'" stroke-width="'+stroke+'" stroke-dasharray="'+(4/scale)+' '+(3/scale)+'"');
    const rings=o.type==='track'?[o.points]:(o.type==='pour'?o.contours:[]);
    rings.forEach((p,j)=>p.forEach(([x,y],k)=>{
      out+=circle(x,y,Math.max(stroke*2.4,.16),'data-ring="'+j+'" data-node="'+k+'" fill="#283a30" stroke="'+edge+'" stroke-width="'+stroke+'" style="cursor:crosshair"');
    }));
    sel.innerHTML=out;
  }
  function drawPreview(){
    if(opt.alignmentTemplate){
      preview.innerHTML=(opt.alignmentPoints||[]).map(([x,y],index)=>{
        const r=8/scale;
        return circle(x,y,r,'fill="#142338" stroke="#8cf5dd" stroke-width="'+1.2/scale+'" pointer-events="none"')+textAt(x,y+3/scale,index===0?'A':'B',9/scale,'text-anchor="middle" fill="#d8fbf1" pointer-events="none"');
      }).join('');
      return;
    }
    if(opt.tool==='measure'&&measure.length){
      const end=measure[1]??pointer??measure[0], points=[measure[0],end];
      const [x,y]=[(points[0][0]+end[0])/2,(points[0][1]+end[1])/2];
      const distance=Math.hypot(end[0]-points[0][0],end[1]-points[0][1]);
      preview.innerHTML='<path d="'+path(points)+'" stroke="#7ef3df" stroke-width="'+1.6/scale+'"/>'+points.map(p=>circle(...p,3.3/scale,'fill="#7ef3df"')).join('')+textAt(x,y-7/scale,distance.toFixed(2)+' mm',12/scale,'text-anchor="middle" fill="#c7fff4" paint-order="stroke" stroke="#162538" stroke-width="'+3/scale+'"');
      return;
    }
    if(!draft.length || !['track','pour'].includes(opt.tool)){preview.innerHTML='';return;}
    const points=pointer?[...draft,drawingPoint(pointer)]:draft,d=path(points)+(opt.tool==='pour'?'Z':'');
    preview.innerHTML='<path d="'+d+'" fill="'+(opt.tool==='pour'?color(opt.layer):'none')+'" fill-opacity=".25" stroke="'+color(opt.layer)+'" stroke-width="'+(opt.tool==='track'?num(opt.trackWidth,.4):1.5/scale)+'" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>'+draft.map(p=>circle(...p,Math.max(.2,2.25/scale),'fill="#eff2c8" pointer-events="none"')).join('');
  }
  function drawingPoint(point){
    if(!opt.snap||opt.tool!=='track')return snap(point);
    let closest=null,radius=8/scale;
    for(const object of project.objects){
      const points=object.type==='component'?object.pins.filter(p=>p.through||object.layer===opt.layer):
        (object.type==='via'||object.type==='pad'&&(object.through||object.layer===opt.layer))?[object]:[];
      for(const {x,y} of points){
        const distance=Math.hypot(point[0]-x,point[1]-y);
        if(distance<=radius){radius=distance;closest=[x,y];}
      }
    }
    return closest??snap(point);
  }
  function select(objectId){
    opt.selectedId=objectId;showSelection();callbacks.onSelect?.(objectId);
  }
  function commit(objects,selected){
    project={...project,objects};if(selected!==undefined)opt.selectedId=selected;
    paint();callbacks.onChange?.(objects);if(selected!==undefined)callbacks.onSelect?.(selected);
  }
  function finish(){
    if(!draft.length)return false;
    const pts=draft.filter((p,i,a)=>i===0||p[0]!==a[i-1][0]||p[1]!==a[i-1][1]);
    if(pts.length<(opt.tool==='pour'?3:2)){callbacks.onMessage?.(opt.tool==='pour'?'A pour needs three corners.':'A track needs two points.');return false;}
    if(opt.tool==='pour' && opt.cutoutId){
      const original=project.objects.find(o=>o.id===opt.cutoutId);
      if(!original)return false;
      try{
        const pieces=subtractCopper(original,pts);
        if(!pieces){callbacks.onMessage?.('The selected area misses this copper. Draw another boundary.');draft=[];drawPreview();return false;}
        draft=[];opt.cutoutId=null;opt.tool='select';callbacks.onCutDone?.();
        commit(project.objects.flatMap(o=>o.id===original.id?pieces:[o]),pieces[0]?.id??null);
        return true;
      }catch{callbacks.onMessage?.('Draw a simple boundary around the copper to remove.');draft=[];drawPreview();return false;}
    }
    const obj={id:id(opt.tool),type:opt.tool,layer:opt.layer};
    if(opt.tool==='pour')obj.contours=[pts];else{obj.points=pts;obj.width=num(opt.trackWidth,.4);}
    draft=[];commit([...project.objects,obj],obj.id);return true;
  }
  function cancel(){
    draft=[];drag=null;measure=[];sel.removeAttribute('transform');paint();cursor();
  }
  function cursor(){
    svg.style.cursor=['pan','photo'].includes(drag?.kind)?'grabbing':(spacePan||opt.tool==='pan'||opt.photoPreview?.mode==='nudge')?'grab':opt.tool==='select'?'default':'crosshair';
  }
  const down=e=>{
    if(e.button===2)return;
    svg.focus({preventScroll:true});
    const screen=local(e);if(screen[0]<=21||screen[1]<=19)return;
    pointer=toWorld(screen);const p=drawingPoint(pointer);
    if(e.button===1||opt.tool==='pan'||spacePan){e.preventDefault();drag={kind:'pan',screen,tx,ty};svg.setPointerCapture(e.pointerId);cursor();return;}
    if(e.button!==0)return;
    const target=e.target.closest('[data-id]')?.dataset.id||null;
    if(opt.alignmentTemplate){
      callbacks.onLandmark?.(pointer);
    }else if(opt.photoPreview){
      if(opt.photoPreview.mode!=='nudge')return;
      const {x,y}=opt.photoPreview.reference;
      drag={kind:'photo', x, y, origin:pointer, screen};
      svg.setPointerCapture(e.pointerId);
      cursor();
    }else if(opt.tool==='measure'){
      measure=measure.length===1?[measure[0],pointer]:[pointer];
      drawPreview();callbacks.onMeasure?.(measure);
    }else if(opt.tool==='select'){
      if(e.target.dataset.node!==undefined && opt.selectedId){
        drag={kind:'vertex',screen,ring:Number(e.target.dataset.ring),i:Number(e.target.dataset.node),id:opt.selectedId,p};svg.setPointerCapture(e.pointerId);return;
      }
      select(target);
      if(target){drag={kind:'move',id:target,p,screen};svg.setPointerCapture(e.pointerId);}
    }else if(opt.tool==='erase'){
      if(target)commit(project.objects.filter(o=>o.id!==target),null);
    }else if(opt.tool==='component'){
      if(!visible(opt.layer)){callbacks.onMessage?.('Show the active layer to place a component.');return;}
      callbacks.onPlaceComponent?.(p[0],p[1],opt.layer);
    }else if(opt.tool==='track'||opt.tool==='pour'){
      if(!visible(opt.layer)){callbacks.onMessage?.('Show the active layer to draw on it.');return;}
      const last=draft.at(-1);
      if(!last||last[0]!==p[0]||last[1]!==p[1])draft.push(p);
      drawPreview();
    }else if(['via','pad','testpoint'].includes(opt.tool)){
      if(!visible(opt.layer)){callbacks.onMessage?.('Show the active layer to place copper.');return;}
      const obj={id:id(opt.tool),type:opt.tool==='testpoint'?'pad':opt.tool,x:p[0],y:p[1],layer:opt.tool==='via'?'all':opt.layer};
      if(opt.tool==='via'){obj.diameter=num(opt.viaDiameter,1.15);obj.drill=num(opt.viaDrill,.55);}
      else{obj.w=num(opt.padSize,1.65);obj.h=obj.w;obj.shape='circle';}
      if(opt.tool==='testpoint')obj.testPoint=true;
      commit([...project.objects,obj],obj.id);
    }
  };
  const move=e=>{
    const s=local(e);pointer=toWorld(s);
    if(drag?.kind==='pan'){tx=drag.tx+s[0]-drag.screen[0];ty=drag.ty+s[1]-drag.screen[1];viewport();return;}
    if(drag && Math.hypot(s[0]-drag.screen[0],s[1]-drag.screen[1])>=3)drag.moved=true;
    if(drag?.kind==='photo'&&drag.moved){
      const point=snap([drag.x+pointer[0]-drag.origin[0],drag.y+pointer[1]-drag.origin[1]]);
      callbacks.onPhotoMove?.(...point);
    }else if(drag?.kind==='move' && drag.moved){
      const [x,y]=snap(pointer),dx=x-drag.p[0],dy=y-drag.p[1];objectGroup(drag.id)?.setAttribute('transform','translate('+dx+' '+dy+')');sel.setAttribute('transform','translate('+dx+' '+dy+')');
    }else if(drag?.kind==='vertex'&&drag.moved){
      const o=project.objects.find(o=>o.id===drag.id),g=objectGroup(drag.id);
      if(o&&g){g.innerHTML=artwork(withVertex(o,drag.ring,drag.i,snap(pointer)),color(o.layer),true,false);sel.innerHTML='';}
    }else drawPreview();
    notify();
  };
  const up=e=>{
    if(!drag)return;
    const d=drag;drag=null;sel.removeAttribute('transform');cursor();
    if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(d.moved && ['move','vertex'].includes(d.kind)){
      const p=snap(toWorld(local(e))),dx=p[0]-d.p[0],dy=p[1]-d.p[1];
      const objects=project.objects.map(o=>o.id!==d.id?o:d.kind==='move'?translateObject(o,dx,dy):withVertex(o,d.ring,d.i,p));commit(objects,d.id);
    }
  };
  const wheel=e=>{e.preventDefault();zoomBy(Math.exp(-clamp(e.deltaY,-300,300)*.002),local(e));};
  const context=e=>{e.preventDefault();if(draft.length)finish();};
  const keydown=e=>{
    if(stopKeys(e)||(!svg.contains(document.activeElement)&&!draft.length))return;
    if(e.key==='Enter'&&draft.length){e.preventDefault();finish();}
    if(e.key==='Escape'&&(draft.length||drag||measure.length)){e.preventDefault();cancel();callbacks.onMeasure?.([]);}
    if(e.code==='Space'){e.preventDefault();spacePan=true;cursor();}
  };
  const keyup=e=>{if(e.code==='Space'){spacePan=false;cursor();}};
  const lost=()=>{spacePan=false;if(drag){drag=null;sel.removeAttribute('transform');paint();}cursor();};
  svg.addEventListener('pointerdown',down);svg.addEventListener('pointermove',move);svg.addEventListener('pointerup',up);
  svg.addEventListener('dblclick',e=>{if(draft.length){e.preventDefault();finish();}});
  svg.addEventListener('pointercancel',lost);svg.addEventListener('wheel',wheel,{passive:false});svg.addEventListener('contextmenu',context);
  window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);window.addEventListener('blur',lost);
  const resize=new ResizeObserver(()=>{
    if(!host.clientWidth||!host.clientHeight)return;
    const atFit=!hasFit||Math.abs(scale-fitScale)<.00001;
    if(atFit)fit();else{tx+=(host.clientWidth-width)/2;ty+=(host.clientHeight-height)/2;width=host.clientWidth;height=host.clientHeight;viewport();}
  });
  resize.observe(host);
  return {
    setProject(p,changes={},reset=false){project=p;setOptions(changes);if(reset)fit();},
    setOptions(changes={}){
      setOptions(changes);
    },
    setPhotoMix(mix){
      opt.photoMix=mix;
      for(const image of photoLayer.querySelectorAll('[data-photo]')){
        image.setAttribute('opacity',photoOpacity(image.dataset.photo,Number(image.dataset.opacity),mix));
      }
    },
    setPhotoPreview(photoPreview){
      opt.photoPreview=photoPreview;
      paintReferences();
      updatePhotoGrid();
      cursor();
    },
    zoomBy,fit,finish,cancel,
    destroy(){resize.disconnect();window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);window.removeEventListener('blur',lost);svg.remove();}
  };
  function setOptions(changes){
    if((changes.tool&&changes.tool!==opt.tool)||(changes.layer&&changes.layer!==opt.layer)){draft=[];measure=[];}
    opt={...opt,...changes};cursor();gridEl.style.display=opt.grid?'':'none';updatePhotoGrid();paint();
  }
}
