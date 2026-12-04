// Compile the supplied SVG linework into self-contained schematic primitives and KiCad polylines.
import {readFile,writeFile} from 'node:fs/promises';
import {componentCatalog} from '../src/component-catalog.js';
import {componentIconDirectory} from '../src/component-icons.js';

const input=new URL('../'+componentIconDirectory+'/',import.meta.url);
const output=new URL('../src/deskely-glyphs.js',import.meta.url);
const legacy=new Set(['resistor','capacitor','diode','led','inductor','crystal','fuse','transistor']);
const curveSteps=12, scale=.127;
const round=n=>Number(n.toFixed(5));

function arc(from,to,rx,ry,rotation,large,sweep){
  const angle=rotation*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const dx=(from[0]-to[0])/2,dy=(from[1]-to[1])/2;
  const x=cos*dx+sin*dy,y=-sin*dx+cos*dy;
  const correction=Math.max(1,Math.hypot(x/rx,y/ry));
  rx*=correction;ry*=correction;
  const relative=(x/rx)**2+(y/ry)**2;
  if(relative===0)return [];
  const factor=(large===sweep?-1:1)*Math.sqrt(Math.max(0,1/relative-1));
  const cx=factor*rx*y/ry,cy=-factor*ry*x/rx;
  const centerX=(from[0]+to[0])/2+cos*cx-sin*cy;
  const centerY=(from[1]+to[1])/2+sin*cx+cos*cy;
  const start=Math.atan2((y-cy)/ry,(x-cx)/rx),end=Math.atan2((-y-cy)/ry,(-x-cx)/rx);
  const span=end-start,delta=sweep?(span+2*Math.PI)%(2*Math.PI):-((start-end+2*Math.PI)%(2*Math.PI));
  return Array.from({length:curveSteps},(_,i)=>{
    const t=start+delta*(i+1)/curveSteps,px=rx*Math.cos(t),py=ry*Math.sin(t);
    return i===curveSteps-1?to:[centerX+cos*px-sin*py,centerY+sin*px+cos*py];
  });
}

function pathLines(source){
  const args=source.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)/g)??[];
  const lines=[];
  let line,at=0,current=[0,0],command;
  const take=()=>Number(args[at++]);
  const pair=()=>[take(),take()];
  while(at<args.length){
    if(/[a-zA-Z]/.test(args[at]))command=args[at++];
    if(command==='M'){
      current=pair();
      line=[current];lines.push(line);
      command='L';
    }else if(command==='Z'){
      current=line[0];line.push(current);command=undefined;
    }else if(command==='L'||command==='H'||command==='V'){
      current=command==='L'?pair():command==='H'?[take(),current[1]]:[current[0],take()];
      line.push(current);
    }else if(command==='A'){
      const rx=take(),ry=take(),rotation=take(),large=take(),sweep=take(),end=pair();
      line.push(...arc(current,end,rx,ry,rotation,large,sweep));current=end;
    }else if(command==='Q'||command==='C'){
      const first=pair(),second=pair(),last=command==='C'?pair():second;
      for(let i=1;i<=curveSteps;i++){
        const t=i/curveSteps,u=1-t;
        line.push(current.map((v,j)=>command==='C'?
          u**3*v+3*u*u*t*first[j]+3*u*t*t*second[j]+t**3*last[j]:
          u*u*v+2*u*t*first[j]+t*t*last[j]));
      }
      current=last;
    }else throw new Error('Unsupported Deskely SVG path command '+command);
  }
  return lines;
}

function convert(svg){
  const project=([x,y])=>[round((x-48)*scale),round((32-y)*scale)];
  const strokes=[],fills=[],circles=[],marks=[];
  for(const match of svg.matchAll(/<(path|rect|circle|ellipse|text)\b([^>]*?)(?:\/>|>([^<]*)<\/text>)/g)){
    const [,tag,attrs,content]=match;
    const p=Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([,key,value])=>[key,value]));
    if(tag==='text'){
      const value=content.replace(/&amp;/g,'&').replace(/&gt;/g,'>').replace(/&lt;/g,'<');
      marks.push([...project([+p.x,+p.y]),round(+p['font-size']*scale),value]);
      continue;
    }
    if(tag==='circle'){
      circles.push([...project([+p.cx,+p.cy]),round(p.r*scale),p.class==='f']);continue;
    }
    let lines;
    if(tag==='path')lines=pathLines(p.d);
    else if(tag==='rect'){
      const x=+p.x,y=+p.y,r=x+ +p.width,b=y+ +p.height;
      lines=[[[x,y],[r,y],[r,b],[x,b],[x,y]]];
    }else{
      lines=[Array.from({length:33},(_,i)=>[+p.cx+p.rx*Math.cos(i*Math.PI/16),+p.cy+p.ry*Math.sin(i*Math.PI/16)])];
    }
    (p.class==='f'?fills:strokes).push(...lines.map(line=>line.map(project)));
  }
  return {strokes,fills,circles,marks};
}

const records=[];
for(const {id,asset} of componentCatalog){
  if(legacy.has(id))continue;
  const ansi=convert(await readFile(new URL('ansi/'+asset+'.svg',input),'utf8'));
  const iec=convert(await readFile(new URL('iec/'+asset+'.svg',input),'utf8'));
  records.push(`  "${asset}": {\n    ansi:${JSON.stringify(ansi)}${JSON.stringify(ansi)===JSON.stringify(iec)?'':`,\n    iec:${JSON.stringify(iec)}`}\n  }`);
}
await writeFile(output,`// Generated from the Deskely SVGs by scripts/compile-deskely.mjs.\n// Attribution is in deskely-electrical-symbols-svg/README.txt.\nexport const deskelyGlyphs = {\n${records.join(',\n')}\n};\n`);
