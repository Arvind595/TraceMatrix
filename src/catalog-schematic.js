import {catalogByKind} from './component-catalog.js';
import {deskelyGlyphs} from './deskely-glyphs.js';

// Outward vector in KiCad coordinates and the rotation of a pin pointing inward.
export const pinDirections = {
  left:[-1,0,0], right:[1,0,180], up:[0,1,270], down:[0,-1,90],
};
const grid=1.27, scale=.127;

export function catalogSchematic(kind,pins,style){
  const def=catalogByKind.get(kind), artwork=deskelyGlyphs[def?.asset];
  if(!artwork||pins.length!==def.terminals.length)return null;
  // The supplied IEC transformer icon has two leads. Use the four-terminal drawing for its wired symbol.
  const iec=style==='iec'&&kind!=='transformer';
  const {strokes,fills,circles,marks}=(iec&&artwork.iec)||artwork.ansi;
  const lines=strokes.slice();
  const schematicPins=def.terminals.map(([label,x,y,direction],i)=>{
    if(iec&&kind==='op-amp'){
      if(direction==='up')y=8;
      if(direction==='down')y=56;
    }
    const asset=[(x-48)*scale,(32-y)*scale];
    const inner=asset.map(value=>Math.round(value/grid)*grid);
    const [dx,dy]=pinDirections[direction];
    if(asset.some((value,i)=>Math.abs(value-inner[i])>1e-8))lines.push([asset,inner]);
    return {number:String(pins[i].number),name:pins[i].name??label,x:inner[0]+grid*dx,y:inner[1]+grid*dy,
      direction,length:grid};
  });
  return {pins:schematicPins,lines,fills,circles,marks,arcs:[],showNames:false,hideNumbers:true,
    halfHeight:Math.max(4.1,...schematicPins.map(p=>Math.abs(p.y)+(p.direction==='up'||p.direction==='down'?4:0)))};
}

export function pinVector(pin){
  return pinDirections[pin.direction??(pin.side<0?'left':'right')];
}
