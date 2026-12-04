import {photoRanges} from './photo-adjustments.js';
import {photoWarp} from './photo-projection.js';

// Project files contain data only. Rebuild records from their supported fields;
// imported objects never supply DOM attributes, prototypes, or network targets.
import {validateCustomSymbol} from './custom-symbols.js';

import {artworkLayers} from './gerber-layers.js';
import {rasterImageLimit,rasterRoles} from './raster-gerber.js';
import {unpackMask} from './raster-masks.js';

const COPPER = ['top','inner1','inner2','bottom'];
const DEFAULT_COLORS = {top:'#d4be74',inner1:'#9a88cc',inner2:'#75a2cb',bottom:'#62afa2'};
const ID = /^[a-z\d_.-]{1,128}$/i;
const BUNDLED_IMAGE = /^(?:\.\/)?(?:[a-z0-9_-]+\/)*[a-z0-9_-][a-z0-9_.-]*\.(?:png|jpe?g|webp)$/i;
const forbiddenKeys = new Set(['constructor','prototype','__proto__']);

function need(condition, message) {
  if (!condition) throw new Error('Invalid TraceMatrix project. '+message);
}
function record(value,label) {
  need(value && typeof value==='object' && !Array.isArray(value),label+' must be an object.');
  return value;
}
function list(value,label,min=0) {
  need(Array.isArray(value) && value.length>=min,label+' must contain '+(min?'at least '+min+' entries.':'an array.'));
  return value;
}
function text(value,label,allowEmpty=false) {
  need(typeof value==='string' && (allowEmpty || value.trim().length) && !/[\u0000-\u001f\u007f]/.test(value),label+' must be plain text.');
  return value;
}
function id(value,label='Object ID') {
  need(typeof value==='string' && ID.test(value) && !forbiddenKeys.has(value),label+' is invalid.');
  return value;
}
function choice(value,values,label) {
  need(values.includes(value),'Unsupported '+label+'.');
  return value;
}
function number(value,label) {
  need(typeof value==='number' && Number.isFinite(value) && Math.abs(value)<=1e9,label+' must be a finite board coordinate.');
  return value;
}
function positive(value,label) {
  need(number(value,label)>0,label+' must be greater than zero.');
  return value;
}
function bool(value,label) {
  need(typeof value==='boolean',label+' must be true or false.');
  return value;
}
function optional(src,dst,fields,validate) {
  for (const k of fields) if (src[k]!==undefined) dst[k]=validate(src[k],k);
}
function distinct(rows,key,label) {
  need(new Set(rows.map(row=>row[key])).size===rows.length,label+' must be unique.');
}
function xy(o) { return {x:number(o.x,'X'),y:number(o.y,'Y')}; }
function point(p) {
  need(Array.isArray(p) && p.length===2,'A point must contain X and Y.');
  return [number(p[0],'X'),number(p[1],'Y')];
}
function padFields(o) {
  const out={...xy(o),w:positive(o.w,'Pad width'),h:positive(o.h,'Pad height'),shape:choice(o.shape,['circle','rect','obround'],'pad shape')};
  optional(o,out,['through'],bool);
  if (o.drill!==undefined) {
    out.drill=positive(o.drill,'Pad drill');
    need(out.drill<=Math.min(out.w,out.h),'The pad drill exceeds the pad width.');
  }
  return out;
}
function graphic(o) {
  record(o,'Component graphic');
  const result={};
  optional(o,result,['style'],id);
  optional(o,result,['w','h'],positive);
  optional(o,result,['vertical'],bool);
  optional(o,result,['sub','mark','brand'],(v,k)=>text(v,k,true));
  return result;
}
function object(o,layers) {
  record(o,'Board object');
  const type=choice(o.type,['track','pad','via','pour','component'],'board object type');
  const out={id:id(o.id),type,layer:choice(o.layer,type==='via'?['all']:layers,'object layer')};
  optional(o,out,['netName','note'],(v,k)=>text(v,k,true));
  optional(o,out,['sourceTemplateId'],id);
  optional(o,out,['demoTint'],bool);
  switch(type) {
    case 'track':
      out.points=list(o.points,'Track',2).map(point);
      out.width=positive(o.width,'Track width');
      break;
    case 'pad':
      Object.assign(out,padFields(o));
      optional(o,out,['testPoint'],bool);
      break;
    case 'via':
      Object.assign(out,xy(o),{diameter:positive(o.diameter,'Via diameter'),drill:positive(o.drill,'Drill')});
      // An imported plated wall can have zero annular width in the drill file.
      need(out.drill<=out.diameter,'The via drill exceeds the outer diameter.');
      break;
    case 'pour':
      out.contours=list(o.contours,'Pour',1).map(c=>list(c,'Pour boundary',3).map(point));
      break;
    case 'component':
      Object.assign(out,xy(o),{ref:text(o.ref,'Reference'),value:text(o.value??'','Value',true),kind:id(o.kind,'Component kind')});
      if (o.graphic!==undefined) out.graphic=graphic(o.graphic);
      out.pins=list(o.pins,'Footprint pins',1).map(p=>{
        record(p,'Footprint pin');
        const n=typeof p.number==='number'?number(p.number,'Pin number').toString():p.number;
        const pin={number:text(n,'Pin number'),...padFields(p)};
        optional(p,pin,['name','netName'],(v,k)=>text(v,k,true));
        if(p.symbolSide!==undefined)pin.symbolSide=choice(p.symbolSide,['left','right'],'schematic pin side');
        return pin;
      });
      distinct(out.pins,'number','Pin numbers within a component');
      break;
  }
  return out;
}

