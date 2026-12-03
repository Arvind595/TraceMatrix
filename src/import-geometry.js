// Gerber polygon operations use [polygon][contour][point]. Each polygon is one copper island.
import clip from './vendor/polygon-clipping.js';

export const LAYERS = ['top', 'inner1', 'inner2', 'bottom'];
let sequence = 0;
export function objectId() {
  return globalThis.crypto?.randomUUID?.() ?? `imp-${Date.now().toString(36)}-${++sequence}`;
}
export function positive(value, label) {
  if (!(value > 0 && Number.isFinite(value))) throw new Error(`Invalid ${label}.`);
  return value;
}
const TAU = 2 * Math.PI;
export function arcCount(radius, angle) {
  // Limit chord error to 0.005 mm. A minimum angular resolution also preserves small flashes.
  return Math.max(1, Math.ceil(Math.abs(angle) / Math.min(Math.PI / 16, 2 * Math.acos(Math.max(-1, 1 - 0.005 / radius)))));
}
export function regular(x, y, r, n, rotation = 0) {
  return Array.from({length:n}, (_, i) => {
    const a = rotation * Math.PI / 180 + i * TAU / n;
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
}
export function disk(x, y, r) {
  return regular(x, y, r, Math.ceil(arcCount(r, TAU) / 4) * 4);
}
export function rect(x, y, w, h) {
  return [[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]];
}
export function hull(points) {
  const ordered = points.slice().sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  function half(order) {
    const out = [];
    for (const pt of order) {
      while (out.length >= 2) {
        const a=out.at(-2), b=out.at(-1);
        if ((b[0]-a[0])*(pt[1]-a[1]) - (b[1]-a[1])*(pt[0]-a[0]) > 0) break;
        out.pop();
      }
      out.push(pt);
    }
    out.pop();
    return out;
  }
  return [...half(ordered), ...half(ordered.reverse())];
}
export function capsule(a, b, r) {
  const circle = disk(0, 0, r);
  return hull([a,b].flatMap(([x,y]) => circle.map(([dx,dy]) => [x+dx,y+dy])));
}
export function padContour(shape, x, y, w, h) {
  if (shape === 'rect') return rect(x,y,w,h);
  if (shape === 'circle' || w === h) return disk(x,y,w/2);
  const r=Math.min(w,h)/2, dx=w/2-r, dy=h/2-r;
  return capsule([x-dx,y-dy],[x+dx,y+dy],r);
}
export function unionAll(parts) {
  if (!parts.length) return [];
  // Bound the number of arguments and sweep events in each intermediate union.
  let groups=parts;
  while (groups.length > 1) {
    const next=[];
    for (let i=0;i<groups.length;i+=64) next.push(clip.union(...groups.slice(i,i+64)));
    groups=next;
  }
  return groups[0];
}
export function objectPolygons(o) {
  if (o.type==='pour') return [o.contours];
  if (o.type==='pad') return [[padContour(o.shape,o.x,o.y,o.w,o.h)]];
  if (o.type==='track') return unionAll(o.points.slice(1).map((b,i) => [[capsule(o.points[i],b,o.width/2)]]));
  throw new Error(`Unsupported copper type ${o.type}.`);
}
export function pourObjects(polygons, layer) {
  return polygons.map(contours => ({
    id:objectId(), type:'pour', layer,
    contours:contours.map(ring => {
      const a=ring[0], b=ring.at(-1);
      return a[0] === b[0] && a[1] === b[1] ? ring.slice(0,-1) : ring;
    })
  }));
}
export function transformPoly(polys, transform) {
  return polys.map(p => p.map(r => r.map(transform)));
}
export function rotatePoint([x,y], degrees) {
  const angle=degrees*Math.PI/180;
  return [x*Math.cos(angle)-y*Math.sin(angle), x*Math.sin(angle)+y*Math.cos(angle)];
}

export function boundsOf(o) {
  if (o.type==='pad' || o.type==='via') {
    const w=(o.w ?? o.diameter)/2, h=(o.h ?? o.diameter)/2;
    return [o.x-w,o.y-h,o.x+w,o.y+h];
  }
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
  for (const ring of o.type==='track' ? [o.points] : o.contours) {
    for (const [x,y] of ring) { a=Math.min(a,x); b=Math.min(b,y); c=Math.max(c,x); d=Math.max(d,y); }
  }
  const r=(o.width ?? 0)/2;
  return [a-r,b-r,c+r,d+r];
}

// Source polygons may contain nested clearances or more than one disconnected island.
export function subtractCopper(object, boundary) {
  const source=object.type==='pour'
    ? object.contours.reduce((shape,ring)=>clip.xor(shape,[ring]),[])
    : objectPolygons(object);
  if (!clip.intersection(source,[boundary]).length) return null;
  const pieces=pourObjects(clip.difference(source,[boundary]),object.layer);
  return pieces.map((piece,i)=>({
    ...piece,id:i===0?object.id:piece.id,
    ...(object.netName?{netName:object.netName}:{}),
    ...(object.sourceTemplateId?{sourceTemplateId:object.sourceTemplateId}:{})
  }));
}
