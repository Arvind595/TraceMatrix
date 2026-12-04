import {artworkLayers,copperColors,gerberCopperLayers} from './gerber-layers.js';
import {guessLayer} from './imports.js';
import {boundsOf,objectId} from './import-geometry.js';
import {loadGerberExample} from './gerber-examples.js';
import {loadImage,readBoardImage,traceMask} from './image-tracing.js';
import {blank} from './shared.js';
import {maskBounds,narrowTracks,packMask,rasterSourceId,regions,thresholdMask,unpackMask} from './raster-masks.js';

export const rasterRoles={
  ...Object.fromEntries(Object.entries(copperColors).map(([id,color])=>[id,{name:{top:'Top copper',bottom:'Bottom copper',inner1:'Inner copper 1',inner2:'Inner copper 2'}[id],color,side:id,visible:true}])),
  ...artworkLayers,
  drill:{name:'Plated Drill Image',color:'#C0C0C0',visible:true},
};
export const rasterImageLimit=1600;
const isCopper=id=>Object.hasOwn(copperColors,id);
const imageFiles=[
  'Gerber_TopLayer.jpg','Gerber_BottomLayer.jpg',
  'Gerber_TopSilkscreenLayer.jpg','Gerber_BottomSilkscreenLayer.jpg',
  'Gerber_TopSolderMaskLayer.jpg','Gerber_BottomSolderMaskLayer.jpg',
  'Gerber_BoardOutlineLayer.jpg','Drill_PTH_Through.jpg','Drill_NPTH_Through.jpg',
];
export function guessRasterRole(name){
  if(/npth|non[ _-]?plated/i.test(name))return 'npth';
  if(/drill/i.test(name))return 'drill';
  const copper=name.match(/(?:^|[_. -])(top|bottom|inner1|inner2)layer/i);
  return copper?.[1].toLowerCase()||guessLayer(name)||guessLayer(name.replace(/\.[^.]+$/,'.gbr'));
}

