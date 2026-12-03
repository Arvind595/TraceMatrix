import clip from './vendor/polygon-clipping.js';
import {disk, rect, regular, rotatePoint, transformPoly, positive} from './import-geometry.js';

// Gerber macro expressions are arithmetic only, with numbered variables and x for multiplication.
function evaluate(expression, variables) {
  const source=expression.replace(/\s/g,'');
  const tokens=source.match(/\$\d+|(?:\d+\.?\d*|\.\d+)|[+\-/xX()]/g) ?? [];
  if (tokens.join('') !== source) throw new Error('Invalid aperture macro expression.');
  let pos=0;
  function factor() {
    const token=tokens[pos++];
    if (token==='-') return -factor();
    if (token==='+') return factor();
    if (token==='(') {
      const val=sum();
      if (tokens[pos++]!==')') throw new Error('Unclosed aperture macro expression.');
      return val;
    }
    if (token?.startsWith('$')) return variables.get(token) ?? 0;
    if (!token || !/^[.\d]/.test(token)) throw new Error('Missing aperture macro operand.');
    return Number(token);
  }
  function product() {
    let n=factor();
    while (['x','X','/'].includes(tokens[pos])) {
      const op=tokens[pos++], value=factor();
      n=op==='/' ? n/value : n*value;
    }
    return n;
  }
  function sum() {
    let n=product();
    while (['+','-'].includes(tokens[pos])) {
      const op=tokens[pos++], value=product();
      n=op==='+' ? n+value : n-value;
    }
    return n;
  }
  const result=sum();
  if (pos!==tokens.length || !Number.isFinite(result)) throw new Error('Invalid aperture macro arithmetic.');
  return result;
}

export function macroAperture(lines, params, unit) {
  const variables=new Map(params.map((v,i)=>['$'+(i+1),v]));
  let image=[];
  for (const line of lines) {
    if (!line || /^0(?:[ ,]|$)/.test(line)) continue;
    const assigned=line.match(/^(\$\d+)=(.+)$/);
    if (assigned) { variables.set(assigned[1],evaluate(assigned[2],variables)); continue; }
    const f=line.split(',').map(expr=>evaluate(expr,variables));
    const [code, exposure]=f;
    let ring, polys, rotation, dark=exposure===1;
    if (code===1) {
      ring=disk(f[3],f[4],positive(f[2],'macro circle diameter')/2); rotation=f[5] ?? 0;
    } else if (code===20 || code===2) {
      const [w,ax,ay,bx,by]=f.slice(2), length=positive(Math.hypot(bx-ax,by-ay),'macro line length');
      const dx=-(by-ay)*w/(2*length), dy=(bx-ax)*w/(2*length);
      ring=[[ax+dx,ay+dy],[ax-dx,ay-dy],[bx-dx,by-dy],[bx+dx,by+dy]]; rotation=f[7];
    } else if (code===21 || code===22) {
      const [w,h,x,y]=f.slice(2);
      ring=rect(code===21?x:x+w/2,code===21?y:y+h/2,w,h); rotation=f[6];
    } else if (code===4) {
      const n=f[2];
      if (!Number.isInteger(n) || n<3 || n>100000 || f.length!==6+2*n) throw new Error('Invalid macro outline.');
      ring=Array.from({length:n},(_,i)=>[f[3+2*i],f[4+2*i]]); rotation=f.at(-1);
    } else if (code===5) {
      const n=f[2];
      if (!Number.isInteger(n)||n<3||n>64) throw new Error('Invalid macro polygon vertex count.');
      ring=regular(f[3],f[4],f[5]/2,n); rotation=f[6];
    } else if (code===7) {
      const [x,y,outer,inner,gap,angle]=f.slice(1);
      polys=clip.difference([disk(x,y,outer/2)],[disk(x,y,inner/2)],
        [rect(x,y,outer*2,gap)],[rect(x,y,gap,outer*2)]);
      dark=true; rotation=angle;
    } else throw new Error(`Unsupported aperture macro primitive ${code}.`);
    polys=transformPoly(polys ?? [[ring]],point=>rotatePoint(point,rotation));
    image=dark ? clip.union(image,polys) : clip.difference(image,polys);
  }
  return transformPoly(image,([x,y])=>[x*unit,y*unit]);
}
