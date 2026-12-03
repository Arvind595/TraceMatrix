import clip from './vendor/polygon-clipping.js';
import {objectId, positive, arcCount, disk, regular, hull, padContour, objectPolygons, pourObjects,
  unionAll, transformPoly, rotatePoint, boundsOf} from './import-geometry.js';
import {macroAperture} from './gerber-macros.js';

const TAU=Math.PI*2;
function flattenArc(from,to,i,j,clockwise,singleQuadrant) {
  const radius=positive(Math.hypot(i,j),'Gerber arc radius');
  const centerOptions=singleQuadrant
    ? [1,-1].flatMap(sx=>[1,-1].map(sy=>[from[0]+Math.abs(i)*sx,from[1]+Math.abs(j)*sy]))
    : [[from[0]+i,from[1]+j]];
  let best;
  for (const [cx,cy] of centerOptions) {
    const start=Math.atan2(from[1]-cy,from[0]-cx), end=Math.atan2(to[1]-cy,to[0]-cx);
    let delta=clockwise ? -((start-end+TAU)%TAU) : (end-start+TAU)%TAU;
    if (!singleQuadrant && Math.abs(delta)<1e-12) delta=clockwise ? -TAU : TAU;
    if (singleQuadrant && Math.abs(delta)>Math.PI/2+0.001) continue;
    const error=Math.abs(Math.hypot(to[0]-cx,to[1]-cy)-radius);
    if (!best || error<best.error) best={cx,cy,start,delta,error};
  }
  if (!best || best.error>Math.max(0.02,radius*0.005)) throw new Error('Arc endpoint does not match its radius.');
  const {cx,cy,start,delta}=best, n=arcCount(radius,delta);
  const points=Array.from({length:n},(_,k)=>{
    const angle=start+delta*(k+1)/n;
    return [cx+radius*Math.cos(angle),cy+radius*Math.sin(angle)];
  });
  points[n-1]=to;
  return points;
}

function standardAperture(name, params, unit) {
  const size=positive(params[0]*unit,'aperture diameter');
  let w=size,h=size,shape,geometry, hole;
  if (name==='C') {
    shape='circle'; hole=params[1];
  } else if (name==='R' || name==='O') {
    shape=name==='R'?'rect':'obround'; h=positive(params[1]*unit,'aperture height'); hole=params[2];
  } else if (name==='P') {
    const n=params[1];
    if (!Number.isInteger(n)||n<3||n>64) throw new Error('Invalid polygon aperture vertex count.');
    geometry=[[regular(0,0,size/2,n,params[2] ?? 0)]]; hole=params[3];
  } else throw new Error(`Unknown aperture ${name}.`);
  geometry ??= [[padContour(shape,0,0,w,h)]];
  if (hole) {
    geometry=clip.difference(geometry,[disk(0,0,positive(hole*unit,'aperture hole')/2)]);
    shape=undefined;
  }
  return {shape,w,h,geometry,convex:!hole};
}

function clearsApplied(objects, clears, layer) {
  if (!clears.length || !objects.length) return objects;
  const tiles=new Map(), global=[], size=10;
  function eachTile(bounds, cb) {
    const [ax,ay,bx,by]=bounds.map(n=>Math.floor(n/size));
    if ((bx-ax+1)*(by-ay+1)>10000) return false;
    for (let x=ax;x<=bx;x++) for (let y=ay;y<=by;y++) cb(x+','+y);
    return true;
  }
  const index=clears.map(o=>({bounds:boundsOf(o), polys:objectPolygons(o)}));
  for (const item of index) {
    if (!eachTile(item.bounds,k=>{
      if (!tiles.has(k)) tiles.set(k,[]);
      tiles.get(k).push(item);
    })) global.push(item);
  }
  const output=[];
  for (const o of objects) {
    const b=boundsOf(o), nearby=new Set(global);
    const tiled=eachTile(b,k=>{ for (const item of tiles.get(k) ?? []) nearby.add(item); });
    const matches=[];
    for (const {bounds:a,polys} of tiled ? nearby : index) {
      if (a[0]<b[2] && a[2]>b[0] && a[1]<b[3] && a[3]>b[1]) matches.push(polys);
    }
    if (!matches.length) { output.push(o); continue; }
    for (const p of pourObjects(clip.difference(objectPolygons(o),unionAll(matches)),layer)) {
      if (o.netName) p.netName=o.netName;
      output.push(p);
    }
  }
  return output;
}