export async function imagePixels(src,width,height){
  const image=await loadImage(src), scale=Math.min(1,rasterImageLimit/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=width??Math.max(1,Math.round(image.naturalWidth*scale));
  canvas.height=height??Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}

function bounds(objects){
  const extents=[Infinity,Infinity,-Infinity,-Infinity];
  for(const obj of objects){
    const [x0,y0,x1,y1]=boundsOf(obj);
    extents[0]=Math.min(extents[0],x0);extents[1]=Math.min(extents[1],y0);
    extents[2]=Math.max(extents[2],x1);extents[3]=Math.max(extents[3],y1);
  }
  return extents;
}

function registration(mask,width,height,[x0,y0,x1,y1]){
  const [left,top,right,bottom]=maskBounds(mask,width);
  if(left>=right||top>=bottom)return null;
  const sx=(x1-x0)/(right-left),sy=(y1-y0)/(bottom-top);
  return {x:x0-left*sx,y:y0-top*sy,width:width*sx,height:height*sy};
}

async function rasterLayer({file,id},width,calibration){
  // readBoardImage embeds and validates the source image format.
  const {src}=await readBoardImage(file);
  const pixels=await imagePixels(src), w=pixels.width,h=pixels.height,threshold=190;
  const mask=thresholdMask(pixels.data,threshold);
  const placement=calibration?.every(Number.isFinite)?registration(mask,w,h,calibration):null;
  return {id,name:file.name,src,pixelWidth:w,pixelHeight:h,mask:packMask(mask),threshold,invert:false,
    visible:rasterRoles[id].visible&&id!=='drill',...(placement??{x:0,y:0,width,height:width*h/w})};
}

export async function importRasterGerbers(entries,{name='Raster Gerber',width=80,calibration={},board}={}){
  if(!entries.length)throw new Error('Assign at least one raster layer.');
  const ids=new Set(entries.map(e=>e.id));
  if(ids.size!==entries.length)throw new Error('Assign one image per layer.');
  if([...ids].some(id=>!Object.hasOwn(rasterRoles,id)))throw new Error('Choose a valid fabrication layer.');
  const layers=await Promise.all(entries.map(entry=>rasterLayer(entry,width,calibration[entry.id])));
  const project=blank(name,ids.has('inner1')||ids.has('inner2')?4:2,board?.width??width,board?.height??Math.max(...layers.map(l=>l.height)));
  return {...project,sourceMode:'photo',layers:gerberCopperLayers(project.layers),rasterLayers:layers};
}

export async function loadRasterGerberDemo(){
  const {project}=await loadGerberExample();
  const calibration=Object.fromEntries(project.artwork.map(layer=>[layer.id,bounds(layer.objects)]));
  for(const id of ['top','bottom','drill']){
    calibration[id]=bounds(project.objects.filter(o=>id==='drill'?o.type==='via':o.layer===id));
  }
  const entries=await Promise.all(imageFiles.map(async name=>{
    const response=await fetch(new URL('../Example Gerber/image gerber files/'+name,import.meta.url));
    if(!response.ok)throw new Error('Could not load '+name);
    return {id:guessRasterRole(name),file:new File([await response.blob()],name,{type:'image/jpeg'})};
  }));
  return importRasterGerbers(entries,{name:'Example Gerber · Images',calibration,board:project});
}

const place=(layer,x,y)=>[layer.x+x*layer.width/layer.pixelWidth,layer.y+y*layer.height/layer.pixelHeight];
const readMask=layer=>unpackMask(layer.mask,layer.pixelWidth*layer.pixelHeight);
const put=(type,layer,properties)=>({id:objectId(),type,layer,sourceTemplateId:rasterSourceId,...properties});
const maskPNG=new WeakMap();

export function rasterMaskURL(layer){
  if(maskPNG.has(layer))return maskPNG.get(layer);
  const canvas=document.createElement('canvas');
  canvas.width=layer.pixelWidth;canvas.height=layer.pixelHeight;
  const ctx=canvas.getContext('2d'), image=ctx.createImageData(canvas.width,canvas.height);
  const hex=rasterRoles[layer.id].color, channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const mask=readMask(layer);
  for(let i=0;i<mask.length;i++)if(mask[i]){
    image.data.set(channels,i*4);
    image.data[i*4+3]=255;
  }
  ctx.putImageData(image,0,0);
  const url=canvas.toDataURL('image/png');
  maskPNG.set(layer,url);
  return url;
}

function supportedAt(copper,x,y,radius){
  const {layer,mask}=copper,{pixelWidth:width,pixelHeight:height}=layer;
  let hits=0;
  for(let i=0;i<16;i++){
    const angle=i*Math.PI/8;
    const px=Math.floor((x+radius*Math.cos(angle)-layer.x)*width/layer.width);
    const py=Math.floor((y+radius*Math.sin(angle)-layer.y)*height/layer.height);
    if(px>=0&&py>=0&&px<width&&py<height&&mask[py*width+px])hits++;
  }
  return hits/16;
}

export function analyzeRasterGerbers(layers,{minPixels=6}={}){
  const byRole=new Map(layers.map(layer=>[layer.id,layer]));
  const objects=[],holes=[],warnings=[],copper=[];
  for(const layer of layers.filter(l=>isCopper(l.id))){
    const {pixelWidth:w,pixelHeight:h}=layer,mask=readMask(layer);
    const result=traceMask(mask,w,h,{...layer,layer:layer.id},{minPixels});
    objects.push(...result.objects.map(o=>({...o,sourceTemplateId:rasterSourceId})));
    warnings.push(...result.warnings.map(message=>rasterRoles[layer.id].name+': '+message));
    copper.push({layer,mask});
    const {tracks,distance,stride}=narrowTracks(mask,w,h);
    const pixel=Math.min(layer.width/w,layer.height/h);
    for(const track of tracks){
      const points=[place(layer,...track.a),place(layer,...track.b)];
      objects.push(put('track',layer.id,{points,width:2*track.radius*pixel}));
    }
    const openings=byRole.get(layer.id+'-mask');
    const features=openings??layer;
    for(const blob of regions(readMask(features),features.pixelWidth,minPixels)){
      if(Math.max(blob.w,blob.h)>4*Math.min(blob.w,blob.h)||blob.area<.52*blob.w*blob.h)continue;
      const [x,y]=place(features,blob.x,blob.y);
      const px=Math.floor((x-layer.x)*w/layer.width),py=Math.floor((y-layer.y)*h/layer.height);
      if(px<0||py<0||px>=w||py>=h)continue;
      const clearance=distance[(py+1)*stride+px+1];
      const radius=Math.min(blob.w*features.width/features.pixelWidth,blob.h*features.height/features.pixelHeight)*.42;
      const safe=Math.min(radius,(clearance-.8)*pixel);
      if(safe>pixel)objects.push(put('pad',layer.id,{x,y,w:safe*2,h:safe*2,shape:'circle'}));
    }
  }
  if(!copper.length)warnings.push('Add at least one copper image to analyze traces.');
  let skipped=0;
  for(const id of ['npth','drill']){
    const layer=byRole.get(id);
    if(!layer)continue;
    const pixel=Math.min(layer.width/layer.pixelWidth,layer.height/layer.pixelHeight);
    for(const blob of regions(readMask(layer),layer.pixelWidth,minPixels)){
      if(Math.max(blob.w,blob.h)>Math.min(blob.w,blob.h)*1.7||blob.area<.48*blob.w*blob.h){skipped++;continue;}
      const [x,y]=place(layer,blob.x,blob.y);
      const diameter=2*Math.sqrt(blob.area*layer.width*layer.height/(layer.pixelWidth*layer.pixelHeight*Math.PI));
      if(id==='npth')holes.push({x,y,diameter,sourceTemplateId:rasterSourceId});
      else{
        // Two annuli are required to infer a through connection from a drill image.
        const contacts=copper.filter(entry=>supportedAt(entry,x,y,diameter/2+pixel*.55)>=.70);
        if(contacts.length>=2)objects.push(put('via','all',{x,y,drill:diameter,diameter:diameter+pixel*1.1}));
        else {holes.push({x,y,diameter,sourceTemplateId:rasterSourceId});skipped++;}
      }
    }
  }
  if(skipped)warnings.push(`${skipped} drill features did not qualify as round through vias. Round hits without matching copper appear as holes for review.`);
  if(!byRole.has('drill'))warnings.push('Supply a plated drill image to infer through vias.');
  return {objects,holes,warnings};
}

export function rasterFabrication(project){
  return [...(project.artwork??[]),...(project.rasterLayers??[]).filter(layer=>!isCopper(layer.id))];
}
