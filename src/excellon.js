import {objectId,positive} from './import-geometry.js';

const nonPlated= /\b(?:NON[ _-]?PLATED|NPTH)\b/i;
const partialDrill=/\b(?:BLIND|BURIED|MICROVIA)\b/i;
const restrictedDrill=input=>nonPlated.test(input)||partialDrill.test(input);
export function isNonPlatedDrill(name) {
  return nonPlated.test(name.replace(/[_./-]/g,' '))&&/\.(?:drl|xln|exc|drill|txt)$/i.test(name);
}
export function nonThroughFilename(name) {
  const normalized=name.replace(/[_./-]/g,' ');
  return restrictedDrill(normalized) || /\b(?:in(?:ner)?\d+)\s*(?:to\s*)?(?:in(?:ner)?\d+|back|front)\b/i.test(normalized)
    || /\b(?:front|back)\s*(?:to\s*)?in(?:ner)?\d+\b/i.test(normalized);
}
export function parseDrill(text,name,layerCount,{nonPlated:asNonPlated=false}={}) {
  if (nonThroughFilename(name)&&!(asNonPlated&&isNonPlatedDrill(name))) throw new Error('Only plated full-through drill files are supported.');
  const tools=new Map(), objects=[], warnings=new Set();
  let unit, format, zeros, tool, ended=false, relative=false, xx=0, yy=0, excludeTool=false, router=false, decimal=false;
  const namedSpan=name.match(/(?:^|[^a-z\d])L(?:ayer)?\s*(\d+)\s*[-_]\s*L(?:ayer)?\s*(\d+)(?:[^\d]|$)/i);
  if (namedSpan && (+namedSpan[1]!==1 || +namedSpan[2]!==layerCount)) throw new Error('The filename specifies a partial layer span.');
  function coordinate(raw) {
    if (!unit) throw new Error('Excellon drill coordinates need an INCH or METRIC declaration.');
    if (decimal || raw.includes('.')) return Number(raw)*unit;
    if (!format || !zeros) throw new Error('Ambiguous drill coordinates. Export decimal coordinates or include the digit format and zero convention.');
    const [a,b]=format, sign=raw.startsWith('-')?-1:1, digits=raw.replace(/^[+-]/,'');
    if (digits.length>a+b) throw new Error('Drill coordinate exceeds its declared format.');
    return sign*Number(zeros==='LZ'?digits.padEnd(a+b,'0'):digits)*unit/(10**b);
  }
  for (const raw of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/)) {
    const line=raw.trim().toUpperCase();
    if (!line) continue;
    if (line.startsWith(';')) {
      const fmt=line.match(/(?:FILE_FORMAT\s*=\s*|FORMAT\s*=[^\d;]*)(\d+)\s*[:.]\s*(\d+)/);
      if (fmt) format=[+fmt[1],+fmt[2]];
      if (line.includes('FORMAT=') && line.includes('DECIMAL')) decimal=true;
      if (line.includes('ABSOLUTE')) relative=false;
      if (line.includes('FILEFUNCTION')) {
        if (partialDrill.test(line)||(!asNonPlated&&nonPlated.test(line))) throw new Error('The drill header identifies a non-through or non-plated file.');
        const span=line.match(/FILEFUNCTION,(?:PLATED|MIXEDPLATING),(\d+),(\d+)/);
        if (span && (+span[1]!==1 || +span[2]!==layerCount)) throw new Error('The drill file specifies a partial layer span for the selected stack.');
      }
      if (line.includes('APERFUNCTION') || line.startsWith(';TYPE=')) excludeTool=asNonPlated?partialDrill.test(line):restrictedDrill(line);
      if (/;\s*#@!\s*TD(?:\s|$)/.test(line)) excludeTool=false;
      continue;
    }
    const cmd=line.split(';')[0].replace(/\s+/g,'');
    if (/^(METRIC|INCH)(,|$)/.test(cmd)) {
      unit=cmd.startsWith('METRIC')?1:25.4;
      const zeroMode=cmd.match(/,(LZ|TZ)(?:,|$)/);
      if (zeroMode) zeros=zeroMode[1];
      const digits=cmd.match(/,(0+)\.(0+)/);
      if (digits) format=[digits[1].length,digits[2].length];
      continue;
    }
    if (cmd==='M71' || cmd==='M72') { unit=cmd==='M71'?1:25.4; continue; }
    if(cmd==='M30')ended=true;
    if (/^(M48|M95|M30|M00|%|FMAT,?[12]|VER,?\d+|G05|G5)$/.test(cmd)) { if (/^G0?5$/.test(cmd)) router=false; continue; }
    if (/^(G90|G91|ICI,(ON|OFF))$/.test(cmd)) { relative=cmd==='G91'||cmd==='ICI,ON'; continue; }
    const def=cmd.match(/^T(\d+)(?:[FS][.\d]+)*C([.\d]+)(?:[FS][.\d]+)*$/);
    if (def) {
      if (!unit) throw new Error('Declare drill units before defining tools.');
      tools.set(+def[1],{diameter:positive(Number(def[2])*unit,'drill diameter'),skip:excludeTool});
      continue;
    }
    if (/^T\d+$/.test(cmd)) { tool=tools.get(Number(cmd.slice(1))); continue; }
    if (/^(M15|M16|M17)/.test(cmd)) { router=true; warnings.add('Routed slots were skipped.'); continue; }
    if (/^(G0?[0123])(?=[XY]|$)/.test(cmd)) { router=true; warnings.add('Routed slots were skipped.'); }
    if (cmd.includes('G85')) { warnings.add('Slotted drill hits were skipped.'); }
    const coordText=cmd.replace(/^G0?[0123]/,'').replace(/G85/g,'');
    if (coordText && /^(?:[XY][+-]?(?:\d+(?:\.\d*)?|\.\d+))+$/.test(coordText)) {
      // A slot can include two coordinate pairs. Its second pair becomes the current point.
      for (const [,axis,number] of coordText.matchAll(/([XY])([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g)) {
        const v=coordinate(number);
        if (axis==='X') xx=v+(relative?xx:0);
        else yy=v+(relative?yy:0);
      }
      if (router || cmd.includes('G85')) continue;
      if (!tool) throw new Error('Undefined drill tool at a hole location.');
      if (tool.skip) { warnings.add('Non-plated or partial-span drill tools were skipped.'); continue; }
      objects.push({type:'via',id:objectId(),x:xx,y:yy,drill:tool.diameter,diameter:tool.diameter,layer:'all'});
      continue;
    }
    if (/^G0?[0123]$/.test(cmd)) continue;
    throw new Error(`Unsupported drill command ${cmd.slice(0,40)}.`);
  }
  if (!objects.length && !warnings.size) {
    if (!unit || !tools.size || !ended) throw new Error('No full-through drill hits were found.');
    warnings.add(asNonPlated?'Empty non-plated drill file skipped.':'Empty plated drill file skipped.');
  }
  return {objects,warnings:[...warnings]};
}