export function parseGerber(text,layer) {
  const apertures=new Map(), macros=new Map();
  let position=[0,0], selected, unit, fmt, suppress='L', relative=false, curve=1, single=false;
  let mode=2, dark=true, objects=[], clears=[], region=null, netName='', scale=1, rotation=0, mirror='N';
  function emit(items) {
    for (const o of items) {
      if (netName && dark) o.netName=netName;
      (dark ? objects : clears).push(o);
    }
  }
  function readCoord(raw,axis) {
    if (raw==null) return undefined;
    if (!unit) throw new Error('Gerber units are missing (MOMM or MOIN).');
    if (raw.includes('.')) return Number(raw)*unit;
    if (!fmt) throw new Error('Gerber fixed-point coordinate format (FS) is missing.');
    const [integers,frac]=fmt[axis], sign=raw.startsWith('-')?-1:1, digits=raw.replace(/^[+-]/,'');
    if (digits.length>integers+frac) throw new Error('Coordinate exceeds the declared Gerber format.');
    const padded=suppress==='T' ? digits.padEnd(integers+frac,'0') : digits;
    return sign*Number(padded)*unit/(10**frac);
  }
  function aperture() {
    const a=apertures.get(selected);
    if (!a) throw new Error(`Undefined aperture D${selected ?? '?'}.`);
    if (scale===1 && !rotation && mirror==='N') return a;
    const geometry=transformPoly(a.geometry,([x,y])=>rotatePoint(
      [x*scale*(mirror.includes('X')?-1:1),y*scale*(mirror.includes('Y')?-1:1)],rotation));
    if (a.shape==='circle') return {...a,geometry,w:a.w*scale,h:a.h*scale};
    return {...a,geometry,shape:undefined};
  }
  function flash(p) {
    const a=aperture();
    if (a.shape) emit([{id:objectId(),type:'pad',layer,x:p[0],y:p[1],w:a.w,h:a.h,shape:a.shape}]);
    else emit(pourObjects(transformPoly(a.geometry,([x,y])=>[x+p[0],y+p[1]]),layer));
  }
  function stroke(points) {
    const a=aperture();
    if (a.shape==='circle') {
      emit([{id:objectId(),type:'track',layer,points,width:a.w}]);
    } else {
      if (!a.convex) throw new Error('Drawing with a holed or macro aperture is unsupported.');
      const contour=a.geometry[0][0];
      const strips=points.slice(1).map((b,i)=>[[hull([points[i],b].flatMap(
        ([dx,dy])=>contour.map(([x,y])=>[x+dx,y+dy]))) ]]);
      emit(pourObjects(unionAll(strips),layer));
    }
  }
  function endRegion() {
    if (!region) throw new Error('Unexpected end of region.');
    // An even-odd fill retains nested holes, cut-ins and separate islands.
    let polys=[];
    for (const ring of region.filter(r=>r.length>=3)) polys=clip.xor(polys,[ring]);
    emit(pourObjects(polys,layer)); region=null;
  }
  function extended(block) {
    const entries=block.slice(1,-1).trim().split('*').map(s=>s.trim()).filter(Boolean);
    if (entries[0]?.startsWith('AM')) { macros.set(entries[0].slice(2),entries.slice(1)); return; }
    for (let cmd of entries) {
      const m=cmd.match(/^FS([LT]?)([AI])X(\d)(\d)Y(\d)(\d)$/);
      if (m) { suppress=m[1]||'L'; relative=m[2]==='I'; fmt=[[+m[3],+m[4]],[+m[5],+m[6]]]; continue; }
      if (/^MO(MM|IN)$/.test(cmd)) { unit=cmd==='MOMM'?1:25.4; continue; }
      const ad=cmd.match(/^ADD(\d+)([^,]+)(?:,(.*))?$/);
      if (ad) {
        if (!unit) throw new Error('Declare units before defining apertures.');
        const values=ad[3] ? ad[3].split('X').map(Number) : [];
        if (values.some(v=>!Number.isFinite(v))) throw new Error('Invalid aperture parameters.');
        if (macros.has(ad[2])) apertures.set(+ad[1],{geometry:macroAperture(macros.get(ad[2]),values,unit),convex:false});
        else apertures.set(+ad[1],standardAperture(ad[2],values,unit));
        continue;
      }
      if (/^LP[DC]$/.test(cmd)) {
        if (!dark && cmd==='LPD') { objects=clearsApplied(objects,clears,layer); clears=[]; }
        dark=cmd==='LPD'; continue;
      }
      if (/^LM(N|X|Y|XY)$/.test(cmd)) { mirror=cmd.slice(2); continue; }
      if (/^LR[+-]?[.\d]+$/.test(cmd)) { rotation=Number(cmd.slice(2)); continue; }
      if (/^LS[.\d]+$/.test(cmd)) { scale=positive(Number(cmd.slice(2)),'aperture scale'); continue; }
      if (cmd.startsWith('TO.N,')) { netName=cmd.slice(5); continue; }
      if (/^TD(?:\.N)?$/.test(cmd)) { netName=''; continue; }
      if (/^TF\.FileFunction,(?!Copper,)/i.test(cmd)) throw new Error('This file identifies itself as a non-copper layer.');
      if (/^TF\.FilePolarity,Negative/i.test(cmd)) throw new Error('Negative film needs conversion to positive copper polygons.');
      if (/^(TF|TA|TO|TD|LN|IN)/.test(cmd) || cmd==='IPPOS' || cmd==='SR' || /^SRX1Y1I0(?:\.0*)?J0(?:\.0*)?$/.test(cmd)) continue;
      throw new Error(`Unsupported Gerber instruction %${cmd.slice(0,48)}%. Export flattened positive copper Gerbers.`);
    }
  }
  const source=text.replace(/^\uFEFF/,'').trim();
  if (!source.includes('*')) throw new Error('This file does not contain Gerber commands.');
  for (const token of source.match(/%[^%]*%|[^%*]+\*/g) ?? []) {
    const block=token.trim();
    if (block.startsWith('%')) { extended(block); continue; }
    let cmd=block.slice(0,-1).trim();
    const legacyAttribute=cmd.match(/^G0?4\s+#@!\s*(T[AFOD].*)$/i);
    if (legacyAttribute) { extended('%'+legacyAttribute[1]+'*%'); continue; }
    if (/^G0?4(?:\s|#|$)/i.test(cmd) || /^G04/i.test(cmd) || /^M0?[012]$/.test(cmd)) continue;
    cmd=cmd.replace(/\s+/g,'').toUpperCase();
    if (!cmd) continue;
    cmd=cmd.replace(/G(\d+)/g,(_,n)=>{
      const g=Number(n);
      if (g>=1 && g<=3) curve=g;
      else if (g===36) { if (region) throw new Error('Nested Gerber region.'); region=[]; }
      else if (g===37) endRegion();
      else if (g===74 || g===75) single=g===74;
      else if (g===70 || g===71) unit=g===70?25.4:1;
      else if (g===90 || g===91) relative=g===91;
      else if (g!==54 && g!==55) throw new Error(`Unsupported Gerber G${n} instruction.`);
      return '';
    });
    if (!cmd) continue;
    const fields=new Map();
    for (const m of cmd.matchAll(/([XYIJD])([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g)) fields.set(m[1],m[2]);
    if (cmd.replace(/([XYIJD])([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g,'')) throw new Error(`Unknown Gerber command ${cmd.slice(0,40)}.`);
    const d=fields.has('D')?Number(fields.get('D')):mode;
    if (d>=10) { selected=d; continue; }
    if (![1,2,3].includes(d)) throw new Error(`Unsupported operation D${d}.`);
    mode=d;
    const coords=['X','Y'].map((axis,k)=>readCoord(fields.get(axis),k));
    const end=coords.map((n,k)=>n===undefined ? position[k] : n+(relative?position[k]:0));
    if (d===3) {
      if (region) throw new Error('Flash inside a region.');
      flash(end);
    } else if (d===2) {
      if (region) region.push([end]);
    } else {
      const arc=curve===1 ? [end] : flattenArc(position,end,readCoord(fields.get('I'),0)??0,
        readCoord(fields.get('J'),1)??0,curve===2,single);
      if (region) {
        if (!region.length) region.push([position]);
        region.at(-1).push(...arc);
      } else stroke([position,...arc]);
    }
    position=end;
  }
  if (region) throw new Error('Gerber region has no closing G37 command.');
  return clearsApplied(objects,clears,layer);
}
