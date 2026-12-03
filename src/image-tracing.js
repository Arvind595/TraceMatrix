import {objectId,positive,objectPolygons,pourObjects,transformPoly} from './import-geometry.js';

function loadImage(src) {
  return new Promise((resolve,reject)=>{
    const url=new URL(src,document.baseURI);
    if (!/^data:image\/(?:png|jpeg|webp|svg\+xml)[;,]/i.test(url.href)
      && url.origin!==location.origin) {
      reject(new Error('Choose a local image or a bundled example.')); return;
    }
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error('The board image could not be decoded.'));
    image.src=url.href;
  });
}
export async function readBoardImage(file,{layer='top',width=80,x=0,y=0,mirrorX=false}={}) {
  if (!['top','bottom'].includes(layer)) throw new Error('Board images can be assigned to the top or bottom layer.');
  const ext=file.name?.split('.').pop().toLowerCase();
  const mime=file.type || ({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[ext];
  if (!['image/png','image/jpeg','image/webp'].includes(mime)) throw new Error('Choose a PNG, JPEG or WebP board image.');
  positive(width,'physical image width');
  const src=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result); reader.onerror=()=>reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file.slice(0,file.size,mime));
  });
  const image=await loadImage(src);
  return {id:objectId(),kind:'image',name:file.name,layer,src,x,y,width,height:width*image.naturalHeight/image.naturalWidth,mirrorX,opacity:0.7};
}

function simplifyGridRing(ring) {
  return ring.filter((p,i)=>{
    const a=ring[(i+ring.length-1)%ring.length], b=ring[(i+1)%ring.length];
    return (p[0]-a[0])*(b[1]-p[1])!==(p[1]-a[1])*(b[0]-p[0]);
  });
}

// Four-connected foreground pixels become separate islands. Directed boundary edges keep the
// occupied pixel on the right, so a ring around a clearance has the opposite winding.
export function traceMask(mask,w,h,template,{minPixels=6}={}) {
  const total=w*h, stride=w+1;
  if (mask.length!==total || !Number.isInteger(w) || !Number.isInteger(h) || w<=0 || h<=0) throw new Error('Invalid image mask dimensions.');
  const filled=new Uint8Array(mask), queue=new Int32Array(total), edges=new Uint8Array(stride*(h+1));
  const steps=[1,stride,-1,-stride], objects=[];
  let totalVertices=0, ignored=0;
  const scaleX=positive(template.width,'image width')/w, scaleY=positive(template.height,'image height')/h;
  const angle=(template.rotation??0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const cx=template.width/2,cy=template.height/2;
  const mapPoint=([x,y])=>{
    const dx=(template.mirrorX?w-x:x)*scaleX-cx,dy=y*scaleY-cy;
    return [(template.x??0)+cx+dx*cos-dy*sin,(template.y??0)+cy+dx*sin+dy*cos];
  };
  for (let seed=0;seed<total;seed++) {
    if (filled[seed]!==1) continue;
    let size=1;
    queue[0]=seed; filled[seed]=2;
    function visit(pixel) {
      if (filled[pixel]===1) { filled[pixel]=2; queue[size++]=pixel; }
    }
    for (let j=0;j<size;j++) {
      const p=queue[j], x=p%w;
      if (x>0) visit(p-1);
      if (x+1<w) visit(p+1);
      if (p>=w) visit(p-w);
      if (p+w<total) visit(p+w);
    }
    if (size<minPixels) { ignored++; continue; }
    const starts=[];
    function edge(v,d) {
      if (!edges[v]) starts.push(v);
      edges[v]|=1<<d;
    }
    for (let j=0;j<size;j++) {
      const p=queue[j], x=p%w, y=Math.floor(p/w), v=y*stride+x;
      if (y===0 || !filled[p-w]) edge(v,0);
      if (x+1===w || !filled[p+1]) edge(v+1,1);
      if (y+1===h || !filled[p+w]) edge(v+stride+1,2);
      if (x===0 || !filled[p-1]) edge(v+stride,3);
    }
    const contours=[];
    for (const start of starts) {
      while (edges[start]) {
        let v=start,d=0;
        while (!(edges[v]&(1<<d))) d++;
        const ring=[];
        do {
          ring.push([v%stride,Math.floor(v/stride)]);
          edges[v]&=~(1<<d); v+=steps[d];
          if (v===start) break;
          const right=(d+1)%4, straight=d, left=(d+3)%4;
          if (edges[v]&(1<<right)) d=right;
          else if (edges[v]&(1<<straight)) d=straight;
          else if (edges[v]&(1<<left)) d=left;
          else throw new Error('Open image contour.');
        } while (true);
        const simplified=simplifyGridRing(ring);
        totalVertices+=simplified.length;
        if (totalVertices>350000 || objects.length>=5000) throw new Error('Too many separate copper edges. Adjust the threshold or crop the image.');
        if (simplified.length>=3) contours.push(simplified.map(mapPoint));
      }
    }
    if (contours.length) objects.push({type:'pour',id:objectId(),layer:template.layer,contours});
  }
  return {objects,warnings:ignored ? [`Ignored ${ignored} ${ignored===1?"island":"islands"} smaller than ${minPixels} pixels.`] : []};
}

export async function estimateImage(template,{threshold=128,invert=false,minPixels=6}={}) {
  if (template.kind==='gerber' && Array.isArray(template.sourceObjects)) {
    const sx=template.width/(template.sourceWidth ?? template.width);
    const sy=template.height/(template.sourceHeight ?? template.height);
    const map=([x,y])=>[(template.x ?? 0)+(template.mirrorX?template.width-x*sx:x*sx),(template.y ?? 0)+y*sy];
    const objects=[];
    for (const original of template.sourceObjects) {
      const o={...original,id:objectId(),layer:template.layer};
      if (sx!==sy && o.type!=='pour') {
        for (const p of pourObjects(transformPoly(objectPolygons(o),map),template.layer)) {
          if (o.netName) p.netName=o.netName;
          objects.push(p);
        }
        continue;
      }
      if (o.type==='pour') o.contours=o.contours.map(r=>r.map(map));
      if (o.type==='track') { o.points=o.points.map(map); o.width*=sx; }
      if (o.type==='pad') { [o.x,o.y]=map([o.x,o.y]); o.w*=sx; o.h*=sy; }
      objects.push(o);
    }
    return {objects,warnings:[]};
  }
  if (!Number.isFinite(threshold) || threshold<0 || threshold>255) throw new Error('Brightness threshold must be between 0 and 255.');
  const image=await loadImage(template.src), scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
  const w=Math.max(1,Math.round(image.naturalWidth*scale)), h=Math.max(1,Math.round(image.naturalHeight*scale));
  const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if (!context) throw new Error('Image processing requires a browser with Canvas support.');
  context.drawImage(image,0,0,w,h);
  const rgba=context.getImageData(0,0,w,h).data, mask=new Uint8Array(w*h);
  for (let i=0;i<mask.length;i++) {
    const j=i*4, value=0.2126*rgba[j]+0.7152*rgba[j+1]+0.0722*rgba[j+2];
    mask[i]=rgba[j+3]>=128 && (invert ? value>=threshold : value<=threshold) ? 1 : 0;
  }
  const result=traceMask(mask,w,h,template,{minPixels});
  if (scale<1) result.warnings.push(`Estimated on a ${w} × ${h} pixel working image.`);
  return result;
}
