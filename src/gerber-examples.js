import {gerberTemplate,importGerbers} from './imports.js';
import {blank} from './shared.js';
import {copperColors,gerberCopperLayers} from './gerber-layers.js';

export const defaultGerber = 'example-gerber';

export const gerberExamples = {
  [defaultGerber]: {
    name:'Example Gerber', description:'EasyEDA board with copper, solder masks, silkscreens, outline and drills.',
    directory:'Example Gerber/', layerCount:2,
    files:[
      ['Gerber_TopLayer.GTL','top'], ['Gerber_BottomLayer.GBL','bottom'],
      ['Gerber_TopSilkscreenLayer.GTO','top-silk'], ['Gerber_BottomSilkscreenLayer.GBO','bottom-silk'],
      ['Gerber_TopSolderMaskLayer.GTS','top-mask'], ['Gerber_BottomSolderMaskLayer.GBS','bottom-mask'],
      ['Gerber_BoardOutlineLayer.GKO','outline'], ['Drill_NPTH_Through.DRL','npth'],
      ['Drill_PTH_Through.DRL','drill'], ['Drill_PTH_Through_Via.DRL','drill'],
    ],
  },
  'through-link': {
    name:'Four-layer through link', description:'KiCad copper and drill set with a net that spans four layers.',
    directory:'examples/gerber/', layerCount:4,
    files:[
      ['through-link-F_Cu.gtl','top'], ['through-link-In1_Cu.g2','inner1'],
      ['through-link-In2_Cu.g3','inner2'], ['through-link-B_Cu.gbl','bottom'],
      ['through-link.drl','drill'],
    ],
  },
};

export function makeGerberProject(name, result, asReferences) {
  const project = {...blank(name,result.layerCount,result.width,result.height), sourceMode:'gerber'};
  project.layers=gerberCopperLayers(project.layers);
  project.artwork=result.artwork;
  if(!asReferences){project.objects=result.objects;return project;}
  project.templates=project.layers.filter(layer=>result.objects.some(o=>o.layer===layer.id)).map(layer=>
    gerberTemplate(result.objects,layer.id,project.width,project.height)
  );
  project.objects=result.objects.filter(o=>o.type==='via');
  return project;
}

export async function prepareGerberProject(project) {
  // Older saved copies of the bundled example use the same copper and drill origin.
  if(project.demoId===defaultGerber&&!project.artwork){
    try{
      const example=await loadGerberExample();
      project={...project,artwork:example.project.artwork};
    }catch{
      // Keep a saved board available if the bundled assets cannot be fetched.
    }
  }
  const isGerber=project.artwork || project.sourceMode==='gerber'&&(!project.demoId||gerberExamples[project.demoId]);
  if(!isGerber)return project;
  const oldPalette=project.layers.some(layer=>layer.color!==copperColors[layer.id]);
  if(!oldPalette)return project;
  const templates=project.templates.map(template=>{
    if(template.kind!=='gerber')return template;
    const fresh=gerberTemplate(template.sourceObjects,template.layer,
      template.sourceWidth??template.width,template.sourceHeight??template.height);
    return {...template,src:fresh.src};
  });
  return {...project,layers:gerberCopperLayers(project.layers),templates};
}

export async function loadGerberExample(id=defaultGerber, asReferences=false, read=async url=>{
  const response=await fetch(url);
  if(!response.ok)throw new Error('Could not load '+decodeURIComponent(url.pathname.split('/').at(-1)));
  return response.text();
}) {
  const demo=gerberExamples[id];
  const entries=await Promise.all(demo.files.map(async ([name,layer])=>({
    name,layer,text:await read(new URL('../'+demo.directory+name,import.meta.url)),
  })));
  const result=await importGerbers(entries,{layerCount:demo.layerCount});
  const project=makeGerberProject(demo.name,result,asReferences);
  project.demoId=id;
  return {project,warnings:result.warnings};
}
