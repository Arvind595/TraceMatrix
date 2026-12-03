import {photoPlacement} from './photo-projection.js';

export const photoRanges = {
  brightness: {label:'Brightness', min:0, max:200},
  contrast: {label:'Contrast', min:0, max:200},
  saturation: {label:'Saturation', min:0, max:200},
};

export const neutralPhoto = {brightness:100, contrast:100, saturation:100, invert:false, grayscale:false};

export function photoSettings(reference) {
  const {opacity=1,adjustments}=reference;
  return {...neutralPhoto,...adjustments,...photoPlacement(reference),opacity:opacity*100};
}

export function adjustedPhoto(reference, settings) {
  const current=photoSettings(reference), changes={};
  for(const key of Object.keys(photoPlacement(reference))){
    if(settings[key]!==current[key])changes[key]=settings[key];
  }
  if(changes.width!==undefined&&changes.height===undefined&&settings.lockAspect!==false)changes.height=reference.height*changes.width/reference.width;
  if(Object.keys(changes).length&&!reference.placementOrigin)changes.placementOrigin=photoPlacement(reference);
  if(settings.opacity!==current.opacity)changes.opacity=settings.opacity/100;
  const color=Object.keys(neutralPhoto);
  if(color.some(key=>settings[key]!==current[key])){
    changes.adjustments=Object.fromEntries(color.map(key=>[key,settings[key]]));
  }
  return Object.keys(changes).length?{...reference,...changes}:reference;
}

export function photoFilter(adjustments) {
  const {brightness,contrast,saturation,invert,grayscale} = {...neutralPhoto,...adjustments};
  const filters = [];
  if(brightness!==100)filters.push(`brightness(${brightness}%)`);
  if(contrast!==100)filters.push(`contrast(${contrast}%)`);
  if(grayscale||saturation!==100)filters.push(`saturate(${grayscale?0:saturation}%)`);
  if(invert)filters.push('invert(100%)');
  return filters.join(' ') || 'none';
}

const luma = (r,g,b) => .2126*r + .7152*g + .0722*b;
const clampByte = value => Math.max(0,Math.min(255,value));

export function photoLuminance(adjustments) {
  const {brightness,contrast,saturation,invert,grayscale} = {...neutralPhoto,...adjustments};
  if(brightness===100 && contrast===100 && saturation===100 && !invert && !grayscale)return luma;

  // Apply the same filter order as the board and dialog, including clipping at each step.
  const tones = Float32Array.from({length:256},(_,value)=>
    clampByte((clampByte(value*brightness/100)-127.5)*contrast/100+127.5));
  const chroma = grayscale?0:saturation/100;
  return (r,g,b) => {
    let red=tones[r], green=tones[g], blue=tones[b];
    if(chroma!==1){
      const gray=.213*red + .715*green + .072*blue;
      red=clampByte(gray+(red-gray)*chroma);
      green=clampByte(gray+(green-gray)*chroma);
      blue=clampByte(gray+(blue-gray)*chroma);
    }
    return invert?luma(255-red,255-green,255-blue):luma(red,green,blue);
  };
}

