// Icons are used in the interface. Connected schematic symbols have their own pin geometry.
const ansiIcons = new Map([
  ['resistor','resistor'],
  ['capacitor','capacitor'],
  ['diode','diode'],
  ['led','led'],
  ['inductor','inductor'],
  ['crystal','crystal'],
  ['fuse','fuse'],
  ['transistor','npn-transistor'],
]);

export const componentIconDirectory = 'deskely-electrical-symbols-svg';
const iecResistor = 'iec/resistor.svg';

export function componentIconURL(kind, resistorStyle) {
  const filename=ansiIcons.get(kind);
  if(!filename)return null;
  const path=kind==='resistor'&&resistorStyle==='iec'?iecResistor:`ansi/${filename}.svg`;
  return new URL(`../${componentIconDirectory}/${path}`,import.meta.url).href;
}

export const componentIconFiles = [
  ...[...ansiIcons.values()].map(name=>`ansi/${name}.svg`),
  iecResistor,
  'README.txt',
  'ansi/LICENSE.txt',
  'iec/LICENSE.txt',
];
