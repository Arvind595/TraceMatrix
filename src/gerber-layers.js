// EasyEDA Standard PCB document layer colors.
export const copperColors = {
  top:'#FF0000', inner1:'#800000', inner2:'#008000', bottom:'#0000FF',
};

export const artworkLayers = {
  'top-silk': {name:'Top Silkscreen',color:'#FFFF00',side:'top',visible:true},
  'bottom-silk': {name:'Bottom Silkscreen',color:'#808000',side:'bottom',visible:true},
  'top-mask': {name:'Top Solder Mask',color:'#800080',side:'top',visible:false},
  'bottom-mask': {name:'Bottom Solder Mask',color:'#AA00FF',side:'bottom',visible:false},
  'top-paste': {name:'Top Paste Mask',color:'#808080',side:'top',visible:false},
  'bottom-paste': {name:'Bottom Paste Mask',color:'#800000',side:'bottom',visible:false},
  outline: {name:'Board Outline',color:'#FF00FF',visible:true},
  mechanical: {name:'Mechanical Artwork',color:'#FFFFFF',visible:true},
  'npth': {name:'Non-plated Drills',color:'#C0C0C0',visible:true},
};

export function gerberCopperLayers(layers) {
  return layers.map(layer=>({...layer,color:copperColors[layer.id]}));
}