function layer(o) {
  record(o,'Layer');
  const layerId=choice(o.id,COPPER,'copper layer');
  const color=o.color??DEFAULT_COLORS[layerId];
  need(typeof color==='string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color),'Layer colors must be hexadecimal.');
  const out={id:layerId,name:text(o.name??layerId,'Layer name'),color};
  optional(o,out,['visible'],bool);
  return out;
}
function silk(o) {
  record(o,'Silkscreen item');
  const out=xy(o);
  if(o.shape==='logo') out.shape='logo';
  else out.text=text(o.text,'Silkscreen text',true);
  optional(o,out,['size'],positive);
  optional(o,out,['rotate','spacing'],number);
  optional(o,out,['bold'],bool);
  if(o.anchor!==undefined) out.anchor=choice(o.anchor,['start','middle','end'],'text alignment');
  return out;
}

// Bundled examples and generated Gerber previews use static SVG shape markup.
// Accept a small image-only SVG vocabulary with no resource-loading attributes.
function staticSvg(svg) {
  const tags=new Set(['svg','g','path','circle','ellipse','rect','line','polygon','polyline']);
  const attrs=new Set(['xmlns','viewBox','x','y','x1','y1','x2','y2','width','height','cx','cy','r','rx','ry','d','points','color','fill','stroke','fill-rule','stroke-linejoin','stroke-linecap','stroke-width','transform','opacity','fill-opacity','stroke-opacity']);
  const stack=[];
  let i=0, rootSeen=false;
  const tag=/\s*<(\/?)([a-z]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*\s*)(\/?)>/gy;
  const attribute=/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  while(i<svg.length) {
    while (i<svg.length && /\s/.test(svg[i])) i++;
    if (i===svg.length) break;
    tag.lastIndex=i;
    const m=tag.exec(svg);
    if(!m || !tags.has(m[2])) return false;
    i=tag.lastIndex;
    if (m[1]) {
      if(m[3].trim() || m[4] || stack.pop()!==m[2]) return false;
      continue;
    }
    if(!stack.length){
      if(rootSeen || m[2]!=='svg') return false;
      rootSeen=true;
    } else if(m[2]==='svg') return false;
    for(const a of m[3].matchAll(attribute)) {
      const key=a[1], val=a[2]??a[3];
      if(!attrs.has(key)) return false;
      if(key==='xmlns') { if(val!=='http://www.w3.org/2000/svg') return false; continue; }
      if(!/^[a-z\d\s.,()#+%-]*$/i.test(val) || /url\s*\(/i.test(val)) return false;
    }
    if(!m[4]) stack.push(m[2]);
  }
  return rootSeen && !stack.length;
}
function imageSrc(src) {
  need(typeof src==='string','Missing template image.');
  if(BUNDLED_IMAGE.test(src)) return src;
  const comma=src.indexOf(',');
  need(comma>0,'Template images must be embedded or bundled.');
  const header=src.slice(0,comma), data=src.slice(comma+1);
  if (/^data:image\/(?:png|jpeg|webp);base64$/i.test(header)) {
    need(data.length>0 && data.length%4===0 && /^[a-z\d+/]+=*$/i.test(data),'Invalid embedded image.');
    return src;
  }
  need(/^data:image\/svg\+xml(?:;charset=utf-8)?(?:;base64)?$/i.test(header),'Unsupported template image.');
  let svg;
  try { svg=/;base64$/i.test(header)?atob(data):decodeURIComponent(data); }
  catch { throw new Error('Invalid embedded SVG encoding.'); }
  need(staticSvg(svg),'Template SVG must contain only static shapes.');
  return src;
}
function photoTransformFields(o,out){
  optional(o,out,['rotation'],number);
  optional(o,out,['mirrorX','mirrorY'],bool);
  for(const [key,{label,min,max}] of Object.entries(photoWarp)){
    if(o[key]===undefined)continue;
    const value=number(o[key],label);
    need(value>=min && value<=max,`${label} must be between ${min} and ${max}.`);
    out[key]=value;
  }
}

function template(o,layers) {
  record(o,'Template');
  const layer=choice(o.layer,layers,'template layer');
  const out={id:id(o.id),name:text(o.name??'Template','Template name'),layer,src:imageSrc(o.src),
    ...xy(o),width:positive(o.width,'Template width'),height:positive(o.height,'Template height')};
  if(o.kind!==undefined) out.kind=choice(o.kind,['image','gerber'],'template type');
  if(o.kind!=='gerber') need(['top','bottom'].includes(layer),'Images must use an outside layer.');
  optional(o,out,['mirrorX','visible','invert'],bool);
  if(o.kind!=='gerber'){
    photoTransformFields(o,out);
    if(o.placementOrigin!==undefined){
      const origin=record(o.placementOrigin,'Original photo placement');
      out.placementOrigin={...xy(origin),width:positive(origin.width,'Original image width'),height:positive(origin.height,'Original image height')};
      photoTransformFields(origin,out.placementOrigin);
    }
    if(o.adjustments!==undefined){
      const settings=record(o.adjustments,'Image adjustments');
      out.adjustments={};
      for(const [key,{label,min,max}] of Object.entries(photoRanges)){
        if(settings[key]===undefined)continue;
        const value=number(settings[key],label);
        need(value>=min && value<=max,`${label} must be between ${min}% and ${max}%.`);
        out.adjustments[key]=value;
      }
      optional(settings,out.adjustments,['invert','grayscale'],bool);
    }
  }
  optional(o,out,['sourceWidth','sourceHeight','minPixels'],positive);
  if(o.threshold!==undefined) {
    out.threshold=number(o.threshold,'Threshold');
    need(out.threshold>=0 && out.threshold<=255,'Threshold must be between 0 and 255.');
  }
  if(o.opacity!==undefined) {
    out.opacity=number(o.opacity,'Template opacity');
    need(out.opacity>=0 && out.opacity<=1,'Opacity must be between 0 and 1.');
  }
  if(o.kind==='gerber'){
    out.sourceObjects=list(o.sourceObjects,'Gerber source geometry').map(g=>object(g,[layer]));
    need(out.sourceObjects.every(g=>['pad','track','pour'].includes(g.type)),'Unexpected Gerber source geometry.');
    distinct(out.sourceObjects,'id','Gerber object IDs');
  }
  return out;
}

function cleanProject(data) {
  record(data,'Project');
  if(data.version!==undefined) need(data.version===1,'Unsupported project version.');
  const layers=list(data.layers,'Copper layers',1).map(layer);
  distinct(layers,'id','Layer IDs');
  const ids=layers.map(l=>l.id);
  const out={version:1,name:text(data.name,'Project name'),width:positive(data.width,'Board width'),height:positive(data.height,'Board height'),layers,
    objects:list(data.objects,'Board objects').map(o=>object(o,ids)),
    silk:list(data.silk??[],'Silkscreen').map(silk),
    holes:list(data.holes??[],'Mounting holes').map(o=>{
      record(o,'Mounting hole');
      const h={...xy(o),diameter:positive(o.diameter,'Hole diameter')};
      optional(o,h,['ring'],positive);
      optional(o,h,['sourceTemplateId'],id);
      return h;
    }),
    templates:list(data.templates??[],'Templates').map(t=>template(t,ids))};
  if(data.rasterLayers!==undefined){
    out.rasterLayers=list(data.rasterLayers,'Raster layers',1).map(value=>{
      record(value,'Raster layer');
      const role=choice(value.id,Object.keys(rasterRoles),'Raster layer');
      if(COPPER.includes(role))need(ids.includes(role),'Raster copper layer is missing from the board.');
      const {pixelWidth,pixelHeight,mask}=value;
      need([pixelWidth,pixelHeight].every(n=>Number.isInteger(n)&&n>0&&n<=rasterImageLimit),'Invalid raster mask dimensions.');
      need(typeof mask==='string'&&mask.length===Math.ceil(Math.ceil(pixelWidth*pixelHeight/8)/3)*4,'Invalid raster mask size.');
      try{unpackMask(mask,pixelWidth*pixelHeight);}catch{throw new Error('Invalid raster mask data.');}
      const threshold=number(value.threshold,'Raster threshold');
      need(threshold>=0&&threshold<=255,'Invalid raster threshold.');
      return {id:role,name:text(value.name,'Raster layer name'),src:imageSrc(value.src),...xy(value),
        width:positive(value.width,'Raster width'),height:positive(value.height,'Raster height'),
        pixelWidth,pixelHeight,mask,threshold,invert:bool(value.invert,'Raster invert'),visible:bool(value.visible,'Raster visibility')};
    });
    distinct(out.rasterLayers,'id','Raster layer IDs');
    optional(data,out,['rasterDirty'],bool);
  }
  if(data.artwork!==undefined){
    out.artwork=list(data.artwork,'Artwork layers').map(layer=>{
      record(layer,'Artwork layer');
      const id=choice(layer.id,Object.keys(artworkLayers),'Gerber artwork layer');
      const objects=list(layer.objects,'Artwork objects').map(o=>{
        need(['track','pad','pour'].includes(o?.type),'Unsupported artwork object.');
        return object(o,[id]);
      });
      const parsed={id,objects};
      optional(layer,parsed,['visible'],bool);
      return parsed;
    });
    distinct(out.artwork,'id','Artwork layer IDs');
  }
  distinct(out.objects,'id','Board object IDs');
  distinct(out.objects.filter(o=>o.type==='component'),'ref','Component references');
  distinct(out.templates,'id','Template IDs');
  optional(data,out,['id','demoId'],id);
  if(data.customSymbols!==undefined){
    out.customSymbols=list(data.customSymbols,'Custom symbols').map(validateCustomSymbol);
    distinct(out.customSymbols,'id','Custom symbol IDs');
  }
  if(data.sourceMode!==undefined) out.sourceMode=choice(data.sourceMode,['photo','gerber'],'source mode');
  if(data.notes!==undefined) {
    need(typeof data.notes==='string' && data.notes.length<=12000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(data.notes),'Notes must be plain text and at most 12,000 characters.');
    out.notes=data.notes;
  }
  optional(data,out,['description'],(v,k)=>text(v,k,true));
  return out;
}

export function parseProject(serialized) {
  let data;
  try { data=JSON.parse(serialized); }
  catch { throw new Error('This file does not contain valid TraceMatrix project JSON.'); }
  return cleanProject(data);
}

async function embedImage(src,name) {
  const response=await fetch(new URL(src,document.baseURI),{mode:'same-origin'});
  if(!response.ok) throw new Error('Could not embed '+name+' in this project.');
  const blob=await response.blob();
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error('Could not embed '+name+' in this project.'));
    reader.readAsDataURL(blob);
  });
}

export async function serializeProject(project,readImage=embedImage) {
  const out=cleanProject(project);
  for (const t of [...out.templates,...(out.rasterLayers??[])]) {
    if(BUNDLED_IMAGE.test(t.src)) t.src=imageSrc(await readImage(t.src,t.name));
  }
  return JSON.stringify(out,null,2)+'\n';
}
