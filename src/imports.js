import {parseGerber} from './gerber.js';
import {parseDrill,nonThroughFilename} from './excellon.js';
import {LAYERS,objectId,boundsOf} from './import-geometry.js';
export {readBoardImage,estimateImage} from './image-tracing.js';

export function guessLayer(filename) {
  const name=filename.toLowerCase().split(/[\\/]/).at(-1);
  if (nonThroughFilename(name) || /(?:solder|mask|paste|silk|legend|edge[._-]?cuts|profile|outline|fab\.)/.test(name)) return null;
  if (/\.(drl|xln|exc|drill)$/.test(name) || /(?:^|[_ .-])(?:pth|drill)(?:[_ .-]|$)/.test(name)) return 'drill';
  if (/(?:^|[ _.-])(?:f[._-]cu|top|front|l1)(?:[ _.-]|$)/.test(name)) return 'top';
  if (/(?:^|[ _.-])(?:b[._-]cu|bot(?:tom)?|back)(?:[ _.-]|$)/.test(name)) return 'bottom';
  if (/(?:^|[ _.-])(?:in(?:ner)?[ ._-]?1|l2)(?:[ _.-]|$)/.test(name)) return 'inner1';
  if (/(?:^|[ _.-])(?:in(?:ner)?[ ._-]?2|l3)(?:[ _.-]|$)/.test(name)) return 'inner2';
  if (/\.gtl$/.test(name)) return 'top';
  if (/\.gbl$/.test(name)) return 'bottom';
  if (/\.g(?:1|l2)$/.test(name)) return 'inner1';
  if (/\.g(?:2|l3)$/.test(name)) return 'inner2';
  return null;
}
function normalizeGeometry(o,map) {
  if (o.type==='pour') return {...o,contours:o.contours.map(r=>r.map(map))};
  if (o.type==='track') return {...o,points:o.points.map(map)};
  const [x,y]=map([o.x,o.y]); return {...o,x,y};
}
export async function importGerbers(files,{padding=2,layerCount:requestedLayers}={}) {
  const layers=new Set(), all=[], warnings=[];
  if (!Number.isFinite(padding)||padding<0) throw new Error('Invalid board margin.');
  for (const {layer} of files) {
    if (layer==='drill') continue;
    if (!LAYERS.includes(layer)) throw new Error('Assign each copper file to a physical layer.');
    if (layers.has(layer)) throw new Error(`Assign a single copper artwork file to the ${layer} layer.`);
    layers.add(layer);
  }
  const hasInner=layers.has('inner1') || layers.has('inner2');
  const layerCount=requestedLayers ?? (hasInner?4:2);
  if (![2,4].includes(layerCount) || (layerCount===2 && hasInner)) {
    throw new Error('Choose the four-layer stack when importing inner copper.');
  }
  for (const item of files) {
    const name=item.name ?? item.file?.name ?? item.layer;
    try {
      const text=typeof item.text==='string' ? item.text : await item.file.text();
      if (item.layer==='drill') {
        const parsed=parseDrill(text,name,layerCount);
        for (const o of parsed.objects) all.push(o);
        warnings.push(...parsed.warnings.map(w=>name+': '+w));
      } else {
        const shapes=parseGerber(text,item.layer);
        if (!shapes.length) warnings.push(`${name} contains no positive copper.`);
        for (const o of shapes) all.push(o);
      }
    } catch (e) { throw new Error(name+': '+(e instanceof Error?e.message:String(e))); }
  }
  if (!all.length) throw new Error('No copper or plated through-holes were found in the selected files.');
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for (const o of all) {
    const [x0,y0,x1,y1]=boundsOf(o);
    minX=Math.min(minX,x0); minY=Math.min(minY,y0); maxX=Math.max(maxX,x1); maxY=Math.max(maxY,y1);
  }
  if (![minX,minY,maxX,maxY].every(Number.isFinite)) throw new Error('The files contain invalid coordinates.');
  const map=([x,y])=>[x-minX+padding,maxY-y+padding];
  return {objects:all.map(o=>normalizeGeometry(o,map)),width:maxX-minX+2*padding,height:maxY-minY+2*padding,warnings,layerCount};
}
export function gerberTemplate(objects,layer,width,height) {
  if (!LAYERS.includes(layer)) throw new Error('Invalid Gerber layer.');
  const sourceObjects=objects.filter(o=>o.layer===layer && ['pad','pour','track'].includes(o.type)).map(o=>structuredClone(o));
  const n=value=>{
    if (!Number.isFinite(value)) throw new Error('Invalid template coordinate.');
    return Number(value.toFixed(6));
  };
  const xy=([x,y])=>n(x)+' '+n(y);
  const paths=sourceObjects.map(o=>{
    if (o.type==='track') return `<polyline points="${o.points.map(xy).join(' ')}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${n(o.width)}"/>`;
    if (o.type==='pad') {
      const rx=o.shape==='rect'?0:Math.min(o.w,o.h)/2;
      return `<rect x="${n(o.x-o.w/2)}" y="${n(o.y-o.h/2)}" width="${n(o.w)}" height="${n(o.h)}" rx="${n(rx)}"/>`;
    }
    const path=o.contours.map(r=>'M'+r.map(xy).join('L')+'Z').join(' ');
    return `<path d="${path}" fill-rule="evenodd"/>`;
  });
  const color={top:'#cf9f55',inner1:'#b99bdc',inner2:'#86a1e1',bottom:'#78bdac'}[layer];
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}" color="${color}" fill="${color}">${paths.join('')}</svg>`;
  return {id:objectId(),kind:'gerber',layer,name:layer+' copper artwork',src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),
    x:0,y:0,width,height,mirrorX:false,opacity:0.7,sourceWidth:width,sourceHeight:height,sourceObjects};
}
