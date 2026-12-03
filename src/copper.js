// Dimensions are millimetres. Contacts include boundaries, with only a numeric
// epsilon for roundoff. There is deliberately no gap-snapping tolerance here.
const EPS = 1e-8;
const pointOK = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function pointDistance(p, [a, b]) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / length2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function edgeDistance(first, second) {
  const [a, b] = first, [c, d] = second;
  if (cross(a,b,c) * cross(a,b,d) < 0 && cross(c,d,a) * cross(c,d,b) < 0) return 0;
  return Math.min(pointDistance(a,second), pointDistance(b,second), pointDistance(c,first), pointDistance(d,first));
}

function inLoop(p, loop) {
  let inside = false;
  for (let i=0, j=loop.length-1; i<loop.length; j=i++) {
    const a = loop[i], b = loop[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0]-a[0]) * (p[1]-a[1]) / (b[1]-a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function bounds(points, r=0) {
  let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
  for (const [x,y] of points) {
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
  }
  return {left:left-r, top:top-r, right:right+r, bottom:bottom+r};
}
function pathEdges(points, close) {
  const edges = points.slice(1).map((p,i) => [points[i],p]);
  if (close || !edges.length) edges.push([points.at(-1),points[0]]);
  return edges;
}
function polygon(contours) {
  const points = contours.flat();
  return {contours, points, edges:contours.flatMap(c => pathEdges(c,true)), radius:0, box:bounds(points)};
}
function stroke(points,radius) {
  return {points, edges:pathEdges(points,false), radius, box:bounds(points,radius)};
}

// Each even-depth loop has its own copper island. An island inside a clearance
// remains electrically separate from its surrounding plane.
function islands(contours) {
  const rings = (contours || []).filter(c => c.length>=3 && c.every(pointOK)).map(points => {
    let area=0;
    for (const [a,b] of pathEdges(points,true)) area += a[0]*b[1] - a[1]*b[0];
    return {points, area:Math.abs(area), depth:0, parent:null};
  }).filter(r => r.area>EPS*EPS).sort((a,b) => b.area-a.area);
  for (let i=1; i<rings.length; ++i) {
    const ring=rings[i];
    for (let j=i-1; j>=0; --j) {
      if (inLoop(ring.points[0],rings[j].points)) {
        ring.parent=rings[j]; ring.depth=ring.parent.depth+1; break;
      }
    }
  }
  return rings.filter(r=>r.depth%2===0).map(outer=>polygon([outer.points,...rings.filter(r=>r.parent===outer).map(r=>r.points)]));
}

function padShape(o) {
  const {x,y}=o, w=o.w ?? o.diameter, h=o.h ?? o.diameter;
  if (!pointOK([x,y]) || !(w>0 && h>0)) return null;
  if (o.shape === 'rect') return polygon([[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]]]);
  const radius=Math.min(w,h)/2, dx=w/2-radius, dy=h/2-radius;
  const shape=stroke([[x-dx,y-dy],[x+dx,y+dy]],radius);
  return shape;
}

function inside(p,shape) {
  return shape.contours && shape.contours.reduce((fill,ring)=>fill!==inLoop(p,ring),false);
}

function enoughOutsideDrill(shape, hole) {
  if (!hole) return true;
  return shape.points.some(p => distance(p,hole.center) + shape.radius >= hole.r-EPS);
}
function contacts(a,b) {
  if (!enoughOutsideDrill(a,b.hole) || !enoughOutsideDrill(b,a.hole)) return false;
  if (inside(a.points[0],b) || inside(b.points[0],a)) return true;
  const allowable=a.radius+b.radius+EPS;
  for (const first of a.edges) {
    for (const second of b.edges) {
      if (edgeDistance(first,second)<=allowable) return true;
    }
  }
  return false;
}

function geometries(obj) {
  if (obj.type==='pour') return islands(obj.contours);
  if (obj.type==='track') {
    if (!obj.points?.length || !obj.points.every(pointOK) || !(obj.width>0)) return [];
    return [stroke(obj.points,obj.width/2)];
  }
  const shape = padShape(obj);
  if (!shape) return [];
  if (obj.drill>0) shape.hole={r:obj.drill/2,center:[obj.x,obj.y]};
  return [shape];
}

function getNodes(project) {
  const nodes=[];
  function add(obj,id,layer,pin,ref) {
    const shapes=geometries(obj);
    shapes.forEach((shape,region)=>{
      const member={objectId:id};
      if (pin!==undefined) member.pin=String(pin);
      if (shapes.length>1) member.region=region;
      nodes.push({shape,layer,member,ref,name:String(obj.netName || '').trim()});
    });
  }
  for (const o of project.objects) {
    if (o.type==='component') {
      for (const pin of o.pins || []) add({...pin,type:'pad'},o.id,pin.through?'all':o.layer,pin.number,o.ref);
    } else if (['track','pad','pour','via'].includes(o.type)) {
      add(o,o.id,o.type==='via' || o.through?'all':o.layer);
    }
  }
  return nodes;
}

export function buildConnectivity(project) {
  const nodes=getNodes(project);
  const parents=nodes.map((_,i)=>i);
  function root(i) {
    while(parents[i]!==i) {
      parents[i]=parents[parents[i]];
      i=parents[i];
    }
    return i;
  }
  // Sweep over bounds so typical board files never compare distant features.
  const ordered=nodes.map((node,index)=>({...node,index})).sort((a,b)=>a.shape.box.left-b.shape.box.left);
  let active=[];
  for (const node of ordered) {
    const box=node.shape.box;
    active=active.filter(n=>n.shape.box.right+EPS>=box.left);
    for (const other of active) {
      if (node.layer!=='all' && other.layer!=='all' && node.layer!==other.layer) continue;
      const b=other.shape.box;
      if (b.bottom+EPS<box.top || box.bottom+EPS<b.top || root(node.index)===root(other.index)) continue;
      if (contacts(node.shape,other.shape)) parents[root(other.index)]=root(node.index);
    }
    active.push(node);
  }
  const groups=new Map();
  nodes.forEach((n,i)=>{
    const key=root(i);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(n);
  });
  const nets=[], warnings=[], byObject=Object.create(null);
  const claimed=new Set(), reserved=new Set(nodes.map(n=>n.name).filter(Boolean));
  function unique(name, renamed) {
    let candidate=name, suffix=1;
    while (claimed.has(candidate) || (renamed || suffix>1) && reserved.has(candidate)) candidate=name+'_'+(++suffix);
    claimed.add(candidate);
    return candidate;
  }
  for (const group of groups.values()) {
    const index=nets.length+1, id='N'+String(index).padStart(3,'0');
    const names=[...new Set(group.map(n=>n.name).filter(Boolean))];
    const base=names[0] || 'Net-'+id;
    const name=unique(base,!names.length);
    const remarks=[];
    if (names.length>1) remarks.push('Connected copper has conflicting labels '+names.join(', ')+'. Using '+name+'.');
    if (names.length && name!==base) remarks.push('Disconnected copper also uses '+base+'. This island is exported as '+name+'.');
    const pins=group.filter(n=>n.member.pin!==undefined).map(n=>({objectId:n.member.objectId,ref:n.ref,number:n.member.pin}));
    for (const {member} of group) {
      const {objectId,pin,region}=member;
      if (pin!==undefined) byObject[objectId+':'+pin]=id;
      else if (region!==undefined) byObject[objectId+'#'+region]=id;
      if (pin===undefined && byObject[objectId]===undefined) byObject[objectId]=id;
    }
    nets.push({id,name,members:group.map(n=>n.member),pins,warnings:remarks});
    warnings.push(...remarks);
  }
  return {nets,warnings,byObject};
}
