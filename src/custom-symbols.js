export const maxSymbolPins = 128;

export function validateCustomSymbol(data) {
  const {id,name,prefix,pins}=data??{};
  const invalid=(value,max)=>typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f\u007f]/.test(value);
  if(typeof id!=='string'||!/^[a-z\d_.-]{1,128}$/i.test(id))throw new Error('The custom symbol ID is invalid.');
  if(invalid(name,60))throw new Error('Enter a symbol name of up to 60 characters.');
  if(typeof prefix!=='string'||!/^[A-Z]{1,6}$/.test(prefix))throw new Error('Use one to six letters for the reference prefix.');
  if(!Array.isArray(pins)||pins.length<1||pins.length>maxSymbolPins)throw new Error('Add 1 to 128 pins.');
  const numbers=new Set();
  const clean=pins.map(pin=>{
    const {number,name,side}=pin??{};
    if(invalid(number,16)||!/^[A-Za-z0-9_.+-]+$/.test(number))throw new Error('Use up to 16 letters, digits, periods, underscores, plus or minus signs for each pin number.');
    if(numbers.has(number))throw new Error('Pin numbers must be unique.');
    if(typeof name!=='string'||name.length>24||/[\u0000-\u001f\u007f]/.test(name))throw new Error('Pin names must be plain text and at most 24 characters.');
    if(!['left','right'].includes(side))throw new Error('Choose a side for every pin.');
    numbers.add(number);
    return {number,name,side};
  });
  return {id,name:name.trim(),prefix,pins:clean};
}
